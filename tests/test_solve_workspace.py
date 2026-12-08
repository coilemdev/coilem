"""Contracts for durable local solve storage and containment."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from copy import deepcopy
from pathlib import Path
from types import SimpleNamespace

import pytest

from backend import field_artifacts
from backend.field_composition import (
    clear_armature_field_cache,
    clear_pm_field_cache,
    solve_armature_field_sweep,
    solve_pm_field_sweep,
)
from backend.models import MotorConfig
from backend.solve_workspace import (
    RUN_ARTIFACT_PREFIX,
    RUN_MANIFEST_SCHEMA,
    SolveWorkspace,
    SolveWorkspaceCapacityError,
    SolveWorkspaceError,
    resolve_run_artifact_id,
    user_data_root,
)
from backend.solver import Magneto2DSolver, _prune_solve_cache

VALID_CONFIG = json.loads(Path("tests/fixtures/spm_4p12s_simple.json").read_text(encoding="utf-8"))


def _result(artifact_id: str | None = None) -> dict:
    result = {
        "summary": {
            "avg_torque_Nm": 4.25,
            "torque_ripple_pct": 2.0,
        },
        "torque_waveform": {
            "electrical_angle_deg": [0.0, 30.0],
            "torque_Nm": [4.2, 4.3],
        },
        "back_emf_waveform": {
            "electrical_angle_deg": [0.0, 30.0],
            "phase_a_V": [0.0, 1.0],
            "phase_b_V": [-0.5, -0.5],
            "phase_c_V": [0.5, -0.5],
        },
        "solve_metadata": {
            "solver_name": "magneto2d-rust-0.3.2",
            "mesh_element_count": 1200,
            "rotor_positions": 2,
        },
    }
    if artifact_id is not None:
        result["field_line_frames"] = [
            {
                "angle_deg": 0.0,
                "field_frame_artifact": {"artifact_id": artifact_id},
            }
        ]
    return result


def test_user_data_root_honors_explicit_override(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    configured = tmp_path / "portable-data"
    monkeypatch.setenv("COILEM_USER_DATA_ROOT", str(configured))

    assert user_data_root() == configured.resolve()


def test_solver_cache_lives_under_the_user_data_root(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    monkeypatch.setenv("COILEM_USER_DATA_ROOT", str(tmp_path / "data"))

    cache_dir = Magneto2DSolver._prepare_solve_cache_dir()
    assert cache_dir is not None
    assert cache_dir.parent == (tmp_path / "data" / "solve_cache").resolve()

    artifact = field_artifacts.write_field_line_frame_artifact(
        {"angle_deg": 0.0},
        cache_dir,
        pos_idx=0,
        elec_angle_deg=0.0,
    )
    assert artifact is not None
    resolved = field_artifacts.resolve_solve_cache_artifact_id(artifact["artifact_id"])
    assert resolved.is_file()
    assert artifact["relative_path"] == resolved.relative_to(cache_dir.parent).as_posix()


def _write_cache_dir(root: Path, name: str, size: int, mtime: int) -> Path:
    cache_dir = root / name
    cache_dir.mkdir(parents=True)
    (cache_dir / "sweep_report.json").write_bytes(b"x" * size)
    os.utime(cache_dir, (mtime, mtime))
    return cache_dir


def test_solver_cache_pruning_honors_byte_budget_and_keeps_newest(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    root = tmp_path / "solve_cache"
    newest = _write_cache_dir(root, "magneto2d-4", 300, 4_000)
    second = _write_cache_dir(root, "magneto2d-3", 300, 3_000)
    third = _write_cache_dir(root, "magneto2d-2", 300, 2_000)
    small_oldest = _write_cache_dir(root, "magneto2d-1", 50, 1_000)
    unrelated = _write_cache_dir(root, "other-cache", 5_000, 500)

    monkeypatch.setenv("COILEM_SOLVE_CACHE_MAX_BYTES", "700")
    _prune_solve_cache(root)
    assert {path.name for path in root.iterdir()} == {
        newest.name,
        second.name,
        small_oldest.name,
        unrelated.name,
    }
    assert not third.exists()

    # The newest dir survives even when it alone exceeds the budget.
    monkeypatch.setenv("COILEM_SOLVE_CACHE_MAX_BYTES", "100")
    _prune_solve_cache(root)
    assert {path.name for path in root.iterdir()} == {newest.name, unrelated.name}


def test_solver_cache_pruning_keeps_at_most_ten_dirs(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    root = tmp_path / "solve_cache"
    for index in range(12):
        _write_cache_dir(root, f"magneto2d-{index:02d}", 1, 1_000 + index)
    monkeypatch.delenv("COILEM_SOLVE_CACHE_MAX_BYTES", raising=False)

    _prune_solve_cache(root)

    assert sorted(path.name for path in root.iterdir()) == [f"magneto2d-{index:02d}" for index in range(2, 12)]


@pytest.fixture
def empty_field_composition_caches():
    clear_armature_field_cache()
    clear_pm_field_cache()
    yield
    clear_armature_field_cache()
    clear_pm_field_cache()


@pytest.mark.parametrize("solve_sweep", [solve_armature_field_sweep, solve_pm_field_sweep])
def test_field_composition_cache_recomputes_after_its_artifacts_are_pruned(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    empty_field_composition_caches: None,
    solve_sweep,
) -> None:
    monkeypatch.setenv("COILEM_USER_DATA_ROOT", str(tmp_path / "data"))
    config = MotorConfig.model_validate(VALID_CONFIG)
    cache_dirs: list[Path] = []

    class FrameWritingSolver:
        def solve(self, _config, **_kwargs):
            cache_dir = Magneto2DSolver._prepare_solve_cache_dir()
            assert cache_dir is not None
            cache_dirs.append(cache_dir)
            frame = {"angle_deg": 0.0, "contour_levels": [{"segments_mm": [[[0.0, 0.0], [1.0, 1.0]]]}]}
            frame["field_frame_artifact"] = field_artifacts.write_field_line_frame_artifact(
                frame,
                cache_dir,
                pos_idx=0,
                elec_angle_deg=0.0,
            )
            return SimpleNamespace(field_line_frames=[frame])

    assert solve_sweep(config, solver_factory=FrameWritingSolver)["cache_hit"] is False
    assert solve_sweep(config, solver_factory=FrameWritingSolver)["cache_hit"] is True
    assert len(cache_dirs) == 1

    # Rolling solve-cache cleanup removes whole magneto2d-* directories.
    shutil.rmtree(cache_dirs[0])
    refreshed = solve_sweep(config, solver_factory=FrameWritingSolver)

    assert refreshed["cache_hit"] is False
    assert len(cache_dirs) == 2
    artifact_id = refreshed["frames"][0]["field_frame_artifact"]["artifact_id"]
    assert field_artifacts.resolve_solve_cache_artifact_id(artifact_id).is_file()


@pytest.mark.parametrize("linked_level", ["project", "solves"])
def test_begin_run_rejects_workspace_symlink_escape_without_writing_outside(
    tmp_path: Path,
    linked_level: str,
) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    workspace.root.mkdir()
    outside = tmp_path / "outside"
    outside.mkdir()
    sentinel = outside / "existing-user-file.txt"
    sentinel.write_text("preserve existing user data", encoding="utf-8")
    if linked_level == "project":
        workspace.solves_root.mkdir()
        link = workspace.solves_root / "test-project"
    else:
        link = workspace.solves_root
    try:
        link.symlink_to(outside, target_is_directory=True)
    except OSError as exc:
        pytest.skip(f"Symlink creation unavailable on this platform: {exc}")

    with pytest.raises(SolveWorkspaceError):
        workspace.begin_run(
            project_name="test-project",
            config=VALID_CONFIG,
            submitted_request={"config": VALID_CONFIG},
        )

    assert list(outside.iterdir()) == [sentinel]
    assert sentinel.read_text(encoding="utf-8") == "preserve existing user data"
    assert link.is_symlink()


@pytest.mark.parametrize("project_extension", [".coilem", ".openem"])
def test_complete_run_is_atomic_replayable_and_integrity_bound(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    project_extension: str,
) -> None:
    cache_artifact = tmp_path / "cache" / "field_line_frames" / "frame.json.gz"
    cache_artifact.parent.mkdir(parents=True)
    cache_artifact.write_bytes(b"durable-field-frame")
    monkeypatch.setattr(
        "backend.solve_workspace.resolve_solve_cache_artifact_id",
        lambda _artifact_id: cache_artifact,
    )
    workspace = SolveWorkspace(tmp_path / "data")
    request = {
        "config": deepcopy(VALID_CONFIG),
        "solve_mesh_key_sha256": "a" * 64,
    }

    writer = workspace.begin_run(
        project_name=f"My Motor{project_extension}",
        config=VALID_CONFIG,
        submitted_request=request,
    )

    assert writer.partial_path.is_dir()
    assert not writer.final_path.exists()
    running = json.loads((writer.partial_path / "manifest.json").read_text(encoding="utf-8"))
    assert running["status"] == "running"

    result = _result("cache-frame")
    result["cogging_torque_waveform"] = {
        "electrical_angle_deg": [0.0, 15.0],
        "torque_Nm": [-0.1, 0.1],
    }
    location = writer.complete(result)

    assert location.path == writer.final_path
    assert location.path.is_dir()
    assert not writer.partial_path.exists()
    assert {
        "manifest.json",
        "project.coilem",
        "request.json",
        "result.json",
        "material.json",
        "report",
        "artifacts",
    } <= {path.name for path in location.path.iterdir()}
    assert (location.path / "report" / "report.pdf").is_file()
    assert (location.path / "report" / "report.csv").is_file()
    # The replay package is built when it is downloaded, not stored with the run.
    assert not (location.path / "report" / "run-package.zip").exists()

    # A fresh workspace instance is the application-restart boundary.
    loaded = SolveWorkspace(tmp_path / "data").load_run(
        location.project_slug,
        location.run_id,
    )
    assert loaded["schema_version"] == RUN_MANIFEST_SCHEMA
    assert loaded["integrity"] == {
        "valid": True,
        "binding_mismatches": [],
        "artifact_mismatches": [],
        "export_mismatches": [],
    }

    comparison = SolveWorkspace(tmp_path / "data").load_run_comparison(
        location.project_slug,
        location.run_id,
    )
    assert comparison["project_name"] == f"My Motor{project_extension}"
    assert "parity_identity" not in comparison
    assert comparison["result"]["summary"]["avg_torque_Nm"] == 4.25
    assert comparison["result"]["torque_waveform"] == {
        "electrical_angle_deg": [0.0, 30.0],
        "torque_Nm": [4.2, 4.3],
    }
    assert comparison["result"]["back_emf_waveform"]["phase_a_V"] == [0.0, 1.0]
    # The CSV adds the mechanical angle for the design's two pole pairs (#185).
    assert comparison["result"]["cogging_torque_waveform"] == {
        "electrical_angle_deg": [0.0, 15.0],
        "mechanical_angle_deg": [0.0, 7.5],
        "torque_Nm": [-0.1, 0.1],
    }
    assert "field_line_frames" not in comparison["result"]
    assert loaded["freshness"]["result_current"] is False
    assert loaded["freshness"]["requires_explicit_solve"] is True
    assert loaded["saved_run"]["completed_at"] == loaded["manifest"]["completed_at"]

    project = loaded["project"]
    assert project["name"] == "My Motor"
    assert location.project_slug == "my-motor"
    assert loaded["manifest"]["files"]["project"] == "project.coilem"
    assert project["openem_schema_version"] == 4
    replayed = MotorConfig.model_validate(project)
    resolved = MotorConfig.model_validate(loaded["request"]["resolved_config"])
    assert replayed.model_dump(mode="json") == resolved.model_dump(mode="json")

    retained = loaded["result"]["field_line_frames"][0]["field_frame_artifact"]
    assert retained["artifact_id"].startswith(RUN_ARTIFACT_PREFIX)
    assert retained["relative_path"].startswith("artifacts/")
    # The name and the record carry the hash of the bytes stored, and no
    # temporary copy is left behind.
    record = next(item for item in loaded["manifest"]["artifacts"] if item["relative_path"] == retained["relative_path"])
    assert record["sha256"] == hashlib.sha256(b"durable-field-frame").hexdigest()
    assert retained["relative_path"].startswith(f"artifacts/0001-{record['sha256'][:12]}")
    assert not list((location.path / "artifacts").glob(".*"))
    monkeypatch.setenv("COILEM_USER_DATA_ROOT", str(tmp_path / "data"))
    assert resolve_run_artifact_id(retained["artifact_id"]).read_bytes() == (b"durable-field-frame")


def test_load_run_keeps_legacy_openem_projects_replayable(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    # Create an immutable run with the previous writer's filename and package.
    with monkeypatch.context() as legacy_writer:
        legacy_writer.setattr("backend.solve_workspace.PROJECT_FILE_NAME", "project.openem")
        writer = workspace.begin_run(
            project_name="Legacy motor.openem",
            config=VALID_CONFIG,
            submitted_request={"config": VALID_CONFIG},
        )
        location = writer.complete(_result())

    loaded = SolveWorkspace(tmp_path / "data").load_run(location.project_slug, location.run_id)
    assert loaded["project"]["name"] == "Legacy motor"
    assert loaded["manifest"]["files"]["project"] == "project.openem"
    assert loaded["integrity"]["valid"] is True
    assert (location.path / "project.openem").is_file()
    assert not (location.path / "project.coilem").exists()


def test_comparison_loads_pre_v4_run_without_parity_migration(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """A v3 arc run and an explicit v4 legacy replay are the same problem."""

    old_config = MotorConfig.model_validate(json.loads(
        Path("references/benchmark_configs/validation_ipm_14p_flat_buried_large.openem").read_text(encoding="utf-8")
    )).model_dump(mode="json")
    old_config["rotor"].pop("flat_buried_magnet_shape", None)
    project = {
        "openem_schema_version": 3,
        "openem_version": "0.1.3",
        "name": "legacy-flat-ipm",
        **deepcopy(old_config),
    }
    request = {
        "schema_version": "coilem.solve_request.v1",
        "submitted": {"config": deepcopy(old_config)},
        "resolved_config": deepcopy(old_config),
    }
    result = {"summary": {}, "solve_metadata": {}}
    workspace = SolveWorkspace(tmp_path / "data")
    run = workspace.solves_root / "legacy-flat-ipm" / "run-v3"
    (run / "report").mkdir(parents=True)
    (run / "material.json").write_text(
        json.dumps({"records": []}), encoding="utf-8"
    )
    (run / "report" / "summary.json").write_text(
        json.dumps(result), encoding="utf-8"
    )
    (run / "report" / "report.csv").write_text(
        "# coilem.report_csv.v1\nsection,field,sample_index,value\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(
        workspace,
        "load_run",
        lambda _project_slug, _run_id: {
            "integrity": {"valid": True},
            "saved_run": {"path": str(run)},
            "manifest": {"project_name": "legacy-flat-ipm"},
            "project": project,
            "request": request,
            "result": result,
        },
    )

    stored = workspace.load_run_comparison("legacy-flat-ipm", "run-v3")
    assert stored["project_name"] == "legacy-flat-ipm"
    assert stored["result"]["summary"] == {}
    assert "parity_identity" not in stored
    assert stored["inputs"]["config"] == old_config
    assert "flat_buried_magnet_shape" not in stored["inputs"]["config"]["rotor"]
    assert stored["inputs"]["run_setup"] is None
    assert stored["inputs"]["solver"] is None


def test_comparison_inputs_are_immutable_resolved_settings_and_recorded_setup(tmp_path: Path) -> None:
    config = deepcopy(VALID_CONFIG)
    config["rotor"]["magnet_thickness_mm"] = 4.5
    label = {"id": "setup-1", "name": "Report", "version": 2, "kind": "user", "includes_numerics": True}
    workspace = SolveWorkspace(tmp_path / "data")
    writer = workspace.begin_run(
        project_name="input-differences", config=config,
        submitted_request={"config": config, "solver": "magneto2d", "run_setup": label},
    )
    result = _result("cache-frame")
    result["solve_metadata"]["run_setup"] = deepcopy(label)
    location = writer.complete(result)
    config["rotor"]["magnet_thickness_mm"] = 99
    result["solve_metadata"]["run_setup"]["name"] = "Later rename"
    compared = workspace.load_run_comparison(location.project_slug, location.run_id)
    assert compared["inputs"]["config"]["rotor"]["magnet_thickness_mm"] == 4.5
    assert compared["inputs"]["solver"] == "magneto2d"
    assert compared["inputs"]["run_setup"] == label
    assert "run_setups" not in compared["inputs"]
    compared["inputs"]["run_setup"]["name"] = "UI edit"
    assert workspace.load_run_comparison(location.project_slug, location.run_id)["inputs"]["run_setup"] == label
    assert workspace.list_runs()[0]["run_setup"] == label
    # The picker only needs the small recorded request, not large result data.
    (location.path / "result.json").write_text("unreadable result", encoding="utf-8")
    assert workspace.list_runs()[0]["run_setup"] == label
    request_path = location.path / "request.json"
    request = json.loads(request_path.read_text(encoding="utf-8"))
    request["submitted"]["run_setup"]["name"] = "Unbound edit"
    request_path.write_text(json.dumps(request), encoding="utf-8")
    listed = workspace.list_runs()[0]
    assert "run_setup" not in listed
    assert "design_scope" not in listed  # No setup library was submitted with this run.
    assert listed["run_id"] == location.run_id


def test_run_list_carries_each_finished_run_s_drive_and_headline_numbers(tmp_path: Path) -> None:
    config = deepcopy(VALID_CONFIG)
    config["solve_params"] = {**config.get("solve_params", {}), "current_amplitude_A": 30, "current_amplitude_convention": "rms",
                              "rated_speed_rpm": 2400, "current_angle_deg": 0}
    workspace = SolveWorkspace(tmp_path / "data")
    writer = workspace.begin_run(project_name="headline", config=config, submitted_request={"config": config, "solver": "magneto2d"})
    result = _result("cache-frame")
    result["summary"].update({"back_emf_fundamental_V": 31.2, "solve_time_s": 9.6, "cogging": {"peak_to_peak_Nm": 0.004},
                              "loss_breakdown": {"efficiency_pct": 95.2, "copper_loss_W": 40.0}})
    location = writer.complete(result)

    listed = workspace.list_runs()[0]
    assert listed["headline"] == {"mean_torque_Nm": 4.25, "back_emf_fundamental_V": 31.2, "cogging_peak_to_peak_Nm": 0.004,
                                  "efficiency_pct": 95.2, "solve_time_s": 9.6}
    point = listed["operating_point"]
    assert (point["current_A"], point["current_convention"], point["speed_rpm"], point["current_angle_deg"]) == (30.0, "rms", 2400.0, 0.0)

    # The numbers come from the small report summary: the large result is never opened for the list.
    (location.path / "result.json").write_text("unreadable result", encoding="utf-8")
    assert workspace.list_runs()[0]["headline"] == listed["headline"]
    # A torque recorded for a run with no loaded sweep is not a result, and nonsense is left out.
    summary_path = location.path / "report" / "summary.json"
    report = json.loads(summary_path.read_text(encoding="utf-8"))
    report["solve_metadata"] = {**(report.get("solve_metadata") or {}), "torque_sweep_computed": False}
    report["summary"]["back_emf_fundamental_V"] = float("nan")
    summary_path.write_text(json.dumps(report), encoding="utf-8")
    trimmed = workspace.list_runs()[0]["headline"]
    assert "mean_torque_Nm" not in trimmed and "back_emf_fundamental_V" not in trimmed and trimmed["efficiency_pct"] == 95.2
    # A damaged summary leaves the run listed without its numbers; a changed request loses its drive too.
    summary_path.write_text("{", encoding="utf-8")
    damaged = workspace.list_runs()[0]
    assert "headline" not in damaged and damaged["run_id"] == location.run_id and "operating_point" in damaged
    request_path = location.path / "request.json"
    request = json.loads(request_path.read_text(encoding="utf-8"))
    request["resolved_config"]["solve_params"]["rated_speed_rpm"] = 9999
    request_path.write_text(json.dumps(request), encoding="utf-8")
    assert "operating_point" not in workspace.list_runs()[0]


def test_failed_run_remains_explicit_partial_diagnostic(tmp_path: Path) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    writer = workspace.begin_run(
        project_name="failure",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )

    writer.fail(error_code="SOLVE_FAILED", message="controlled failure")

    assert not writer.final_path.exists()
    assert writer.partial_path.is_dir()
    manifest = json.loads((writer.partial_path / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["status"] == "failed"
    assert manifest["failure"]["message"] == "controlled failure"
    assert workspace.list_runs() == [
        {
            "project_slug": "failure",
            "run_id": writer.run_id,
            "path": str(writer.partial_path.resolve()),
            "size_bytes": workspace.usage_bytes(),
            "status": "failed",
            "project_name": "failure",
            "started_at": manifest["started_at"],
            "completed_at": None,
        }
    ]
    with pytest.raises(FileNotFoundError):
        workspace.load_run("failure", writer.run_id)


def test_failed_partial_can_be_deleted_to_recover_workspace_capacity(
    tmp_path: Path,
) -> None:
    root = tmp_path / "data"
    workspace = SolveWorkspace(root)
    writer = workspace.begin_run(
        project_name="recoverable",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )
    writer.fail(error_code="SOLVE_FAILED", message="controlled failure")
    used_bytes = workspace.usage_bytes()
    limited = SolveWorkspace(root, max_bytes=used_bytes)

    listed = limited.list_runs()
    assert listed[0]["size_bytes"] == used_bytes
    assert limited.storage_policy()["accepting_new_runs"] is False
    with pytest.raises(SolveWorkspaceCapacityError, match="size limit"):
        limited.begin_run(
            project_name="blocked",
            config=VALID_CONFIG,
            submitted_request={"config": VALID_CONFIG},
        )

    limited.delete_run(
        listed[0]["project_slug"],
        listed[0]["run_id"],
        confirmation=listed[0]["run_id"],
    )

    assert limited.storage_policy()["accepting_new_runs"] is True
    retry = limited.begin_run(
        project_name="retry",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )
    assert retry.partial_path.is_dir()


def test_active_partial_cannot_be_deleted_until_writer_is_closed(
    tmp_path: Path,
) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    writer = workspace.begin_run(
        project_name="active-run",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )

    with pytest.raises(SolveWorkspaceError, match="active solve run"):
        workspace.delete_run(
            writer.project_slug,
            writer.run_id,
            confirmation=writer.run_id,
        )
    assert writer.partial_path.is_dir()

    writer.fail(error_code="SOLVER_CANCELLED", message="cancelled", cancelled=True)
    workspace.delete_run(
        writer.project_slug,
        writer.run_id,
        confirmation=writer.run_id,
    )
    assert not writer.partial_path.exists()


def test_cancelled_run_never_appears_complete(tmp_path: Path) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    writer = workspace.begin_run(
        project_name="cancelled",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )

    writer.fail(
        error_code="SOLVER_CANCELLED",
        message="Solve cancelled by user.",
        cancelled=True,
    )

    manifest = json.loads((writer.partial_path / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["status"] == "cancelled"
    assert not writer.final_path.exists()


def test_runs_never_overwrite_and_delete_requires_exact_confirmation(
    tmp_path: Path,
) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    first_writer = workspace.begin_run(
        project_name="repeat",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )
    first = first_writer.complete(_result())
    second_writer = workspace.begin_run(
        project_name="repeat",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )
    second = second_writer.complete(_result())

    assert first.run_id != second.run_id
    assert first.path.is_dir() and second.path.is_dir()

    with pytest.raises(SolveWorkspaceError, match="confirmation"):
        workspace.delete_run(
            first.project_slug,
            first.run_id,
            confirmation=second.run_id,
        )
    assert first.path.is_dir()
    workspace.delete_run(
        first.project_slug,
        first.run_id,
        confirmation=first.run_id,
    )
    assert not first.path.exists()
    assert second.path.is_dir()


@pytest.mark.parametrize(
    ("project_slug", "run_id"),
    [
        ("..", "valid"),
        ("valid", ".."),
        ("project/escape", "valid"),
        ("valid", "run/escape"),
    ],
)
def test_run_resolution_rejects_traversal(
    tmp_path: Path,
    project_slug: str,
    run_id: str,
) -> None:
    with pytest.raises(SolveWorkspaceError):
        SolveWorkspace(tmp_path / "data").resolve_run(
            project_slug,
            run_id,
            include_partial=True,
        )


def test_run_listing_ignores_symlinks_outside_root(tmp_path: Path) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    outside_run = tmp_path / "outside" / "project" / "run"
    outside_run.mkdir(parents=True)
    (outside_run / "manifest.json").write_text(
        json.dumps({"status": "complete"}),
        encoding="utf-8",
    )
    workspace.solves_root.mkdir(parents=True)
    (workspace.solves_root / "escaped").symlink_to(
        outside_run.parent,
        target_is_directory=True,
    )

    assert workspace.list_runs() == []


def test_load_reports_tampered_bound_file(tmp_path: Path) -> None:
    workspace = SolveWorkspace(tmp_path / "data")
    writer = workspace.begin_run(
        project_name="tamper",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )
    location = writer.complete(_result())
    request_path = location.path / "request.json"
    request = json.loads(request_path.read_text(encoding="utf-8"))
    request["resolved_config"]["solve_params"]["rated_speed_rpm"] += 1
    request_path.write_text(json.dumps(request), encoding="utf-8")

    loaded = workspace.load_run(location.project_slug, location.run_id)

    assert loaded["integrity"]["valid"] is False
    assert loaded["integrity"]["binding_mismatches"] == ["resolved_request_sha256"]
    with pytest.raises(SolveWorkspaceError, match="integrity check"):
        workspace.load_run_comparison(location.project_slug, location.run_id)
    with pytest.raises(SolveWorkspaceError, match="integrity check"):
        workspace.load_run_comparison_field(location.project_slug, location.run_id)


def test_comparison_projects_saved_envelopes_and_lazy_field_snapshots(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import gzip

    from fastapi import FastAPI
    from fastapi.testclient import TestClient

    from backend.public_routes import runs

    monkeypatch.setattr("backend.solve_workspace.build_public_run_pdf", lambda **_: b"%PDF comparison fixture")
    plot = {"angle_deg": 15.0, "nodes_mm": [[0, 0], [1, 0], [0, 1]], "triangles": [[0, 1, 2]],
            "regions": ["stator"], "element_b_mag_t": [1.2], "contour_levels": [], "az_min": 0,
            "az_max": 1, "n_pole_pitches": 1, "total_span_deg": 360, "private_path": "must-not-be-exposed"}
    artifact = tmp_path / "frame.json.gz"
    artifact.write_bytes(gzip.compress(json.dumps({"field_line_frame": plot}).encode()))
    monkeypatch.setattr("backend.solve_workspace.resolve_solve_cache_artifact_id", lambda _: artifact)
    result = _result("cache-frame")
    result["field_line_frames"][0]["angle_deg"] = 15.0
    result["field_line_frames"][0]["field_frame_artifact"]["schema_version"] = field_artifacts.FIELD_LINE_FRAME_ARTIFACT_SCHEMA
    result["field_line_plot"] = plot
    result["torque_speed_analysis"] = {"status": "complete", "settings": {"preset": "preview", "control": "mtpa"},
        "envelope": {"status": "experimental", "status_reason": "Recorded envelope reason.", "curves": []},
        "map": {"points": ["omitted-grid"]}, "efficiency_map": {"efficiency_pct": [[90]]}, "torque_agreement_pct": [100]}
    workspace = SolveWorkspace(tmp_path / "data")
    location = workspace.begin_run(project_name="comparison views", config=VALID_CONFIG, submitted_request={"config": VALID_CONFIG}).complete(result)
    before = (location.path / "result.json").read_bytes()
    compact = workspace.load_run_comparison(location.project_slug, location.run_id)
    drive = compact["result"]["torque_speed_analysis"]
    assert set(drive) == {"status", "settings", "envelope"}
    assert drive["envelope"] == result["torque_speed_analysis"]["envelope"]
    assert compact["fields"]["snapshot_available"] is True
    assert compact["fields"]["snapshot_angle_deg"] == 15.0
    assert compact["fields"]["playback_removed"] is False
    frames = compact["fields"]["frames"]
    assert len(frames) == 1 and frames[0]["angle_deg"] == 15.0
    assert frames[0]["artifact_id"].startswith(RUN_ARTIFACT_PREFIX)
    assert "field_line_plot" not in compact["result"]
    assert "private_path" not in json.dumps(compact)

    monkeypatch.setattr(runs, "SolveWorkspace", lambda: workspace)
    app = FastAPI()
    app.include_router(runs.router)
    client = TestClient(app)
    path = f"/runs/{location.project_slug}/{location.run_id}/comparison/field"
    response = client.get(path)
    assert response.status_code == 200
    assert response.json()["field_line_frame"]["element_b_mag_t"] == [1.2]
    assert "private_path" not in response.text
    # Retention removes numerical frames, but the immutable inline snapshot remains.
    manifest = json.loads((location.path / "manifest.json").read_text())
    workspace._remove_field_playback(location.path, manifest)
    retained = workspace.load_run_comparison(location.project_slug, location.run_id)
    assert retained["fields"] == {"frames": [], "snapshot_available": True, "snapshot_angle_deg": 15.0, "playback_removed": True}
    assert client.get(path).status_code == 200
    assert (location.path / "result.json").read_bytes() == before


def test_comparison_missing_map_and_snapshot_do_not_gain_defaults(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("backend.solve_workspace.build_public_run_pdf", lambda **_: b"%PDF comparison fixture")
    workspace = SolveWorkspace(tmp_path / "data")
    location = workspace.begin_run(project_name="historical", config=VALID_CONFIG, submitted_request={"config": VALID_CONFIG}).complete(_result())
    compact = workspace.load_run_comparison(location.project_slug, location.run_id)
    assert compact["result"]["torque_speed_analysis"] is None
    assert compact["fields"] == {"frames": [], "snapshot_available": False, "snapshot_angle_deg": None, "playback_removed": False}
    with pytest.raises(FileNotFoundError, match="not recorded"):
        workspace.load_run_comparison_field(location.project_slug, location.run_id)


@pytest.mark.parametrize("analysis", ["torque", "back-emf", "losses"])
def test_comparison_keeps_required_arrays_for_unrequested_analyses(tmp_path: Path, analysis: str) -> None:
    config = json.loads(json.dumps(VALID_CONFIG))
    config["solve_options"] = {"torque_sweep": analysis == "torque", "back_emf": analysis == "back-emf", "losses_efficiency": analysis == "losses"}
    result = _result()
    if analysis != "torque":
        result["torque_waveform"] = {"electrical_angle_deg": [], "torque_Nm": []}
        result["summary"].update(avg_torque_Nm=None, torque_ripple_pct=None)
    if analysis != "back-emf":
        result["back_emf_waveform"] = {"electrical_angle_deg": [], "phase_a_V": [], "phase_b_V": [], "phase_c_V": []}
    workspace = SolveWorkspace(tmp_path / "data")
    location = workspace.begin_run(project_name=analysis, config=config, submitted_request={"config": config}).complete(result)
    saved_before = (location.path / "result.json").read_bytes()
    compared = workspace.load_run_comparison(location.project_slug, location.run_id)["result"]
    assert compared["torque_waveform"] == result["torque_waveform"]
    assert compared["back_emf_waveform"] == result["back_emf_waveform"]
    assert compared["cogging_torque_waveform"] is None
    assert (location.path / "result.json").read_bytes() == saved_before


def test_workspace_quota_refuses_to_publish_oversized_run(tmp_path: Path) -> None:
    workspace = SolveWorkspace(tmp_path / "data", max_bytes=1)
    writer = workspace.begin_run(
        project_name="quota",
        config=VALID_CONFIG,
        submitted_request={"config": VALID_CONFIG},
    )

    with pytest.raises(SolveWorkspaceError, match="size limit"):
        writer.complete(_result())

    assert not writer.final_path.exists()
    manifest = json.loads((writer.partial_path / "manifest.json").read_text(encoding="utf-8"))
    assert manifest["status"] == "failed"
    assert manifest["failure"]["error_code"] == "RUN_STORAGE_LIMIT"
    assert not (writer.partial_path / "result.json").exists()


def test_run_setups_are_portable_snapshots_with_immutable_result_labels(tmp_path: Path) -> None:
    workspace = SolveWorkspace(tmp_path / "profiles")
    label = {"id": "user-rated", "version": 1, "name": "Rated load", "kind": "user", "includes_numerics": False}
    setups = {"schema": 1, "scope": "motor-1", "profiles": [], "activeId": None, "activeVersion": None}
    submitted = {"config": deepcopy(VALID_CONFIG), "run_setup": label, "run_setups": setups}
    writer = workspace.begin_run(project_name="Motor", config=VALID_CONFIG, submitted_request=submitted)
    # A later edit in the caller must not relabel an in-flight or saved solve.
    label["version"] = 2
    label["name"] = "Renamed load"
    setups["scope"] = "another-motor"
    original = _result()
    location = writer.complete(original)
    loaded = workspace.load_run(location.project_slug, location.run_id)
    assert loaded["integrity"]["valid"] is True
    assert loaded["result"]["solve_metadata"]["run_setup"]["name"] == "Rated load"
    assert loaded["result"]["solve_metadata"]["run_setup"]["version"] == 1
    assert loaded["request"]["submitted"]["run_setup"]["version"] == 1
    assert loaded["project"]["run_setups"]["scope"] == "motor-1"
    assert workspace.list_runs()[0]["design_scope"] == "motor-1"
    # The library is stored once, in the project snapshot; the request keeps only the label.
    assert "run_setups" not in loaded["request"]["submitted"]
    assert loaded["request"]["resolved_config"] == VALID_CONFIG
    assert "run_setup" not in original["solve_metadata"]


@pytest.mark.parametrize("label", [None, {"id": "invalid", "version": True}])
def test_custom_runs_do_not_inherit_cached_setup_labels(tmp_path: Path, label) -> None:
    workspace = SolveWorkspace(tmp_path / "custom")
    writer = workspace.begin_run(project_name="Custom", config=VALID_CONFIG,
                                 submitted_request={"config": VALID_CONFIG, "run_setup": label})
    cached = _result()
    cached["solve_metadata"]["run_setup"] = {"id": "obsolete", "version": 9, "name": "Other run"}
    location = writer.complete(cached)
    loaded = workspace.load_run(location.project_slug, location.run_id)
    assert loaded["integrity"]["valid"] is True
    assert "run_setup" not in loaded["result"]["solve_metadata"]
    assert "run_setups" not in loaded["project"]


def test_setup_metadata_does_not_change_resolved_physics() -> None:
    from backend.public_policy import PublicConfigError, parse_public_solve_request

    before, _, _ = parse_public_solve_request({"config": VALID_CONFIG})
    after, _, _ = parse_public_solve_request({
        "config": VALID_CONFIG, "run_setup": {"name": "An arbitrary display label"},
        "run_setups": {"schema": 1, "profiles": []},
    })
    assert before.model_dump() == after.model_dump()
    with pytest.raises(PublicConfigError, match="must be an object"):
        parse_public_solve_request({"config": VALID_CONFIG, "run_setup": "invalid"})


def test_unreadable_setup_library_never_blocks_a_run(tmp_path: Path) -> None:
    workspace = SolveWorkspace(tmp_path / "nan")
    setups = {"schema": 1, "scope": "motor-1", "profiles": [float("nan")]}
    writer = workspace.begin_run(project_name="Motor", config=VALID_CONFIG,
                                 submitted_request={"config": VALID_CONFIG, "run_setups": setups})
    location = writer.complete(_result())
    loaded = workspace.load_run(location.project_slug, location.run_id)
    assert loaded["integrity"]["valid"] is True
    assert "run_setups" not in loaded["project"]


@pytest.mark.parametrize(
    ("name", "value", "message"),
    [
        ("run_setups", {"schema": 1, "scope": "s", "profiles": [float("nan")]}, "finite"),
        ("run_setup", {"id": "a", "version": float("inf")}, "finite"),
        ("run_setups", {"schema": 1, "scope": "s", "profiles": ["x" * (256 * 1024)]}, "too large"),
        ("run_setup", {"name": "x" * 5000}, "too large"),
        # A lone surrogate (JSON "\\ud800") is valid JSON but not UTF-8 text: a validation error, not a 500.
        ("run_setup", {"name": "Rated \ud800"}, "valid text"),
        ("run_setups", {"schema": 1, "scope": "s", "profiles": [{"name": "\ud800"}]}, "valid text"),
    ],
)
def test_setup_metadata_must_be_finite_bounded_json(name: str, value: dict, message: str) -> None:
    from backend.public_policy import PublicConfigError, parse_public_solve_request

    with pytest.raises(PublicConfigError, match=message):
        parse_public_solve_request({"config": VALID_CONFIG, name: value})


def test_run_list_reads_each_run_summary_once_until_it_changes(tmp_path: Path, monkeypatch) -> None:
    import os

    from backend import solve_workspace

    workspace = SolveWorkspace(tmp_path / "data")
    config = deepcopy(VALID_CONFIG)
    writer = workspace.begin_run(project_name="cached", config=config, submitted_request={"config": config, "solver": "magneto2d"})
    location = writer.complete(_result("cache-frame"))
    solve_workspace._RUN_HEADLINE_CACHE.clear()
    reads = []
    real = solve_workspace._run_headline
    monkeypatch.setattr(solve_workspace, "_run_headline", lambda report: reads.append(1) or real(report))
    first = workspace.list_runs()[0]["headline"]
    first["mean_torque_Nm"] = -1  # A caller's change must not reach the cached numbers.
    assert workspace.list_runs()[0]["headline"]["mean_torque_Nm"] == 4.25
    assert len(reads) == 1, "the second and third listings do not read the summary again"
    summary = location.path / "report" / "summary.json"
    report = json.loads(summary.read_text(encoding="utf-8"))
    summary.write_text(json.dumps(report) + " ", encoding="utf-8")
    os.utime(summary, ns=(summary.stat().st_atime_ns, summary.stat().st_mtime_ns + 1_000_000))
    workspace.list_runs()
    assert len(reads) == 2, "a changed summary is read again"
