"""Compact encoding of lesson responses for coilem.com.

A lesson response is JSON whose bulk is long numeric arrays: the mesh, the
nodal vector potential Az, per-element B and contour segments, repeated for
every frame of a sweep. This module turns one response into a small binary
file that a browser decodes back into the same JSON shape the lesson reads.

File layout (before gzip)::

    b"CEMC" | u8 version | 3 zero bytes | u32 header length | header (UTF-8 JSON)
    | zero padding to 8 bytes | column bytes, each starting on an 8-byte boundary

The header is ``{"doc": ..., "cols": [...]}``. ``doc`` is the response with
every long array replaced by ``{"__col": index}`` (plus ``"shape"`` for a
nested array, ``"nulls": true`` when NaN stands for JSON null, and ``"enum"``
for an array of repeated strings). A column is ``{"t": dtype, "n": count,
"o": byte offset}``, or ``{"t", "n", "ref": sha256}`` when it lives in a
shared file ``c/<sha256>.bin`` (gzip of the raw bytes) because many responses
carry it (the mesh).

Two kinds of data are not stored, because the browser recomputes them from
Az, exactly as backend.field_lines computes them on the solver side:

* ``element_bx_t``, ``element_by_t``, ``element_b_mag_t`` of an object that
  holds ``az_nodal`` and has a mesh (its own ``nodes_mm``/``triangles``, or
  its sweep's ``shared_frame_data``); marked ``"__derive": ["element_b"]``.
* the segments of ``contour_levels``: only each level's value is kept;
  marked ``"__derive": ["contours"]``.
* ``element_b_mag_t`` of an object without Az that carries ``element_bx_t``
  and ``element_by_t``: it is their hypotenuse; marked ``"b_mag"``.

Each is dropped only after recomputing it here and finding it equal to what
the response carried, so a fixture computed some other way keeps its data.
Az and node coordinates stay float64 so the recomputation is exact; other
floats are stored as float32.
"""

from __future__ import annotations

import gzip
import hashlib
import json
import math
import struct
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from backend.field_lines import generate_contour_segments, generate_element_b_components

MAGIC = b"CEMC"
VERSION = 1
MIN_COLUMN = 64
# Arrays at these keys are stored in shared files once they are this large.
SHARED_KEYS = frozenset({"nodes_mm", "triangles", "regions", "triangle_regions", "region_ids", "element_regions"})
SHARED_MIN_BYTES = 16 * 1024
# Kept float64: the browser recomputes B and contours from them.
EXACT_KEYS = frozenset({"az_nodal", "nodes_mm"})
ELEMENT_B_KEYS = ("element_bx_t", "element_by_t", "element_b_mag_t")
CONTOUR_SEGMENT_KEYS = ("segments_mm", "segment_b_mag_t", "segment_bx_t", "segment_by_t")
_INT_TYPES = (("u8", np.uint8), ("i8", np.int8), ("u16", np.uint16), ("i16", np.int16), ("u32", np.uint32), ("i32", np.int32))


@dataclass
class Encoded:
    data: bytes  # the gzip'd response file
    shared: dict[str, bytes] = field(default_factory=dict)  # sha256 -> gzip'd column bytes
    raw_json_bytes: int = 0
    derived: list[str] = field(default_factory=list)


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _numeric_shape(value: list[Any]) -> tuple[list[int], list[Any]] | None:
    """Shape and flat values of a rectangular list of numbers (None allowed), else None."""
    if not value:
        return None
    if all(item is None or _is_number(item) for item in value):
        return [len(value)], value
    if all(isinstance(item, list) for item in value):
        width = len(value[0])
        if width == 0 or any(len(item) != width for item in value):
            return None
        flat: list[Any] = []
        for item in value:
            if not all(entry is None or _is_number(entry) for entry in item):
                return None
            flat.extend(item)
        return [len(value), width], flat
    return None


class _Writer:
    def __init__(self) -> None:
        self.cols: list[dict[str, Any]] = []
        self.blobs: list[bytes] = []
        self.offset = 0
        self.shared: dict[str, bytes] = {}

    def add(self, array: np.ndarray, dtype: str, *, shared: bool) -> int:
        raw = np.ascontiguousarray(array).astype(array.dtype.newbyteorder("<"), copy=False).tobytes()
        index = len(self.cols)
        if shared and len(raw) >= SHARED_MIN_BYTES:
            digest = hashlib.sha256(dtype.encode() + raw).hexdigest()
            if digest not in self.shared:
                self.shared[digest] = gzip.compress(raw, 9, mtime=0)
            self.cols.append({"t": dtype, "n": int(array.size), "ref": digest})
            return index
        pad = (-self.offset) % 8
        if pad:
            self.blobs.append(b"\0" * pad)
            self.offset += pad
        self.cols.append({"t": dtype, "n": int(array.size), "o": self.offset})
        self.blobs.append(raw)
        self.offset += len(raw)
        return index


