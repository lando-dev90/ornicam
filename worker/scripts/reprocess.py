"""Name the birds in stored clips again, after a change of model or species list.

Run locally: uv run scripts/reprocess.py
Reads videos from R2, so Blink is not needed. Clips that are up to date are skipped,
and so are clips that a person named in the web app.
"""

import argparse
import asyncio
import sys
import tempfile
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

import aiohttp

from birdcam.classify import SpeciesClassifier
from birdcam.config import (
    ConfigError,
    Settings,
    load_config,
    load_r2_config,
    load_settings,
)
from birdcam.db import Database, DatabaseError, Row
from birdcam.detect import BirdDetector, judge
from birdcam.frames import VideoError, extract_frames
from birdcam.main import Birds, name_birds, save_birds
from birdcam.storage_r2 import R2Storage, StorageError


def analyse(
    row: Row,
    storage: R2Storage,
    detector: BirdDetector,
    classifier: SpeciesClassifier,
    settings: Settings,
) -> Birds | None:
    with tempfile.TemporaryDirectory() as name:
        video = Path(name) / "clip.mp4"
        storage.download(row["video_key"], video)
        images = extract_frames(
            video, Path(name), settings.max_frames, settings.max_fps
        )
        found = detector.detect(images)
        if not judge(found, settings).has_bird:
            return None
        return name_birds(found, classifier, settings)


async def reprocess(args: argparse.Namespace) -> bool:
    config = load_config()
    accounts = config.select(args.account)
    settings = load_settings()
    storage = R2Storage(load_r2_config(), settings.max_bucket_gb)
    detector = BirdDetector(settings)
    classifier = SpeciesClassifier(settings)
    versions = {"yolo": detector.version} | classifier.versions
    totals: Counter[str] = Counter()
    async with aiohttp.ClientSession() as session:
        db = Database(config, session)
        ids = await db.sync_species(classifier.species)
        for account_id in accounts:
            rows = await db.accepted_clips(account_id)
            if args.since:
                rows = [
                    r
                    for r in rows
                    if datetime.fromisoformat(r["recorded_at"]) >= args.since
                ]
            if args.clip:
                rows = [r for r in rows if r["id"] == args.clip]
            if not args.all:
                rows = [r for r in rows if r["model_versions"] != versions]
            for row in rows[: args.limit]:
                try:
                    birds = await asyncio.to_thread(
                        analyse, row, storage, detector, classifier, settings
                    )
                except VideoError as error:
                    print(f"clip {row['id']}: {error}")
                    totals["failed"] += 1
                    continue
                if birds is None:
                    # Never hide a published clip from here; that needs a person.
                    print(f"clip {row['id']}: no bird found any more, left as it is")
                    totals["left as is"] += 1
                    continue
                values = await save_birds(db, row["id"], birds, ids)
                await db.update_clip(row["id"], **values, model_versions=versions)
                seen = ", ".join(
                    f"{s.scientific_name} {s.conf:.2f} ({s.crop_count} crops)"
                    for s in birds.species.seen
                )
                print(f"clip {row['id']}: {seen or 'unknown'}")
                if birds.species.outside:
                    print(f"  not on our list: {', '.join(birds.species.outside)}")
                totals["updated"] += 1
    print(", ".join(f"{n} {what}" for what, n in totals.items()) or "Nothing to do")
    return not totals["failed"]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account", help="account id; default is all enabled ones")
    parser.add_argument("--clip", type=int, help="only this clip id")
    parser.add_argument("--limit", type=int, help="maximum clips per account")
    parser.add_argument(
        "--since",
        type=lambda s: datetime.fromisoformat(s).replace(tzinfo=UTC),
        help="only clips recorded from this UTC time, like 2026-12-22T08:00",
    )
    parser.add_argument(
        "--all", action="store_true", help="also clips that are up to date"
    )
    try:
        ok = asyncio.run(reprocess(parser.parse_args()))
    except (ConfigError, DatabaseError, StorageError) as error:
        sys.exit(str(error))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
