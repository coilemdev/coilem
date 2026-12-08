"""Durable, local solve-run storage for the public coilEM application.

The solver cache is disposable implementation detail.  This module owns the
user-facing run record under an OS-appropriate data directory and only exposes
completed runs after every required file has been written successfully.
"""

from __future__ import annotations

import base64
import csv
import gzip
import hashlib
import json
import math
import os
import platform
import re
import shutil
import subprocess
import threading
import uuid
from copy import deepcopy
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping

from backend import __version__, field_frame_codec
from backend.custom_materials import CustomSteel
from backend.field_artifacts import (
    FIELD_LINE_FRAME_ARTIFACT_SCHEMA,
    compact_field_frame_path,
    resolve_solve_cache_artifact_id,
)
from backend.material_contract import electrical_steel_preflight_records
from backend.models import MotorConfig
from backend.public_report import (
    build_public_run_csv,
    build_public_run_pdf,
    write_replayable_run_package,
)
from backend.qualification import (
    classify_qualification,
    cogging_torque_status,
    dq_flux_linkage_status,
    magnet_temperature_status,
)
from backend.resources import application_commit as _application_commit
from backend.resources import build_identity
from backend.run_field_playback import RUN_PLAYBACK_PREFIX, run_playback_dir, run_playback_relative

RUN_MANIFEST_SCHEMA = "coilem.solve_run.v2"
RUN_REQUEST_SCHEMA = "coilem.solve_request.v1"
PROJECT_SCHEMA_VERSION = 4
PROJECT_FILE_NAME = "project.coilem"
RUN_ARTIFACT_PREFIX = "run."
DEFAULT_RETENTION_RUNS_PER_PROJECT = 25
DEFAULT_WORKSPACE_MAX_BYTES = 10 * 1024 * 1024 * 1024
# Field playback (frames and images) is most of a run: about 0.2 GB for a
# 40-pole motor. Older runs keep their results, report and design without it.
DEFAULT_FIELD_PLAYBACK_KEEP_RUNS = 5
ARTIFACT_KIND_FIELD_FRAME = "field_frame"
ARTIFACT_KIND_FIELD_PLAYBACK_IMAGE = "field_playback_image"
ARTIFACT_KIND_OTHER = "other"
_FIELD_PLAYBACK_KINDS = frozenset({ARTIFACT_KIND_FIELD_FRAME, ARTIFACT_KIND_FIELD_PLAYBACK_IMAGE})
FIELD_PLAYBACK_REMOVED_REASON = (
    "Field playback was removed to save disk space. The results and report are kept; solve the design again to see the field."
)

_SAFE_SEGMENT_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,127}$")
_ACTIVE_RUNS_LOCK = threading.Lock()
_ACTIVE_PARTIAL_RUNS: set[Path] = set()


# The replay package is built from the stored run when downloaded.
PACKAGE_MODE_ON_DEMAND = "on_demand"
EXPORT_SCRATCH_MAX_AGE_S = 60 * 60


class SolveWorkspaceError(RuntimeError):
    """Raised when a durable solve run cannot be stored or resolved safely."""


class SolveWorkspaceCapacityError(SolveWorkspaceError):
    """Raised when retained local runs have filled the configured workspace."""


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_text(value: datetime | None = None) -> str:
    return (value or _utc_now()).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _canonical_json_bytes(payload: Any) -> bytes:
    return json.dumps(
        payload,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
        default=str,
    ).encode("utf-8")