def _column(writer: _Writer, key: str | None, value: list[Any]) -> dict[str, Any] | None:
    if len(value) < MIN_COLUMN:
        return None
    if all(isinstance(item, str) for item in value):
        labels = sorted(set(value))
        if len(labels) > 65535 or len(labels) * 4 > len(value):
            return None
        lookup = {label: index for index, label in enumerate(labels)}
        codes = np.array([lookup[item] for item in value], dtype=np.uint8 if len(labels) < 256 else np.uint16)
        index = writer.add(codes, "u8" if codes.dtype == np.uint8 else "u16", shared=key in SHARED_KEYS)
        return {"__col": index, "enum": labels}
    shaped = _numeric_shape(value)
    if shaped is None:
        return None
    shape, flat = shaped
    if len(flat) < MIN_COLUMN:
        return None
    nulls = any(item is None for item in flat)
    placeholder: dict[str, Any] = {}
    if len(shape) > 1:
        placeholder["shape"] = shape
    if not nulls and all(isinstance(item, int) for item in flat):
        ints = np.array(flat, dtype=np.int64)
        for name, kind in _INT_TYPES:
            info = np.iinfo(kind)
            if ints.min() >= info.min and ints.max() <= info.max:
                index = writer.add(ints.astype(kind), name, shared=key in SHARED_KEYS)
                return {"__col": index, **placeholder}
        floats = ints.astype(np.float64)
        index = writer.add(floats, "f64", shared=key in SHARED_KEYS)
        return {"__col": index, **placeholder}
    floats = np.array([math.nan if item is None else float(item) for item in flat], dtype=np.float64)
    exact = key in EXACT_KEYS
    if not exact:
        as32 = floats.astype(np.float32)
        finite = np.isfinite(floats)
        # Values beyond float32's range would turn into infinities: keep them exact.
        exact = bool(np.any(np.isinf(as32[finite])))
    index = writer.add(floats if exact else floats.astype(np.float32), "f64" if exact else "f32", shared=key in SHARED_KEYS)
    if nulls:
        placeholder["nulls"] = True
    return {"__col": index, **placeholder}


def _mesh_of(value: dict[str, Any]) -> tuple[list[Any], list[Any]] | None:
    nodes, triangles = value.get("nodes_mm"), value.get("triangles")
    if isinstance(nodes, list) and isinstance(triangles, list) and nodes and triangles:
        return nodes, triangles
    return None


def _same(stored: Any, computed: list[float]) -> bool:
    if not isinstance(stored, list) or len(stored) != len(computed):
        return False
    try:
        a = np.array(stored, dtype=np.float64)
        b = np.array(computed, dtype=np.float64)
    except (TypeError, ValueError):
        return False
    scale = max(float(np.max(np.abs(b))) if b.size else 0.0, 1e-300)
    return bool(np.all(np.abs(a - b) <= 1e-12 * scale))


def _derive(value: dict[str, Any], mesh: tuple[list[Any], list[Any]] | None, derived: list[str]) -> dict[str, Any]:
    """Drop what the browser can recompute from Az, after checking it recomputes equal."""
    az = value.get("az_nodal")
    if mesh is None or not isinstance(az, list) or not az:
        bx, by, magnitude = (value.get(key) for key in ELEMENT_B_KEYS)
        if (isinstance(bx, list) and isinstance(by, list) and isinstance(magnitude, list) and bx
                and all(isinstance(v, (int, float)) for v in bx + by)
                and _same(magnitude, [m if math.isfinite(m) else 0.0 for m in map(math.hypot, bx, by)])):
            result = {key: item for key, item in value.items() if key != "element_b_mag_t"}
            result["__derive"] = ["b_mag"]
            derived.append("b_mag")
            return result
        return value
    nodes, triangles = mesh
    marks: list[str] = []
    result = dict(value)
    present = [key for key in ELEMENT_B_KEYS if key in value]
    if present:
        bx, by = generate_element_b_components(nodes, triangles, az)
        magnitudes = [m if math.isfinite(m) else 0.0 for m in map(math.hypot, bx, by)]
        computed = {"element_bx_t": bx, "element_by_t": by, "element_b_mag_t": magnitudes}
        if all(_same(value[key], computed[key]) for key in present):
            for key in present:
                del result[key]
            marks.append("element_b:" + ",".join(present))
    contours = value.get("contour_levels")
    if isinstance(contours, list) and contours and all(isinstance(level, dict) and "level" in level for level in contours):
        levels = [level["level"] for level in contours]
        regenerated = [level.model_dump() for level in generate_contour_segments(nodes, triangles, az, levels)]
        if len(regenerated) == len(contours) and all(
            set(stored) == set(again)
            and all(
                _same([x for seg in stored[k] for x in seg] if k == "segments_mm" else stored[k],
                      [x for seg in again[k] for x in seg] if k == "segments_mm" else again[k])
                for k in CONTOUR_SEGMENT_KEYS if k in stored
            )
            for stored, again in zip(contours, regenerated)
        ):
            result["contour_levels"] = [{key: v for key, v in level.items() if key not in CONTOUR_SEGMENT_KEYS} for level in contours]
            marks.append("contours")
    if marks:
        result["__derive"] = marks
        derived.extend(marks)
    return result


