"""Measure bird detection and species against testdata/labels.csv.

Run locally: uv run scripts/evaluate.py
The species column has Dutch names from data/species_be.yaml. Rows without one only
count for detection.
"""

import csv
import sys
import tempfile
from pathlib import Path

from birdcam.classify import SpeciesClassifier
from birdcam.config import TESTDATA_DIR, load_settings
from birdcam.detect import BirdDetector, judge
from birdcam.frames import extract_frames
from birdcam.main import name_birds


def main() -> None:
    labels = TESTDATA_DIR / "labels.csv"
    if not labels.exists():
        sys.exit("No labels yet. Run download_samples.py first.")
    with labels.open(newline="") as file:
        rows = [r for r in csv.DictReader(file) if r["has_bird"] in ("yes", "no")]

    settings = load_settings()
    detector = BirdDetector(settings)
    classifier = SpeciesClassifier(settings)
    dutch = {s.scientific_name: s.name_nl for s in classifier.species}
    named = right = unknown = 0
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
            detections = detector.detect(images)
            verdict = judge(detections, settings)
            seen = (
                name_birds(detections, classifier, settings).species.seen
                if verdict.has_bird
                else []
            )
        names = [dutch[s.scientific_name] for s in seen]
        label = (row["species"] or "").strip()
        if verdict.has_bird:
            print(f"{row['file']}: {', '.join(names) or 'unknown'}")
        if verdict.has_bird and label:
            named += 1
            if not names:
                unknown += 1
            elif names[0].lower() == label.lower():
                right += 1
            else:
                print(f"wrong species: {row['file']} is {label}, not {names[0]}")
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
    if named:
        print(f"main species:    {right} of {named} right, {unknown} unknown")
    else:
        print("main species:    no labels yet")


if __name__ == "__main__":
    main()
