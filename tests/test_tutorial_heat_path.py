"""Lesson 16: the heat-path route's cooling cases, continuous current and payload."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.public_main import create_app
from backend.public_routes import tutorials

LIMIT_C = 140.0
CURVE = [(5.0, 0.7645), (20.0, 2.9846), (40.0, 5.5788)]


def _client() -> TestClient:
    return TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")


def test_inputs_change_only_the_housing_surface_and_the_slot_fill() -> None:
    still = tutorials._heat_path_inputs("still_air", False)
    forced = tutorials._heat_path_inputs("forced_air", False)
    potted = tutorials._heat_path_inputs("still_air", True)
    assert (still.housing_h_W_m2K, forced.housing_h_W_m2K) == (10.0, 50.0)
    assert (still.impregnation_k_W_mK, potted.impregnation_k_W_mK) == (0.2, 1.0)
    changed = {"cooling", "housing_h_W_m2K"}
    assert {k for k, v in forced.model_dump().items() if v != still.model_dump()[k]} == changed
    assert {k for k, v in potted.model_dump().items() if v != still.model_dump()[k]} == {"impregnation_k_W_mK"}


def test_a_held_load_heats_only_the_copper_and_the_path_cools_towards_the_air() -> None:
    result = tutorials._heat_path_estimate(10.0, tutorials._heat_path_inputs("still_air", False))
    assert result.status != "unavailable"
    assert result.copper_feedback is not None
    # All the heat is copper heat, and hot copper makes more of it than cold copper.
    assert result.total_heat_W == pytest.approx(result.copper_feedback.copper_loss_W)
    assert result.copper_feedback.copper_loss_W > result.copper_feedback.reference_copper_loss_W
    temperatures = [result.nodes[name].temperature_C for name in tutorials.HEAT_PATH_NODES]
    assert temperatures == sorted(temperatures, reverse=True)
    assert temperatures[-1] == tutorials.HEAT_PATH_AMBIENT_C
    # In still air the largest step is the last one, from the housing to the air.
    steps = [hot - cold for hot, cold in zip(temperatures, temperatures[1:])]
    assert steps.index(max(steps)) == len(steps) - 1


def test_continuous_current_brings_the_winding_to_its_limit() -> None:
    inputs = tutorials._heat_path_inputs("still_air", False)
    amps = tutorials._heat_path_continuous_current(inputs, LIMIT_C)
    assert amps == pytest.approx(11.1, abs=0.2)
    assert tutorials._heat_path_hottest_C(tutorials._heat_path_estimate(amps, inputs)) == pytest.approx(LIMIT_C, abs=0.1)


def test_the_weakest_step_decides_what_each_improvement_buys() -> None:
    def continuous(cooling: str, potted: bool) -> float:
        return tutorials._heat_path_continuous_current(tutorials._heat_path_inputs(cooling, potted), LIMIT_C)

    still, forced, liquid = (continuous(name, False) for name in ("still_air", "forced_air", "liquid_jacket"))
    potted_forced = continuous("forced_air", True)
    # Air on the housing helps a lot; ten times more cooling on top of it helps little.
    assert forced / still > 1.35
    assert liquid / forced < 1.2
    # Once the housing is cooled, the slot is the step to fix.
    assert potted_forced / forced > 1.35
    assert continuous("still_air", True) / still < 1.2


def test_torque_is_read_off_the_solved_curve() -> None:
    assert tutorials._heat_path_torque_Nm(5.0, CURVE) == pytest.approx(0.7645)
    assert tutorials._heat_path_torque_Nm(2.5, CURVE) == pytest.approx(0.7645 / 2)
    assert tutorials._heat_path_torque_Nm(12.5, CURVE) == pytest.approx((0.7645 + 2.9846) / 2)
    assert tutorials._heat_path_torque_Nm(60.0, CURVE) == pytest.approx(5.5788)


def test_route_reports_the_asked_point_and_the_continuous_one(monkeypatch: pytest.MonkeyPatch) -> None:
    async def solved(_gap: float, _magnet: float, _grade: str, _iron: float, amps: float) -> dict[str, float]:
        return {"avg_torque_Nm": dict(CURVE)[amps]}

    monkeypatch.setattr(tutorials, "magnet_circuit_solve", solved)
    response = _client().get("/tutorials/heat-path/solve?cooling=forced_air&potted=true&phase_current_a_rms=10")
    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["cooling"], body["potted"]) == ("forced_air", True)
    assert body["winding_limit_C"] == LIMIT_C
    assert body["path"] == ["winding", "teeth", "yoke", "housing", "ambient"]
    assert body["point"]["phase_current_rms_A"] == 10.0
    assert body["point"]["temperatures_C"]["ambient"] == 25.0
    continuous = body["continuous"]
    assert continuous["temperatures_C"]["winding"] == pytest.approx(LIMIT_C, abs=3.0)
    assert continuous["phase_current_rms_A"] > 20.0
    assert continuous["phase_resistance_ohm"] > continuous["phase_resistance_20C_ohm"]
    assert continuous["torque_Nm"] == pytest.approx(
        tutorials._heat_path_torque_Nm(continuous["phase_current_rms_A"], CURVE)
    )


def test_route_refuses_cooling_and_currents_off_the_list() -> None:
    client = _client()
    assert client.get("/tutorials/heat-path/solve?cooling=immersion").status_code == 422
    assert client.get("/tutorials/heat-path/solve?phase_current_a_rms=99").status_code == 422
