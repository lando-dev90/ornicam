"""Supabase access through its REST API."""

import asyncio
from datetime import UTC, datetime
from typing import Any

import aiohttp

from birdcam.config import Config

WRITE_ATTEMPTS = 3


class DatabaseError(Exception):
    """Supabase refused a request or could not be reached."""


class Database:
    def __init__(self, config: Config, session: aiohttp.ClientSession):
        self._url = f"{config.supabase_url}/rest/v1"
        self._session = session
        self._headers = {
            "apikey": config.supabase_key,
            "Authorization": f"Bearer {config.supabase_key}",
        }

    async def _request(
        self, method: str, table: str, params: dict[str, str], body: Any = None
    ) -> list[dict[str, Any]]:
        headers = self._headers | {
            "Prefer": "return=representation,resolution=merge-duplicates"
        }
        try:
            async with self._session.request(
                method,
                f"{self._url}/{table}",
                params=params,
                json=body,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=30),
            ) as response:
                if response.status >= 400:
                    raise DatabaseError(
                        f"{method} {table} failed with HTTP {response.status}"
                    )
                return await response.json()
        except (aiohttp.ClientError, TimeoutError) as error:
            raise DatabaseError(
                f"{method} {table} failed: {type(error).__name__}"
            ) from None

    async def get_account(self, account_id: str) -> dict[str, Any] | None:
        rows = await self._request(
            "GET", "blink_accounts", {"id": f"eq.{account_id}", "select": "*"}
        )
        return rows[0] if rows else None

    async def upsert_account(self, account_id: str, **fields: Any) -> None:
        await self._request(
            "POST", "blink_accounts", {"on_conflict": "id"}, {"id": account_id} | fields
        )

    async def load_auth_state(self, account_id: str) -> dict[str, Any] | None:
        rows = await self._request(
            "GET",
            "blink_auth_state",
            {"account_id": f"eq.{account_id}", "select": "state"},
        )
        return rows[0]["state"] if rows else None

    async def save_auth_state(self, account_id: str, state: dict[str, Any]) -> None:
        """Save the tokens. Retries, because losing them means a new 2FA login."""
        row = {
            "account_id": account_id,
            "state": state,
            "updated_at": datetime.now(UTC).isoformat(),
        }
        for attempt in range(1, WRITE_ATTEMPTS + 1):
            try:
                await self._request(
                    "POST", "blink_auth_state", {"on_conflict": "account_id"}, row
                )
                return
            except DatabaseError:
                if attempt == WRITE_ATTEMPTS:
                    raise
                await asyncio.sleep(2**attempt)
