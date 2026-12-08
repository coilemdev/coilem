"""The units primer's coil: a straight coil in air, solved by Magneto2D.

The coil is the one that stands in for Lesson 1's magnet: 36 mm long with a
12 mm opening. Cut along its axis it is two thin strips of winding, current
out of the page along the top and into it along the bottom. The solver takes
what any 2D field solve takes for a coil: its ampere-turns, spread evenly over
the winding area. So 10 turns at 4 A and 40 turns at 1 A are the same problem,
which is the point the primer makes.

The solve goes through the solver's generic field mode, so the fixture lives
here and not in the solver.
"""

from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Literal

from backend import fast_json
from backend.field_lines import generate_contour_segments
from backend.gmsh_solver import _GMSH_API_LOCK, GMSH_AVAILABLE, _extract_gmsh_triangles, gmsh, initialize_gmsh
from backend.magneto2d_adapter import Magneto2DExecutionError, ensure_magneto2d_binary
from backend.tutorial_fields import (
    _DOMAIN_X_MAX_MM,
    _DOMAIN_X_MIN_MM,
    _DOMAIN_Y_MAX_MM,
    _DOMAIN_Y_MIN_MM,
    _TEACHING_SMOOTHING_PASSES,
    _cached_teaching_mesh,
    _contour_payload,
    _outer_boundary_nodes,
    _run_teaching_solver,
    _teaching_mesh_sizes,
)

COIL_LENGTH_MM = 36.0
COIL_OPENING_MM = 12.0
COIL_WINDING_THICKNESS_MM = 2.0
COIL_MAX_AMPERE_TURNS = 240.0
# Flux between neighbouring field lines, per metre of depth. Fixed, so a
# stronger coil draws more lines: 40 ampere-turns puts about five through it.
COIL_FIELD_LINE_STEP_WB_PER_M = 2.4e-6
_CENTRE_PROBE_RADIUS_MM = 2.0

_HALF_LENGTH_MM = COIL_LENGTH_MM / 2.0
_INNER_Y_MM = COIL_OPENING_MM / 2.0
_OUTER_Y_MM = _INNER_Y_MM + COIL_WINDING_THICKNESS_MM


def _coil_region(x_mm: float, y_mm: float) -> str:
    if abs(x_mm) <= _HALF_LENGTH_MM and _INNER_Y_MM <= abs(y_mm) <= _OUTER_Y_MM:
        return "tooth_coil_out" if y_mm > 0 else "tooth_coil_in"
    return "air"


