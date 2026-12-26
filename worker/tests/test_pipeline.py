import asyncio
import json
import subprocess
import time
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

from birdcam import main
from birdcam.classify import CropResult
from birdcam.config import Settings
from birdcam.db import DatabaseError
from birdcam.detect import BirdDetector, Detection, judge, save_crop
from birdcam.frames import Frame, VideoError, duration, extract_frames, without_audio
from birdcam.main import Options, Worker
from birdcam.sources.base import ClipRef, SourceError
from birdcam.species import Species
from birdcam.storage_r2 import StorageError

SETTINGS = Settings()


@pytest.fixture(scope="session")
def video(tmp_path_factory):
    path = tmp_path_factory.mktemp("video") / "in.mp4"
    subprocess.run(
        "ffmpeg -v error -f lavfi -i testsrc=size=320x180:rate=10:duration=8 "
        "-f lavfi -i sine=duration=8 -c:v libx264 -c:a aac".split()
        + [str(path)],
        check=True,
    )
    return path


def test_frames_cover_the_whole_video(video, tmp_path):
    images = extract_frames(video, tmp_path, max_frames=10, max_fps=4)
    assert len(images) == 10
    assert images[-1].time_s > 6
    assert abs(duration(video) - 8) < 0.2


def test_audio_is_removed(video, tmp_path):
    dest = tmp_path / "out.mp4"
    without_audio(video, dest)
    probe = subprocess.run(
        ["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(dest)],
        capture_output=True,
        check=True,
    )
    streams = json.loads(probe.stdout)["streams"]
    assert [s["codec_type"] for s in streams] == ["video"]


def test_broken_video(tmp_path):
    path = tmp_path / "bad.mp4"
    path.write_bytes(b"not a video")
    with pytest.raises(VideoError):
        extract_frames(path, tmp_path, 10, 4)


def found(index, conf, path=Path("x.jpg")):
    return Detection(Frame(index, index / 2, path), (0.4, 0.4, 0.6, 0.6), conf)


def test_judge_needs_two_different_frames():
    assert not judge([], SETTINGS).has_bird
    assert not judge([found(1, 0.9), found(1, 0.8)], SETTINGS).has_bird
    assert not judge([found(1, 0.9), found(2, 0.2)], SETTINGS).has_bird
    assert judge([found(1, 0.9), found(2, 0.4)], SETTINGS).has_bird


def test_second_look_in_grey_when_no_sure_bird(tmp_path):
    path = tmp_path / "frame.jpg"
    Image.new("RGB", (10, 10), "purple").save(path)
    detector = object.__new__(BirdDetector)
    detector._bird_conf = 0.35

    def detect(plain, grey):
        looks = []

        def look(frame, image):
            looks.append(image)
            return [found(0, plain if isinstance(image, str) else grey)]

        detector._look = look
        [bird] = detector.detect([Frame(0, 0.0, path)])
        return bird.conf, len(looks)

    assert detect(plain=0.4, grey=0.9) == (0.4, 1)
    assert detect(plain=0.2, grey=0.9) == (0.9, 2)
    assert detect(plain=0.2, grey=0.1) == (0.2, 2)


def test_crop_has_margin(tmp_path):
    source, dest = tmp_path / "in.jpg", tmp_path / "out.jpg"
    Image.new("RGB", (1000, 500)).save(source)
    save_crop(found(0, 0.9, source), dest)
    with Image.open(dest) as image:
        assert image.size == (260, 130)


class FakeDb:
    """Behaves like the database for one account."""

    def __init__(self):
        self.account = {"last_synced_at": None}
        self.clips = {}
        self.detections = {}
        self.clip_species = {}

    async def get_account(self, _):
        return self.account

    async def upsert_account(self, _, **values):
        self.account |= values

    async def add_clips(self, _, clips):
        new = [c for c in clips if c.media_id not in self.clips]
        for clip in new:
            self.clips[clip.media_id] = {
                "id": clip.media_id,
                "blink_media_id": clip.media_id,
                "source_ref": clip.source_ref,
                "recorded_at": clip.recorded_at.isoformat(),
                "attempts": 0,
                "status": "pending",
            }
        return len(new)

    async def open_clips(self, _, max_attempts):
        return [
            dict(c)
            for c in self.clips.values()
            if c["status"] in ("pending", "error") and c["attempts"] < max_attempts
        ]

    async def update_clip(self, clip_id, **values):
        self.clips[clip_id] |= values

    async def replace_detections(self, clip_id, rows):
        self.detections[clip_id] = rows

    async def sync_species(self, species):
        return {s.scientific_name: i for i, s in enumerate(species, 1)}

    async def replace_clip_species(self, clip_id, rows):
        self.clip_species[clip_id] = rows


class FakeSource:
    def __init__(self, video, names, broken=()):
        self.video, self.names, self.broken = video, names, broken

    async def list_new(self, since):
        return [
            ClipRef(n, datetime(2026, 12, 22, 8, i, tzinfo=UTC), "5", "Feeder", {})
            for i, n in enumerate(self.names)
        ]

    async def download(self, ref, dest):
        if ref.media_id in self.broken:
            raise SourceError("nope")
        # The name decides what the fake detector sees.
        dest.write_bytes(self.video.read_bytes())
        dest.with_name("name").write_text(ref.media_id)


class FakeDetector:
    version = "fake"

    def detect(self, images):
        name = images[0].path.with_name("name").read_text()
        if name.startswith("crash"):
            raise ValueError("bad clip")
        if name.startswith("bird"):
            return [Detection(f, (0.2, 0.2, 0.5, 0.5), 0.8) for f in images[:3]]
        return []


class FakeClassifier:
    versions = {"species": "fake"}
    species = [Species("Parus major", "koolmees"), Species("Pica pica", "ekster")]

    def classify(self, crops):
        return [
            CropResult("Pica pica", 0.9, np.array([0.1, 0.9]), np.array([0.0, 1.0]))
            for _ in crops
        ]


class FakeStorage:
    def __init__(self, broken=False):
        self.keys, self.broken = [], broken

    def upload(self, path, key):
        assert path.stat().st_size > 0
        if self.broken:
            raise StorageError("R2 is down")
        self.keys.append(key)


@pytest.fixture(autouse=True)
def no_delay(monkeypatch):
    monkeypatch.setattr(main, "DOWNLOAD_DELAY_S", 0)


def work(db, source, storage=None, deadline=60.0, **options):
    worker = Worker(
        "home",
        db,
        source,
        FakeDetector(),
        FakeClassifier(),
        storage or FakeStorage(),
        SETTINGS,
        time.monotonic() + deadline,
    )
    asyncio.run(worker.run(Options(**options)))
    return worker.report


def test_normal_run_and_second_run(video):
    db, storage = FakeDb(), FakeStorage()
    source = FakeSource(video, ["bird1", "empty1", "crash1"])
    report = work(db, source, storage)
    assert (report.new, report.accepted, report.rejected, report.failed) == (3, 1, 1, 1)
    assert storage.keys == [
        "clips/home/2026/12/22/bird1.mp4",
        "clips/home/2026/12/22/bird1.thumb.jpg",
        "clips/home/2026/12/22/bird1.crop.jpg",
    ]
    assert [d["species_id"] for d in db.detections["bird1"]] == [2, 2, 2]
    assert db.clip_species["bird1"] == [{"species_id": 2, "conf": 0.9, "crop_count": 3}]
    assert db.clips["bird1"]["species_id"] == 2
    assert db.clips["bird1"]["model_versions"] == {"yolo": "fake", "species": "fake"}
    assert report.species == {"Pica pica": 1}
    assert "video_key" not in db.clips["empty1"]
    assert db.account["last_synced_at"] == "2026-12-22T08:02:00+00:00"

    second = work(db, source, storage)
    assert (second.new, second.accepted, second.rejected) == (0, 0, 0)
    assert len(storage.keys) == 3

    # The broken clip is given up after three attempts.
    work(db, source, storage)
    assert db.clips["crash1"]["attempts"] == 3
    assert work(db, source, storage).failed == 0


def test_interrupted_run_continues(video):
    db = FakeDb()
    source = FakeSource(video, ["bird1", "bird2"])
    first = work(db, source, deadline=-1)
    assert (first.new, first.accepted, first.waiting) == (2, 0, 2)
    assert work(db, source).accepted == 2


def test_storage_outage_does_not_use_up_attempts(video):
    db = FakeDb()
    with pytest.raises(StorageError):
        work(db, FakeSource(video, ["bird1"]), FakeStorage(broken=True))
    assert db.clips["bird1"]["attempts"] == 0
    assert db.clips["bird1"]["status"] == "pending"


def test_blink_outage_does_not_use_up_attempts(video):
    db = FakeDb()
    names = ["a", "b", "c", "d"]
    with pytest.raises(SourceError):
        work(db, FakeSource(video, names, broken=names))
    assert [c["attempts"] for c in db.clips.values()] == [0, 0, 0, 0]


def test_dry_run_saves_nothing(video):
    db, storage = FakeDb(), FakeStorage()
    report = work(db, FakeSource(video, ["empty1", "bird1"]), storage, dry_run=True)
    assert (report.accepted, report.rejected) == (1, 1)
    assert not db.clips and not storage.keys


def test_old_since_keeps_watermark(video):
    db = FakeDb()
    db.account["last_synced_at"] = "2026-12-25T00:00:00+00:00"
    work(db, FakeSource(video, ["empty1"]), since=datetime(2026, 12, 1, tzinfo=UTC))
    assert db.account["last_synced_at"] == "2026-12-25T00:00:00+00:00"


def test_database_error_is_not_a_clip_error(video):
    db = FakeDb()

    async def fail(*_):
        raise DatabaseError("down")

    db.replace_detections = fail
    with pytest.raises(DatabaseError):
        work(db, FakeSource(video, ["bird1"]))
    assert db.clips["bird1"]["attempts"] == 0
