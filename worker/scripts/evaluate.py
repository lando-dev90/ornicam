"""Measure bird detection against testdata/labels.csv.

Run locally: uv run scripts/evaluate.py
"""

import csv
import sys
import tempfile
from pathlib import Path

from birdcam.config import TESTDATA_DIR, load_settings
from birdcam.detect import BirdDetector, judge
from birdcam.frames import extract_frames


def main() -> None:
    labels = TESTDATA_DIR / "labels.csv"
    if not labels.exists():
        sys.exit("No labels yet. Run download_samples.py first.")
    with labels.open(newline="") as file:
        rows = [r for r in csv.DictReader(file) if r["has_bird"] in ("yes", "no")]

    settings = load_settings()
    detector = BirdDetector(settings)
    found = missed = false_alarms = correct_rejects = 0
    for row in rows:
        path = TESTDATA_DIR / row["file"]
        if not path.exists():
            print(f"skipped, file is gone: {row['file']}")
            continue
        with tempfile.TemporaryDirectory() as folder:
            images = extract_frames(
                path, Path(folder), settings.max_frames, settings.max_fps
            )
            verdict = judge(detector.detect(images), settings)
        expected = row["has_bird"] == "yes"
        if expected and verdict.has_bird:
            found += 1
        elif expected:
            missed += 1
            print(f"missed:      {row['file']} (best {verdict.max_conf:.2f})")
        elif verdict.has_bird:
            false_alarms += 1
            print(f"false alarm: {row['file']} (best {verdict.max_conf:.2f})")
        else:
            correct_rejects += 1

    print(f"\n{detector.version}, bird_conf {settings.bird_conf}")
    print(f"birds found:     {found} of {found + missed}")
    print(f"empty rejected:  {correct_rejects} of {correct_rejects + false_alarms}")
    if found:
        print(f"recall {found / (found + missed):.0%}", end=", ")
        print(f"precision {found / (found + false_alarms):.0%}")


if __name__ == "__main__":
    main()
