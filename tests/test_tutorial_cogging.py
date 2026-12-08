"""Lesson 19: the cogging routes' rotors and the curve they return."""

from __future__ import annotations

from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.public_main import create_app
from backend.public_routes import tutorials


def _client() -> TestClient:
    return TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")


def test_key_accepts_only_the_rotors_the_lesson_offers() -> None:
    assert tutorials._cogging_key(8, 74.0) == (8, 74.0)
    assert tutorials._cogging_key(8, 85.0) == (8, 85.0)
    for bad in ((12, 74.0), (14, 85.0), (8, 80.0)):
        with pytest.raises(HTTPException) as raised:
            tutorials._cogging_key(*bad)
        assert raised.value.status_code == 400


def test_config_is_the_twelve_slot_motor_swept_with_no_current() -> None:
    config = tutorials._cogging_config((8, 74.0))
    reference = tutorials._slots_poles_config((12, 8, 4.0), 0.0)
    assert (config.stator.slot_count, config.rotor.pole_count) == (12, 8)
    assert config.rotor.magnet_embrace == pytest.approx(reference.rotor.magnet_embrace)
    assert config.solve_params.current_amplitude_A == 0.0
    assert config.solve_options.cogging_torque is True
    assert config.solve_options.torque_sweep is False and config.solve_options.back_emf is False


def test_magnet_width_changes_only_the_magnets() -> None:
    base = tutorials._cogging_config((8, 74.0))
    wide = tutorials._cogging_config((8, 85.0))
    assert wide.rotor.magnet_embrace == pytest.approx(0.85)
    assert wide.rotor.magnet_width_mm == pytest.approx(base.rotor.magnet_width_mm * 85 / 74, rel=1e-3)
    assert wide.stator.model_dump() == base.stator.model_dump()
    assert wide.rotor.magnet_thickness_mm == base.rotor.magnet_thickness_mm


def test_payload_gives_the_curve_over_one_notch_in_shaft_degrees() -> None:
    result = SimpleNamespace(
        summary=SimpleNamespace(cogging=SimpleNamespace(
            period_mech_deg=15.0, period_elec_deg=60.0, fundamental_order=24, peak_to_peak_Nm=1.9,
        )),
        cogging_torque_waveform=SimpleNamespace(
            electrical_angle_deg=[0.0, 20.0, 40.0, 60.0], torque_Nm=[0.0, 0.95, -0.95, 0.0],
        ),
    )
    payload = tutorials._cogging_payload(result, (8, 74.0))
    # Four pole pairs: 60 electrical degrees is 15 degrees of the shaft.
    assert payload["mech_angle_deg"] == pytest.approx([0.0, 5.0, 10.0, 15.0])
    assert payload["notch_mech_deg"] == 15.0 and payload["notches_per_turn"] == 24
    # Twelve slots and eight poles share a factor of four: four magnets meet a slot together.
    assert payload["magnets_in_step"] == 4
    assert (payload["max_Nm"], payload["min_Nm"], payload["peak_to_peak_Nm"]) == (0.95, -0.95, 1.9)
    assert tutorials._cogging_payload(result, (14, 74.0))["magnets_in_step"] == 2
    with pytest.raises(ValueError):
        empty = SimpleNamespace(summary=SimpleNamespace(cogging=None), cogging_torque_waveform=None)
        tutorials._cogging_payload(empty, (8, 74.0))


def test_routes_refuse_a_rotor_off_the_list() -> None:
    client = _client()
    assert client.get("/tutorials/cogging/solve?poles=12").status_code == 400
    assert client.get("/tutorials/cogging/geometry?poles=8&magnet_arc_pct=90").status_code == 400


def test_geometry_route_draws_the_wider_magnets() -> None:
    client = _client()
    widths = {}
    for arc in (74, 85):
        response = client.get(f"/tutorials/cogging/geometry?poles=8&magnet_arc_pct={arc}")
        assert response.status_code == 200, response.text
        body = response.json()
        assert (body["config"]["stator"]["slot_count"], body["config"]["rotor"]["pole_count"]) == (12, 8)
        widths[arc] = body["config"]["rotor"]["magnet_width_mm"]
    assert widths[85] > widths[74]


def test_skew_slices_sit_either_side_of_the_middle() -> None:
    assert tutorials._skew_load_offsets_elec_deg("none") == [0.0]
    assert tutorials._skew_load_offsets_elec_deg("stepped") == pytest.approx([-20.0, 0.0, 20.0])
    assert tutorials._skew_load_offsets_elec_deg("full") == pytest.approx([-24.0, -12.0, 0.0, 12.0, 24.0])
    assert tutorials._skew_load_offsets_elec_deg("half") == pytest.approx([-12.0, -6.0, 0.0, 6.0, 12.0])
    with pytest.raises(HTTPException):
        tutorials._skew_load_offsets_elec_deg("double")


def test_skew_slice_sees_the_current_behind_by_its_own_offset() -> None:
    config = tutorials._skew_load_config(20.0, 7.0)
    assert config.solve_params.current_angle_deg == -20.0
    assert (config.stator.slot_count, config.rotor.pole_count) == (12, 8)
    assert config.solve_options.torque_sweep is True and config.solve_options.flux_density is False


def test_skew_payload_averages_the_shifted_slices() -> None:
    import math

    # 96 points in a cycle; a ripple that fits once into each 60-degree notch.
    def ripple(offset_deg: float) -> list[float]:
        return [2.0 + math.sin(math.radians(6.0 * (index * 3.75 - offset_deg))) for index in range(96)]

    # Slices whose curves are all the same: shifting each to its own place and
    # averaging three a third of a notch apart cancels the ripple.
    same = {offset: ripple(0.0) for offset in (-20.0, 0.0, 20.0)}
    stepped = tutorials._skew_load_payload("stepped", same)
    assert stepped["avg_torque_Nm"] == pytest.approx(2.0)
    assert stepped["peak_to_peak_Nm"] == pytest.approx(0.0, abs=0.02)
    assert stepped["slice_count"] == 3
    assert stepped["slice_offsets_mech_deg"] == pytest.approx([-5.0, 0.0, 5.0])
    straight = tutorials._skew_load_payload("none", same)
    assert straight["peak_to_peak_Nm"] == pytest.approx(2.0, abs=0.01)
    # One notch of the 8-pole motor is 15 degrees of the shaft, in 16 steps.
    assert len(straight["torque_Nm"]) == 17 and straight["mech_angle_deg"][-1] == pytest.approx(15.0)
    assert straight["torque_Nm"][0] == pytest.approx(straight["torque_Nm"][-1])


def test_skew_route_refuses_an_unknown_skew() -> None:
    assert _client().get("/tutorials/cogging/skew-load?skew=double").status_code == 422
