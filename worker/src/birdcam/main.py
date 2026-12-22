"""Fetch new clips for all accounts and keep and name the birds.

Output only has counts and error types, because GitHub Actions logs are public.
"""

import argparse
import asyncio
import logging
import sys
import tempfile
import time
from collections import Counter
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Protocol

import aiohttp
from PIL.Image import Image

from birdcam import frames
from birdcam.auth_state import BlinkAuthError, login_with_saved_state
from birdcam.classify import CropResult, SpeciesClassifier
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
    crop,
    judge,
    save_crop,
    save_thumbnail,
)
from birdcam.sources.base import ClipRef, ClipSource, SourceError
from birdcam.sources.blink_cloud import CloudClipSource
from birdcam.species import Species
from birdcam.storage_r2 import R2Storage, StorageError
from birdcam.vote import ClipSpecies, vote

DOWNLOAD_DELAY_S = 1
# This many failed downloads in a row means Blink is the problem, not the clips.
MAX_DOWNLOAD_FAILURES = 3


class Detector(Protocol):
    version: str

    def detect(self, frames: list[frames.Frame]) -> list[Detection]: ...


class Classifier(Protocol):
    versions: dict[str, str]
    species: list[Species]

    def classify(self, crops: list[Image]) -> list[CropResult]: ...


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
    species: Counter[str] = field(default_factory=Counter)  # clips per species
    outside: Counter[str] = field(default_factory=Counter)  # not on our list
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


@dataclass(frozen=True)
class Birds:
    """The birds in one clip and what they were recognised as."""

    detections: list[Detection]
    crops: list[CropResult]
    species: ClipSpecies


def name_birds(
    found: list[Detection], classifier: Classifier, settings: Settings
) -> Birds:
    birds = [d for d in found if d.conf >= settings.bird_conf]
    crops = classifier.classify([crop(d) for d in birds])
    frames = [d.frame.index for d in birds]
    return Birds(birds, crops, vote(crops, frames, classifier.species, settings))


async def save_birds(
    db: Database, clip_id: int, birds: Birds, species_ids: dict[str, int]
) -> Row:
    """Save detections and species. Returns the values for the clip itself."""
    await db.replace_detections(
        clip_id,
        [
            {
                "frame_index": d.frame.index,
                "frame_time_s": d.frame.time_s,
                "bbox": d.bbox,
                "bird_conf": d.conf,
                "species_id": species_ids[c.species] if c.species else None,
                "species_conf": c.conf if c.species else None,
            }
            for d, c in zip(birds.detections, birds.crops, strict=True)
        ],
    )
    seen = birds.species.seen
    await db.replace_clip_species(
        clip_id,
        [
            {
                "species_id": species_ids[s.scientific_name],
                "conf": s.conf,
                "crop_count": s.crop_count,
            }
            for s in seen
        ],
    )
    return {
        "species_id": species_ids[seen[0].scientific_name] if seen else None,
        "species_conf": seen[0].conf if seen else None,
        "species_top3": birds.species.top3,
        "embedding": birds.species.embedding,
    }


class Worker:
    """Processes the clips of one account."""

    def __init__(
        self,
        account_id: str,
        db: Database,
        source: ClipSource,
        detector: Detector,
        classifier: Classifier,
        storage: Storage | None,
        settings: Settings,
        deadline: float,
    ):
        self.account_id = account_id
        self.db = db
        self.source = source
        self.detector = detector
        self.classifier = classifier
        self.storage = storage
        self.settings = settings
        self.deadline = deadline
        self.report = Report(account_id)
        self.species_ids: dict[str, int] = {}

    async def run(self, options: Options) -> None:
        if options.dry_run:
            await self._dry_run(options)
            return
        self.species_ids = await self.db.sync_species(self.classifier.species)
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
    ) -> tuple[Path, Verdict, Birds | None]:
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
        verdict = judge(found, self.settings)
        if not verdict.has_bird:
            return video, verdict, None
        birds = await asyncio.to_thread(
            name_birds, found, self.classifier, self.settings
        )
        return video, verdict, birds

    def _count(self, birds: Birds | None) -> None:
        if birds is None:
            self.report.rejected += 1
            return
        self.report.accepted += 1
        seen = [s.scientific_name for s in birds.species.seen]
        self.report.species.update(seen or ["unknown"])
        self.report.outside.update(birds.species.outside)

    async def _process(self, row: Row) -> None:
        clip = clip_from_row(row)
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            video, verdict, birds = await self._analyse(clip, folder)
            values: dict[str, Any] = {
                "status": "accepted" if birds else "rejected_no_bird",
                "duration_s": frames.duration(video),
                "bird_frame_count": verdict.bird_frames,
                "max_bird_conf": verdict.max_conf,
                "model_versions": {"yolo": self.detector.version},
                "processed_at": datetime.now(UTC).isoformat(),
                "error": None,
            }
            if birds:
                values["model_versions"] |= self.classifier.versions
                values |= await asyncio.to_thread(
                    self._publish, clip, video, birds.detections, folder
                )
                values |= await save_birds(self.db, row["id"], birds, self.species_ids)
            # Last, so a clip only becomes visible when everything is in place.
            await self.db.update_clip(row["id"], **values)
        self._count(birds)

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
                    _, _, birds = await self._analyse(clip, Path(name))
            except (SourceError, frames.VideoError):
                self.report.failed += 1
                continue
            self._count(birds)


async def run_account(
    config: Config,
    account_id: str,
    detector: Detector,
    classifier: Classifier,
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
                classifier,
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
    for r in reports:
        for title, names in (("Species", r.species), ("Not on our list", r.outside)):
            if names:
                text = ", ".join(f"{name} {n}" for name, n in names.most_common())
                lines += ["", f"{title} ({r.account}): {text}"]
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
    classifier = SpeciesClassifier(settings)
    options = Options(args.since, args.limit, args.dry_run)
    deadline = start + settings.time_budget_min * 60
    reports = [
        await run_account(
            config, name, detector, classifier, storage, settings, options, deadline
        )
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
