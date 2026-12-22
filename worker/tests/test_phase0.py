import asyncio
from datetime import UTC, datetime

import aiohttp
import pytest
from blinkpy import api

from birdcam import auth_state, retry
from birdcam.auth_state import BlinkAuthError, login_with_saved_state
from birdcam.config import ConfigError, parse_accounts
from birdcam.sources.base import ClipRef, SourceError
from birdcam.sources.blink_cloud import CloudClipSource

STATE = {
    "token": "old",
    "refresh_token": "old-refresh",
    "host": "h",
    "region_id": "e001",
    "account_id": 1,
    "hardware_id": "3F2504E0-4F89-11D3-9A0C-0305E82C3301",
    "password": "should-never-be-saved",
}


@pytest.fixture(autouse=True)
def no_delay(monkeypatch):
    monkeypatch.setattr(retry, "DELAY_S", 0)


class FakeDb:
    def __init__(self, failures=0, status="ok"):
        self.account = {"auth_failures": failures, "auth_status": status}
        self.saved = None

    async def get_account(self, _):
        return self.account

    async def load_auth_state(self, _):
        return dict(STATE)

    async def save_auth_state(self, _, state):
        self.saved = state

    async def upsert_account(self, _, **fields):
        self.account |= fields


def login(db, monkeypatch, reply):
    calls = []

    async def refresh(*args):
        calls.append(args)
        return reply

    monkeypatch.setattr(auth_state.api, "oauth_refresh_token", refresh)

    async def run():
        # Blink only needs a truthy session here; nothing is sent.
        return await login_with_saved_state(db, "home", object())

    return calls, run


def test_login_saves_new_token_without_password(monkeypatch):
    db = FakeDb(failures=2)
    reply = {"access_token": "new", "refresh_token": "new-refresh", "expires_in": 60}
    _, run = login(db, monkeypatch, reply)
    blink = asyncio.run(run())
    assert db.saved["refresh_token"] == "new-refresh"
    assert "password" not in db.saved
    assert db.account["auth_failures"] == 0
    assert "e001" in blink.urls.base_url


def test_third_failure_blocks_account(monkeypatch):
    db = FakeDb()
    calls, run = login(db, monkeypatch, None)
    for _ in range(4):
        with pytest.raises(BlinkAuthError):
            asyncio.run(run())
    assert db.account["auth_status"] == "needs_login"
    assert len(calls) == 3
    assert db.saved is None


def test_network_problem_is_retried_and_does_not_count(monkeypatch):
    db = FakeDb(failures=2)
    replies = [aiohttp.ClientConnectionError(), TimeoutError(), TimeoutError()]

    async def refresh(*_):
        reply = replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply

    monkeypatch.setattr(auth_state.api, "oauth_refresh_token", refresh)
    with pytest.raises(BlinkAuthError, match="reach"):
        asyncio.run(login_with_saved_state(db, "home", object()))
    assert db.account == {"auth_failures": 2, "auth_status": "ok"}

    good = {"access_token": "new", "refresh_token": "r", "expires_in": 60}
    replies[:] = [TimeoutError(), good]
    asyncio.run(login_with_saved_state(db, "home", object()))
    assert db.saved["refresh_token"] == "r"


@pytest.mark.parametrize(
    "raw", ["", "{}", "[]", '[{"id": "A b"}]', '[{"id": "a"}, {"id": "a"}]', "[1]"]
)
def test_bad_accounts(raw):
    with pytest.raises(ConfigError):
        parse_accounts(raw)


def test_accounts():
    raw = '[{"id": "home"}, {"id": "second", "enabled": false}]'
    assert parse_accounts(raw) == {"home": True, "second": False}


def entry(media_id, created_at, **extra):
    return {
        "id": media_id,
        "created_at": created_at,
        "media": f"/{media_id}.mp4",
        "device_id": 5,
        "device_name": "Feeder",
    } | extra


def test_list_new_pages_filters_and_sorts(monkeypatch):
    pages = {
        None: {
            "media": [
                entry(3, "2026-12-22T10:00:00+00:00"),
                entry(2, "2026-12-22T09:00:00+00:00", deleted=True),
            ],
            "pagination_key": 7,
        },
        7: {
            "media": [
                entry(1, "2026-12-22T08:00:00Z"),
                entry(0, "2026-12-01T08:00:00Z"),
            ],
            "pagination_key": None,
        },
    }

    async def request_clips(_, time, pagination_key):
        return pages[pagination_key]

    monkeypatch.setattr(api, "request_clips", request_clips)
    since = datetime(2026, 12, 20, tzinfo=UTC)
    clips = asyncio.run(CloudClipSource(None).list_new(since))
    assert [clip.media_id for clip in clips] == ["1", "3"]


def test_error_reply_is_not_an_empty_list(monkeypatch):
    async def request_clips(*_, **__):
        return None

    monkeypatch.setattr(api, "request_clips", request_clips)
    with pytest.raises(SourceError):
        asyncio.run(CloudClipSource(None).list_new(datetime.now(UTC)))


class FakeBlink:
    def __init__(self, status, data):
        self.status, self.data = status, data

    async def do_http_get(self, _):
        return self

    async def read(self):
        return self.data


@pytest.mark.parametrize(
    ("status", "data", "ok"),
    [
        (200, b"\0\0\0\x18ftypmp42", True),
        (200, b"<html></html>", False),
        (404, b"\0\0\0\x18ftypmp42", False),
    ],
)
def test_download(tmp_path, status, data, ok):
    ref = ClipRef("1", datetime.now(UTC), "5", "Feeder", {"path": "/1.mp4"})
    dest = tmp_path / "1.mp4"
    run = CloudClipSource(FakeBlink(status, data)).download(ref, dest)
    if ok:
        asyncio.run(run)
        assert dest.read_bytes() == data
    else:
        with pytest.raises(SourceError):
            asyncio.run(run)
        assert list(tmp_path.iterdir()) == []


def test_listing_and_download_recover(monkeypatch, tmp_path):
    pages = [None, {"media": [], "pagination_key": None}]

    async def request_clips(*_, **__):
        return pages.pop(0)

    monkeypatch.setattr(api, "request_clips", request_clips)
    assert asyncio.run(CloudClipSource(None).list_new(datetime.now(UTC))) == []

    good = FakeBlink(200, b"\0\0\0\x18ftypmp42")
    replies = [None, FakeBlink(503, b""), good]

    class Flaky:
        async def do_http_get(self, _):
            return replies.pop(0)

    ref = ClipRef("1", datetime.now(UTC), "5", "Feeder", {"path": "/1.mp4"})
    asyncio.run(CloudClipSource(Flaky()).download(ref, tmp_path / "1.mp4"))
    assert not replies


def test_missing_clip_is_not_retried(tmp_path):
    calls = []

    class Gone:
        async def do_http_get(self, _):
            calls.append(1)
            return FakeBlink(404, b"")

    ref = ClipRef("1", datetime.now(UTC), "5", "Feeder", {"path": "/1.mp4"})
    with pytest.raises(SourceError):
        asyncio.run(CloudClipSource(Gone()).download(ref, tmp_path / "1.mp4"))
    assert len(calls) == 1
