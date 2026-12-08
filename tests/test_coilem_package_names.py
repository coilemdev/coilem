"""``import coilem`` offers every name the Python client has and every name its guides use."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

import backend.client
import coilem

ROOT = Path(__file__).resolve().parents[1]
GUIDES = sorted(
    str(path.relative_to(ROOT))
    for path in [ROOT / "README.md", *(ROOT / "docs").glob("*.md")]
    if "```python" in path.read_text(encoding="utf-8")
)


def test_coilem_offers_every_public_client_name() -> None:
    missing = [
        name
        for name in backend.client.__all__
        if getattr(coilem, name, None) is not getattr(backend.client, name)
    ]

    assert missing == []
    assert set(backend.client.__all__) <= set(coilem.__all__)
    assert sorted(coilem.__all__) == sorted(set(coilem.__all__))


@pytest.mark.parametrize("guide", GUIDES)
def test_every_coilem_name_in_a_guide_exists(guide: str) -> None:
    text = (ROOT / guide).read_text(encoding="utf-8")
    blocks = re.findall(r"```python\n(.*?)```", text, flags=re.DOTALL)
    code = "\n".join(line.split("#", 1)[0] for block in blocks for line in block.splitlines())
    used = set(re.findall(r"\bcoilem\.([A-Za-z_][A-Za-z0-9_]*)", code))

    assert sorted(name for name in used if not hasattr(coilem, name)) == []
