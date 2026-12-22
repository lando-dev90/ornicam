"""Download recent clips to worker/testdata/ and list them in labels.csv.

Run locally: uv run scripts/download_samples.py --account home --days 7
Fill in has_bird (yes/no) and species by hand. Existing files are skipped.
"""

import argparse
import asyncio
import csv
import sys
from datetime import UTC, datetime, timedelta

import aiohttp

from birdcam.auth_state import BlinkAuthError, login_with_saved_state
from birdcam.config import TESTDATA_DIR, Config, ConfigError, load_config
from birdcam.db import Database, DatabaseError
from birdcam.sources.base import SourceError
from birdcam.sources.blink_cloud import CloudClipSource

LABELS = TESTDATA_DIR / "labels.csv"
DELAY_SECONDS = 1


def add_label_row(filename: str) -> None:
    is_new = not LABELS.exists()
    if not is_new:
        with LABELS.open(newline="") as file:
            if any(row and row[0] == filename for row in csv.reader(file)):
                return
    with LABELS.open("a", newline="") as file:
        writer = csv.writer(file)
        if is_new:
            writer.writerow(["file", "has_bird", "species"])
        writer.writerow([filename, "", ""])


async def download_samples(config: Config, account_id: str, days: int) -> None:
    TESTDATA_DIR.mkdir(exist_ok=True)
    async with aiohttp.ClientSession() as session:
        db = Database(config, session)
        blink = await login_with_saved_state(db, account_id, session)
        source = CloudClipSource(blink)
        clips = await source.list_new(datetime.now(UTC) - timedelta(days=days))
        print(f"{len(clips)} clips found")
        downloaded = failed = 0
        for clip in clips:
            name = f"{clip.recorded_at:%Y%m%d-%H%M%S}_{clip.media_id}.mp4"
            path = TESTDATA_DIR / name
            if not path.exists():
                try:
                    await source.download(clip, path)
                except SourceError as error:
                    print(f"{name}: {error}")
                    failed += 1
                    continue
                downloaded += 1
                await asyncio.sleep(DELAY_SECONDS)
            add_label_row(name)
        print(f"{downloaded} new, {failed} failed, saved in {TESTDATA_DIR}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account", required=True)
    parser.add_argument("--days", type=int, default=7)
    args = parser.parse_args()
    try:
        config = load_config()
        config.select(args.account)
        asyncio.run(download_samples(config, args.account, args.days))
    except (BlinkAuthError, ConfigError, DatabaseError, SourceError) as error:
        sys.exit(str(error))


if __name__ == "__main__":
    main()
