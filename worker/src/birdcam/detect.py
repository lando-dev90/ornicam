"""Find birds in frames with YOLO."""

import hashlib
import os
import urllib.request
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image

from birdcam.config import MODELS_DIR, Settings
from birdcam.frames import Frame

# The small model finds clearly more birds than nano on our own clips.
MODEL = "yolo26s"
MODEL_URL = f"https://github.com/ultralytics/assets/releases/download/v8.4.0/{MODEL}.pt"
MODEL_SHA256 = "646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b"
COCO_BIRD = 14
CROP_MARGIN = 0.15


@dataclass(frozen=True)
class Detection:
    frame: Frame
    bbox: tuple[float, float, float, float]  # x1, y1, x2, y2 from 0 to 1
    conf: float


@dataclass(frozen=True)
class Verdict:
    has_bird: bool
    bird_frames: int
    max_conf: float


def judge(detections: Sequence[Detection], settings: Settings) -> Verdict:
    """Decide whether a clip shows a bird."""
    sure = {d.frame.index for d in detections if d.conf >= settings.bird_conf}
    return Verdict(
        has_bird=len(sure) >= settings.min_bird_frames,
        bird_frames=len(sure),
        max_conf=max((d.conf for d in detections), default=0.0),
    )


def model_file() -> Path:
    """Download the weights once. The checksum matters: .pt files can run code."""
    path = MODELS_DIR / f"{MODEL}.pt"
    if not path.exists():
        MODELS_DIR.mkdir(exist_ok=True)
        partial = path.with_suffix(".part")
        urllib.request.urlretrieve(MODEL_URL, partial)
        partial.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != MODEL_SHA256:
        path.unlink()
        raise RuntimeError("The YOLO weights have an unexpected checksum.")
    return path


class BirdDetector:
    def __init__(self, settings: Settings):
        path = model_file()
        # Keep ultralytics' own settings file out of the home folder.
        os.environ.setdefault("YOLO_CONFIG_DIR", str(MODELS_DIR))
        from ultralytics import YOLO
        from ultralytics import settings as yolo_settings

        yolo_settings.update({"sync": False})  # no usage statistics
        self._model: Any = YOLO(path)
        self._size = settings.yolo_size
        self.version = f"{MODEL}@{settings.yolo_size}"

    def detect(self, frames: Sequence[Frame]) -> list[Detection]:
        """Return all possible birds, including unlikely ones."""
        found = []
        for frame in frames:
            result = self._model.predict(
                str(frame.path),
                imgsz=self._size,
                classes=[COCO_BIRD],
                conf=0.1,
                device="cpu",
                verbose=False,
            )[0]
            for box in result.boxes:
                x1, y1, x2, y2 = (round(float(v), 4) for v in box.xyxyn[0])
                found.append(
                    Detection(frame, (x1, y1, x2, y2), round(float(box.conf), 4))
                )
        return found


def save_crop(detection: Detection, dest: Path) -> None:
    """Cut out the bird with some space around it."""
    with Image.open(detection.frame.path) as image:
        x1, y1, x2, y2 = detection.bbox
        dx, dy = (x2 - x1) * CROP_MARGIN, (y2 - y1) * CROP_MARGIN
        image.crop(
            (
                int(max(0.0, x1 - dx) * image.width),
                int(max(0.0, y1 - dy) * image.height),
                int(min(1.0, x2 + dx) * image.width),
                int(min(1.0, y2 + dy) * image.height),
            )
        ).save(dest, quality=90)


def save_thumbnail(detection: Detection, dest: Path) -> None:
    with Image.open(detection.frame.path) as image:
        image.thumbnail((960, 960))
        image.save(dest, quality=85)
