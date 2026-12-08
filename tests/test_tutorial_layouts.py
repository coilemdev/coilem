"""Lesson 18: the layout routes' four motors, their lever, inertia and payload."""

from __future__ import annotations

import math
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from backend.public_main import create_app
from backend.public_routes import tutorials


def _client() -> TestClient:
    return TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")


def test_inrunner_is_the_lesson_seventeen_motor() -> None:
    config = tutorials._layout_config("inrunner", 5.0)
    assert config.model_dump() == tutorials._slots_poles_config((12, 14, 4.0), 5.0).model_dump()
    assert config.rotor_layout != "outer"


def test_outrunner_fills_the_same_envelope_with_its_gap_further_out() -> None:
    inner = tutorials._layout_config("inrunner", 5.0)
    outer = tutorials._layout_config("outrunner", 5.0)
    assert outer.rotor_layout == "outer"
    assert outer.rotor.OD_mm == inner.stator.OD_mm == tutorials.LAYOUT_OUTER_DIAMETER_MM
    assert outer.stator.stack_length_mm == inner.stator.stack_length_mm
    assert (outer.stator.slot_count, outer.rotor.pole_count) == (12, 14)
    assert outer.winding.turns_per_coil == inner.winding.turns_per_coil
    assert outer.solve_params.current_amplitude_A == pytest.approx(5.0 * math.sqrt(2.0))
    # 4 mm shell, 4 mm magnet, 1 mm gap inside a 60 mm radius.
    assert outer.stator.OD_mm == pytest.approx(102.0)
    assert tutorials._layout_gap_radius_mm(outer) == pytest.approx(51.5)
    assert tutorials._layout_gap_radius_mm(inner) == pytest.approx(36.5)


def test_ring_layouts_leave_the_hole_and_bring_the_two_gaps_together() -> None:
    inner = tutorials._layout_config("ring_inrunner", 5.0)
    outer = tutorials._layout_config("ring_outrunner", 5.0)
    assert inner.rotor.ID_mm == outer.stator.ID_mm == tutorials.LAYOUT_RING_HOLE_MM
    assert inner.stator.OD_mm == outer.rotor.OD_mm == tutorials.LAYOUT_OUTER_DIAMETER_MM
    # Hole, 4 mm of rotor steel, 4 mm of magnet, then the gap.
    assert tutorials._layout_gap_radius_mm(inner) == pytest.approx(48.5)
    assert tutorials._layout_gap_radius_mm(outer) == pytest.approx(51.5)


def test_rotor_inertia_is_far_larger_with_the_rotor_outside() -> None:
    # A solid steel disc of radius 0.1 m, 0.1 m long: half its mass times r squared.
    disc = tutorials._ring_inertia_kg_m2(100.0, 0.0, 100.0, 7650.0)
    mass = 7650.0 * math.pi * 0.1**2 * 0.1
    assert disc == pytest.approx(0.5 * mass * 0.1**2)
    inner = tutorials._layout_rotor_inertia_kg_m2(tutorials._layout_config("inrunner", 5.0))
    outer = tutorials._layout_rotor_inertia_kg_m2(tutorials._layout_config("outrunner", 5.0))
    assert inner == pytest.approx(7.2e-4, rel=0.03)
    assert outer / inner == pytest.approx(3.3, abs=0.2)


def test_only_the_outrunner_drains_heat_through_a_mount() -> None:
    assert tutorials._layout_thermal_inputs("inrunner").mount_to_ambient_K_W is None
    outer = tutorials._layout_thermal_inputs("outrunner")
    assert outer.mount_to_ambient_K_W == tutorials.LAYOUT_MOUNT_TO_AMBIENT_K_W
    assert outer.cooling == "forced_air"


def test_the_inrunner_sheds_more_heat_at_its_limit() -> None:
    inner_amps, inner = tutorials._layout_continuous("inrunner")
    outer_amps, outer = tutorials._layout_continuous("outrunner")
    assert inner.copper_feedback is not None and outer.copper_feedback is not None
    assert inner.copper_feedback.copper_loss_W > 1.4 * outer.copper_feedback.copper_loss_W
    assert inner_amps > outer_amps
    assert "housing" in inner.nodes and "mount" in outer.nodes


def test_payload_reports_the_lever_the_inertia_and_torque_for_the_heat() -> None:
    config = tutorials._layout_config("outrunner", 5.0)
    # An outrunner's torque comes back negative; the payload reports its size.
    result = SimpleNamespace(summary=SimpleNamespace(avg_torque_Nm=-3.0), field_line_frames=None)
    winding = {"phase_resistance_ohm": 0.12, "slot_area_mm2": 125.0}
    payload = tutorials._layout_payload(result, "outrunner", "amps", config, 5.0, winding, {}, None)
    assert payload["avg_torque_Nm"] == 3.0
    assert payload["Kt_Nm_per_A_rms"] == pytest.approx(0.6)
    assert payload["copper_heat_W"] == pytest.approx(3 * 25 * 0.12)
    assert payload["Km_Nm_per_sqrt_W"] == pytest.approx(3.0 / math.sqrt(9.0))
    assert payload["total_slot_area_mm2"] == pytest.approx(1500.0)
    assert payload["outer_rotor"] is True and payload["gap_radius_mm"] == pytest.approx(51.5)
    assert payload["heat_shed_W"] is None and payload["stator_sink_C"] is None


def test_routes_refuse_what_the_lesson_does_not_offer() -> None:
    client = _client()
    assert client.get("/tutorials/layouts/solve?layout=axial").status_code == 422
    assert client.get("/tutorials/layouts/solve?drive=peak").status_code == 422
    assert client.get("/tutorials/layouts/solve?layout=ring_inrunner&drive=continuous").status_code == 400
    tutorials._LAYOUT_FRAMES.pop(("ring_outrunner", "heat"), None)
    assert client.get("/tutorials/layouts/playback?layout=ring_outrunner&drive=heat").status_code == 404


@pytest.mark.parametrize("layout", ["inrunner", "outrunner", "ring_inrunner", "ring_outrunner"])
def test_geometry_route_draws_each_layout(layout: str) -> None:
    response = _client().get(f"/tutorials/layouts/geometry?layout={layout}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["motor"] == ("outrunner" if "outrunner" in layout else "inrunner")
    assert (body["config"]["stator"]["slot_count"], body["config"]["rotor"]["pole_count"]) == (12, 14)
    assert body["geometry"]["metadata"]["winding_resistance"]["phase_resistance_ohm"] > 0
