"""Lesson 11: the motor-constants route's request and its datasheet units."""

from __future__ import annotations

import math
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from backend.public_main import create_app
from backend.public_routes import tutorials


def _no_load_result(ke: float = 0.07178) -> SimpleNamespace:
    angles = [0.0, 120.0, 240.0]
    return SimpleNamespace(
        summary=SimpleNamespace(Ke_Vs_per_rad_mech=ke, avg_torque_Nm=None),
        back_emf_waveform=SimpleNamespace(
            electrical_angle_deg=angles,
            phase_a_V=[0.0, 1.0, -1.0],
            phase_b_V=[1.0, -1.0, 0.0],
            phase_c_V=[-1.0, 0.0, 1.0],
        ),
        torque_waveform=None,
    )


def test_no_load_config_asks_for_back_emf_only() -> None:
    config = tutorials._motor_constants_config(0.0)
    assert config.solve_options.back_emf is True
    assert config.solve_options.torque_sweep is False
    assert config.solve_params.current_amplitude_A == 0.0
    assert config.solve_params.rated_speed_rpm == tutorials.MOTOR_CONSTANTS_REFERENCE_RPM
    assert (config.stator.slot_count, config.rotor.pole_count) == (6, 2)


def test_loaded_config_drives_the_q_axis_with_peak_amps() -> None:
    config = tutorials._motor_constants_config(5.0)
    assert config.solve_options.back_emf is False
    assert config.solve_options.torque_sweep is True
    assert config.solve_params.current_amplitude_convention == "peak"
    assert config.solve_params.current_amplitude_A == pytest.approx(5.0 * math.sqrt(2.0))
    assert config.solve_params.current_angle_deg == 0.0


def test_no_load_payload_uses_datasheet_units() -> None:
    ke = 0.07178
    payload = tutorials._motor_constants_payload(_no_load_result(ke), 0.0)
    # Peak line-to-neutral per rad/s -> line-to-line rms per 1,000 rpm.
    expected_ke = ke * (1000.0 * 2.0 * math.pi / 60.0) * math.sqrt(1.5)
    assert payload["Ke_V_per_krpm"] == pytest.approx(expected_ke)
    assert payload["back_emf_line_line_rms_V"] == pytest.approx(expected_ke)
    # Kv counts the line-to-line peak: one volt of peak at Kv rpm.
    kv = payload["Kv_rpm_per_V"]
    assert kv == pytest.approx(76.8, abs=0.05)
    assert expected_ke * kv / 1000.0 * math.sqrt(2.0) == pytest.approx(1.0)
    assert payload["back_emf"]["phase_a_V"] == [0.0, 1.0, -1.0]
    assert payload["avg_torque_Nm"] is None and payload["Kt_Nm_per_A_rms"] is None


def test_loaded_payload_reports_torque_per_rms_ampere() -> None:
    result = SimpleNamespace(
        summary=SimpleNamespace(avg_torque_Nm=0.7664, Ke_Vs_per_rad_mech=None),
        torque_waveform=SimpleNamespace(electrical_angle_deg=[0.0, 180.0], torque_Nm=[0.5, 1.0]),
        back_emf_waveform=None,
    )
    payload = tutorials._motor_constants_payload(result, 5.0)
    assert payload["avg_torque_Nm"] == pytest.approx(0.7664)
    assert payload["Kt_Nm_per_A_rms"] == pytest.approx(0.15328)
    assert payload["torque_waveform"] == {"electrical_angle_deg": [0.0, 180.0], "torque_Nm": [0.5, 1.0]}
    assert payload["Ke_V_per_krpm"] is None and payload["back_emf"] is None


def test_ideal_motor_constants_multiply_to_the_power_balance_value() -> None:
    """Kt = 1.5·Ke per peak ampere makes Kt(rms) × Kv = 60·√3 / (2π·√2)."""

    ke = 0.05
    kv = tutorials._motor_constants_payload(_no_load_result(ke), 0.0)["Kv_rpm_per_V"]
    kt_rms = 1.5 * ke * math.sqrt(2.0)
    assert kt_rms * kv == pytest.approx(60.0 * math.sqrt(3.0) / (2.0 * math.pi * math.sqrt(2.0)))


