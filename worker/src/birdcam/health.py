"""Daily check. Exits with an error when something needs attention, so GitHub mails.

Output only has counts, dates and account ids, because Actions logs are public.
"""

import argparse
import asyncio
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

import aiohttp

from birdcam.config import (
    ConfigError,
    Settings,
    load_config,
    load_r2_config,
    load_settings,
)
from birdcam.db import Database, DatabaseError, Row
from birdcam.storage_r2 import R2Storage, StorageError


def check_account(row: Row | None, settings: Settings, now: datetime) -> list[str]:
    if row is None:
        return ["No saved login yet. Run bootstrap_auth.py locally."]
    problems = []
    if row["auth_status"] == "needs_login":
        problems.append("Blink needs a new login. Run bootstrap_auth.py locally.")
    # Blink can return an empty list without an error, so a green ingest run
    # doesn't prove that clips still come in.
    newest = row["newest_clip_at"]
    if newest is None:
        problems.append("There are no clips yet.")
    elif now - datetime.fromisoformat(newest) > timedelta(days=settings.stale_days):
        problems.append(
            f"No new clip for more than {settings.stale_days:g} days. "
            f"The newest is from {newest[:10]}."
        )
    return problems


def check_bucket(used_bytes: int, settings: Settings) -> list[str]:
    used = used_bytes / 1e9
    if used <= settings.warn_bucket_gb:
        return []
    return [
        f"The bucket holds {used:.1f} GB. "
        f"Uploads stop at {settings.max_bucket_gb:g} GB."
    ]


async def find_problems() -> list[str]:
    config = load_config()
    settings = load_settings()
    storage = R2Storage(load_r2_config(), settings.max_bucket_gb)
    problems = []
    async with aiohttp.ClientSession() as session:
        db = Database(config, session)
        for account_id in config.select(None):
            try:
                found = check_account(
                    await db.account_status(account_id), settings, datetime.now(UTC)
                )
            except DatabaseError as error:
                found = [str(error)]
            problems += [f"{account_id}: {problem}" for problem in found]
    try:
        problems += check_bucket(await asyncio.to_thread(storage.used_bytes), settings)
    except StorageError as error:
        problems.append(str(error))
    return problems


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--summary-file", type=Path, help="append the summary here")
    args = parser.parse_args()
    try:
        problems = asyncio.run(find_problems())
    except ConfigError as error:
        sys.exit(str(error))
    lines = [f"- {problem}" for problem in problems] or ["Everything is fine."]
    text = "\n".join(["### Daily check", "", *lines]) + "\n"
    print(text)
    if args.summary_file:
        with args.summary_file.open("a") as file:
            file.write(text)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
