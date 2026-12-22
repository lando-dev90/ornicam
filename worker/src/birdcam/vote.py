"""Combine the crops of one clip into the species that were seen."""

from collections import Counter, defaultdict
from dataclasses import dataclass
from typing import Any

import numpy as np

from birdcam.classify import CropResult
from birdcam.config import Settings
from birdcam.species import Species

MIN_CROPS = 2  # one crop can be a fluke


@dataclass(frozen=True)
class SeenSpecies:
    scientific_name: str
    conf: float
    crop_count: int


@dataclass(frozen=True)
class ClipSpecies:
    seen: list[SeenSpecies]  # main species first, empty when unknown
    top3: list[dict[str, Any]]
    embedding: list[float]
    outside: list[str]  # birds that are not on our list


def vote(
    crops: list[CropResult],
    frames: list[int],  # the frame of each crop
    species: list[Species],
    settings: Settings,
) -> ClipSpecies:
    groups: dict[str, list[float]] = defaultdict(list)
    in_frames: dict[str, set[int]] = defaultdict(set)
    for crop, frame in zip(crops, frames, strict=True):
        if crop.species:
            groups[crop.species].append(crop.conf)
            in_frames[crop.species].add(frame)
    seen = [
        SeenSpecies(name, round(sum(confs) / len(confs), 4), len(confs))
        for name, confs in groups.items()
        if len(confs) >= MIN_CROPS
        and sum(confs) / len(confs) >= settings.species_min_conf
    ]
    seen.sort(key=lambda s: (s.crop_count, s.conf), reverse=True)
    # Clips are short. Two species that never share a frame are most likely one bird
    # that was misread in some frames, so only the main one counts.
    seen = [
        s
        for s in seen
        if s is seen[0]
        or in_frames[s.scientific_name] & in_frames[seen[0].scientific_name]
    ]

    scores = np.mean([crop.scores for crop in crops], axis=0)
    top3 = [
        {
            "scientific_name": species[i].scientific_name,
            "score": round(float(scores[i]), 4),
        }
        for i in np.argsort(-scores)[:3]
    ]
    embedding = np.mean([crop.embedding for crop in crops], axis=0)
    embedding = embedding / np.linalg.norm(embedding)
    outside = Counter(crop.outside for crop in crops if crop.outside)
    return ClipSpecies(
        seen,
        top3,
        [round(float(v), 6) for v in embedding],
        [name for name, count in outside.items() if count >= MIN_CROPS],
    )
