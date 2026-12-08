"""Wye and delta windings: per-winding solves, drive limits at the terminals."""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.drive_performance import efficiency_map, torque_speed_envelope
from backend.models import MotorConfig
from backend.models.performance import DriveLimits
from tests.test_drive_performance import LIMITS, R, _map

FIXTURE = Path(__file__).resolve().parents[1] / "benchmarks/abcd-v1.9/fixtures/spm_8p12s_concentrated__baseline__native.json"
SQRT3 = math.sqrt(3.0)


def _config(**winding) -> dict:
    data = json.loads(FIXTURE.read_text())
    data["winding"].update(winding)
    return data


def test_wye_is_left_out_of_every_dump_and_delta_round_trips():
    wye = MotorConfig.model_validate(_config())
    assert "connection" not in wye.model_dump(mode="json")["winding"]
    assert MotorConfig.model_validate(_config(connection="wye")).model_dump(mode="json") == wye.model_dump(mode="json")
    delta = MotorConfig.model_validate(_config(connection="delta"))
    assert delta.model_dump(mode="json")["winding"]["connection"] == "delta"
    assert MotorConfig.model_validate(delta.model_dump(mode="json")).winding.connection == "delta"
    with pytest.raises(ValidationError):
        MotorConfig.model_validate(_config(connection="star"))


def test_six_step_drive_refuses_a_delta_winding():
    data = _config(connection="delta")
    data["topology"] = "SPM"
    data["solve_params"].update(excitation_mode="ideal_six_step_120", current_amplitude_convention="plateau")
    with pytest.raises(ValidationError, match="Six-step drive supports wye windings only"):
        MotorConfig.model_validate(data)
    data["winding"]["connection"] = "wye"
    MotorConfig.model_validate(data)


def test_drive_limits_are_line_values_and_each_delta_winding_sees_its_share():
    wye = DriveLimits(dc_bus_V=48, peak_current_A=40, continuous_current_A=20, max_speed_rpm=3000)
    assert "phase_connection" not in wye.model_dump()
    assert (wye.peak_winding_current_A, wye.continuous_winding_current_A) == (40, 20)
    assert wye.winding_voltage_limit_peak_V == pytest.approx(wye.modulation_index_max * 48 / 2)
    delta = wye.for_connection("delta")
    assert delta.model_dump()["phase_connection"] == "delta"
    assert delta.peak_current_A == 40
    assert delta.peak_winding_current_A == pytest.approx(40 / SQRT3)
    assert delta.continuous_winding_current_A == pytest.approx(20 / SQRT3)
    # A delta winding sits across two terminals: the full line-to-line voltage, 48 V peak with SVPWM.
    assert delta.winding_voltage_limit_peak_V == pytest.approx(48.0)
    assert delta.for_connection("wye") == wye


def test_a_design_keeps_its_drive_limits_in_step_with_its_winding():
    data = _config(connection="delta")
    data["torque_speed_analysis"] = {"limits": {"dc_bus_V": 48, "peak_current_A": 40, "max_speed_rpm": 3000}}
    config = MotorConfig.model_validate(data)
    assert config.torque_speed_analysis.limits.phase_connection == "delta"
    data["winding"]["connection"] = "wye"
    data["torque_speed_analysis"]["limits"]["phase_connection"] = "delta"
    assert MotorConfig.model_validate(data).torque_speed_analysis.limits.phase_connection == "wye"


def test_a_delta_envelope_is_the_wye_envelope_of_its_winding_limits():
    flux_map = _map(0.5e-3, 0.5e-3)
    delta = LIMITS.for_connection("delta")
    equivalent = DriveLimits(
        dc_bus_V=LIMITS.dc_bus_V * SQRT3, peak_current_A=LIMITS.peak_current_A / SQRT3,
        continuous_current_A=LIMITS.continuous_current_A / SQRT3, max_speed_rpm=LIMITS.max_speed_rpm,
    )
    kwargs = dict(phase_resistance_ohm=R, winding_temperature_C=80.0)
    ours, theirs = torque_speed_envelope(flux_map, delta, **kwargs), torque_speed_envelope(flux_map, equivalent, **kwargs)
    assert ours.limits.phase_connection == "delta" and ours.limits.peak_current_A == LIMITS.peak_current_A
    for mine, other in zip(ours.curves, theirs.curves, strict=True):
        assert mine.model_dump() == other.model_dump()
    efficiency = efficiency_map(flux_map, delta, envelope=ours, **kwargs)
    assert efficiency.efficiency_pct == efficiency_map(flux_map, equivalent, envelope=theirs, **kwargs).efficiency_pct


def test_the_python_client_defaults_delta_drive_limits_in_line_current():
    from backend.client._thermal import curve_drive_limits

    wye = curve_drive_limits(MotorConfig.model_validate(_config()))
    delta = curve_drive_limits(MotorConfig.model_validate(_config(connection="delta")))
    assert delta.phase_connection == "delta"
    # Same winding current, so the drive's line current is √3 larger (before rounding up to 0.5 A).
    assert delta.continuous_current_A >= wye.continuous_current_A * SQRT3 - 0.5
    assert delta.continuous_winding_current_A == pytest.approx(delta.continuous_current_A / SQRT3)


def test_an_example_listed_as_delta_opens_as_a_delta():
    """QA of 0.5.11: the Examples menu said "· delta" for the drone outrunner while its file loaded as wye."""

    public = FIXTURE.parents[3] / "frontend/src/public"
    examples = {path.name: json.loads(path.read_text(encoding="utf-8")) for path in sorted((public / "examples").glob("*.coilem"))}
    delta = {name for name, example in examples.items() if example["winding"].get("connection") == "delta"}
    assert delta == {"drone_outrunner_36s40p_b.coilem"}
    for name, example in examples.items():
        if "delta-connected" in example.get("description", ""):
            assert name in delta, f"{name} describes a delta-connected motor"
    drone = examples["drone_outrunner_36s40p_b.coilem"]
    assert "as if wye-connected" not in drone["description"]
    assert MotorConfig.model_validate({key: drone[key] for key in MotorConfig.model_fields if key in drone}).winding.connection == "delta"
    listing = (public / "exampleDesigns.ts").read_text(encoding="utf-8")
    assert listing.count("· delta'") == len(delta)
