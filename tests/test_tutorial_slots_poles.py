"""Lesson 17: the slots-and-poles routes' builds, drive current and payload."""

from __future__ import annotations

import math
from types import SimpleNamespace

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from backend.public_main import create_app
from backend.public_routes import tutorials

BASE = (6, 2, 12.0)
MANY_POLES = (12, 14, 4.0)


def _client() -> TestClient:
    return TestClient(create_app(bound_port=2645), base_url="http://127.0.0.1:2645")


def test_key_accepts_only_the_builds_the_lesson_offers() -> None:
    assert tutorials._slots_poles_key(6, 2, 12.0) == BASE
    assert tutorials._slots_poles_key(24, 28, 3.0) == (24, 28, 3.0)
    for bad in ((6, 2, 8.0), (12, 12, 4.0), (9, 8, 4.0)):
        with pytest.raises(HTTPException) as raised:
            tutorials._slots_poles_key(*bad)
        assert raised.value.status_code == 400


def test_base_build_is_the_lesson_eleven_motor() -> None:
    assert tutorials._slots_poles_config(BASE, 5.0).model_dump() == tutorials._motor_constants_config(5.0).model_dump()


def test_builds_keep_the_size_the_teeth_and_the_magnet_material() -> None:
    base = tutorials._slots_poles_config(BASE, 5.0)
    many = tutorials._slots_poles_config(MANY_POLES, 5.0)
    assert (many.stator.slot_count, many.rotor.pole_count) == (12, 14)
    assert many.stator.yoke_thickness_mm == 4.0
    for name in ("OD_mm", "ID_mm", "stack_length_mm"):
        assert getattr(many.stator, name) == getattr(base.stator, name)
    # The teeth together are as wide as before, and the magnets cover the same share of the rotor.
    assert many.stator.tooth_width_mm * 12 == pytest.approx(base.stator.tooth_width_mm * 6)
    assert many.rotor.magnet_embrace == pytest.approx(base.rotor.magnet_embrace)
    assert many.rotor.magnet_thickness_mm == base.rotor.magnet_thickness_mm
    assert many.rotor.magnet_width_mm * 14 == pytest.approx(base.rotor.magnet_width_mm * 2, rel=0.01)
    assert many.winding.turns_per_coil == base.winding.turns_per_coil


def test_every_build_is_driven_to_the_same_copper_heat() -> None:
    for resistance in (0.043, 0.0612, 0.1725):
        amps = tutorials._slots_poles_current_a_rms({"phase_resistance_ohm": resistance})
        assert 3.0 * amps**2 * resistance == pytest.approx(tutorials.SLOTS_POLES_HEAT_W)
    with pytest.raises(ValueError):
        tutorials._slots_poles_current_a_rms({})


def test_payload_reports_torque_for_the_heat_ripple_and_frequency() -> None:
    result = SimpleNamespace(
        summary=SimpleNamespace(avg_torque_Nm=3.2),
        torque_waveform=SimpleNamespace(torque_Nm=[3.1, 3.3, 3.2]),
        field_line_frames=None,
    )
    winding = {
        "phase_resistance_ohm": 0.0612, "slot_area_mm2": 258.0,
        "mean_turn_length_mm": 159.0, "active_fraction": 0.5,
    }
    payload = tutorials._slots_poles_payload(result, MANY_POLES, 7.4, winding, {"back_iron_field_T": 1.62})
    assert payload["Km_Nm_per_sqrt_W"] == pytest.approx(3.2 / math.sqrt(10.0))
    assert payload["torque_ripple_ratio"] == pytest.approx(0.2 / 3.2)
    assert payload["total_slot_area_mm2"] == pytest.approx(258.0 * 12)
    # Seven pole pairs: seven electrical cycles a turn.
    assert payload["electrical_Hz_per_krpm"] == pytest.approx(7 * 1000 / 60)
    assert payload["back_iron_field_T"] == 1.62 and payload["mean_turn_length_mm"] == 159.0
    with pytest.raises(ValueError):
        empty = SimpleNamespace(summary=SimpleNamespace(avg_torque_Nm=None), field_line_frames=None)
        tutorials._slots_poles_payload(empty, MANY_POLES, 7.4, winding, {})


def test_routes_refuse_a_build_off_the_list_and_playback_needs_the_solve() -> None:
    client = _client()
    assert client.get("/tutorials/slots-poles/solve?slots=12&poles=12&back_iron_mm=4").status_code == 400
    assert client.get("/tutorials/slots-poles/geometry?slots=6&poles=2&back_iron_mm=7").status_code == 400
    tutorials._SLOTS_POLES_FRAMES.pop((24, 28, 3.0), None)
    assert client.get("/tutorials/slots-poles/playback?slots=24&poles=28&back_iron_mm=3").status_code == 404


def test_geometry_route_shows_thin_back_iron_freeing_room_for_copper() -> None:
    client = _client()
    records = {}
    for back_iron in (12, 4):
        response = client.get(f"/tutorials/slots-poles/geometry?slots=12&poles=14&back_iron_mm={back_iron}")
        assert response.status_code == 200, response.text
        body = response.json()
        assert (body["config"]["stator"]["slot_count"], body["config"]["rotor"]["pole_count"]) == (12, 14)
        records[back_iron] = body["geometry"]["metadata"]["winding_resistance"]
    assert records[4]["slot_area_mm2"] > 1.9 * records[12]["slot_area_mm2"]
    assert records[4]["phase_resistance_ohm"] < 0.6 * records[12]["phase_resistance_ohm"]


def test_a_remembered_solve_whose_field_left_the_disk_is_not_trusted(tmp_path, monkeypatch) -> None:
    kept = tmp_path / "frame.f32.xz"
    kept.write_bytes(b"x")
    paths = {"kept": kept, "gone": tmp_path / "pruned.f32.xz"}
    monkeypatch.setattr(tutorials, "resolve_solve_cache_artifact_id", lambda artifact_id: paths[artifact_id])

    def frames(artifact_id: str) -> list[dict[str, object]]:
        return [{"angle_deg": 0.0, "field_frame_artifact": {"artifact_id": artifact_id}}]

    assert tutorials._lesson_frames_lost(frames("kept")) is False
    assert tutorials._lesson_frames_lost(frames("gone")) is True
    # A solve that recorded no field has nothing to lose.
    assert tutorials._lesson_frames_lost([]) is False
    assert tutorials._lesson_frames_lost(None) is False
