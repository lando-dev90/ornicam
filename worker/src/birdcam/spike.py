"""Phase 0 check: can this machine use the saved Blink login?

Logs in, lists clips from the last 24 hours and downloads the newest one to a
temporary folder. Prints counts only, because Actions logs are public.
"""

import argparse
import asyncio
import logging
import sys
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

import aiohttp

from birdcam.auth_state import BlinkAuthError, login_with_saved_state
from birdcam.config import Config, ConfigError, load_config
from birdcam.db import Database, DatabaseError
from birdcam.sources.base import SourceError
from birdcam.sources.blink_cloud import CloudClipSource


async def check_account(
    db: Database, account_id: str, session: aiohttp.ClientSession
) -> None:
    blink = await login_with_saved_state(db, account_id, session)
    print(f"{account_id}: login ok, new token saved")

    source = CloudClipSource(blink)
    clips = await source.list_new(datetime.now(UTC) - timedelta(hours=24))
    print(f"{account_id}: {len(clips)} clips in the last 24 hours")
    if not clips:
        raise SourceError("No clips to test with. Trigger the camera and try again.")

    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "clip.mp4"
        await source.download(clips[-1], path)
        print(f"{account_id}: downloaded a clip of {path.stat().st_size // 1024} KB")


async def run(config: Config, account_id: str | None) -> bool:
    ok = True
    for name in config.select(account_id):
        # A session per account keeps cookies apart.
        async with aiohttp.ClientSession() as session:
            try:
                await check_account(Database(config, session), name, session)
            except (BlinkAuthError, DatabaseError, SourceError) as error:
                print(f"{name}: FAILED: {error}")
                ok = False
            except Exception as error:  # noqa: BLE001 - no details in public logs
                print(f"{name}: FAILED: unexpected {type(error).__name__}")
                ok = False
    return ok


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account", help="account id; default is all enabled ones")
    args = parser.parse_args()
    # blinkpy can log URLs and raw responses.
    logging.getLogger("blinkpy").setLevel(logging.CRITICAL + 1)
    try:
        ok = asyncio.run(run(load_config(), args.account or None))
    except ConfigError as error:
        sys.exit(str(error))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
