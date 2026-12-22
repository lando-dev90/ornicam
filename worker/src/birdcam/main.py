"""Fetch new clips for all accounts and keep the ones with a bird.

Output only has counts and error types, because GitHub Actions logs are public.
"""

import argparse
import asyncio
import logging
import sys
import tempfile
import time
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Protocol

import aiohttp

from birdcam import frames
from birdcam.auth_state import BlinkAuthError, login_with_saved_state
from birdcam.config import (
    Config,
    ConfigError,
    Settings,
    load_config,
    load_r2_config,
    load_settings,
)
from birdcam.db import Database, DatabaseError, Row
from birdcam.detect import (
    BirdDetector,
    Detection,
    Verdict,
    judge,
    save_crop,
    save_thumbnail,
)
from birdcam.sources.base import ClipRef, ClipSource, SourceError
from birdcam.sources.blink_cloud import CloudClipSource
from birdcam.storage_r2 import R2Storage, StorageError

DOWNLOAD_DELAY_S = 1
# This many failed downloads in a row means Blink is the problem, not the clips.
MAX_DOWNLOAD_FAILURES = 3


class Detector(Protocol):
    version: str

    def detect(self, frames: list[frames.Frame]) -> list[Detection]: ...


class Storage(Protocol):
    def upload(self, path: Path, key: str) -> None: ...


@dataclass
class Report:
    account: str
    new: int = 0
    accepted: int = 0
    rejected: int = 0
    failed: int = 0
    waiting: int = 0
    problems: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class Options:
    since: datetime | None = None
    limit: int | None = None
    dry_run: bool = False


def object_key(account_id: str, clip: ClipRef, suffix: str) -> str:
    return f"clips/{account_id}/{clip.recorded_at:%Y/%m/%d}/{clip.media_id}{suffix}"


def clip_from_row(row: Row) -> ClipRef:
    return ClipRef(
        media_id=row["blink_media_id"],
        recorded_at=datetime.fromisoformat(row["recorded_at"]).astimezone(UTC),
        camera_id="",
        camera_name="",
        source_ref=row["source_ref"],
    )


class Worker:
    """Processes the clips of one account."""

    def __init__(
        self,
        account_id: str,
        db: Database,
        source: ClipSource,
        detector: Detector,
        storage: Storage | None,
        settings: Settings,
        deadline: float,
    ):
        self.account_id = account_id
        self.db = db
        self.source = source
        self.detector = detector
        self.storage = storage
        self.settings = settings
        self.deadline = deadline
        self.report = Report(account_id)

    async def run(self, options: Options) -> None:
        if options.dry_run:
            await self._dry_run(options)
            return
        await self._queue_new(options.since)
        rows = await self.db.open_clips(self.account_id, self.settings.max_attempts)
        self.report.waiting = len(rows)
        failed_downloads: list[Row] = []
        for row in rows[: options.limit]:
            if time.monotonic() > self.deadline:
                break
            # Count the attempt first, so a clip that crashes the worker can't
            # block the queue forever.
            await self.db.update_clip(row["id"], attempts=row["attempts"] + 1)
            try:
                await self._process(row)
                failed_downloads.clear()
            except (StorageError, DatabaseError):
                # Not the clip's fault, so the attempt doesn't count.
                await self.db.update_clip(row["id"], attempts=row["attempts"])
                raise
            except Exception as error:  # noqa: BLE001 - one clip never stops the rest
                self.report.failed += 1
                await self.db.update_clip(row["id"], status="error", error=repr(error))
                if isinstance(error, SourceError):
                    failed_downloads.append(row)
                    if len(failed_downloads) == MAX_DOWNLOAD_FAILURES:
                        for failed in failed_downloads:
                            await self.db.update_clip(
                                failed["id"], attempts=failed["attempts"]
                            )
                        raise SourceError("Clip downloads keep failing.") from None
                else:
                    failed_downloads.clear()
            self.report.waiting -= 1

    async def _since(self, since: datetime | None) -> datetime:
        if since:
            return since
        account = await self.db.get_account(self.account_id)
        if account and account["last_synced_at"]:
            last = datetime.fromisoformat(account["last_synced_at"])
            return last - timedelta(hours=self.settings.lookback_hours)
        return datetime.now(UTC) - timedelta(days=self.settings.initial_lookback_days)

    async def _queue_new(self, since: datetime | None) -> None:
        clips = await self.source.list_new(await self._since(since))
        self.report.new = await self.db.add_clips(self.account_id, clips)
        if clips:
            newest = max(clip.recorded_at for clip in clips)
            account = await self.db.get_account(self.account_id)
            last = account["last_synced_at"] if account else None
            # A manual run with an old --since must not move the watermark back.
            if not last or newest > datetime.fromisoformat(last):
                await self.db.upsert_account(
                    self.account_id, last_synced_at=newest.isoformat()
                )

    async def _analyse(
        self, clip: ClipRef, folder: Path
    ) -> tuple[Path, list[Detection], Verdict]:
        video = folder / "clip.mp4"
        await self.source.download(clip, video)
        await asyncio.sleep(DOWNLOAD_DELAY_S)
        images = await asyncio.to_thread(
            frames.extract_frames,
            video,
            folder,
            self.settings.max_frames,
            self.settings.max_fps,
        )
        found = await asyncio.to_thread(self.detector.detect, images)
        return video, found, judge(found, self.settings)

    async def _process(self, row: Row) -> None:
        clip = clip_from_row(row)
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            video, found, verdict = await self._analyse(clip, folder)
            values: dict[str, Any] = {
                "status": "accepted" if verdict.has_bird else "rejected_no_bird",
                "duration_s": frames.duration(video),
                "bird_frame_count": verdict.bird_frames,
                "max_bird_conf": verdict.max_conf,
                "model_versions": {"yolo": self.detector.version},
                "processed_at": datetime.now(UTC).isoformat(),
                "error": None,
            }
            if verdict.has_bird:
                birds = [d for d in found if d.conf >= self.settings.bird_conf]
                values |= await asyncio.to_thread(
                    self._publish, clip, video, birds, folder
                )
                await self.db.replace_detections(
                    row["id"],
                    [
                        {
                            "frame_index": d.frame.index,
                            "frame_time_s": d.frame.time_s,
                            "bbox": d.bbox,
                            "bird_conf": d.conf,
                        }
                        for d in birds
                    ],
                )
            # Last, so a clip only becomes visible when everything is in place.
            await self.db.update_clip(row["id"], **values)
        if verdict.has_bird:
            self.report.accepted += 1
        else:
            self.report.rejected += 1

    def _publish(
        self, clip: ClipRef, video: Path, birds: list[Detection], folder: Path
    ) -> dict[str, str]:
        if self.storage is None:
            raise StorageError("R2 is not set up.")
        best = max(birds, key=lambda d: d.conf)
        silent = folder / "silent.mp4"
        thumb = folder / "thumb.jpg"
        crop = folder / "crop.jpg"
        frames.without_audio(video, silent)
        save_thumbnail(best, thumb)
        save_crop(best, crop)
        keys = {
            "video_key": object_key(self.account_id, clip, ".mp4"),
            "thumb_key": object_key(self.account_id, clip, ".thumb.jpg"),
            "best_crop_key": object_key(self.account_id, clip, ".crop.jpg"),
        }
        for path, key in zip((silent, thumb, crop), keys.values(), strict=True):
            self.storage.upload(path, key)
        return keys

    async def _dry_run(self, options: Options) -> None:
        """Analyse the newest clips without saving anything."""
        clips = await self.source.list_new(await self._since(options.since))
        self.report.new = len(clips)
        for clip in clips[-(options.limit or len(clips) or 1) :]:
            if time.monotonic() > self.deadline:
                break
            try:
                with tempfile.TemporaryDirectory() as name:
                    _, _, verdict = await self._analyse(clip, Path(name))
            except (SourceError, frames.VideoError):
                self.report.failed += 1
                continue
            if verdict.has_bird:
                self.report.accepted += 1
            else:
                self.report.rejected += 1


