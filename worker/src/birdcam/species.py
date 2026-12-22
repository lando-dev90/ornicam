"""The list of birds we expect at the feeder."""

from collections.abc import Collection
from dataclasses import dataclass
from pathlib import Path

import yaml

from birdcam.config import SPECIES_FILE


@dataclass(frozen=True)
class Species:
    scientific_name: str
    name_nl: str
    name_en: str | None = None


def load_species(known: Collection[str], path: Path = SPECIES_FILE) -> list[Species]:
    """Load the list. Entries that can't be used are skipped with a warning."""
    species = []
    for entry in yaml.safe_load(path.read_text()):
        name = entry.get("scientific_name")
        if not entry.get("name_nl"):
            print(f"Species skipped, no Dutch name: {name}")
        elif name not in known:
            print(f"Species skipped, unknown to the model: {name}")
        else:
            species.append(Species(name, entry["name_nl"], entry.get("name_en")))
    return species
