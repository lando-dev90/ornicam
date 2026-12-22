"""Download model files once and check them."""

import hashlib
import urllib.request
from pathlib import Path

from birdcam.config import MODELS_DIR


def fetch(url: str, name: str, sha256: str) -> Path:
    """The checksum matters: .pt files can run code."""
    path = MODELS_DIR / name
    if not path.exists():
        MODELS_DIR.mkdir(exist_ok=True)
        partial = path.with_name(f"{name}.part")
        urllib.request.urlretrieve(url, partial)
        partial.replace(path)
    if hashlib.sha256(path.read_bytes()).hexdigest() != sha256:
        path.unlink()
        raise RuntimeError(f"{name} has an unexpected checksum.")
    return path
