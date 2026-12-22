"""Clips from the Blink cloud."""

from datetime import datetime
from pathlib import Path
from typing import Any

import aiohttp
from blinkpy import api
from blinkpy.blinkpy import Blink

from birdcam.sources.base import ClipRef, SourceError

MAX_PAGES = 50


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
            page = await api.request_clips(
                self._blink, time=since.timestamp(), pagination_key=key
            )
            # An error reply is not the same as "no new clips".
            if page is None:
                raise SourceError("Blink did not return a clip list.")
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

    async def download(self, ref: ClipRef, dest: Path) -> None:
        """Download a clip. The file only appears at dest when it is complete."""
        try:
            response = await self._blink.do_http_get(ref.source_ref["path"])
            if response is None or response.status != 200:
                status = response.status if response is not None else "no response"
                raise SourceError(f"Clip download failed: {status}")
            data = await response.read()
        except (aiohttp.ClientError, TimeoutError) as error:
            raise SourceError(f"Clip download failed: {type(error).__name__}") from None
        if data[4:8] != b"ftyp":
            raise SourceError("The downloaded file is not an MP4.")
        partial = dest.with_suffix(".part")
        partial.write_bytes(data)
        partial.replace(dest)
