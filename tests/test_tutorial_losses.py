"""Lesson 21: the losses route's payload."""

from __future__ import annotations

import math
from types import SimpleNamespace

import pytest

from backend.public_routes import tutorials


def _envelope(stall: float = 8.0) -> SimpleNamespace:
    curve = SimpleNamespace(
        limit="continuous", speed_rpm=[0.0, 1000.0, 3000.0], torque_Nm=[stall, stall, 0.0],
        power_W=[0.0, stall * 104.72, 0.0], base_speed_rpm=1000.0, max_speed_rpm=3000.0, peak_power_W=stall * 104.72,
    )
    return SimpleNamespace(curves=[curve], phase_resistance_ohm=0.06)


def _efficiency() -> SimpleNamespace:
    torques = [2.0, 6.0, 10.0, 14.0, 20.0]
    speeds = [500.0, 1000.0]
    return SimpleNamespace(
        speed_rpm=speeds, torque_Nm=torques,
        efficiency_pct=[[90.0, 92.0], [88.0, 91.0], [80.0, None], [70.0, None], [60.0, None]],
        copper_loss_W=[[4.0, 4.0], [36.0, 36.0], [100.0, None], [196.0, None], [400.0, None]],
        iron_loss_W=[[3.0, 6.0], [3.0, 6.0], [3.0, None], [3.0, None], [3.0, None]],
    )


def test_payload_keeps_the_all_day_region_and_leaves_the_burst_out() -> None:
    config = tutorials._layout_config("inrunner", 10.0)
    payload = tutorials._losses_payload(_efficiency(), _envelope(8.0), 10.0, config)
    # Rows up to 1.35 times the 8 N.m the motor holds all day.
    assert payload["torque_Nm"] == [2.0, 6.0, 10.0]
    assert payload["speed_rpm"] == [500.0, 1000.0]
    assert payload["copper_loss_W"] == [[4.0, 4.0], [36.0, 36.0], [100.0, None]]
    assert payload["iron_loss_W"][0] == [3.0, 6.0]
    assert payload["efficiency_pct"][2] == [80.0, None]
    assert payload["bus_V"] == 48.0
    assert payload["continuous"]["stall_torque_Nm"] == 8.0
    # Km: torque over the square root of the copper heat, 3 x 10^2 x 0.06 = 18 W.
    assert payload["Km_Nm_per_sqrt_W"] == pytest.approx(8.0 / math.sqrt(18.0))


def test_payload_refuses_a_map_with_no_all_day_region() -> None:
    config = tutorials._layout_config("inrunner", 10.0)
    with pytest.raises(ValueError):
        tutorials._losses_payload(_efficiency(), _envelope(1.0), 10.0, config)
    with pytest.raises(ValueError):
        burst_only = SimpleNamespace(curves=[SimpleNamespace(limit="peak")], phase_resistance_ohm=0.06)
        tutorials._losses_payload(_efficiency(), burst_only, 10.0, config)


def test_losses_route_is_on_the_public_allowlist() -> None:
    from backend import public_main

    source = open(public_main.__file__, encoding="utf-8").read()
    assert '"/tutorials/losses/solve"' in source
