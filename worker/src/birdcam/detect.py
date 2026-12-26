"""Find birds in frames with YOLO."""

import os
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

from birdcam.config import MODELS_DIR, Settings
from birdcam.frames import Frame
from birdcam.weights import fetch

# The small model finds clearly more birds than nano on our own clips.
MODEL = "yolo26s"
MODEL_URL = f"https://github.com/ultralytics/assets/releases/download/v8.4.0/{MODEL}.pt"
MODEL_SHA256 = "646f8bc3fe0a656803d95c294f7852321748cb29d13466a1af8862e2db384a1b"
COCO_BIRD = 14
CROP_MARGIN = 0.15
BRIGHTEN = [int(255 * (i / 255) ** 0.5) for i in range(256)]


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


class BirdDetector:
    def __init__(self, settings: Settings):
        path = fetch(MODEL_URL, f"{MODEL}.pt", MODEL_SHA256)
        # Keep ultralytics' own settings file out of the home folder.
        os.environ.setdefault("YOLO_CONFIG_DIR", str(MODELS_DIR))
        from ultralytics import YOLO
        from ultralytics import settings as yolo_settings

        yolo_settings.update({"sync": False})  # no usage statistics
        self._model: Any = YOLO(path)
        self._size = settings.yolo_size
        self._bird_conf = settings.bird_conf
        self.version = f"{MODEL}@{settings.yolo_size}+grey"

    def detect(self, frames: Sequence[Frame]) -> list[Detection]:
        """Return all possible birds, including unlikely ones."""
        found = []
        for frame in frames:
            birds = self._look(frame, str(frame.path))
            if _best(birds) < self._bird_conf:
                # Dark birds in purple light are easier to find in bright grey.
                again = self._look(frame, bright_grey(frame.path))
                birds = max(birds, again, key=_best)
            found += birds
        return found

    def _look(self, frame: Frame, image: str | Image.Image) -> list[Detection]:
        result = self._model.predict(
            image,
            imgsz=self._size,
            classes=[COCO_BIRD],
            conf=0.1,
            device="cpu",
            verbose=False,
        )[0]
        birds = []
        for box in result.boxes:
            x1, y1, x2, y2 = (round(float(v), 4) for v in box.xyxyn[0])
            birds.append(Detection(frame, (x1, y1, x2, y2), round(float(box.conf), 4)))
        return birds


def _best(birds: list[Detection]) -> float:
    return max((d.conf for d in birds), default=0.0)


def bright_grey(path: Path) -> Image.Image:
    with Image.open(path) as image:
        return ImageOps.grayscale(image).point(BRIGHTEN).convert("RGB")


def crop(detection: Detection) -> Image.Image:
    """Cut out the bird with some space around it."""
    with Image.open(detection.frame.path) as image:
        x1, y1, x2, y2 = detection.bbox
        dx, dy = (x2 - x1) * CROP_MARGIN, (y2 - y1) * CROP_MARGIN
        return image.crop(
            (
                int(max(0.0, x1 - dx) * image.width),
                int(max(0.0, y1 - dy) * image.height),
                int(min(1.0, x2 + dx) * image.width),
                int(min(1.0, y2 + dy) * image.height),
            )
        )


def save_crop(detection: Detection, dest: Path) -> None:
    crop(detection).save(dest, quality=90)


def save_thumbnail(detection: Detection, dest: Path) -> None:
    with Image.open(detection.frame.path) as image:
        image.thumbnail((960, 960))
        image.save(dest, quality=85)