def test_outrunner_config_is_the_twelve_slot_fourteen_pole_outer_rotor() -> None:
    config = tutorials._motor_constants_config(5.0, "outrunner")
    assert config.rotor_layout == "outer"
    assert (config.stator.slot_count, config.rotor.pole_count) == (12, 14)
    assert config.rotor.OD_mm > config.stator.OD_mm
    assert config.solve_options.torque_sweep is True and config.solve_options.back_emf is False
    assert config.solve_params.current_amplitude_A == pytest.approx(5.0 * math.sqrt(2.0))
    assert config.solve_params.rated_speed_rpm == tutorials.MOTOR_CONSTANTS_REFERENCE_RPM
    # One electrical cycle, on the lesson's own grid for both motors.
    assert config.solve_params.rotor_sweep_range_deg == 360
    assert 360 / config.solve_params.rotor_step_deg == tutorials.MOTOR_CONSTANTS_SOLVE_POSITIONS == 96
    inrunner = tutorials._motor_constants_config(0.0)
    assert 360 / inrunner.solve_params.rotor_step_deg == 96
    # Lesson 9 solves the same number of positions.
    assert tutorials.LESSON_ONE_SOLVE_POSITIONS == 96


def test_payload_names_the_motor_and_lists_public_field_frames() -> None:
    result = _no_load_result()
    result.field_line_frames = [
        {"angle_deg": 0.0, "field_frame_artifact": {"artifact_id": "abc", "path": "/private/x"}},
        {"angle_deg": 7.5},
    ]
    inrunner = tutorials._motor_constants_payload(result, 0.0, tutorials._motor_constants_config(0.0))
    assert (inrunner["motor"], inrunner["pole_count"], inrunner["slot_count"]) == ("inrunner", 2, 6)
    # Only frames with an artifact are listed, and only by id: no local path.
    assert inrunner["field_line_frames"] == [
        {"angle_deg": 0.0, "field_frame_artifact": {"artifact_id": "abc"}, "has_pm_only": False}
    ]
    outrunner = tutorials._motor_constants_payload(
        result, 0.0, tutorials._motor_constants_config(0.0, "outrunner")
    )
    assert (outrunner["motor"], outrunner["pole_count"], outrunner["slot_count"]) == ("outrunner", 14, 12)


def test_payload_refuses_a_solve_without_its_measurement() -> None:
    empty = SimpleNamespace(
        summary=SimpleNamespace(avg_torque_Nm=None, Ke_Vs_per_rad_mech=None),
        torque_waveform=None,
        back_emf_waveform=None,
    )
    with pytest.raises(ValueError):
        tutorials._motor_constants_payload(empty, 0.0)
    with pytest.raises(ValueError):
        tutorials._motor_constants_payload(empty, 5.0)


def test_route_is_served_and_bounds_the_current() -> None:
    # Above the limit FastAPI answers 422 before any solve is started.
    assert tutorials.MOTOR_CONSTANTS_MAX_CURRENT_A_RMS * math.sqrt(2.0) <= 20.0
    client = TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")
    response = client.get("/tutorials/motor-constants/solve?phase_current_a_rms=99")
    assert response.status_code == 422
    unknown = client.get("/tutorials/motor-constants/solve?motor=axial")
    assert unknown.status_code == 422


