import numpy as np
import yaml
from PIL import Image

from birdcam.classify import PADDING, CropResult, match, pad_to_square
from birdcam.config import SPECIES_FILE, Settings
from birdcam.species import Species, load_species
from birdcam.vote import vote

SETTINGS = Settings()
NAMES = ["Parus major", "Pica pica", "Struthio camelus"]
LIST = [Species("Parus major", "koolmees"), Species("Pica pica", "ekster")]


def crop(species, conf, outside=None):
    scores = np.array([conf, 1 - conf] if species != "Pica pica" else [1 - conf, conf])
    return CropResult(species, conf, scores, np.array([1.0, 0.0]), outside)


def test_padding_keeps_the_whole_crop():
    padded = pad_to_square(Image.new("RGB", (90, 30), "red"))
    assert padded.size == (90, 90)
    assert padded.getpixel((45, 0)) == PADDING
    assert padded.getpixel((0, 45)) == padded.getpixel((89, 45)) == (255, 0, 0)


def test_match_picks_from_our_list():
    texts = np.eye(3)
    result = match(np.array([0.50, 0.45, 0.52]), texts, NAMES, [0, 1], SETTINGS)
    assert result.species == "Parus major"  # the ostrich is only slightly better
    assert result.conf > 0.99
    assert abs(result.scores.sum() - 1) < 1e-6


def test_match_reports_birds_outside_our_list():
    result = match(np.array([0.5, 0.4, 0.6]), np.eye(3), NAMES, [0, 1], SETTINGS)
    assert result.species is None
    assert result.outside == "Struthio camelus"


def test_vote_orders_by_crop_count():
    result = vote(
        [crop("Pica pica", 0.9)] * 2 + [crop("Parus major", 0.8)] * 3,
        [0, 1, 0, 1, 2],
        LIST,
        SETTINGS,
    )
    assert [(s.scientific_name, s.crop_count) for s in result.seen] == [
        ("Parus major", 3),
        ("Pica pica", 2),
    ]
    assert result.top3[0]["scientific_name"] == "Parus major"
    assert result.embedding == [1.0, 0.0]


def test_vote_ignores_a_second_species_that_is_never_in_the_same_frame():
    crops = [crop("Pica pica", 0.9)] * 2 + [crop("Parus major", 0.8)] * 3
    result = vote(crops, [0, 1, 2, 3, 4], LIST, SETTINGS)
    assert [s.scientific_name for s in result.seen] == ["Parus major"]


def test_vote_needs_two_sure_crops():
    assert not vote([crop("Pica pica", 0.9)], [0], LIST, SETTINGS).seen
    assert not vote([crop("Pica pica", 0.3)] * 3, [0, 1, 2], LIST, SETTINGS).seen


def test_vote_reports_repeated_outside_birds():
    ostrich = crop(None, 0.5, "Struthio camelus")
    assert vote([ostrich] * 2, [0, 1], LIST, SETTINGS).outside == ["Struthio camelus"]
    crops = [ostrich, crop("Pica pica", 0.9)]
    assert not vote(crops, [0, 1], LIST, SETTINGS).outside


def test_species_file():
    entries = yaml.safe_load(SPECIES_FILE.read_text())
    names = [e["scientific_name"] for e in entries]
    assert len(set(names)) == len(names) == 41
    assert len(load_species(names)) == 41


def test_unusable_species_are_skipped(tmp_path, capsys):
    path = tmp_path / "list.yaml"
    path.write_text(
        "- {scientific_name: Parus major}\n"
        "- {scientific_name: Pica pica, name_nl: ekster}\n"
        "- {scientific_name: Corvus monedula, name_nl: kauw}\n"
    )
    assert load_species(["Parus major", "Pica pica"], path) == [LIST[1]]
    assert "Corvus monedula" in capsys.readouterr().out
