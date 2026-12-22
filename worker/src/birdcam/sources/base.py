"""Interface for places that clips come from."""

from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Any, Protocol


@dataclass(frozen=True)
class ClipRef:
    media_id: str
    recorded_at: datetime
    camera_id: str
    camera_name: str
    source_ref: dict[str, Any]  # what the source needs to download the clip


class SourceError(Exception):
    """A source could not list or download clips."""


class ClipSource(Protocol):
    async def list_new(self, since: datetime) -> list[ClipRef]: ...

    async def download(self, ref: ClipRef, dest: Path) -> None: ...
