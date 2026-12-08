"""Precompute every lesson response coilem.com serves.

    COILEM_MAGNETO2D_BINARY=... PYTHONPATH=. python -m tools.web_lessons.build_cache \
        --out ~/coilem-lesson-data --lessons 2,3,7,11      # or --lessons all

It calls the public API in-process (the routes the app's lessons call), once
per request in tools/web_lessons/grid.py, and writes:

    <out>/work/                 resumable: ledger.jsonl, r/ i/ c/ files so far
    <out>/releases/<id>/        after --finish: manifest.json + the files it names

Each JSON response is stored compact (tools/web_lessons/codec.py) or as gzip'd
JSON when it has no long arrays; playback images are stored as drawn;
the field frames and images a response refers to are fetched right after it.
Solver scratch goes to <out>/scratch and is deleted between lessons, so the
disk holds one lesson's solves at a time.
"""

from __future__ import annotations

import argparse
import base64
import gzip
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Iterator

from tools.web_lessons import codec
from tools.web_lessons.grid import LESSONS, LessonRequest
from tools.web_lessons.keys import check_vectors, request_key

FORMAT = 1
SCRATCH_LIMIT_BYTES = 3 * 1024**3
# Requests a learner pays a solve for (the 3-solve sign-in nudge counts these).
SOLVE_SUFFIXES = ("/solve", "/sweep", "/motor-sweep", "/solve/stream", "/skew-load", "/arm-joint/motors")
# Some solves name a field frame per rotor position. The motor lessons' 96
# (drawn as layered playback images, ~0.9 MB a frame) are thinned to every
# 4th: 24 per turn. A solve and its playback are thinned alike, because the
# lessons index one by the other. Lesson 9 keeps all 96 of its positions
# (full numerical frames, ~300 KB each), so its playback turns smoothly.
_MOTOR_ROUTES = ("motor-constants", "magnet-circuit", "slots-poles", "layouts")
THIN_FIELD_FRAMES: dict[str, tuple[int, tuple[str, ...]]] = {
    **{f"/tutorials/{route}/solve": (4, ("field_line_frames",)) for route in _MOTOR_ROUTES},
    **{f"/tutorials/{route}/playback": (4, ("frames",)) for route in _MOTOR_ROUTES},
}
# The motor lessons fetch a solve's raw field frame only when its playback
# failed; on the web the playback is stored, so those frames are not.
NO_FIELD_FRAME_ARTIFACTS = tuple(f"/tutorials/{route}/solve" for route in _MOTOR_ROUTES)


def _thin_frames(path: str, payload: Any) -> Any:
    rule = THIN_FIELD_FRAMES.get(path)
    if not rule or not isinstance(payload, dict):
        return payload
    every, keys = rule
    thinned = dict(payload)
    for key in keys:
        if isinstance(payload.get(key), list):
            thinned[key] = payload[key][::every]
    return thinned


def _sha(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _dir_bytes(path: Path) -> int:
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file()) if path.exists() else 0


