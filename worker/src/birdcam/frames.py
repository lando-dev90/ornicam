"""Video handling with ffmpeg."""

import subprocess
from dataclasses import dataclass
from pathlib import Path


class VideoError(Exception):
    """A video could not be read."""


@dataclass(frozen=True)
class Frame:
    index: int
    time_s: float
    path: Path


def _run(*command: str) -> str:
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=120, check=True
        )
    except FileNotFoundError:
        raise RuntimeError(f"{command[0]} is not installed.") from None
    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
        raise VideoError(f"{command[0]} could not process the video.") from None
    return result.stdout


def duration(video: Path) -> float:
    output = _run(
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "csv=p=0", str(video),
    )  # fmt: skip
    try:
        seconds = float(output)
    except ValueError:
        seconds = 0.0
    if seconds <= 0:
        raise VideoError("The video has no length.")
    return seconds


def extract_frames(
    video: Path, folder: Path, max_frames: int, max_fps: float
) -> list[Frame]:
    """Save frames spread evenly over the whole video."""
    fps = min(max_fps, max_frames / duration(video))
    _run(
        "ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps={fps}",
        "-frames:v", str(max_frames), "-q:v", "2", str(folder / "frame_%03d.jpg"),
    )  # fmt: skip
    paths = sorted(folder.glob("frame_*.jpg"))
    if not paths:
        raise VideoError("The video has no frames.")
    return [Frame(i, round(i / fps, 2), path) for i, path in enumerate(paths)]


def without_audio(video: Path, dest: Path) -> None:
    """Copy only the picture: no sound and no metadata."""
    _run(
        "ffmpeg", "-v", "error", "-y", "-i", str(video), "-map", "0:v:0", "-c", "copy",
        "-map_metadata", "-1", "-movflags", "+faststart", str(dest),
    )  # fmt: skip
