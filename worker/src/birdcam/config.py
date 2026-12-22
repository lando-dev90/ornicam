"""Settings from environment variables, or from .env in the repo root."""

import json
import os
import re
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

REPO_ROOT = Path(__file__).resolve().parents[3]
TESTDATA_DIR = REPO_ROOT / "worker" / "testdata"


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


def load_config() -> Config:
    load_dotenv(REPO_ROOT / ".env")
    names = ("SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "BLINK_ACCOUNTS")
    values = [os.environ.get(name, "").strip() for name in names]
    missing = [n for n, value in zip(names, values, strict=True) if not value]
    if missing:
        raise ConfigError(f"Missing settings: {', '.join(missing)}")
    url, key, accounts = values
    return Config(url.rstrip("/"), key, parse_accounts(accounts))
