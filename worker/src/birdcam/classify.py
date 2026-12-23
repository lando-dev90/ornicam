"""Name the bird in a crop by comparing it with text embeddings of all species."""

import hashlib
import json
from dataclasses import dataclass
from typing import Any, Protocol

import numpy as np
from PIL import ImageOps
from PIL.Image import Image

from birdcam.config import SPECIES_FILE, Settings
from birdcam.species import load_species
from birdcam.weights import fetch

REVISION = "7bbeae7f1529d33a58f51257e43c511f2dc56afc"
BASE_URL = f"https://huggingface.co/johnlian/WingCLIP-0.3/resolve/{REVISION}"
FILES = {
    "wingclip-0.3.safetensors": (
        "4cb4cde9240156103cb2701363998df9e739c7604118e0ef5632699c9f5d9e58"
    ),
    "text_classifier_fp32.npy": (
        "c0e14f8cac7c81cd8315870bb643f762f688d81781c920e71e400573df5e559d"
    ),
    "labels.json": "ef7de9d34e49e3c7e567910c279a2ff7f5908049a3c67835282abb872673b774",
}


PADDING = (122, 116, 104)  # the mean colour the model was trained with


@dataclass(frozen=True)
class CropResult:
    species: str | None  # scientific name, None when the bird is not on our list
    conf: float
    scores: np.ndarray  # one per species on our list, adds up to 1
    embedding: np.ndarray
    outside: str | None = None  # the better match that is not on our list


class Embedder(Protocol):
    """Turns images into normalised embeddings in the space of BioCLIP 2."""

    version: str

    def embed(self, images: list[Image]) -> np.ndarray: ...


def pad_to_square(image: Image) -> Image:
    """The model only looks at the centre square, which can cut off the head."""
    side = max(image.size)
    return ImageOps.pad(image.convert("RGB"), (side, side), color=PADDING)


class WingClip:
    version = f"wingclip-0.3@{REVISION[:7]}+pad"

    def __init__(self) -> None:
        import timm
        import torch
        from safetensors.torch import load_file
        from timm.data import create_transform, resolve_data_config

        visual = timm.create_model(
            "vit_medium_patch16_clip_224.tinyclip_yfcc15m",
            pretrained=False,
            num_classes=0,
        )
        self._model: Any = torch.nn.ModuleDict(
            {"visual": visual, "proj": torch.nn.Linear(512, 768)}
        ).eval()
        self._model.load_state_dict(load_file(_fetch("wingclip-0.3.safetensors")))
        self._prepare: Any = create_transform(
            **resolve_data_config({}, model=visual), is_training=False
        )

    def embed(self, images: list[Image]) -> np.ndarray:
        import torch

        batch = torch.stack([self._prepare(pad_to_square(i)) for i in images])
        with torch.inference_mode():
            output = self._model["proj"](self._model["visual"](batch))
            return torch.nn.functional.normalize(output, dim=-1).numpy()


def _fetch(name: str) -> str:
    return str(fetch(f"{BASE_URL}/{name}", name, FILES[name]))


def match(
    embedding: np.ndarray,
    texts: np.ndarray,
    names: list[str],
    listed: list[int],
    settings: Settings,
) -> CropResult:
    """Pick the best species on our list, unless another bird is clearly better."""
    cosines = texts @ embedding
    ours = cosines[listed]
    scores = np.exp((ours - ours.max()) / settings.softmax_temp)
    scores /= scores.sum()
    best = int(scores.argmax())
    world = int(cosines.argmax())
    conf = round(float(scores[best]), 4)
    if cosines[world] - ours[best] > settings.outside_margin:
        return CropResult(None, conf, scores, embedding, outside=names[world])
    return CropResult(names[listed[best]], conf, scores, embedding)


class SpeciesClassifier:
    def __init__(self, settings: Settings, embedder: Embedder | None = None):
        self._settings = settings
        self._embedder = embedder or WingClip()
        self._texts = np.load(_fetch("text_classifier_fp32.npy"))
        with open(_fetch("labels.json")) as file:
            self._names = [scientific for _, scientific, _ in json.load(file)]
        rows = {name: row for row, name in enumerate(self._names)}
        self.species = load_species(rows)
        self._listed = [rows[s.scientific_name] for s in self.species]
        list_hash = hashlib.sha256(SPECIES_FILE.read_bytes()).hexdigest()[:8]
        self.versions = {
            "species": self._embedder.version,
            "species_list": list_hash,
        }

    def classify(self, crops: list[Image]) -> list[CropResult]:
        if not crops:
            return []
        return [
            match(e, self._texts, self._names, self._listed, self._settings)
            for e in self._embedder.embed(crops)
        ]