@_cached_teaching_mesh
def _build_coil_field_gmsh_mesh(*, mesh_density: Literal["coarse", "normal", "fine"] = "normal") -> dict[str, Any]:
    """Mesh the teaching domain with the two winding strips, refined at their edges."""

    if not GMSH_AVAILABLE:
        raise Magneto2DExecutionError("Coil-field meshing requires the Gmsh Python package; no synthetic grid fallback is used.")

    _, far_lc_mm, edge_lc_mm, influence_mm = _teaching_mesh_sizes(mesh_density)
    with _GMSH_API_LOCK:
        initialize_gmsh()
        try:
            gmsh.option.setNumber("General.Terminal", 0)
            gmsh.option.setNumber("Mesh.Algorithm", 6)
            gmsh.option.setNumber("Mesh.ElementOrder", 1)
            gmsh.option.setNumber("Mesh.RecombineAll", 0)
            gmsh.option.setNumber("Mesh.Smoothing", _TEACHING_SMOOTHING_PASSES)
            gmsh.model.add("openem_coil_field_teaching")

            domain = gmsh.model.occ.addRectangle(
                _DOMAIN_X_MIN_MM,
                _DOMAIN_Y_MIN_MM,
                0.0,
                _DOMAIN_X_MAX_MM - _DOMAIN_X_MIN_MM,
                _DOMAIN_Y_MAX_MM - _DOMAIN_Y_MIN_MM,
            )
            top = gmsh.model.occ.addRectangle(-_HALF_LENGTH_MM, _INNER_Y_MM, 0.0, COIL_LENGTH_MM, COIL_WINDING_THICKNESS_MM)
            bottom = gmsh.model.occ.addRectangle(-_HALF_LENGTH_MM, -_OUTER_Y_MM, 0.0, COIL_LENGTH_MM, COIL_WINDING_THICKNESS_MM)
            gmsh.model.occ.fragment([(2, domain)], [(2, top), (2, bottom)])
            gmsh.model.occ.synchronize()

            coil_curves: list[int] = []
            for _dim, tag in gmsh.model.getEntities(1):
                x_min, y_min, _z_min, x_max, y_max, _z_max = gmsh.model.getBoundingBox(1, tag)
                if (
                    x_min >= -_HALF_LENGTH_MM - 1.0e-5
                    and x_max <= _HALF_LENGTH_MM + 1.0e-5
                    and y_min >= -_OUTER_Y_MM - 1.0e-5
                    and y_max <= _OUTER_Y_MM + 1.0e-5
                ):
                    coil_curves.append(int(tag))
            if not coil_curves:
                raise Magneto2DExecutionError("Gmsh did not preserve the winding boundaries required for refinement.")

            distance_field = gmsh.model.mesh.field.add("Distance")
            gmsh.model.mesh.field.setNumbers(distance_field, "CurvesList", coil_curves)
            gmsh.model.mesh.field.setNumber(distance_field, "Sampling", 180)
            threshold_field = gmsh.model.mesh.field.add("Threshold")
            gmsh.model.mesh.field.setNumber(threshold_field, "IField", distance_field)
            gmsh.model.mesh.field.setNumber(threshold_field, "SizeMin", edge_lc_mm * 1.6)
            gmsh.model.mesh.field.setNumber(threshold_field, "SizeMax", far_lc_mm)
            gmsh.model.mesh.field.setNumber(threshold_field, "DistMin", max(0.4, edge_lc_mm))
            gmsh.model.mesh.field.setNumber(threshold_field, "DistMax", influence_mm * 3.0)
            gmsh.model.mesh.field.setAsBackgroundMesh(threshold_field)
            gmsh.option.setNumber("Mesh.MeshSizeMin", edge_lc_mm)
            gmsh.option.setNumber("Mesh.MeshSizeMax", far_lc_mm)
            gmsh.option.setNumber("Mesh.MeshSizeFromPoints", 0)
            gmsh.option.setNumber("Mesh.MeshSizeFromCurvature", 0)
            gmsh.option.setNumber("Mesh.MeshSizeExtendFromBoundary", 0)
            gmsh.model.mesh.generate(2)
            nodes_mm, triangles = _extract_gmsh_triangles()
        except Magneto2DExecutionError:
            raise
        except Exception as exc:
            raise Magneto2DExecutionError(f"Coil-field Gmsh generation failed: {exc}") from exc
        finally:
            gmsh.finalize()

    boundary_nodes = _outer_boundary_nodes(nodes_mm)
    if not triangles or not boundary_nodes:
        raise Magneto2DExecutionError("Coil-field Gmsh mesh is missing triangles or outer boundary nodes.")
    return {
        "nodes_mm": nodes_mm,
        "triangles": triangles,
        "boundary_nodes": boundary_nodes,
        "source_detail": f"Gmsh {mesh_density} teaching domain with winding-edge refinement",
    }


