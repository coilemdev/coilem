"""Request keys shared by the cache builder and coilem.com's lesson client.

A key names one lesson request independently of how the client spelled it:
the route path, then every query parameter the route takes (the route's
default filled in for any the request left out), sorted by name, with values
normalized. coilem.com computes the same key in TypeScript
(src/learn/lessonKeys.ts) from the defaults the manifest carries; the vectors
in KEY_VECTORS pin the two implementations together.
"""

from __future__ import annotations

import math
import re
from typing import Any
from urllib.parse import quote

_NUMBER = re.compile(r"^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$")


def normalize_value(value: Any) -> str:
    """One query value as text: booleans lower-case, numbers in JavaScript's shortest form."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        number = float(value)
    elif isinstance(value, str) and _NUMBER.match(value.strip()):
        number = float(value)
    else:
        return str(value)
    if not math.isfinite(number):
        raise ValueError(f"query value {value!r} is not finite")
    if number == 0:
        return "0"
    if number.is_integer() and abs(number) < 1e15:
        return str(int(number))
    text = repr(number)
    # Python writes 1e-07, JavaScript 1e-7.
    return re.sub(r"e([+-])0*(\d)", r"e\1\2", text)


def request_key(path: str, params: dict[str, Any], defaults: dict[str, Any] | None = None) -> str:
    merged: dict[str, str] = {}
    for name, value in (defaults or {}).items():
        if value is not None:
            merged[name] = normalize_value(value)
    for name, value in params.items():
        if value is not None:
            merged[name] = normalize_value(value)
    if not merged:
        return path
    query = "&".join(f"{quote(name, safe='')}={quote(merged[name], safe='')}" for name in sorted(merged))
    return f"{path}?{query}"


KEY_VECTORS: list[tuple[str, dict[str, Any], dict[str, Any], str]] = [
    ("/tutorials/airgap-tax/solve", {"airgap_mm": "4"}, {"airgap_mm": 4.0}, "/tutorials/airgap-tax/solve?airgap_mm=4"),
    ("/tutorials/airgap-tax/solve", {"airgap_mm": 0.5}, {"airgap_mm": 4.0}, "/tutorials/airgap-tax/solve?airgap_mm=0.5"),
    ("/tutorials/motor-constants/solve", {"motor": "inrunner", "phase_current_a_rms": "5"},
     {"phase_current_a_rms": 0.0, "motor": "inrunner", "turns_per_coil": None},
     "/tutorials/motor-constants/solve?motor=inrunner&phase_current_a_rms=5"),
    ("/tutorials/follow-the-flux/solve", {"steel_return": "true", "magnet_angle_deg": "-45"},
     {"steel_return": False, "magnet_angle_deg": 0.0},
     "/tutorials/follow-the-flux/solve?magnet_angle_deg=-45&steel_return=true"),
    ("/tutorials/x", {"a": "1e-7", "b": "2.50", "c": "a b"}, {}, "/tutorials/x?a=1e-7&b=2.5&c=a%20b"),
    ("/solve/field-frame/bWFn", {}, {}, "/solve/field-frame/bWFn"),
]


def check_vectors() -> None:
    for path, params, defaults, expected in KEY_VECTORS:
        got = request_key(path, params, defaults)
        if got != expected:
            raise AssertionError(f"{path} {params}: {got} != {expected}")