async def run_account(
    config: Config,
    account_id: str,
    detector: Detector,
    storage: Storage | None,
    settings: Settings,
    options: Options,
    deadline: float,
) -> Report:
    # A session per account keeps cookies apart.
    async with aiohttp.ClientSession() as session:
        db = Database(config, session)
        report = Report(account_id)
        try:
            blink = await login_with_saved_state(db, account_id, session)
            worker = Worker(
                account_id,
                db,
                CloudClipSource(blink),
                detector,
                storage,
                settings,
                deadline,
            )
            report = worker.report
            await worker.run(options)
        except (BlinkAuthError, DatabaseError, SourceError, StorageError) as error:
            report.problems.append(str(error))
        except Exception as error:  # noqa: BLE001 - other accounts must still run
            report.problems.append(f"Unexpected {type(error).__name__}")
        if not options.dry_run and await _account_exists(db, account_id):
            try:
                await db.upsert_account(
                    account_id,
                    last_run_at=datetime.now(UTC).isoformat(),
                    last_run_status="failed" if report.problems else "ok",
                )
            except DatabaseError as error:
                report.problems.append(str(error))
        return report


async def _account_exists(db: Database, account_id: str) -> bool:
    try:
        return await db.get_account(account_id) is not None
    except DatabaseError:
        return False


def summary(reports: list[Report], seconds: float, dry_run: bool) -> str:
    lines = [
        f"### Ingest{' (dry run)' if dry_run else ''}, {seconds:.0f} s",
        "",
        "| Account | New | Accepted | Rejected | Failed | Waiting |",
        "|---|---|---|---|---|---|",
    ]
    for r in reports:
        lines.append(
            f"| {r.account} | {r.new} | {r.accepted} | {r.rejected} "
            f"| {r.failed} | {r.waiting} |"
        )
    problems = [f"- **{r.account}:** {p}" for r in reports for p in r.problems]
    return "\n".join(lines + ([""] + problems if problems else [])) + "\n"


def parse_time(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)


async def run(args: argparse.Namespace) -> bool:
    start = time.monotonic()
    config = load_config()
    settings = load_settings()
    accounts = config.select(args.account or None)
    storage = (
        None if args.dry_run else R2Storage(load_r2_config(), settings.max_bucket_gb)
    )
    detector = BirdDetector(settings)
    options = Options(args.since, args.limit, args.dry_run)
    deadline = start + settings.time_budget_min * 60
    reports = [
        await run_account(config, name, detector, storage, settings, options, deadline)
        for name in accounts
    ]
    text = summary(reports, time.monotonic() - start, args.dry_run)
    print(text)
    if args.summary_file:
        with args.summary_file.open("a") as file:
            file.write(text)
    return not any(report.problems for report in reports)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--account", help="account id; default is all enabled ones")
    parser.add_argument("--since", type=parse_time, help="for example 2026-12-20")
    parser.add_argument("--limit", type=int, help="maximum clips per account")
    parser.add_argument("--dry-run", action="store_true", help="save nothing")
    parser.add_argument("--summary-file", type=Path, help="append the summary here")
    args = parser.parse_args()
    # blinkpy can log URLs and raw responses.
    logging.getLogger("blinkpy").setLevel(logging.CRITICAL + 1)
    try:
        ok = asyncio.run(run(args))
    except ConfigError as error:
        sys.exit(str(error))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
