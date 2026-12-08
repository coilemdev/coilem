"""Lesson 20: the torque-speed route's battery, its two currents and its payload."""

from __future__ import annotations

import math
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.public_main import create_app
from backend.public_routes import tutorials


def _client() -> TestClient:
    return TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")


def test_bus_accepts_only_the_two_batteries() -> None:
    assert tutorials._speed_gear_bus(48) == 48.0
    assert tutorials._speed_gear_bus(24.0) == 24.0
    with pytest.raises(HTTPException) as raised:
        tutorials._speed_gear_bus(36)
    assert raised.value.status_code == 400


def test_limits_take_the_all_day_current_and_a_burst_of_three_times_it() -> None:
    limits = tutorials._speed_gear_limits(48.0, 10.0)
    assert limits.dc_bus_V == 48.0
    # The drive's limits are peak amperes; the lesson speaks in rms.
    assert limits.continuous_current_A == pytest.approx(10.0 * math.sqrt(2.0))
    assert limits.peak_current_A == pytest.approx(3.0 * 10.0 * math.sqrt(2.0))
    assert limits.max_speed_rpm == tutorials.SPEED_GEAR_MAX_RPM


def _curve(limit: str, torque: float) -> SimpleNamespace:
    return SimpleNamespace(
        limit=limit, speed_rpm=[0.0, 1000.0, 2000.0], torque_Nm=[torque, torque, torque / 2.0],
        power_W=[0.0, torque * 104.72, torque * 104.72], base_speed_rpm=1000.0, max_speed_rpm=3000.0,
        peak_power_W=torque * 104.72,
    )


def test_payload_gives_both_curves_with_their_corners() -> None:
    config = tutorials._layout_config("inrunner", 10.0)
    envelope = SimpleNamespace(curves=[_curve("peak", 20.0), _curve("continuous", 8.0)], phase_resistance_ohm=0.06)
    payload = tutorials._speed_gear_payload(envelope, 48.0, 10.0, config)
    assert payload["bus_V"] == 48.0
    assert (payload["slot_count"], payload["pole_count"]) == (12, 14)
    assert payload["continuous"]["stall_torque_Nm"] == 8.0
    assert payload["continuous"]["base_speed_rpm"] == 1000.0
    assert payload["continuous"]["phase_current_rms_A"] == 10.0
    assert payload["peak"]["phase_current_rms_A"] == pytest.approx(30.0)
    assert payload["peak"]["torque_Nm"] == [20.0, 20.0, 10.0]
    assert payload["phase_resistance_ohm"] == 0.06
    assert payload["rotor_inertia_kg_m2"] == pytest.approx(tutorials._layout_rotor_inertia_kg_m2(config))
    with pytest.raises(ValueError):
        only_peak = SimpleNamespace(curves=[_curve("peak", 20.0)], phase_resistance_ohm=0.06)
        tutorials._speed_gear_payload(only_peak, 48.0, 10.0, config)


def test_solve_route_refuses_another_battery() -> None:
    assert _client().get("/tutorials/speed-gear/solve?bus_v=36").status_code == 400


def test_geometry_route_draws_the_lesson_eighteen_inrunner() -> None:
    response = _client().get("/tutorials/speed-gear/geometry")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["motor"] == "inrunner"
    assert (body["config"]["stator"]["slot_count"], body["config"]["rotor"]["pole_count"]) == (12, 14)
