"""Supabase access through its REST API."""

import asyncio
from dataclasses import asdict
from datetime import UTC, datetime
from typing import Any

import aiohttp

from birdcam.config import Config
from birdcam.sources.base import ClipRef
from birdcam.species import Species

ATTEMPTS = 3
Row = dict[str, Any]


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
        self,
        method: str,
        table: str,
        params: dict[str, str],
        body: Any = None,
        on_duplicate: str = "merge",
    ) -> list[Row]:
        """Send a request. Every request here is safe to repeat, so it retries."""
        prefer = f"return=representation,resolution={on_duplicate}-duplicates"
        problem = ""
        for attempt in range(ATTEMPTS):
            if attempt:
                await asyncio.sleep(2**attempt)
            try:
                async with self._session.request(
                    method,
                    f"{self._url}/{table}",
                    params=params,
                    json=body,
                    headers=self._headers | {"Prefer": prefer},
                    timeout=aiohttp.ClientTimeout(total=30),
                ) as response:
                    if response.status < 400:
                        return await response.json()
                    problem = f"HTTP {response.status}"
                    if response.status < 500 and response.status != 429:
                        break
            except (aiohttp.ClientError, TimeoutError) as error:
                problem = type(error).__name__
        raise DatabaseError(f"{method} {table} failed: {problem}")

    # Accounts and login state

    async def get_account(self, account_id: str) -> Row | None:
        rows = await self._request(
            "GET", "blink_accounts", {"id": f"eq.{account_id}", "select": "*"}
        )
        return rows[0] if rows else None

    async def account_status(self, account_id: str) -> Row | None:
        """Login status and the time of the newest clip."""
        rows = await self._request(
            "GET", "account_status", {"id": f"eq.{account_id}", "select": "*"}
        )
        return rows[0] if rows else None

    async def upsert_account(self, account_id: str, **values: Any) -> None:
        await self._request(
            "POST", "blink_accounts", {"on_conflict": "id"}, {"id": account_id} | values
        )

    async def load_auth_state(self, account_id: str) -> Row | None:
        rows = await self._request(
            "GET",
            "blink_auth_state",
            {"account_id": f"eq.{account_id}", "select": "state"},
        )
        return rows[0]["state"] if rows else None

    async def save_auth_state(self, account_id: str, state: Row) -> None:
        row = {
            "account_id": account_id,
            "state": state,
            "updated_at": datetime.now(UTC).isoformat(),
        }
        await self._request(
            "POST", "blink_auth_state", {"on_conflict": "account_id"}, row
        )

    # Clips

    async def add_clips(self, account_id: str, clips: list[ClipRef]) -> int:
        """Queue clips as pending. Known clips are left alone. Returns the new ones."""
        if not clips:
            return 0
        cameras = {clip.camera_id: clip.camera_name for clip in clips}
        rows = await self._request(
            "POST",
            "cameras",
            {"on_conflict": "account_id,blink_camera_id"},
            [
                {"account_id": account_id, "blink_camera_id": key, "name": name}
                for key, name in cameras.items()
            ],
        )
        camera_ids = {row["blink_camera_id"]: row["id"] for row in rows}
        added = await self._request(
            "POST",
            "clips",
            {"on_conflict": "account_id,blink_media_id", "select": "id"},
            [
                {
                    "account_id": account_id,
                    "camera_id": camera_ids[clip.camera_id],
                    "blink_media_id": clip.media_id,
                    "source_ref": clip.source_ref,
                    "recorded_at": clip.recorded_at.isoformat(),
                }
                for clip in clips
            ],
            on_duplicate="ignore",
        )
        return len(added)

    async def open_clips(self, account_id: str, max_attempts: int) -> list[Row]:
        """Return clips that still need processing, oldest first."""
        return await self._request(
            "GET",
            "clips",
            {
                "account_id": f"eq.{account_id}",
                "status": "in.(pending,error)",
                "attempts": f"lt.{max_attempts}",
                "order": "recorded_at.asc",
                "select": "id,blink_media_id,source_ref,recorded_at,attempts",
            },
        )

    async def update_clip(self, clip_id: int, **values: Any) -> None:
        await self._request("PATCH", "clips", {"id": f"eq.{clip_id}"}, values)

    async def replace_detections(self, clip_id: int, rows: list[Row]) -> None:
        await self._request("DELETE", "detections", {"clip_id": f"eq.{clip_id}"})
        if rows:
            await self._request(
                "POST", "detections", {}, [{"clip_id": clip_id} | row for row in rows]
            )

    async def accepted_clips(self, account_id: str) -> list[Row]:
        """Clips to name again. Leaves out those where a person chose the species."""
        # Supabase returns at most 1000 rows per request.
        rows: list[Row] = []
        while True:
            page = await self._request(
                "GET",
                "clips",
                {
                    "account_id": f"eq.{account_id}",
                    "status": "eq.accepted",
                    "corrected_at": "is.null",
                    "id": f"gt.{rows[-1]['id'] if rows else 0}",
                    "order": "id.asc",
                    "limit": "1000",
                    "select": "id,recorded_at,video_key,model_versions",
                },
            )
            if not page:
                return rows
            rows += page

    # Species

    async def sync_species(self, species: list[Species]) -> dict[str, int]:
        """Add or update the species list. Returns the id per scientific name."""
        rows = await self._request(
            "POST",
            "species",
            {"on_conflict": "scientific_name"},
            [asdict(s) for s in species],
        )
        return {row["scientific_name"]: row["id"] for row in rows}

    async def replace_clip_species(self, clip_id: int, rows: list[Row]) -> None:
        await self._request("DELETE", "clip_species", {"clip_id": f"eq.{clip_id}"})
        if rows:
            await self._request(
                "POST", "clip_species", {}, [{"clip_id": clip_id} | row for row in rows]
            )
