"""Clips from the Blink cloud."""

from datetime import datetime
from functools import partial
from pathlib import Path
from typing import Any

import aiohttp
from blinkpy import api
from blinkpy.blinkpy import Blink

from birdcam.retry import retry
from birdcam.sources.base import ClipRef, SourceError

MAX_PAGES = 50


class TemporaryError(SourceError):
    """Worth another try. blinkpy hides the exact reason."""


def parse_entry(entry: dict[str, Any]) -> ClipRef:
    try:
        return ClipRef(
            media_id=str(entry["id"]),
            recorded_at=datetime.fromisoformat(entry["created_at"]),
            camera_id=str(entry["device_id"]),
            camera_name=entry.get("device_name") or "",
            source_ref={"path": entry["media"]},
        )
    except (KeyError, TypeError, ValueError):
        raise SourceError("Blink returned a clip in an unknown format.") from None


class CloudClipSource:
    def __init__(self, blink: Blink):
        self._blink = blink

    async def list_new(self, since: datetime) -> list[ClipRef]:
        """List clips recorded since the given time, oldest first."""
        clips: dict[str, ClipRef] = {}
        key = None
        for _ in range(MAX_PAGES):
            page = await retry(partial(self._page, since, key), TemporaryError)
            for entry in page["media"]:
                if entry.get("deleted"):
                    continue
                clip = parse_entry(entry)
                if clip.recorded_at >= since:
                    clips[clip.media_id] = clip
            previous, key = key, page["pagination_key"]
            if not page["media"] or not key or key == previous:
                return sorted(clips.values(), key=lambda clip: clip.recorded_at)
        raise SourceError(f"Blink returned more than {MAX_PAGES} pages.")

    async def _page(self, since: datetime, key: Any) -> dict[str, Any]:
        page = await api.request_clips(
            self._blink, time=since.timestamp(), pagination_key=key
        )
        # An error reply is not the same as "no new clips".
        if page is None:
            raise TemporaryError("Blink did not return a clip list.")
        return page

    async def _fetch(self, path: str) -> bytes:
        try:
            response = await self._blink.do_http_get(path)
            if response is None:
                raise TemporaryError("Clip download failed: no response")
            if response.status != 200:
                temporary = response.status >= 500 or response.status == 429
                kind = TemporaryError if temporary else SourceError
                raise kind(f"Clip download failed: {response.status}")
            return await response.read()
        except (aiohttp.ClientError, TimeoutError) as error:
            raise TemporaryError(
                f"Clip download failed: {type(error).__name__}"
            ) from None

    async def download(self, ref: ClipRef, dest: Path) -> None:
        """Download a clip. The file only appears at dest when it is complete."""
        data = await retry(partial(self._fetch, ref.source_ref["path"]), TemporaryError)
        if data[4:8] != b"ftyp":
            raise SourceError("The downloaded file is not an MP4.")
        unfinished = dest.with_suffix(".part")
        unfinished.write_bytes(data)
        unfinished.replace(dest)
