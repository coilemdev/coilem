"""Lesson 22: the arm joint routes' payloads."""

from __future__ import annotations

import math
from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from backend.public_routes import tutorials


def _curve(limit: str, stall: float) -> SimpleNamespace:
    return SimpleNamespace(
        limit=limit, speed_rpm=[0.0, 500.0, 1500.0], torque_Nm=[stall, stall, 0.0],
        power_W=[0.0, stall * 52.36, 0.0], base_speed_rpm=500.0, max_speed_rpm=1500.0, peak_power_W=stall * 52.36,
    )


def _envelope() -> SimpleNamespace:
    return SimpleNamespace(curves=[_curve("continuous", 2.0), _curve("peak", 5.0)], phase_resistance_ohm=0.05)


def _efficiency() -> SimpleNamespace:
    return SimpleNamespace(
        speed_rpm=[500.0, 1000.0], torque_Nm=[1.0, 2.0, 5.0],
        efficiency_pct=[[80.0, 85.0], [78.0, 82.0], [60.0, None]],
        copper_loss_W=[[4.0, 4.0], [16.0, 16.0], [100.0, None]],
        iron_loss_W=[[1.0, 2.0], [1.0, 2.0], [1.0, None]],
    )


def test_design_payload_keeps_both_curves_and_the_whole_map() -> None:
    config = tutorials._arm_joint_config(20.0, 72, 5.0)
    payload = tutorials._arm_joint_payload(_efficiency(), _envelope(), (20.0, 72), 5.0, 5.0, config)
    assert (payload["stack_mm"], payload["turns"]) == (20.0, 72)
    assert payload["bus_V"] == 24.0
    assert payload["controller_current_rms_A"] == 15.0
    assert payload["continuous"]["stall_torque_Nm"] == 2.0
    assert payload["continuous"]["phase_current_rms_A"] == 5.0
    # The burst is at the controller's limit, and its part of the map is kept.
    assert payload["peak"]["phase_current_rms_A"] == 15.0
    assert payload["torque_Nm"] == [1.0, 2.0, 5.0]
    assert payload["copper_loss_W"][2] == [100.0, None]
    assert payload["Kt_Nm_per_A_rms"] == pytest.approx(0.4)
    # Km: torque over the square root of the copper heat, 3 x 5^2 x 0.05 = 3.75 W.
    assert payload["Km_Nm_per_sqrt_W"] == pytest.approx(2.0 / math.sqrt(3.75))
    assert payload["rotor_inertia_kg_m2"] == pytest.approx(tutorials._layout_rotor_inertia_kg_m2(config))


def test_design_payload_refuses_an_envelope_without_both_curves() -> None:
    config = tutorials._arm_joint_config(20.0, 72, 5.0)
    burst_only = SimpleNamespace(curves=[_curve("peak", 5.0)], phase_resistance_ohm=0.05)
    with pytest.raises(ValueError):
        tutorials._arm_joint_payload(_efficiency(), burst_only, (20.0, 72), 5.0, 5.0, config)


def test_design_config_changes_only_the_length_and_the_turns() -> None:
    base = tutorials._layout_config("inrunner", 5.0)
    short = tutorials._arm_joint_config(10.0, 72, 5.0)
    assert short.stator.stack_length_mm == 10.0
    assert short.winding.turns_per_coil == 72
    assert short.stator.OD_mm == base.stator.OD_mm
    assert short.stator.slot_count == base.stator.slot_count
    assert short.rotor.pole_count == base.rotor.pole_count
    # A quarter of the length is a quarter of the rotor to turn.
    assert tutorials._layout_rotor_inertia_kg_m2(short) == pytest.approx(
        tutorials._layout_rotor_inertia_kg_m2(tutorials._arm_joint_config(40.0, 36, 5.0)) / 4.0
    )


def test_only_the_lengths_and_windings_on_offer_are_solved() -> None:
    assert tutorials._arm_joint_key(20.0, 36) == (20.0, 36)
    with pytest.raises(HTTPException):
        tutorials._arm_joint_key(30.0, 36)
    with pytest.raises(HTTPException):
        tutorials._arm_joint_key(20.0, 50)


def test_still_air_holds_less_than_a_fan() -> None:
    still, _ = tutorials._arm_joint_continuous(40.0, 36)
    fan, _ = tutorials._layout_continuous("inrunner")
    assert 0.0 < still < fan
    # Twice the turns of half the wire carry half the current for the same heat.
    rewound, _ = tutorials._arm_joint_continuous(40.0, 72)
    assert rewound == pytest.approx(still / 2.0, rel=0.02)


def test_motor_payload_reads_torque_per_amp_and_km() -> None:
    config = tutorials._arm_joint_config(10.0, 36, 10.0)
    thermal = SimpleNamespace(copper_feedback=SimpleNamespace(copper_loss_W=17.0), nodes={})
    payload = tutorials._arm_joint_motor_payload(10.0, 36, 10.0, 1.2, 0.04, thermal, config)
    assert payload["Kt_Nm_per_A_rms"] == pytest.approx(0.12)
    assert payload["Km_Nm_per_sqrt_W"] == pytest.approx(1.2 / math.sqrt(12.0))
    assert payload["all_day_heat_W"] == 17.0
    assert payload["housing_C"] is None


def test_arm_joint_routes_are_on_the_public_allowlist() -> None:
    from backend import public_main

    source = open(public_main.__file__, encoding="utf-8").read()
    assert '"/tutorials/arm-joint/motors"' in source
    assert '"/tutorials/arm-joint/solve"' in source