class Builder:
    def __init__(self, out: Path, name: str = "") -> None:
        # Builds can run side by side under different names; --finish merges them all.
        self.out = out
        self.work = out / (f"work-{name}" if name else "work")
        self.scratch = out / (f"scratch-{name}" if name else "scratch")
        for sub in ("r", "i", "c", "check"):
            (self.work / sub).mkdir(parents=True, exist_ok=True)
        self.scratch.mkdir(parents=True, exist_ok=True)
        os.environ["COILEM_USER_DATA_ROOT"] = str(self.scratch)
        # Keep exact float64 nodal A_z on FieldLineFrame artifacts so codec.py
        # can derive B and contour segments client-side (~4.4x smaller Lesson 9).
        os.environ["COILEM_KEEP_FRAME_AZ_NODAL"] = "1"
        self.ledger_path = self.work / "ledger.jsonl"
        self.entries: dict[str, dict[str, Any]] = {}
        if self.ledger_path.exists():
            for line in self.ledger_path.read_text().splitlines():
                if line.strip():
                    record = json.loads(line)
                    self.entries[record["key"]] = record["entry"]
        # Imported after COILEM_USER_DATA_ROOT is set: the backend reads it on use.
        from fastapi.testclient import TestClient

        from backend.public_main import create_app

        self.app = create_app()
        self.client = TestClient(self.app, base_url="http://127.0.0.1:8000")
        self.defaults = self._route_defaults()

    # --- routes ---

    def _route_defaults(self) -> dict[str, dict[str, Any]]:
        from fastapi.routing import APIRoute
        from pydantic_core import PydanticUndefined

        defaults: dict[str, dict[str, Any]] = {}
        for route in self.app.routes:
            if not isinstance(route, APIRoute) or "GET" not in route.methods:
                continue
            if not (route.path.startswith("/tutorials/") or route.path.startswith("/solve/")):
                continue
            params: dict[str, Any] = {}
            for param in route.dependant.query_params:
                default = param.field_info.default
                params[param.alias or param.name] = None if default is PydanticUndefined else default
            defaults[route.path] = params
        return defaults

    def key(self, path: str, params: dict[str, Any]) -> str:
        return request_key(path, params, self.defaults.get(path, {}))

    # --- storage ---

    def _record(self, key: str, entry: dict[str, Any]) -> None:
        self.entries[key] = entry
        with self.ledger_path.open("a") as ledger:
            ledger.write(json.dumps({"key": key, "entry": entry}) + "\n")

    def _write(self, sub: str, name: str, data: bytes) -> str:
        path = self.work / sub / name
        if not path.exists():
            tmp = path.with_suffix(path.suffix + ".tmp")
            tmp.write_bytes(data)
            tmp.replace(path)
        return f"{sub}/{name}"

    def _store_json(self, payload: Any) -> dict[str, Any]:
        encoded = codec.encode(payload)
        # Payloads with derived fields or shared mesh columns are always much
        # smaller in compact form; skip gzipping the raw JSON just to discard it.
        if encoded.derived or encoded.shared:
            for digest, blob in encoded.shared.items():
                self._write("c", f"{digest}.bin", blob)
            return {"k": "compact", "f": self._write("r", f"{_sha(encoded.data)[:32]}.cemc", encoded.data), "b": len(encoded.data)}
        plain = gzip.compress(json.dumps(payload, separators=(",", ":")).encode(), 9, mtime=0)
        if len(encoded.data) < len(plain) * 0.9:
            return {"k": "compact", "f": self._write("r", f"{_sha(encoded.data)[:32]}.cemc", encoded.data), "b": len(encoded.data)}
        return {"k": "json", "f": self._write("r", f"{_sha(plain)[:32]}.json.gz", plain), "b": len(plain)}

    def _linear_basis_payload(self, path: str) -> dict[str, Any] | None:
        """Build synthetic unit-basis bundles for Lessons 6 & 7 client-side superposition."""
        if path not in ("/tutorials/rotating-field/motor-basis", "/tutorials/three-phase-motor/basis"):
            return None
        from backend.tutorial_fields import (
            _ROTATING_FIELD_MOTOR_ANGLES_DEG,
            _ROTATING_FIELD_MOTOR_LAG_DEG,
            _THREE_PHASE_MOTOR_ANGLES_DEG,
            _get_rotating_field_motor_basis,
            _get_three_phase_motor_basis,
            run_rotating_field_motor_fixture,
            run_three_phase_motor_fixture,
        )

        if path == "/tutorials/rotating-field/motor-basis":
            bundle = _get_rotating_field_motor_basis(mesh_density="normal")
            template = run_rotating_field_motor_fixture(
                electrical_angle_deg=0.0,
                rotor_angle_deg=-float(_ROTATING_FIELD_MOTOR_LAG_DEG),
                peak_current_a=8.0,
                mesh_density="normal",
                solve=False,
            )
            schema_version = "openem.rotating_field_motor_basis.v1"
            angles_deg = _ROTATING_FIELD_MOTOR_ANGLES_DEG
        else:
            bundle = _get_three_phase_motor_basis(mesh_density="normal")
            template = run_three_phase_motor_fixture(
                electrical_angle_deg=0.0,
                rotor_angle_deg=-float(_ROTATING_FIELD_MOTOR_LAG_DEG),
                peak_current_a=8.0,
                mesh_density="normal",
                solve=False,
            )
            schema_version = "openem.three_phase_motor_basis.v1"
            angles_deg = _THREE_PHASE_MOTOR_ANGLES_DEG

        cw = bundle["center_weights"]
        nz = [int(i) for i in range(len(cw)) if float(cw[i]) > 0.0]
        return {
            "schema_version": schema_version,
            "angles_deg": [float(a) for a in angles_deg],
            "rotor_lag_deg": float(_ROTATING_FIELD_MOTOR_LAG_DEG),
            "template": template,
            "center_weight_indices": nz,
            "center_weight_values": [float(cw[i]) for i in nz],
            "center_weight_sum": float(bundle["center_weight_sum"]),
            "outside_mask": [1 if flag else 0 for flag in bundle["outside_mask"].tolist()],
            "iron_mask": [1 if flag else 0 for flag in bundle["iron_mask"].tolist()],
            # Named "az_nodal" so codec.py preserves float64 precision automatically.
            "basis": {
                name: {"az_nodal": az.tolist()}
                for name, (az, _bx, _by) in bundle["basis"].items()
            },
        }

    # --- fetching ---

    def _artifact_requests(self, payload: Any) -> Iterator[str]:
        """Paths of the field frames and images a response refers to by opaque id."""
        stack = [payload]
        seen: set[str] = set()
        while stack:
            value = stack.pop()
            if isinstance(value, dict):
                stack.extend(value.values())
            elif isinstance(value, list):
                stack.extend(value)
            elif isinstance(value, str) and 16 <= len(value) <= 512 and value not in seen:
                seen.add(value)
                try:
                    decoded = base64.urlsafe_b64decode(value + "=" * (-len(value) % 4)).decode()
                except (ValueError, UnicodeDecodeError):
                    continue
                if not decoded.startswith("magneto2d-") or ".." in decoded:
                    continue
                if decoded.endswith((".webp", ".png")):
                    yield f"/solve/playback-frame/{value}"
                elif "/field_line_frames/" in decoded:
                    yield f"/solve/field-frame/{value}"

    def fetch(self, path: str, params: dict[str, Any], lesson: str) -> None:
        key = self.key(path, params)
        if key in self.entries:
            return
        started = time.time()
        basis_payload = self._linear_basis_payload(path)
        if basis_payload is not None:
            entry = self._store_json(basis_payload)
            entry["lesson"] = lesson
            entry["s"] = round(time.time() - started, 2)
            self._record(key, entry)
            return
        query = {name: codec_value for name, codec_value in _query(params).items()}
        response = self.client.get(path, params=query)
        elapsed = time.time() - started
        if response.status_code != 200:
            # A grid point the route refuses is left out (the lesson shows "not available on
            # the web"); it is logged so the grid can be fixed.
            with (self.work / "failures.jsonl").open("a") as failures:
                failures.write(json.dumps({"key": key, "status": response.status_code, "body": response.text[:500]}) + "\n")
            print(f"[skip] {key}: HTTP {response.status_code}", flush=True)
            return
        content_type = response.headers.get("content-type", "")
        artifacts: list[str] = []
        if content_type.startswith("image/"):
            # Stored as drawn: the solver's WebP layers are already compact.
            webp = response.content
            entry = {"k": "image", "f": self._write("i", f"{_sha(webp)[:32]}.webp", webp), "b": len(webp)}
        elif content_type.startswith("text/event-stream"):
            events = _parse_sse(response.text)
            stored = []
            for event in events:
                if event["event"] == "complete":
                    payload = _thin_frames(path, json.loads(event["data"]))
                    artifacts.extend(self._artifact_requests(payload))
                    stored.append({"event": "complete", **self._store_json(payload)})
                elif event["event"] == "error":
                    raise RuntimeError(f"{key}: stream error {event['data'][:300]}")
            progress = [e for e in events if e["event"] == "progress"]
            if progress:
                stored.insert(0, {"event": "progress", "data": progress[-1]["data"]})
            entry = {"k": "sse", "events": stored}
        else:
            payload = _thin_frames(path, response.json())
            artifacts.extend(
                artifact for artifact in self._artifact_requests(payload)
                if not (path in NO_FIELD_FRAME_ARTIFACTS and artifact.startswith("/solve/field-frame/"))
            )
            entry = self._store_json(payload)
        entry["lesson"] = lesson
        entry["s"] = round(elapsed, 2)
        if path.endswith(SOLVE_SUFFIXES):
            entry["solve"] = True
        for artifact in artifacts:
            self.fetch(artifact, {}, lesson)
        self._record(key, entry)

    def clean_scratch(self, force: bool = False) -> None:
        if force or _dir_bytes(self.scratch) > SCRATCH_LIMIT_BYTES:
            for child in self.scratch.iterdir():
                shutil.rmtree(child, ignore_errors=True) if child.is_dir() else child.unlink(missing_ok=True)

    # --- release ---

    def finish(self, source_commit: str) -> Path:
        sources: dict[str, Path] = {}
        for work in sorted(self.out.glob("work*")):
            ledger = work / "ledger.jsonl"
            if not ledger.exists():
                continue
            for line in ledger.read_text().splitlines():
                if line.strip():
                    record = json.loads(line)
                    self.entries.setdefault(record["key"], record["entry"])
            for sub in ("r", "i", "c"):
                for file in (work / sub).glob("*"):
                    if not file.name.endswith(".tmp"):
                        sources.setdefault(f"{sub}/{file.name}", file)
        manifest = {
            "format": FORMAT,
            "source_commit": source_commit,
            "defaults": {path: {k: v for k, v in params.items() if v is not None} for path, params in self.defaults.items()},
            "entries": dict(sorted(self.entries.items())),
        }
        body = json.dumps(manifest, separators=(",", ":"), sort_keys=True).encode()
        release = _sha(body)[:16]
        target = self.out / "releases" / release
        if target.exists():
            shutil.rmtree(target)
        target.mkdir(parents=True)
        files: set[str] = set()
        for entry in self.entries.values():
            files.update(e["f"] for e in entry.get("events", []) if "f" in e)
            if "f" in entry:
                files.add(entry["f"])
        shared = set()
        for name in files:
            if name.endswith(".cemc"):
                shared.update(_shared_refs(sources[name]))
        files.update(f"c/{digest}.bin" for digest in shared)
        for name in sorted(files):
            (target / name).parent.mkdir(parents=True, exist_ok=True)
            os.link(sources[name], target / name)
        (target / "manifest.json").write_bytes(gzip.compress(body, 9, mtime=0))
        total = sum(sources[name].stat().st_size for name in files)
        print(f"release {release}: {len(self.entries)} requests, {len(files)} files, {total / 1e6:.1f} MB")
        return target


