from datetime import UTC, datetime

from birdcam.config import Settings
from birdcam.health import check_account, check_bucket

SETTINGS = Settings()
NOW = datetime(2026, 12, 22, 12, tzinfo=UTC)


def account(newest="2026-12-20T12:00:00+00:00", status="ok"):
    return {"auth_status": status, "newest_clip_at": newest}


def test_healthy():
    assert check_account(account(), SETTINGS, NOW) == []
    assert check_bucket(int(6.9e9), SETTINGS) == []


def test_new_login_needed():
    [problem] = check_account(account(status="needs_login"), SETTINGS, NOW)
    assert "new login" in problem
    assert check_account(None, SETTINGS, NOW)


def test_no_recent_clips():
    [problem] = check_account(account("2026-12-19T11:00:00+00:00"), SETTINGS, NOW)
    assert "2026-12-19" in problem
    assert check_account(account(None), SETTINGS, NOW)


def test_bucket_almost_full():
    [problem] = check_bucket(int(7.1e9), SETTINGS)
    assert "7.1 GB" in problem
