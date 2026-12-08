"""Write a small encoded response and its JSON for coilem.com's decoder test.

    PYTHONPATH=. python -m tools.web_lessons.make_codec_fixture <dir>
"""

from __future__ import annotations

import gzip
import json
import math
import sys
from pathlib import Path

from backend.field_lines import generate_contour_segments, generate_element_b_components
from tools.web_lessons.codec import decode, encode
from tools.web_lessons.keys import KEY_VECTORS


def main(out: Path) -> None:
    n = 12
    nodes = [[x * 2.5 - 13.75, y * 2.0 - 11.0] for y in range(n) for x in range(n)]
    triangles = []
    for y in range(n - 1):
        for x in range(n - 1):
            a, b, c, d = y * n + x, y * n + x + 1, (y + 1) * n + x, (y + 1) * n + x + 1
            triangles += [[a, b, d], [a, d, c]]
    az = [1e-4 * math.sin(px / 9.0) * math.cos(py / 7.0) + 2e-5 * px / 10 for px, py in nodes]
    az[5] = az[6]  # a vertex exactly on a level exercises the touching-triangle path
    bx, by = generate_element_b_components(nodes, triangles, az)
    levels = [az[6], -2e-5, 0.0, 3.3e-5]
    contours = [level.model_dump() for level in generate_contour_segments(nodes, triangles, az, levels)]
    payload = {
        "schema_version": "1.0",
        "nodes_mm": nodes,
        "triangles": triangles,
        "regions": ["air" if i % 3 else "steel" for i in range(len(triangles))],
        "frames": [{
            "az_nodal": az,
            "element_bx_t": bx,
            "element_by_t": by,
            "element_b_mag_t": [math.hypot(x, y) for x, y in zip(bx, by)],
            "contour_levels": contours,
            "torque_nm": [0.1 * i for i in range(96)],
            "maybe": [None if i % 7 == 0 else i * 0.5 for i in range(70)],
        }],
        "field_line_frame": {
            "nodes_mm": nodes,
            "triangles": triangles,
            "element_bx_t": bx,
            "element_by_t": by,
            "element_b_mag_t": [math.hypot(x, y) for x, y in zip(bx, by)],
        },
        "note": "small",
    }
    encoded = encode(payload)
    assert decode(encoded.data, encoded.shared) is not None
    assert sorted(set(encoded.derived)) == ["b_mag", "contours", "element_b:element_bx_t,element_by_t,element_b_mag_t"], encoded.derived
    out.mkdir(parents=True, exist_ok=True)
    (out / "codec-fixture.cemc").write_bytes(encoded.data)
    for digest, blob in encoded.shared.items():
        (out / f"codec-fixture-{digest}.bin").write_bytes(blob)
    (out / "codec-fixture.json.gz").write_bytes(gzip.compress(json.dumps(payload).encode(), 9, mtime=0))
    vectors = [{"path": p, "params": params, "defaults": defaults, "key": key} for p, params, defaults, key in KEY_VECTORS]
    (out / "key-vectors.json").write_text(json.dumps(vectors, indent=1) + "\n")
    print(f"wrote {out}: {len(encoded.data)} bytes, shared {sorted(encoded.shared)}")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