def _query(params: dict[str, Any]) -> dict[str, str]:
    from tools.web_lessons.keys import normalize_value

    return {name: normalize_value(value) for name, value in params.items() if value is not None}


def _parse_sse(text: str) -> list[dict[str, str]]:
    events, event = [], ""
    for line in text.splitlines():
        if line.startswith("event: "):
            event = line[7:].strip()
        elif line.startswith("data: ") and event:
            events.append({"event": event, "data": line[6:]})
            event = ""
    return events


def _shared_refs(path: Path) -> set[str]:
    import struct

    raw = gzip.decompress(path.read_bytes())
    (length,) = struct.unpack("<I", raw[8:12])
    header = json.loads(raw[12 : 12 + length])
    return {col["ref"] for col in header["cols"] if "ref" in col}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--lessons", default="all", help="comma-separated lesson ids from grid.LESSONS, 'all', or 'none' (with --finish)")
    parser.add_argument("--finish", action="store_true", help="write a release from everything built so far")
    parser.add_argument("--list", action="store_true", help="print the requests and stop")
    parser.add_argument("--name", default="", help="a separate work folder, so builds can run side by side")
    args = parser.parse_args(argv)
    check_vectors()

    chosen = list(LESSONS) if args.lessons == "all" else [] if args.lessons == "none" else args.lessons.split(",")
    unknown = [lesson for lesson in chosen if lesson not in LESSONS]
    if unknown:
        parser.error(f"unknown lessons: {', '.join(unknown)} (known: {', '.join(LESSONS)})")
    if args.list:
        for lesson in chosen:
            requests = LESSONS[lesson]()
            print(f"{lesson}: {len(requests)} requests")
        return 0

    builder = Builder(args.out.expanduser(), args.name)
    for lesson in chosen:
        requests: list[LessonRequest] = LESSONS[lesson]()
        started = time.time()
        for index, (path, params) in enumerate(requests, 1):
            builder.fetch(path, params, lesson)
            builder.clean_scratch()
            if index % 10 == 0 or index == len(requests):
                print(f"[{lesson}] {index}/{len(requests)} ({time.time() - started:.0f} s)", flush=True)
        builder.clean_scratch(force=True)
    if args.finish:
        commit = subprocess.check_output(["git", "rev-parse", "HEAD"], text=True).strip()
        builder.finish(commit)
    return 0


if __name__ == "__main__":
    sys.exit(main())