def _sha256_bytes(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def _sha256_json(payload: Any) -> str:
    return _sha256_bytes(_canonical_json_bytes(payload))


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _copy_file_sha256(source: Path, target: Path) -> str:
    """Copy ``source`` to ``target`` like ``shutil.copy2``; return the SHA-256 of the bytes copied.

    Each artifact is read once. Hashing the source, copying it and then hashing
    the copy read it three times, and the second hash re-read bytes just written
    through the OS cache, so it added no integrity check.
    """
    digest = hashlib.sha256()
    with source.open("rb") as reader, target.open("wb") as writer:
        for chunk in iter(lambda: reader.read(1024 * 1024), b""):
            digest.update(chunk)
            writer.write(chunk)
    shutil.copystat(source, target)
    return digest.hexdigest()


def _link_or_copy_file_sha256(source: Path, target: Path) -> str:
    """Hard-link ``source`` to ``target``, or copy it across volumes; return the SHA-256.

    Solve-cache artifacts are written once, through a rename or into a new
    folder, and only ever deleted, so a run can share their bytes. Pruning
    the cache then removes only its own name for them.
    """

    try:
        os.link(source, target)
    except OSError:
        return _copy_file_sha256(source, target)
    return _sha256_file(target)


def field_playback_keep_runs() -> int:
    """How many of a project's newest complete runs keep their field playback."""

    configured = os.environ.get("COILEM_FIELD_PLAYBACK_KEEP_RUNS")
    try:
        parsed = int(configured) if configured else DEFAULT_FIELD_PLAYBACK_KEEP_RUNS
    except ValueError:
        return DEFAULT_FIELD_PLAYBACK_KEEP_RUNS
    return parsed if parsed > 0 else DEFAULT_FIELD_PLAYBACK_KEEP_RUNS


def _artifact_kind(ref: Mapping[str, Any], source: Path) -> str:
    """Whether a retained artifact is field playback, which older runs give up."""

    if ref.get("schema_version") == FIELD_LINE_FRAME_ARTIFACT_SCHEMA or source.parent.name == "field_line_frames":
        return ARTIFACT_KIND_FIELD_FRAME
    if "field_playback" in source.parts and str(ref.get("media_type", "")).startswith("image/"):
        return ARTIFACT_KIND_FIELD_PLAYBACK_IMAGE
    return ARTIFACT_KIND_OTHER


def _stored_artifact_kind(path: Path) -> str:
    """``_artifact_kind`` for runs stored before records carried it, from the file itself."""

    name = path.name
    if name.endswith(field_frame_codec.SUFFIX):
        return ARTIFACT_KIND_FIELD_FRAME
    if name.endswith(".webp"):
        return ARTIFACT_KIND_FIELD_PLAYBACK_IMAGE
    if name.endswith(".json.gz"):
        try:
            with gzip.open(path, "rb") as handle:
                head = handle.read(256)
        except (OSError, EOFError):
            return ARTIFACT_KIND_OTHER
        if FIELD_LINE_FRAME_ARTIFACT_SCHEMA.encode("utf-8") in head:
            return ARTIFACT_KIND_FIELD_FRAME
    return ARTIFACT_KIND_OTHER


def _run_sort_key(manifest: Mapping[str, Any], run: Path) -> tuple[str, str]:
    return (str(manifest.get("completed_at") or manifest.get("started_at") or ""), run.name)


def _directory_size_bytes(path: Path) -> int:
    total = 0
    for candidate in path.rglob("*"):
        try:
            if candidate.is_file() and _inside(path, candidate):
                total += candidate.stat().st_size
        except OSError:
            continue
    return total


def _slug(value: str, *, fallback: str) -> str:
    cleaned = re.sub(r"[^a-z0-9._-]+", "-", value.strip().lower())
    cleaned = cleaned.strip("._-")
    return (cleaned or fallback)[:96]


def _validate_segment(value: str, *, label: str) -> str:
    if not _SAFE_SEGMENT_RE.fullmatch(value):
        raise SolveWorkspaceError(f"invalid {label}")
    return value


def _inside(root: Path, candidate: Path) -> bool:
    try:
        candidate.resolve().relative_to(root.resolve())
    except (OSError, ValueError):
        return False
    return True


def _register_active_partial(path: Path) -> None:
    with _ACTIVE_RUNS_LOCK:
        _ACTIVE_PARTIAL_RUNS.add(path.resolve())


def _unregister_active_partial(path: Path) -> None:
    with _ACTIVE_RUNS_LOCK:
        _ACTIVE_PARTIAL_RUNS.discard(path.resolve())


def _is_active_partial(path: Path) -> bool:
    with _ACTIVE_RUNS_LOCK:
        return path.resolve() in _ACTIVE_PARTIAL_RUNS


def _atomic_write_bytes(path: Path, raw: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(f".{path.name}.{uuid.uuid4().hex}.tmp")
    try:
        with temporary.open("xb") as handle:
            handle.write(raw)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(temporary, path)
    finally:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def _atomic_write_json(path: Path, payload: Any, *, compact: bool = False) -> None:
    """Write ``payload`` as JSON, indented unless ``compact``.

    A run's result holds a field plot of a million numbers. Indenting it uses
    Python's slow encoder (1.5 s against 0.2 s) and nearly doubles the file,
    for a file no one reads by eye; the small files stay indented.
    """

    _atomic_write_bytes(
        path,
        json.dumps(
            payload,
            indent=None if compact else 2,
            separators=(",", ":") if compact else None,
            ensure_ascii=False,
            allow_nan=False,
            default=str,
        ).encode("utf-8")
        + b"\n",
    )


def _copy_json_tree(value: Any) -> Any:
    """``deepcopy`` for a JSON-like value: new dicts and lists, the same scalars.

    ``deepcopy`` keeps a memo entry per object, about 1 s for a result's
    million numbers; this takes a tenth of that. Anything that is not a dict
    or a list is shared, which is right for the immutable values JSON holds.
    """

    if type(value) is dict:
        return {key: _copy_json_tree(item) if type(item) in (dict, list) else item for key, item in value.items()}
    if type(value) is list:
        return [_copy_json_tree(item) if type(item) in (dict, list) else item for item in value]
    return deepcopy(value)


def user_data_root() -> Path:
    """Return coilEM's durable data root without touching the filesystem."""

    override = os.environ.get("COILEM_USER_DATA_ROOT")
    if override:
        return Path(override).expanduser().resolve()
    return default_user_data_root()


def default_user_data_root() -> Path:
    """The data root for this user account when ``COILEM_USER_DATA_ROOT`` is not set."""

    system = platform.system()
    if system == "Darwin":
        return (Path.home() / "Library" / "Application Support" / "coilEM").resolve()
    if system == "Windows":
        local_app_data = os.environ.get("LOCALAPPDATA")
        base = Path(local_app_data).expanduser() if local_app_data else Path.home() / "AppData" / "Local"
        return (base / "coilEM").resolve()

    xdg_data_home = os.environ.get("XDG_DATA_HOME")
    base = Path(xdg_data_home).expanduser() if xdg_data_home else Path.home() / ".local" / "share"
    return (base / "coilem").resolve()


def user_data_root_id() -> str:
    """Identify the user-data root in ``/health`` without exposing its path."""

    return hashlib.sha256(str(user_data_root()).encode("utf-8")).hexdigest()[:16]


def _material_records(config: Mapping[str, Any]) -> list[dict[str, object]]:
    materials = config.get("materials")
    if not isinstance(materials, Mapping):
        return []
    roles = {
        "stator": str(materials.get("stator_steel", "")),
        "rotor": str(materials.get("rotor_steel", "")),
    }
    records = electrical_steel_preflight_records(
        roles,
        consumer="coilem.solve_workspace",
    )
    custom = materials.get("custom_steels", {})
    for material_id in sorted(set(roles.values())):
        if material_id.startswith("custom:"):
            material = CustomSteel.model_validate(custom.get(material_id))
            record = material.preflight_record([role for role, key in roles.items() if key == material_id])
            record["consumer"] = "coilem.solve_workspace"
            records.append(record)
    return records


def _project_base_name(project_name: str) -> str:
    return re.sub(r"\.(?:coilem|openem)$", "", project_name, flags=re.IGNORECASE)


def _project_payload(config: Mapping[str, Any], project_name: str) -> dict[str, Any]:
    return {
        "openem_schema_version": PROJECT_SCHEMA_VERSION,
        "openem_version": __version__,
        "name": _project_base_name(project_name),
        **deepcopy(dict(config)),
    }


def _encode_run_artifact_id(project_slug: str, run_id: str, relative_path: str) -> str:
    payload = json.dumps(
        [project_slug, run_id, relative_path],
        separators=(",", ":"),
    ).encode("utf-8")
    token = base64.urlsafe_b64encode(payload).decode("ascii").rstrip("=")
    return f"{RUN_ARTIFACT_PREFIX}{token}"


def run_artifact_location(artifact_id: str) -> tuple[str, str, str]:
    """The project slug, run ID and run-relative path a ``run.`` artifact ID names."""

    return _decode_run_artifact_id(artifact_id)


def _decode_run_artifact_id(artifact_id: str) -> tuple[str, str, str]:
    if not artifact_id.startswith(RUN_ARTIFACT_PREFIX):
        raise SolveWorkspaceError("invalid run artifact id")
    token = artifact_id.removeprefix(RUN_ARTIFACT_PREFIX)
    try:
        padded = token + ("=" * (-len(token) % 4))
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise SolveWorkspaceError("invalid run artifact id") from exc
    if not (isinstance(payload, list) and len(payload) == 3 and all(isinstance(value, str) for value in payload)):
        raise SolveWorkspaceError("invalid run artifact id")
    return payload[0], payload[1], payload[2]


@dataclass(frozen=True)
class RunLocation:
    project_slug: str
    run_id: str
    path: Path
    completed_at: str | None = None

    def public_record(self) -> dict[str, Any]:
        return {
            "schema_version": RUN_MANIFEST_SCHEMA,
            "project_slug": self.project_slug,
            "run_id": self.run_id,
            "path": str(self.path),
            "completed_at": self.completed_at,
        }


def apply_output_statuses(result: dict[str, Any], config: Mapping[str, Any]) -> None:
    """Qualify the loaded d/q record, cogging torque and the magnet derating inside their gates (backend/qualification.py).

    The solver records them as experimental; only the stored run knows the
    design. Setting them here leaves the measured physics sources unchanged.
    """

    summary = result.get("summary")
    dq = summary.get("dq_flux_linkage") if isinstance(summary, dict) else None
    cogging = summary.get("cogging") if isinstance(summary, dict) else None
    metadata = result.get("solve_metadata")
    derating = isinstance(metadata, dict) and metadata.get("magnet_temperature_status") is not None
    if not isinstance(dq, dict) and not isinstance(cogging, dict) and not derating:
        return
    try:
        motor = MotorConfig.model_validate(config)
    except ValueError:
        return
    if isinstance(dq, dict):
        dq["status"], dq["status_reason"] = dq_flux_linkage_status(motor)
    if isinstance(cogging, dict):
        cogging["status"], cogging["status_reason"] = cogging_torque_status(motor)
    if derating:
        metadata["magnet_temperature_status"], metadata["magnet_temperature_status_reason"] = magnet_temperature_status(motor)


def run_qualification(config: Mapping[str, Any]) -> dict[str, Any] | None:
    """The run's qualification status (backend/qualification.py), or None
    for a configuration that no longer validates."""

    try:
        return dict(classify_qualification(MotorConfig.model_validate(config)))
    except ValueError:
        return None


#: Largest saved-setup library a run keeps; the public solve policy refuses larger ones.
RUN_SETUPS_MAX_BYTES = 256 * 1024


def _run_setups_snapshot(raw: Any) -> dict[str, Any] | None:
    """The submitted setup library, kept once in the run's project snapshot for replay."""
    if not (isinstance(raw, Mapping) and type(raw.get("schema")) is int and raw["schema"] == 1
            and isinstance(raw.get("scope"), str) and 0 < len(raw["scope"]) <= 200
            and isinstance(raw.get("profiles"), list) and len(raw["profiles"]) <= 100):
        return None
    try:
        size = len(_canonical_json_bytes(raw))
    except (TypeError, ValueError):
        return None
    return deepcopy(dict(raw)) if size <= RUN_SETUPS_MAX_BYTES else None


_RUN_HEADLINE_MAX_BYTES = 2 * 1024 * 1024


def _finite(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
        return None
    return float(value)


# A finished run's summary does not change, so its headline is read once per file version,
# not on every listing: the run list is asked for each time the dialog opens and after each solve.
_RUN_HEADLINE_CACHE: dict[str, tuple[tuple[int, int], dict[str, Any]]] = {}
_RUN_HEADLINE_CACHE_LIMIT = 4096


def _cached_run_headline(report_path: Path) -> dict[str, Any]:
    """The headline numbers of a run's report summary; a copy, so a caller cannot alter the cached one."""

    stat = report_path.stat()
    if stat.st_size > _RUN_HEADLINE_MAX_BYTES:
        return {}
    version = (stat.st_mtime_ns, stat.st_size)
    cached = _RUN_HEADLINE_CACHE.get(str(report_path))
    if cached is None or cached[0] != version:
        headline = _run_headline(json.loads(report_path.read_text(encoding="utf-8")))
        if len(_RUN_HEADLINE_CACHE) >= _RUN_HEADLINE_CACHE_LIMIT:
            _RUN_HEADLINE_CACHE.clear()
        cached = _RUN_HEADLINE_CACHE[str(report_path)] = (version, headline)
    return dict(cached[1])


def _run_headline(report: Any) -> dict[str, Any]:
    """The few numbers that tell one saved run from another. Display only: never an input to a solve."""
    if not isinstance(report, Mapping):
        return {}
    summary = report.get("summary") if isinstance(report.get("summary"), Mapping) else {}
    metadata = report.get("solve_metadata") if isinstance(report.get("solve_metadata"), Mapping) else {}
    loss = summary.get("loss_breakdown") if isinstance(summary.get("loss_breakdown"), Mapping) else {}
    cogging = summary.get("cogging") if isinstance(summary.get("cogging"), Mapping) else {}
    numbers = {
        # A run without a loaded sweep records a torque of zero, which is not a result.
        "mean_torque_Nm": _finite(summary.get("avg_torque_Nm")) if metadata.get("torque_sweep_computed") is not False else None,
        "back_emf_fundamental_V": _finite(summary.get("back_emf_fundamental_V")) if metadata.get("back_emf_computed") is not False else None,
        "cogging_peak_to_peak_Nm": _finite(cogging.get("peak_to_peak_Nm")),
        "efficiency_pct": _finite(loss.get("efficiency_pct")),
        "solve_time_s": _finite(summary.get("solve_time_s")),
    }
    return {key: value for key, value in numbers.items() if value is not None}


def _run_operating_point(request: Mapping[str, Any]) -> dict[str, Any]:
    """Current, speed and drive as the run's request entered them. Display only."""
    config = request.get("resolved_config")
    if not isinstance(config, Mapping):
        submitted = request.get("submitted")
        config = submitted.get("config") if isinstance(submitted, Mapping) else None
    params = config.get("solve_params") if isinstance(config, Mapping) else None
    if not isinstance(params, Mapping):
        return {}
    point: dict[str, Any] = {}
    for key, name in (("current_amplitude_A", "current_A"), ("rated_speed_rpm", "speed_rpm"), ("current_angle_deg", "current_angle_deg")):
        value = _finite(params.get(key))
        if value is not None:
            point[name] = value
    for key, name in (("current_amplitude_convention", "current_convention"), ("excitation_mode", "excitation_mode")):
        if isinstance(params.get(key), str) and len(params[key]) <= 40:
            point[name] = params[key]
    return point


def _submitted_run_setup(submitted: Mapping[str, Any]) -> dict[str, Any] | None:
    """A submitted display label, never an input to physics or qualification."""
    raw = submitted.get("run_setup")
    if not isinstance(raw, Mapping):
        return None
    if (not isinstance(raw.get("id"), str) or not raw["id"] or len(raw["id"]) > 200
            or not isinstance(raw.get("name"), str) or not raw["name"].strip() or len(raw["name"]) > 100
            or type(raw.get("version")) is not int or raw["version"] < 1
            or raw.get("kind") not in {"reference", "user"}
            or type(raw.get("includes_numerics")) is not bool):
        return None
    return {key: deepcopy(raw[key]) for key in ("id", "version", "name", "kind", "includes_numerics")}


class SolveRunWriter:
    """Build one run in a hidden partial directory, then publish atomically."""

    def __init__(
        self,
        workspace: SolveWorkspace,
        *,
        project_name: str,
        config: Mapping[str, Any],
        submitted_request: Mapping[str, Any],
    ) -> None:
        self.workspace = workspace
        self.project_name = project_name.strip() or "Untitled"
        self.project_slug = _slug(_project_base_name(self.project_name), fallback="untitled")
        self.config = deepcopy(dict(config))
        submitted = deepcopy(dict(submitted_request))
        # The setup library is stored once, in the project snapshot; the request keeps the
        # submitted setup's label (run_setup) beside the resolved configuration.
        self._run_setups = _run_setups_snapshot(submitted.pop("run_setups", None))
        self.submitted_request = submitted
        self.started_at = _utc_text()
        self.application_commit = _application_commit()
        self.run_id, self.partial_path, self.final_path = workspace._allocate_run_paths(self.project_slug)
        self._closed = False
        # complete() and fail() can race: an open solve stream and the launcher's
        # shutdown both record a cancellation, and Windows refuses a second
        # concurrent replace of manifest.json (#55). One runs at a time.
        self._lock = threading.RLock()
        self._artifact_records: list[dict[str, Any]] = []

        self.partial_path.mkdir(parents=True, exist_ok=False)
        _register_active_partial(self.partial_path)
        try:
            _atomic_write_json(
                self.partial_path / "manifest.json",
                self._manifest(status="running"),
            )
            _atomic_write_json(
                self.partial_path / PROJECT_FILE_NAME,
                self._project_snapshot(),
            )
            _atomic_write_json(
                self.partial_path / "request.json",
                {
                    "schema_version": RUN_REQUEST_SCHEMA,
                    "submitted": self.submitted_request,
                    "resolved_config": self.config,
                },
            )
        except BaseException:
            _unregister_active_partial(self.partial_path)
            raise

    def _project_snapshot(self) -> dict[str, Any]:
        project = _project_payload(self.config, self.project_name)
        if self._run_setups is not None:
            project["run_setups"] = deepcopy(self._run_setups)
        return project

    def _mark_closed(self) -> None:
        self._closed = True
        _unregister_active_partial(self.partial_path)

    def _manifest(
        self,
        *,
        status: str,
        result: Mapping[str, Any] | None = None,
        material_records: list[dict[str, object]] | None = None,
        failure: Mapping[str, Any] | None = None,
        completed_at: str | None = None,
    ) -> dict[str, Any]:
        project = self._project_snapshot()
        request = {
            "schema_version": RUN_REQUEST_SCHEMA,
            "submitted": self.submitted_request,
            "resolved_config": self.config,
        }
        material_records = material_records or []
        solver_name = ""
        if result is not None and isinstance(result.get("solve_metadata"), Mapping):
            solver_name = str(result["solve_metadata"].get("solver_name", ""))
        bindings: dict[str, str] = {
            "project_sha256": _sha256_json(project),
            "resolved_request_sha256": _sha256_json(request),
            "material_sha256": _sha256_json(material_records),
            "application_commit_sha256": _sha256_bytes(self.application_commit.encode("utf-8")),
        }
        if result is not None:
            bindings["result_sha256"] = _sha256_json(result)
            bindings["solver_version_sha256"] = _sha256_bytes(solver_name.encode("utf-8"))
        solve_params = self.config.get("solve_params")
        solve_params = solve_params if isinstance(solve_params, Mapping) else {}
        excitation_mode = str(solve_params.get("excitation_mode") or "sinusoidal")
        excitation_provenance = {
            "mode": excitation_mode,
            "current_amplitude_A": solve_params.get("current_amplitude_A"),
            "current_amplitude_convention": solve_params.get(
                "current_amplitude_convention"
            ),
            "commutation_advance_deg": (
                solve_params.get("commutation_advance_deg")
                if excitation_mode == "ideal_six_step_120"
                else None
            ),
            "phase_connection": (
                solve_params.get("phase_connection")
                if excitation_mode == "ideal_six_step_120"
                else None
            ),
        }

        manifest: dict[str, Any] = {
            "schema_version": RUN_MANIFEST_SCHEMA,
            "status": status,
            "project_name": self.project_name,
            "project_slug": self.project_slug,
            "run_id": self.run_id,
            "started_at": self.started_at,
            "completed_at": (completed_at or _utc_text() if status == "complete" else None),
            "files": {
                "project": PROJECT_FILE_NAME,
                "request": "request.json",
                "result": "result.json" if result is not None else None,
                "material": "material.json" if material_records else None,
                "report": "report/summary.json" if result is not None else None,
                "pdf": "report/report.pdf" if result is not None else None,
                "csv": "report/report.csv" if result is not None else None,
                "package": "report/run-package.zip" if result is not None else None,
            },
            "artifacts": self._artifact_records,
            "provenance": {
                "application_version": __version__,
                "application_commit": self.application_commit,
                "build": build_identity(),
                "solver_name": solver_name or None,
                "excitation": excitation_provenance,
                "qualification": run_qualification(self.config),
                "platform": {
                    "system": platform.system(),
                    "machine": platform.machine(),
                    "python": platform.python_version(),
                },
            },
            "bindings": bindings,
            "retention": {
                "policy": "manual_or_keep_latest_per_project",
                "default_keep_latest": DEFAULT_RETENTION_RUNS_PER_PROJECT,
                "field_playback_keep_latest": field_playback_keep_runs(),
                # Playback images are drawn from the stored field frames when needed.
                "field_playback_images": "drawn_from_field_frames",
                "solve_cache_is_disposable": True,
            },
            "result_current": False,
            "result_current_reason": (
                "Stored results are immutable evidence. Load the project and start an explicit new solve to establish a current result."
            ),
        }
        if failure:
            manifest["failure"] = dict(failure)
        return manifest

    def _share_playback_image(self, source: Path, relative: str) -> None:
        """Link a solve's playback image into this run's playback cache folder."""

        target = run_playback_dir(self.project_slug, self.run_id) / relative.removeprefix(RUN_PLAYBACK_PREFIX)
        if target.is_file():
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.link(source, target)
        except FileExistsError:
            return
        except OSError:
            staging = target.with_name(f".{target.name}.copying")
            shutil.copy2(source, staging)
            os.replace(staging, target)

    def _retain_artifacts(self, result: dict[str, Any]) -> None:
        copied: dict[str, tuple[str, str, int]] = {}

        def visit(value: Any) -> None:
            if isinstance(value, dict):
                artifact_id = value.get("artifact_id")
                if isinstance(artifact_id, str) and artifact_id and not artifact_id.startswith(RUN_ARTIFACT_PREFIX):
                    try:
                        source = resolve_solve_cache_artifact_id(artifact_id)
                    except ValueError:
                        source = None
                    playback_relative = (
                        run_playback_relative(source.parent.name, source.name)
                        if source is not None and _artifact_kind(value, source) == ARTIFACT_KIND_FIELD_PLAYBACK_IMAGE
                        else None
                    )
                    if playback_relative is not None:
                        # Playback images are drawn from the run's frames, so the run
                        # does not keep them; they wait in the solve cache
                        # (backend/run_field_playback.py). A solve's images are
                        # usually drawn after its run is saved, so most are not
                        # there yet; the reference still names the run's image.
                        if source.is_file():
                            self._share_playback_image(source, playback_relative)
                        value["artifact_id"] = _encode_run_artifact_id(self.project_slug, self.run_id, playback_relative)
                        value["relative_path"] = playback_relative
                    elif source is not None and source.is_file():
                        # A field frame's compact copy is a quarter to a third of its JSON.
                        # The ref keeps the media type it is served as (JSON; the
                        # playback contract pins it); readers tell the stored form
                        # from the file itself.
                        compact = compact_field_frame_path(source)
                        if source.name.endswith(".json.gz") and compact.is_file():
                            source = compact
                        source_key = str(source.resolve())
                        retained = copied.get(source_key)
                        if retained is None:
                            suffixes = "".join(source.suffixes[-2:]) or ".bin"
                            # The name carries the content hash, so store under a
                            # temporary name and rename once the hash is known.
                            artifacts_dir = self.partial_path / "artifacts"
                            artifacts_dir.mkdir(parents=True, exist_ok=True)
                            copying = artifacts_dir / f".{len(copied) + 1:04d}.copying"
                            try:
                                source_hash = _link_or_copy_file_sha256(source, copying)
                            except BaseException:
                                copying.unlink(missing_ok=True)
                                raise
                            relative = f"artifacts/{len(copied) + 1:04d}-{source_hash[:12]}{suffixes}"
                            target = self.partial_path / relative
                            copying.replace(target)
                            retained_id = _encode_run_artifact_id(
                                self.project_slug,
                                self.run_id,
                                relative,
                            )
                            retained = (relative, retained_id, target.stat().st_size)
                            copied[source_key] = retained
                            self._artifact_records.append(
                                {
                                    "relative_path": relative,
                                    "sha256": source_hash,
                                    "size_bytes": retained[2],
                                    "kind": _artifact_kind(value, source),
                                }
                            )
                        value["artifact_id"] = retained[1]
                        value["relative_path"] = retained[0]
                        if "byte_count" in value:
                            value["byte_count"] = retained[2]
                for child in value.values():
                    visit(child)
            elif isinstance(value, list):
                for child in value:
                    visit(child)

        visit(result)

    def complete(self, result: Mapping[str, Any]) -> RunLocation:
        with self._lock:
            return self._complete(result)

    def _complete(self, result: Mapping[str, Any]) -> RunLocation:
        if self._closed:
            raise SolveWorkspaceError("solve run writer is already closed")
        stored_result = _copy_json_tree(dict(result))
        metadata = stored_result.get("solve_metadata")
        # A cached numerical result cannot carry another run's setup identity.
        if isinstance(metadata, dict):
            metadata.pop("run_setup", None)
        label = _submitted_run_setup(self.submitted_request)
        if label is not None:
            if not isinstance(metadata, dict):
                metadata = stored_result["solve_metadata"] = {}
            metadata["run_setup"] = label
        apply_output_statuses(stored_result, self.config)
        self._retain_artifacts(stored_result)
        materials = _material_records(self.config)
        project = self._project_snapshot()
        request = {
            "schema_version": RUN_REQUEST_SCHEMA,
            "submitted": self.submitted_request,
            "resolved_config": self.config,
        }
        material = {
            "schema_version": "coilem.solve_materials.v1",
            "records": materials,
        }
        completed_at = _utc_text()
        manifest = self._manifest(
            status="complete",
            result=stored_result,
            material_records=materials,
            completed_at=completed_at,
        )

        _atomic_write_json(self.partial_path / "result.json", stored_result, compact=True)
        _atomic_write_json(self.partial_path / "material.json", material)
        report = {
            "schema_version": "coilem.solve_report_summary.v1",
            "project_name": self.project_name,
            "run_id": self.run_id,
            "completed_at": completed_at,
            "material_records": materials,
            "summary": stored_result.get("summary"),
            "solve_metadata": stored_result.get("solve_metadata"),
        }
        _atomic_write_json(self.partial_path / "report" / "summary.json", report)
        report_arguments = {
            "project": project,
            "request": request,
            "result": stored_result,
            "material": material,
            "manifest": manifest,
        }
        pdf_bytes = build_public_run_pdf(**report_arguments)
        csv_bytes = build_public_run_csv(**report_arguments)
        _atomic_write_bytes(
            self.partial_path / "report" / "report.pdf",
            pdf_bytes,
        )
        _atomic_write_bytes(self.partial_path / "report" / "report.csv", csv_bytes)
        manifest["exports"] = {
            "schema_version": "coilem.solve_exports.v1",
            "source": "immutable_stored_run",
            "pdf_sha256": _sha256_bytes(pdf_bytes),
            "csv_sha256": _sha256_bytes(csv_bytes),
            # The package is no longer stored: it repeated every artifact, about
            # half of a run. It is built from this verified run folder when it
            # is downloaded, so it has no stored hash; each file it contains is
            # bound by this manifest instead.
            "package_sha256": None,
            "package_mode": PACKAGE_MODE_ON_DEMAND,
            "deterministic_except_stored_run_timestamps": True,
        }
        _atomic_write_json(self.partial_path / "manifest.json", manifest)
        if self.workspace.usage_bytes() > self.workspace.max_bytes:
            self.workspace.free_space_from_field_playback()
        if self.workspace.usage_bytes() > self.workspace.max_bytes:
            for generated in (
                self.partial_path / "artifacts",
                self.partial_path / "report",
            ):
                if generated.is_dir():
                    shutil.rmtree(generated)
            for generated in (
                self.partial_path / "result.json",
                self.partial_path / "material.json",
            ):
                try:
                    generated.unlink()
                except FileNotFoundError:
                    pass
            self._artifact_records.clear()
            self.fail(
                error_code="RUN_STORAGE_LIMIT",
                message=(
                    "The durable solve workspace reached its configured size limit. Delete an older run or raise COILEM_SOLVE_WORKSPACE_MAX_BYTES."
                ),
            )
            raise SolveWorkspaceCapacityError(
                "durable solve workspace size limit exceeded"
            )
        os.replace(self.partial_path, self.final_path)
        self._mark_closed()
        try:
            self.workspace.prune_field_playback(self.project_slug)
        except (OSError, SolveWorkspaceError):
            pass  # the run is saved; older playback stays until the next run
        return RunLocation(
            project_slug=self.project_slug,
            run_id=self.run_id,
            path=self.final_path,
            completed_at=completed_at,
        )

    def fail(
        self,
        *,
        error_code: str,
        message: str,
        cancelled: bool = False,
    ) -> None:
        with self._lock:
            self._fail(error_code=error_code, message=message, cancelled=cancelled)

    def _fail(self, *, error_code: str, message: str, cancelled: bool) -> None:
        if self._closed:
            return
        try:
            _atomic_write_json(
                self.partial_path / "manifest.json",
                self._manifest(
                    status="cancelled" if cancelled else "failed",
                    failure={
                        "error_code": error_code,
                        "message": message,
                        "recorded_at": _utc_text(),
                    },
                ),
            )
        finally:
            self._mark_closed()


class SolveWorkspace:
    """Resolve and manage durable runs below one configured data root."""

    def __init__(
        self,
        root: Path | None = None,
        *,
        max_bytes: int | None = None,
    ) -> None:
        self.root = (root or user_data_root()).expanduser().resolve()
        self.solves_root = self.root / "solves"
        if max_bytes is None:
            configured = os.environ.get("COILEM_SOLVE_WORKSPACE_MAX_BYTES")
            try:
                max_bytes = int(configured) if configured else DEFAULT_WORKSPACE_MAX_BYTES
            except ValueError as exc:
                raise SolveWorkspaceError("COILEM_SOLVE_WORKSPACE_MAX_BYTES must be an integer") from exc
        if max_bytes <= 0:
            raise SolveWorkspaceError("durable solve workspace size limit must be positive")
        self.max_bytes = max_bytes

    def usage_bytes(self) -> int:
        self._require_safe_path(self.solves_root)
        if not self.solves_root.is_dir():
            return 0
        return _directory_size_bytes(self.solves_root)

    def storage_policy(self) -> dict[str, Any]:
        used = self.usage_bytes()
        return {
            "max_bytes": self.max_bytes,
            "used_bytes": used,
            "available_bytes": max(0, self.max_bytes - used),
            "accepting_new_runs": used < self.max_bytes,
            "automatic_durable_run_deletion": False,
            "recommended_keep_latest_per_project": (DEFAULT_RETENTION_RUNS_PER_PROJECT),
            "automatic_field_playback_removal": True,
            "field_playback_keep_latest_per_project": field_playback_keep_runs(),
        }

    def _complete_runs(self, project_root: Path) -> list[tuple[Path, dict[str, Any]]]:
        """A project's complete runs and their manifests, newest first."""

        runs: list[tuple[Path, dict[str, Any]]] = []
        if not project_root.is_dir() or not _inside(self.solves_root, project_root):
            return runs
        for run in project_root.iterdir():
            if run.name.startswith(".") or not run.is_dir() or not _SAFE_SEGMENT_RE.fullmatch(run.name):
                continue
            manifest_path = run / "manifest.json"
            try:
                self._require_safe_path(manifest_path)
                manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError, SolveWorkspaceError):
                continue
            if isinstance(manifest, dict) and manifest.get("status") == "complete":
                runs.append((run, manifest))
        return sorted(runs, key=lambda item: _run_sort_key(item[1], item[0]), reverse=True)

    def _remove_field_playback(self, run: Path, manifest: dict[str, Any]) -> int:
        """Delete one run's field frames and playback images; return the bytes freed.

        The manifest keeps each removed artifact's path and hash, marked with
        ``removed_at``, and is rewritten before the files go, so it never lists
        a missing file as present. Results, report and design are untouched.
        """

        records = manifest.get("artifacts")
        if not isinstance(records, list):
            return 0
        removed_at = _utc_text()
        doomed: list[Path] = []
        newly_removed = False
        for record in records:
            relative = record.get("relative_path") if isinstance(record, dict) else None
            if not isinstance(relative, str):
                continue
            path = run / relative
            self._require_safe_path(path)
            if not _inside(run, path.resolve()):
                continue
            if record.get("removed_at"):
                if path.is_file():
                    doomed.append(path)  # left behind by an interrupted removal
                continue
            kind = record.get("kind") or (_stored_artifact_kind(path) if path.is_file() else ARTIFACT_KIND_OTHER)
            if kind not in _FIELD_PLAYBACK_KINDS:
                continue
            record["kind"] = kind
            record["removed_at"] = removed_at
            doomed.append(path)
            newly_removed = True
        if newly_removed:
            retention = manifest.get("retention")
            if not isinstance(retention, dict):
                retention = manifest["retention"] = {}
            retention.setdefault("field_playback_removed_at", removed_at)
            _atomic_write_json(run / "manifest.json", manifest)
        freed = 0
        for path in doomed:
            try:
                size = path.stat().st_size
                path.unlink()
            except FileNotFoundError:
                continue
            freed += size
        # Its playback images can no longer be drawn again; drop the cached ones too.
        shutil.rmtree(run_playback_dir(run.parent.name, run.name), ignore_errors=True)
        return freed

    def prune_field_playback(self, project_slug: str, *, keep_latest: int | None = None) -> int:
        """Remove field playback from all but a project's newest complete runs; return the bytes freed."""

        project_root = self.solves_root / _validate_segment(project_slug, label="project")
        self._require_safe_path(project_root)
        keep = field_playback_keep_runs() if keep_latest is None else max(1, int(keep_latest))
        freed = 0
        for run, manifest in self._complete_runs(project_root)[keep:]:
            try:
                freed += self._remove_field_playback(run, manifest)
            except (OSError, SolveWorkspaceError):
                continue
        return freed

    def free_space_from_field_playback(self) -> int:
        """Remove field playback, oldest runs first, until usage is under the size limit.

        Each project's newest run keeps its playback. Returns the bytes freed.
        """

        self._require_safe_path(self.solves_root)
        if not self.solves_root.is_dir():
            return 0
        candidates: list[tuple[Path, dict[str, Any]]] = []
        for project_root in self.solves_root.iterdir():
            if project_root.is_dir() and _SAFE_SEGMENT_RE.fullmatch(project_root.name):
                candidates.extend(self._complete_runs(project_root)[1:])
        candidates.sort(key=lambda item: _run_sort_key(item[1], item[0]))
        usage = self.usage_bytes()
        freed = 0
        for run, manifest in candidates:
            if usage < self.max_bytes:
                break
            try:
                removed = self._remove_field_playback(run, manifest)
            except (OSError, SolveWorkspaceError):
                continue
            usage -= removed
            freed += removed
        return freed

    def begin_run(
        self,
        *,
        project_name: str,
        config: Mapping[str, Any],
        submitted_request: Mapping[str, Any],
    ) -> SolveRunWriter:
        self._require_safe_path(self.solves_root)
        self.solves_root.mkdir(parents=True, exist_ok=True)
        if self.usage_bytes() >= self.max_bytes:
            self.free_space_from_field_playback()
        if self.usage_bytes() >= self.max_bytes:
            raise SolveWorkspaceCapacityError(
                "durable solve workspace size limit reached; delete an older run before solving"
            )
        return SolveRunWriter(
            self,
            project_name=project_name,
            config=config,
            submitted_request=submitted_request,
        )

    def _allocate_run_paths(self, project_slug: str) -> tuple[str, Path, Path]:
        _validate_segment(project_slug, label="project")
        project_root = self.solves_root / project_slug
        self._require_safe_path(project_root)
        project_root.mkdir(parents=True, exist_ok=True)
        for _ in range(20):
            timestamp = _utc_now().strftime("%Y%m%dt%H%M%S%fz")
            run_id = f"{timestamp}-{uuid.uuid4().hex[:8]}"
            final = project_root / run_id
            partial = project_root / f".{run_id}.partial"
            if not final.exists() and not partial.exists():
                return run_id, partial, final
        raise SolveWorkspaceError("could not allocate a unique solve run id")

    def _require_safe_path(self, candidate: Path) -> None:
        from backend.local_file_safety import require_contained_path

        try:
            require_contained_path(self.root, candidate)
        except ValueError as exc:
            raise SolveWorkspaceError("solve workspace contains an unsafe linked path") from exc

    def resolve_run(
        self,
        project_slug: str,
        run_id: str,
        *,
        include_partial: bool = False,
    ) -> Path:
        project_slug = _validate_segment(project_slug, label="project")
        run_id = _validate_segment(run_id, label="run id")
        project_root = self.solves_root / project_slug
        candidates = [project_root / run_id]
        if include_partial:
            candidates.append(project_root / f".{run_id}.partial")
        for candidate in candidates:
            if candidate.is_dir() and _inside(self.solves_root, candidate):
                self._require_safe_path(candidate)
                return candidate.resolve()
        raise FileNotFoundError("solve run not found")

    def resolve_artifact(
        self,
        project_slug: str,
        run_id: str,
        relative_path: str,
    ) -> Path:
        run = self.resolve_run(project_slug, run_id)
        relative = Path(relative_path)
        if relative.is_absolute() or any(part in {"", ".", ".."} for part in relative.parts):
            raise SolveWorkspaceError("invalid artifact path")
        candidate = run / relative
        self._require_safe_path(candidate)
        candidate = candidate.resolve()
        if not _inside(run, candidate) or not candidate.is_file():
            raise FileNotFoundError("run artifact not found")
        return candidate

    def load_run(self, project_slug: str, run_id: str, *, include_material: bool = False) -> dict[str, Any]:
        run = self.resolve_run(project_slug, run_id)

        def read_json(name: str) -> Any:
            path = self.resolve_artifact(project_slug, run_id, name)
            return json.loads(path.read_text(encoding="utf-8"))

        manifest = read_json("manifest.json")
        if manifest.get("status") != "complete":
            raise SolveWorkspaceError("solve run is not complete")
        files = manifest.get("files")
        project_file = files.get("project", "project.openem") if isinstance(files, Mapping) else "project.openem"
        if project_file not in (PROJECT_FILE_NAME, "project.openem"):
            raise SolveWorkspaceError("invalid project file name")
        project = read_json(project_file)
        request = read_json("request.json")
        result = read_json("result.json")
        material = read_json("material.json")
        material_records = material.get("records", [])
        solver_name = ""
        if isinstance(result.get("solve_metadata"), Mapping):
            solver_name = str(result["solve_metadata"].get("solver_name", ""))
        provenance = manifest.get("provenance", {})
        application_commit = str(provenance.get("application_commit", "")) if isinstance(provenance, Mapping) else ""
        observed_bindings = {
            "project_sha256": _sha256_json(project),
            "resolved_request_sha256": _sha256_json(request),
            "material_sha256": _sha256_json(material_records),
            "result_sha256": _sha256_json(result),
            "solver_version_sha256": _sha256_bytes(solver_name.encode("utf-8")),
            "application_commit_sha256": _sha256_bytes(application_commit.encode("utf-8")),
        }
        expected_bindings = manifest.get("bindings", {})
        binding_mismatches = [
            key for key, observed in observed_bindings.items() if not isinstance(expected_bindings, Mapping) or expected_bindings.get(key) != observed
        ]
        artifact_mismatches: list[str] = []
        artifacts = manifest.get("artifacts", [])
        if isinstance(artifacts, list):
            for artifact in artifacts:
                if not isinstance(artifact, Mapping):
                    artifact_mismatches.append("invalid artifact record")
                    continue
                relative = artifact.get("relative_path")
                expected_hash = artifact.get("sha256")
                if not isinstance(relative, str) or not isinstance(expected_hash, str):
                    artifact_mismatches.append("invalid artifact record")
                    continue
                if artifact.get("removed_at"):
                    continue  # field playback removed by retention; its hash stays as a record
                try:
                    artifact_path = self.resolve_artifact(
                        project_slug,
                        run_id,
                        relative,
                    )
                    observed_hash = _sha256_file(artifact_path)
                except (FileNotFoundError, OSError, SolveWorkspaceError):
                    observed_hash = ""
                if observed_hash != expected_hash:
                    artifact_mismatches.append(relative)
        export_mismatches: list[str] = []
        files = manifest.get("files")
        export_bindings = manifest.get("exports")
        if isinstance(files, Mapping) and isinstance(export_bindings, Mapping):
            for export_name in ("pdf", "csv", "package"):
                if export_name == "package" and export_bindings.get("package_mode") == PACKAGE_MODE_ON_DEMAND:
                    continue
                relative = files.get(export_name)
                expected_hash = export_bindings.get(f"{export_name}_sha256")
                if not isinstance(relative, str) or not isinstance(expected_hash, str):
                    export_mismatches.append(export_name)
                    continue
                try:
                    export_path = self.resolve_artifact(
                        project_slug,
                        run_id,
                        relative,
                    )
                    observed_hash = _sha256_file(export_path)
                except (FileNotFoundError, OSError, SolveWorkspaceError):
                    observed_hash = ""
                if observed_hash != expected_hash:
                    export_mismatches.append(export_name)

        retention = manifest.get("retention")
        playback_removed_at = retention.get("field_playback_removed_at") if isinstance(retention, Mapping) else None

        input_changes: list[str] = []
        if application_commit != _application_commit():
            input_changes.append("application_commit")
        resolved_config = request.get("resolved_config")
        if isinstance(resolved_config, Mapping):
            try:
                current_material_hash = _sha256_json(_material_records(resolved_config))
            except Exception:
                current_material_hash = ""
            if current_material_hash != observed_bindings["material_sha256"]:
                input_changes.append("material_curve")
        return {
            "schema_version": RUN_MANIFEST_SCHEMA,
            "manifest": manifest,
            "project": project,
            "request": request,
            "result": result,
            **({"material": material} if include_material else {}),
            "saved_run": RunLocation(
                project_slug,
                run_id,
                run,
                completed_at=(str(manifest.get("completed_at")) if manifest.get("completed_at") else None),
            ).public_record(),
            "integrity": {
                "valid": (not binding_mismatches and not artifact_mismatches and not export_mismatches),
                "binding_mismatches": binding_mismatches,
                "artifact_mismatches": artifact_mismatches,
                "export_mismatches": export_mismatches,
            },
            "freshness": {
                "result_current": False,
                "changed_bound_inputs": input_changes,
                "requires_explicit_solve": True,
            },
            "field_playback": {
                "available": not playback_removed_at,
                "removed_at": playback_removed_at,
                "message": FIELD_PLAYBACK_REMOVED_REASON if playback_removed_at else None,
            },
        }

    def _load_comparable_run(self, project_slug: str, run_id: str) -> dict[str, Any]:
        loaded = self.load_run(project_slug, run_id)
        integrity = loaded.get("integrity")
        if not isinstance(integrity, Mapping) or integrity.get("valid") is not True:
            raise SolveWorkspaceError(
                "The stored run failed its integrity check and cannot be compared."
            )
        return loaded

    def load_run_comparison_field(self, project_slug: str, run_id: str) -> dict[str, Any]:
        """Read the inline snapshot on demand, including after playback retention."""
        loaded = self._load_comparable_run(project_slug, run_id)
        plot = loaded["result"].get("field_line_plot")
        if not isinstance(plot, Mapping) or not plot:
            raise FileNotFoundError("A field snapshot was not recorded for this run.")
        return dict(plot)

    def load_run_comparison(self, project_slug: str, run_id: str) -> dict[str, Any]:
        """Load the compact, immutable subset used by the public comparison UI."""

        loaded = self._load_comparable_run(project_slug, run_id)

        run = Path(loaded["saved_run"]["path"])
        manifest = loaded["manifest"]
        if not isinstance(manifest, Mapping):
            raise SolveWorkspaceError("The stored run manifest is invalid.")

        report_summary = json.loads(
            self.resolve_artifact(project_slug, run_id, "report/summary.json").read_text(encoding="utf-8")
        )
        waveforms: dict[str, dict[str, dict[int, float]]] = {
            "torque_waveform": {},
            "back_emf_waveform": {},
            "cogging_waveform": {},
        }
        with self.resolve_artifact(project_slug, run_id, "report/report.csv").open(
            "r",
            encoding="utf-8",
            newline="",
        ) as report_csv:
            next(report_csv, None)  # report schema preamble
            for row in csv.DictReader(report_csv):
                section = row.get("section", "")
                if section not in waveforms:
                    continue
                field = row.get("field", "")
                try:
                    sample_index = int(row.get("sample_index", ""))
                    value = float(row.get("value", ""))
                except (TypeError, ValueError):
                    continue
                waveforms[section].setdefault(field, {})[sample_index] = value

        compact_waveforms: dict[str, dict[str, list[float]] | None] = {}
        required_fields = {
            "torque_waveform": ("electrical_angle_deg", "torque_Nm"),
            "back_emf_waveform": ("electrical_angle_deg", "phase_a_V", "phase_b_V", "phase_c_V"),
        }
        for section, fields in waveforms.items():
            result_field = (
                "cogging_torque_waveform"
                if section == "cogging_waveform"
                else section
            )
            # Unrequested analyses have no CSV rows. Keep their required
            # arrays empty, matching the full saved-result contract.
            if section == "cogging_waveform" and not fields:
                compact_waveforms[result_field] = None
                continue
            waveform = {field: [] for field in required_fields.get(section, ())}
            waveform.update({
                field: [values[index] for index in sorted(values)]
                for field, values in fields.items()
            })
            compact_waveforms[result_field] = waveform

        # Read the integrity-bound request as recorded. Parsing it through today's
        # MotorConfig would fill missing historical inputs with current defaults.
        request = loaded.get("request")
        request = request if isinstance(request, Mapping) else {}
        resolved = request.get("resolved_config")
        submitted = request.get("submitted")
        submitted = submitted if isinstance(submitted, Mapping) else {}
        result_metadata = loaded.get("result", {}).get("solve_metadata", {})
        result_metadata = result_metadata if isinstance(result_metadata, Mapping) else {}
        setup = result_metadata.get("run_setup")
        inputs = {
            "config": deepcopy(dict(resolved)) if isinstance(resolved, Mapping) else None,
            "solver": submitted.get("solver") if isinstance(submitted.get("solver"), str) else None,
            "solver_name": result_metadata.get("solver_name"),
            "run_setup": {
                key: deepcopy(setup[key])
                for key in ("id", "name", "version", "kind", "includes_numerics")
                if key in setup
            } if isinstance(setup, Mapping) else None,
        }

        result = loaded["result"]
        analysis = result.get("torque_speed_analysis")
        # Omit the map grid and efficiency matrices: envelopes are already stored,
        # and comparison must never evaluate a new drive request.
        drive = {
            key: deepcopy(analysis[key])
            for key in ("status", "status_reason", "settings", "envelope")
            if key in analysis
        } if isinstance(analysis, Mapping) else None
        plot = result.get("field_line_plot")
        snapshot = isinstance(plot, Mapping) and bool(plot)
        angle = plot.get("angle_deg") if snapshot else None
        snapshot_angle = angle if isinstance(angle, (int, float)) and not isinstance(angle, bool) and math.isfinite(angle) else None
        frames = []
        retained = {artifact.get("relative_path") for artifact in manifest.get("artifacts", [])
                    if isinstance(artifact, Mapping) and not artifact.get("removed_at")}
        for frame in result.get("field_line_frames") or []:
            if not isinstance(frame, Mapping):
                continue
            artifact = frame.get("full_field_frame_artifact") or frame.get("field_frame_artifact")
            artifact_id = artifact.get("artifact_id") if isinstance(artifact, Mapping) else None
            angle = frame.get("angle_deg")
            if not isinstance(artifact_id, str) or not isinstance(angle, (int, float)) or isinstance(angle, bool) or not math.isfinite(angle):
                continue
            try:
                project, saved_run, relative = run_artifact_location(artifact_id)
            except (ValueError, SolveWorkspaceError):
                continue
            if (project, saved_run) == (project_slug, run_id) and relative in retained:
                frames.append({"angle_deg": angle, "artifact_id": artifact_id})

        return {
            "schema_version": RUN_MANIFEST_SCHEMA,
            "project_name": manifest.get("project_name"),
            "inputs": inputs,
            "fields": {"frames": frames, "snapshot_available": snapshot, "snapshot_angle_deg": snapshot_angle,
                       "playback_removed": bool(loaded.get("field_playback", {}).get("removed_at"))},
            "result": {
                "summary": report_summary.get("summary", {}),
                "solve_metadata": report_summary.get("solve_metadata", {}),
                "torque_speed_analysis": drive,
                **compact_waveforms,
            },
            "saved_run": RunLocation(
                project_slug,
                run_id,
                run,
                completed_at=(
                    str(manifest.get("completed_at"))
                    if manifest.get("completed_at")
                    else None
                ),
            ).public_record(),
        }

    def resolve_export(
        self,
        project_slug: str,
        run_id: str,
        export_name: str,
    ) -> Path:
        """Resolve a verified export from an exact, complete run schema."""

        if export_name not in {"pdf", "csv", "package"}:
            raise SolveWorkspaceError("unsupported run export")
        loaded = self.load_run(project_slug, run_id)
        manifest = loaded["manifest"]
        if manifest.get("schema_version") != RUN_MANIFEST_SCHEMA:
            raise SolveWorkspaceError(
                "This stored run uses an older manifest. Open its project and start a new analysis to migrate it before exporting."
            )
        integrity = loaded.get("integrity")
        if not isinstance(integrity, Mapping) or integrity.get("valid") is not True:
            raise SolveWorkspaceError(
                "The stored run failed its integrity check. Restore the missing artifact or start a new analysis before exporting."
            )
        exports = manifest.get("exports")
        if export_name == "package" and isinstance(exports, Mapping) and exports.get("package_mode") == PACKAGE_MODE_ON_DEMAND:
            return self._build_package_export(project_slug, run_id, manifest)
        files = manifest.get("files")
        relative = files.get(export_name) if isinstance(files, Mapping) else None
        if not isinstance(relative, str):
            raise SolveWorkspaceError(
                f"This stored run has no {export_name} export. Open its project and start a new analysis to create the current export set."
            )
        try:
            return self.resolve_artifact(project_slug, run_id, relative)
        except FileNotFoundError as exc:
            raise SolveWorkspaceError(
                f"The stored {export_name} export is missing. Open the project and start a new analysis to rebuild the immutable run."
            ) from exc

    @property
    def export_scratch_root(self) -> Path:
        """Where download-only exports are built; outside ``solves`` and its budget."""

        return self.root / "exports"

    def is_export_scratch(self, path: Path) -> bool:
        return _inside(self.export_scratch_root, path)

    def _build_package_export(self, project_slug: str, run_id: str, manifest: Mapping[str, Any]) -> Path:
        """Build a verified run's replay package into a temporary file.

        The caller (the download route) deletes it once sent. ZIP entries carry
        the run's completion time, so the same run always gives the same bytes.
        """

        run = self.resolve_run(project_slug, run_id)
        scratch = self.export_scratch_root
        self._require_safe_path(scratch)
        scratch.mkdir(parents=True, exist_ok=True)
        # A download interrupted before cleanup leaves its file; drop old ones.
        cutoff = datetime.now(timezone.utc).timestamp() - EXPORT_SCRATCH_MAX_AGE_S
        for stale in scratch.glob("*.zip"):
            try:
                if stale.stat().st_mtime < cutoff:
                    stale.unlink()
            except OSError:
                continue
        target = scratch / f"{project_slug}-{run_id}-{uuid.uuid4().hex[:8]}.zip"
        try:
            write_replayable_run_package(
                run,
                target,
                completed_at=str(manifest.get("completed_at") or ""),
            )
        except BaseException:
            target.unlink(missing_ok=True)
            raise
        return target

    def list_runs(self, *, include_partial: bool = True) -> list[dict[str, Any]]:
        self._require_safe_path(self.solves_root)
        if not self.solves_root.is_dir():
            return []
        records: list[dict[str, Any]] = []
        for project_root in self.solves_root.iterdir():
            if not project_root.is_dir() or not _SAFE_SEGMENT_RE.fullmatch(project_root.name) or not _inside(self.solves_root, project_root):
                continue
            for run in project_root.iterdir():
                is_partial = run.name.startswith(".") and run.name.endswith(".partial")
                if is_partial and not include_partial:
                    continue
                if not run.is_dir() or not _inside(self.solves_root, run):
                    continue
                run_id = run.name[1:-8] if is_partial else run.name
                if not _SAFE_SEGMENT_RE.fullmatch(run_id):
                    continue
                manifest_path = run / "manifest.json"
                try:
                    self._require_safe_path(manifest_path)
                    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
                except (OSError, json.JSONDecodeError, SolveWorkspaceError):
                    continue
                provenance = manifest.get("provenance")
                solver_name = (
                    provenance.get("solver_name")
                    if isinstance(provenance, Mapping)
                    else None
                )
                record = {
                    "project_slug": project_root.name,
                    "run_id": run_id,
                    "path": str(run.resolve()),
                    "size_bytes": _directory_size_bytes(run),
                    "status": manifest.get("status", "unknown"),
                    "project_name": manifest.get("project_name"),
                    "started_at": manifest.get("started_at"),
                    "completed_at": manifest.get("completed_at"),
                }
                if isinstance(solver_name, str) and solver_name:
                    record["solver_name"] = solver_name
                # List the saved label without loading large results or today's profile library.
                try:
                    request_path = run / "request.json"
                    self._require_safe_path(request_path)
                    request = json.loads(request_path.read_text(encoding="utf-8"))
                    bindings = manifest.get("bindings")
                    if (isinstance(request, Mapping) and isinstance(bindings, Mapping)
                            and bindings.get("resolved_request_sha256") == _sha256_json(request)):
                        submitted = request.get("submitted")
                        setup = _submitted_run_setup(submitted) if isinstance(submitted, Mapping) else None
                        if setup is not None:
                            record["run_setup"] = setup
                        if record["status"] == "complete":
                            point = _run_operating_point(request)
                            if point:
                                record["operating_point"] = point
                except (OSError, ValueError, SolveWorkspaceError):
                    pass  # Historical or damaged requests remain listable without a setup label.
                # The design's setup-library scope outlives edits, unlike the slug that unnamed
                # designs share, so Compare with previous run keeps to one design.
                try:
                    project_path = run / PROJECT_FILE_NAME
                    self._require_safe_path(project_path)
                    project = json.loads(project_path.read_text(encoding="utf-8"))
                    bindings = manifest.get("bindings")
                    setups = project.get("run_setups") if isinstance(project, Mapping) else None
                    if (isinstance(bindings, Mapping) and isinstance(setups, Mapping)
                            and isinstance(setups.get("scope"), str)
                            and bindings.get("project_sha256") == _sha256_json(project)):
                        record["design_scope"] = setups["scope"]
                except (OSError, ValueError, SolveWorkspaceError):
                    pass  # Older runs have no setup library and stay listable without a scope.
                retention = manifest.get("retention")
                if isinstance(retention, Mapping) and retention.get("field_playback_removed_at"):
                    record["field_playback_removed_at"] = retention["field_playback_removed_at"]
                if record["status"] == "complete":
                    # What a list row shows of a run, from its small report summary; the large result is not opened.
                    try:
                        report_path = run / "report" / "summary.json"
                        self._require_safe_path(report_path)
                        headline = _cached_run_headline(report_path)
                        if headline:
                            record["headline"] = headline
                    except (OSError, ValueError, SolveWorkspaceError):
                        pass  # A run without a readable summary stays listable without its numbers.
                records.append(record)
        return sorted(
            records,
            key=lambda record: str(record.get("started_at") or ""),
            reverse=True,
        )

    def delete_run(
        self,
        project_slug: str,
        run_id: str,
        *,
        confirmation: str,
    ) -> None:
        if confirmation != run_id:
            raise SolveWorkspaceError("run deletion confirmation does not match")
        run = self.resolve_run(project_slug, run_id, include_partial=True)
        if not _inside(self.solves_root, run):
            raise SolveWorkspaceError("solve run escapes configured root")
        if _is_active_partial(run):
            raise SolveWorkspaceError(
                "an active solve run cannot be deleted; cancel it before deleting its incomplete data"
            )
        shutil.rmtree(run)
        shutil.rmtree(run_playback_dir(project_slug, run_id), ignore_errors=True)

    def open_run_folder(self, project_slug: str, run_id: str) -> Path:
        run = self.resolve_run(project_slug, run_id)
        system = platform.system()
        if system == "Windows":
            if not hasattr(os, "startfile"):
                raise SolveWorkspaceError("opening folders is unavailable on this platform")
            os.startfile(str(run))  # type: ignore[attr-defined]
        elif system == "Darwin":
            subprocess.Popen(["open", str(run)])
        else:
            subprocess.Popen(["xdg-open", str(run)])
        return run


def resolve_run_artifact_id(
    artifact_id: str,
    *,
    workspace: SolveWorkspace | None = None,
) -> Path:
    project_slug, run_id, relative_path = _decode_run_artifact_id(artifact_id)
    return (workspace or SolveWorkspace()).resolve_artifact(
        project_slug,
        run_id,
        relative_path,
    )