@pytest.mark.parametrize(("motor", "slots", "poles"), [("inrunner", 6, 2), ("outrunner", 12, 14)])
def test_geometry_route_returns_the_design_and_its_preview(motor: str, slots: int, poles: int) -> None:
    client = TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")
    response = client.get(f"/tutorials/motor-constants/geometry?motor={motor}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["motor"] == motor
    assert (body["config"]["stator"]["slot_count"], body["config"]["rotor"]["pole_count"]) == (slots, poles)
    region_types = {region["region_type"] for region in body["geometry"]["regions"]}
    assert any("magnet" in name for name in region_types)
    # The winding the Design view draws: every slot is assigned.
    assert len(body["geometry"]["winding_layout"]) >= slots


def test_playback_payload_keeps_only_image_ids_per_layer() -> None:
    manifest = {
        "width_px": 1536,
        "frames": [
            {
                "index": 0,
                "coordinate": 7.5,
                "compositions": {"resultant": {
                    "layers": {
                        "geometry": {"artifact_id": "g0", "media_type": "image/webp", "byte_count": 10},
                        "flux_density": {"artifact_id": "f0", "media_type": "image/webp", "byte_count": 10},
                    },
                    "vector_cues": [{"x": 1.0}],
                }},
            }
        ],
        "numerical_snapshots": [{"artifact_id": "raw"}],
    }
    payload = tutorials._motor_constants_playback_payload(manifest)
    assert payload["frames"] == [{"angle_deg": 7.5, "layers": {"geometry": "g0", "flux_density": "f0"}}]
    assert payload["width_px"] == 1536
    assert payload["flux_scale_max_T"] > 0


def test_playback_route_needs_the_solve_first() -> None:
    tutorials._MOTOR_CONSTANTS_FRAMES.pop(("outrunner", 0, 3.0), None)
    client = TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")
    response = client.get("/tutorials/motor-constants/playback?motor=outrunner&phase_current_a_rms=3")
    assert response.status_code == 404


def test_rewinding_keeps_the_copper_fill_and_scales_resistance_with_turns_squared() -> None:
    client = TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")
    records = {}
    for turns in (18, 36, 72):
        body = client.get(f"/tutorials/motor-constants/geometry?turns_per_coil={turns}").json()
        assert body["config"]["winding"]["turns_per_coil"] == turns
        records[turns] = body["geometry"]["metadata"]["winding_resistance"]
    assert records[18]["copper_fill"] == pytest.approx(records[36]["copper_fill"])
    assert records[18]["turn_copper_area_mm2"] == pytest.approx(2 * records[36]["turn_copper_area_mm2"])
    assert records[18]["phase_resistance_ohm"] == pytest.approx(records[36]["phase_resistance_ohm"] / 4)
    assert records[72]["phase_resistance_ohm"] == pytest.approx(records[36]["phase_resistance_ohm"] * 4)


def test_rewound_request_keys_and_current_limits() -> None:
    key = tutorials._motor_constants_key
    # The standard winding, named or not, shares Lesson 11's cached answers.
    assert key("inrunner", None, 5.0) == key("inrunner", 36, 5.0) == ("inrunner", 0, 5.0)
    assert key("inrunner", 18, 10.0) == ("inrunner", 18, 10.0)
    # Half the turns may carry twice the current: the same ampere-turns.
    assert key("inrunner", 18, 28.0) == ("inrunner", 18, 28.0)
    for motor, turns, current in (("inrunner", 18, 28.5), ("inrunner", 72, 7.5), ("inrunner", 20, 1.0), ("outrunner", 18, 1.0)):
        with pytest.raises(tutorials.HTTPException) as raised:
            key(motor, turns, current)
        assert raised.value.status_code == 400
    assert tutorials._motor_constants_config(10.0, "inrunner", 18).winding.turns_per_coil == 18
    assert tutorials._motor_constants_config(10.0, "inrunner", 18).winding.wire is None


def test_copper_fill_changes_resistance_inversely_and_nothing_else() -> None:
    client = TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")
    records = {}
    for fill in (0.30, 0.45, 0.60):
        body = client.get(f"/tutorials/motor-constants/geometry?copper_fill={fill}").json()
        record = body["geometry"]["metadata"]["winding_resistance"]
        assert record["copper_fill"] == pytest.approx(fill, abs=1e-3)
        assert record["fits"] is True
        assert record["conductors_per_slot"] == 36
        records[fill] = record
    # Resistance goes as one over the copper area.
    assert records[0.30]["phase_resistance_ohm"] == pytest.approx(records[0.45]["phase_resistance_ohm"] * 1.5, rel=2e-3)
    assert records[0.60]["phase_resistance_ohm"] == pytest.approx(records[0.45]["phase_resistance_ohm"] * 0.75, rel=2e-3)
    # The standard winding, with its wire derived, is the 45% case.
    standard = client.get("/tutorials/motor-constants/geometry").json()["geometry"]["metadata"]["winding_resistance"]
    assert standard["phase_resistance_ohm"] == pytest.approx(records[0.45]["phase_resistance_ohm"], rel=2e-3)
    # A rewind can be wound fuller too.
    rewound = client.get("/tutorials/motor-constants/geometry?turns_per_coil=18&copper_fill=0.6").json()
    assert rewound["geometry"]["metadata"]["winding_resistance"]["phase_resistance_ohm"] == pytest.approx(
        records[0.60]["phase_resistance_ohm"] / 4, rel=2e-3
    )
    for query in ("copper_fill=0.5", "motor=outrunner&copper_fill=0.45"):
        assert client.get(f"/tutorials/motor-constants/geometry?{query}").status_code == 400
