"""Settings from environment variables, or from .env in the repo root."""

import json
import os
import re
from dataclasses import dataclass, fields
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[3]
TESTDATA_DIR = REPO_ROOT / "worker" / "testdata"
MODELS_DIR = REPO_ROOT / "worker" / "models"
SPECIES_FILE = REPO_ROOT / "worker" / "data" / "species_be.yaml"


class ConfigError(Exception):
    """A setting is missing or invalid."""


@dataclass(frozen=True)
class Config:
    supabase_url: str
    supabase_key: str
    accounts: dict[str, bool]  # account id -> enabled

    def select(self, account_id: str | None) -> list[str]:
        """Return the requested account, or all enabled ones."""
        if account_id:
            if account_id not in self.accounts:
                raise ConfigError("That account is not in BLINK_ACCOUNTS.")
            return [account_id]
        return [name for name, enabled in self.accounts.items() if enabled]


def parse_accounts(raw: str) -> dict[str, bool]:
    # Errors never include the raw value: Actions logs are public.
    try:
        entries = json.loads(raw)
        accounts = {entry["id"]: entry.get("enabled", True) for entry in entries}
    except (ValueError, TypeError, KeyError, AttributeError):
        raise ConfigError(
            'BLINK_ACCOUNTS must look like [{"id": "home", "enabled": true}]'
        ) from None
    if not accounts or len(accounts) != len(entries):
        raise ConfigError("BLINK_ACCOUNTS needs at least one account and unique ids.")
    for name, enabled in accounts.items():
        if not isinstance(name, str) or not re.fullmatch(r"[a-z0-9-]+", name):
            raise ConfigError("Account ids may only contain a-z, 0-9 and dashes.")
        if not isinstance(enabled, bool):
            raise ConfigError("'enabled' must be true or false.")
    return accounts


def _required(*names: str) -> list[str]:
    load_dotenv(REPO_ROOT / ".env")
    values = [os.environ.get(name, "").strip() for name in names]
    missing = [n for n, value in zip(names, values, strict=True) if not value]
    if missing:
        raise ConfigError(f"Missing settings: {', '.join(missing)}")
    return values


def load_config() -> Config:
    url, key, accounts = _required(
        "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "BLINK_ACCOUNTS"
    )
    return Config(url.rstrip("/"), key, parse_accounts(accounts))


@dataclass(frozen=True)
class R2Config:
    account_id: str
    access_key_id: str
    secret_access_key: str
    bucket: str


def load_r2_config() -> R2Config:
    return R2Config(
        *_required(
            "R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"
        )
    )


@dataclass(frozen=True)
class Settings:
    """Tunables. Each one can be set as an environment variable in capitals."""

    max_frames: int = 20
    max_fps: float = 4.0
    yolo_size: int = 640
    bird_conf: float = 0.35
    min_bird_frames: int = 2
    species_min_conf: float = 0.40
    softmax_temp: float = 0.01
    outside_margin: float = 0.05  # cosine lead that makes a bird "not on our list"
    lookback_hours: float = 24
    initial_lookback_days: float = 7
    time_budget_min: float = 12
    max_attempts: int = 3
    max_bucket_gb: float = 8  # R2 is free up to 10 GB
    warn_bucket_gb: float = 7
    stale_days: float = 3


def load_settings() -> Settings:
    load_dotenv(REPO_ROOT / ".env")
    defaults = Settings()
    values = {}
    for field in fields(Settings):
        raw = os.environ.get(field.name.upper(), "").strip()
        if raw:
            try:
                values[field.name] = type(getattr(defaults, field.name))(raw)
            except ValueError:
                raise ConfigError(f"{field.name.upper()} must be a number.") from None
    return Settings(**values)