def coil_field_line_levels(az_min: float, az_max: float) -> list[float]:
    """Every half-odd multiple of the fixed line step inside the solved range."""

    step = COIL_FIELD_LINE_STEP_WB_PER_M
    first = int(az_min // step) - 1
    last = int(az_max // step) + 1
    levels = [(index + 0.5) * step for index in range(first, last + 1)]
    return [level for level in levels if az_min < level < az_max]


def run_coil_field_fixture(
    *,
    ampere_turns: float = 40.0,
    mesh_density: Literal["coarse", "normal", "fine"] = "normal",
    runner: Any = subprocess.run,
) -> dict[str, Any]:
    """Solve the straight coil in air at the requested ampere-turns."""

    if not 0.0 < ampere_turns <= COIL_MAX_AMPERE_TURNS:
        raise ValueError(f"ampere_turns must be above 0 and at most {COIL_MAX_AMPERE_TURNS:g}")

    mesh = _build_coil_field_gmsh_mesh(mesh_density=mesh_density)
    nodes_mm: list[list[float]] = mesh["nodes_mm"]
    triangles: list[list[int]] = mesh["triangles"]
    winding_area_m2 = COIL_LENGTH_MM * COIL_WINDING_THICKNESS_MM * 1.0e-6
    current_density = ampere_turns / winding_area_m2

    regions: list[str] = []
    centroids: list[tuple[float, float]] = []
    elements: list[dict[str, Any]] = []
    for a, b, c in triangles:
        x_mm = (nodes_mm[a][0] + nodes_mm[b][0] + nodes_mm[c][0]) / 3.0
        y_mm = (nodes_mm[a][1] + nodes_mm[b][1] + nodes_mm[c][1]) / 3.0
        region = _coil_region(x_mm, y_mm)
        regions.append(region)
        centroids.append((x_mm, y_mm))
        sign = 1.0 if region == "tooth_coil_out" else -1.0 if region == "tooth_coil_in" else 0.0
        elements.append({"material_id": 0, "current_density_z_a_per_m2": sign * current_density})

    problem = {
        "kind": "magnetostatic_problem",
        "version": "1.0",
        "units": {"length": "mm"},
        "mesh": {"nodes": nodes_mm, "triangles": triangles},
        "materials": [{"kind": "linear", "mu_r": 1.0}],
        "elements": elements,
        "boundaries": {"dirichlet_az_zero_nodes": mesh["boundary_nodes"]},
    }

    executable = ensure_magneto2d_binary() if runner is subprocess.run else None
    with tempfile.TemporaryDirectory(prefix="openem_coil_field_") as tmp_dir:
        tmp_path = Path(tmp_dir)
        input_path = tmp_path / "problem.json"
        output_path = tmp_path / "report.json"
        input_path.write_bytes(fast_json.dumps_bytes(problem))
        completed = _run_teaching_solver(
            runner,
            [str(executable or "magneto2d"), str(input_path), "--mode", "field", "-o", str(output_path)],
            cwd=tmp_path,
        )
        if completed.returncode != 0:
            detail = (completed.stderr or completed.stdout or "unknown solver failure").strip()
            raise Magneto2DExecutionError(f"Coil-field solve failed: {detail}")
        if not output_path.exists():
            raise Magneto2DExecutionError("Coil-field solve produced no report")
        try:
            report: dict[str, Any] = fast_json.loads(output_path.read_bytes())
        except json.JSONDecodeError as exc:
            raise Magneto2DExecutionError("Coil-field solve returned invalid JSON") from exc

    solution = report["solution"]
    az_nodal: list[float] = solution["az_nodal"]
    fields: list[dict[str, float]] = solution["element_fields"]
    if len(az_nodal) != len(nodes_mm) or len(fields) != len(triangles):
        raise Magneto2DExecutionError("Coil-field solve returned a field that does not match its mesh")

    centre = [field["bx"] for field, (x_mm, y_mm) in zip(fields, centroids) if x_mm * x_mm + y_mm * y_mm <= _CENTRE_PROBE_RADIUS_MM**2]
    centre_b_t = sum(centre) / len(centre) if centre else 0.0
    # Flux through the coil's opening, per metre of depth: A_z across the opening at the mid-plane.
    az_min = min(az_nodal)
    az_max = max(az_nodal)
    contours = generate_contour_segments(nodes_mm, triangles, az_nodal, coil_field_line_levels(az_min, az_max))

    return {
        "schema_version": "openem.teaching_field.v1",
        "fixture": "coil_field",
        "solved": True,
        "ampere_turns": ampere_turns,
        "coil_length_mm": COIL_LENGTH_MM,
        "coil_opening_mm": COIL_OPENING_MM,
        "coil_winding_thickness_mm": COIL_WINDING_THICKNESS_MM,
        "centre_b_t": centre_b_t,
        "peak_b_t": max((field["b_mag"] for field in fields), default=0.0),
        "field_line_step_wb_per_m": COIL_FIELD_LINE_STEP_WB_PER_M,
        "config_summary": {
            "topology": "Straight coil in air",
            "slots": 0,
            "poles": 0,
            "stator_od_mm": _DOMAIN_X_MAX_MM - _DOMAIN_X_MIN_MM,
            "rotor_od_mm": 0.0,
            "magnet_thickness_mm": 0.0,
        },
        "mesh_info": {
            "num_nodes": len(nodes_mm),
            "num_triangles": len(triangles),
            "pole_pitch_deg": 360.0,
            "n_pole_pitches": 1,
            "total_span_deg": 360.0,
            "mesh_source": "gmsh",
            "mesh_source_detail": mesh["source_detail"],
        },
        "nodes_mm": nodes_mm,
        "triangles": triangles,
        "regions": regions,
        "n_pole_pitches": 1,
        "total_span_deg": 360.0,
        "generation_time_ms": 0,
        "az_nodal": az_nodal,
        "element_b_mag_t": [field["b_mag"] for field in fields],
        "element_bx_t": [field["bx"] for field in fields],
        "element_by_t": [field["by"] for field in fields],
        "contour_levels": [_contour_payload(contour) for contour in contours],
        "az_min": az_min,
        "az_max": az_max,
    }