def _walk(writer: _Writer, value: Any, key: str | None, mesh: tuple[list[Any], list[Any]] | None, derived: list[str]) -> Any:
    if isinstance(value, dict):
        own = _mesh_of(value)
        shared = value.get("shared_frame_data")
        shared_mesh = _mesh_of(shared) if isinstance(shared, dict) else None
        here = own or mesh
        value = _derive(value, here, derived)
        child_mesh = shared_mesh or here
        return {k: _walk(writer, v, k, child_mesh, derived) for k, v in value.items()}
    if isinstance(value, list):
        placeholder = _column(writer, key, value)
        if placeholder is not None:
            return placeholder
        return [_walk(writer, item, key, mesh, derived) for item in value]
    return value


def encode(response: Any) -> Encoded:
    """Encode one decoded JSON response."""
    writer = _Writer()
    derived: list[str] = []
    doc = _walk(writer, response, None, None, derived)
    header = json.dumps({"doc": doc, "cols": writer.cols}, separators=(",", ":"), allow_nan=False).encode()
    head = MAGIC + bytes([VERSION, 0, 0, 0]) + struct.pack("<I", len(header)) + header
    head += b"\0" * ((-len(head)) % 8)
    raw = head + b"".join(writer.blobs)
    return Encoded(data=gzip.compress(raw, 9, mtime=0), shared=writer.shared, derived=derived)


# --- Decoder (the reference the browser decoder is tested against) ---

_DTYPES = {"f32": np.float32, "f64": np.float64, **{name: kind for name, kind in _INT_TYPES}}


def decode(data: bytes, shared: dict[str, bytes]) -> Any:
    raw = gzip.decompress(data)
    if raw[:4] != MAGIC or raw[4] != VERSION:
        raise ValueError("not a version-1 compact lesson file")
    (length,) = struct.unpack("<I", raw[8:12])
    header = json.loads(raw[12 : 12 + length])
    base = 12 + length + ((-(12 + length)) % 8)

    def column(spec: dict[str, Any]) -> np.ndarray:
        kind = np.dtype(_DTYPES[spec["t"]]).newbyteorder("<")
        if "ref" in spec:
            return np.frombuffer(gzip.decompress(shared[spec["ref"]]), dtype=kind, count=spec["n"])
        return np.frombuffer(raw, dtype=kind, count=spec["n"], offset=base + spec["o"])

    def restore(value: Any, mesh: tuple[Any, Any] | None) -> Any:
        if isinstance(value, dict):
            if "__col" in value:
                array = column(header["cols"][value["__col"]])
                if "enum" in value:
                    return [value["enum"][code] for code in array.tolist()]
                values = array.astype(np.float64).tolist() if array.dtype.kind == "f" else array.tolist()
                if value.get("nulls"):
                    values = [None if isinstance(v, float) and math.isnan(v) else v for v in values]
                if "shape" in value:
                    width = value["shape"][1]
                    values = [values[i : i + width] for i in range(0, len(values), width)]
                return values
            plain = {k: v for k, v in value.items() if k != "__derive"}
            restored_shared = None
            if isinstance(plain.get("shared_frame_data"), dict):
                restored_shared = restore(plain["shared_frame_data"], mesh)
            own = {k: restore(v, mesh) for k, v in plain.items() if k in ("nodes_mm", "triangles")}
            here = _mesh_of(own) if own else None
            here = here or mesh
            child_mesh = (_mesh_of(restored_shared) if restored_shared else None) or here
            result = {k: (restored_shared if k == "shared_frame_data" else own[k] if k in own else restore(v, child_mesh))
                      for k, v in plain.items()}
            for mark in value.get("__derive", []):
                if mark == "b_mag":
                    result["element_b_mag_t"] = [m if math.isfinite(m) else 0.0
                                                 for m in map(math.hypot, result["element_bx_t"], result["element_by_t"])]
                    continue
                nodes, triangles = here
                if mark.startswith("element_b:"):
                    bx, by = generate_element_b_components(nodes, triangles, result["az_nodal"])
                    computed = {"element_bx_t": bx, "element_by_t": by,
                                "element_b_mag_t": [m if math.isfinite(m) else 0.0 for m in map(math.hypot, bx, by)]}
                    for key in mark.split(":", 1)[1].split(","):
                        result[key] = computed[key]
                elif mark == "contours":
                    levels = [level["level"] for level in result["contour_levels"]]
                    again = generate_contour_segments(nodes, triangles, result["az_nodal"], levels)
                    result["contour_levels"] = [{**level, **{k: v for k, v in regenerated.model_dump().items() if k in CONTOUR_SEGMENT_KEYS}}
                                                for level, regenerated in zip(result["contour_levels"], again)]
            return result
        if isinstance(value, list):
            return [restore(item, mesh) for item in value]
        return value

    return restore(header["doc"], None)
