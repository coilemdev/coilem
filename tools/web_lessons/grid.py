"""Every request a learner can make on coilem.com, lesson by lesson.

Each entry is (route path, query params) exactly as
frontend/src/public/tutorials/lessonSolveHttpClient.ts sends it; a param the
client leaves out is left out here too (the key fills in the route default).
Values come from the lesson code; the comments cite where. Lessons whose
inputs are continuous on the desktop read their web grid from
frontend/src/components/tutorials/webLessonGrid.json, the same file their
sliders read on coilem.com.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Callable

LessonRequest = tuple[str, dict[str, Any]]

WEB_GRID_PATH = Path(__file__).resolve().parents[2] / "frontend/src/components/tutorials/webLessonGrid.json"
WEB_GRID: dict[str, Any] = json.loads(WEB_GRID_PATH.read_text())


def _range(spec: dict[str, float]) -> list[float]:
    return _steps(spec["min"], spec["max"], spec["step"])


def _steps(start: float, stop: float, step: float) -> list[float]:
    count = round((stop - start) / step)
    return [round(start + index * step, 6) for index in range(count + 1)]


def lesson_2() -> list[LessonRequest]:
    # LessonTwoAirgapTax.tsx: slider 0.5..8 step 0.5, and "Halve the gap" sets
    # max(0.5, widest/2), which adds the quarter values 0.75 .. 3.75 (:373).
    halves = [gap / 2 for gap in _steps(1.5, 7.5, 1.0)]
    gaps = sorted(set(_steps(0.5, 8, 0.5)) | set(halves))
    return [("/tutorials/airgap-tax/solve", {"airgap_mm": gap}) for gap in gaps]


def lesson_3() -> list[LessonRequest]:
    # LessonThreeCurrentField.tsx: slider -16..16 step 2 (fetchCurrentFieldSolve(currentA)).
    return [("/tutorials/current-field/solve", {"current_a": amps}) for amps in _steps(-16, 16, 2)]


def units_primer() -> list[LessonRequest]:
    # LessonUnitsPrimer.tsx, ampere-turns step: turns 10..60 step 10 times current 0.5..4 step 0.5.
    # The solve takes the product, so the requests are the distinct products.
    products = sorted({turns * amps for turns in _steps(10, 60, 10) for amps in _steps(0.5, 4, 0.5)})
    return [("/tutorials/coil-field/solve", {"ampere_turns": product}) for product in products]


def lesson_4() -> list[LessonRequest]:
    # LessonFourIronSaturation.tsx: coil 10..800 step 10 (:1356), tooth 1..20
    # step 1 (:1321), SPM tooth 0..20 step 1 (:1279). Buttons only.
    return (
        [("/tutorials/iron-saturation/solve", {"current_a": amps}) for amps in _steps(10, 800, 10)]
        + [("/tutorials/iron-saturation/tooth/solve", {"current_a": amps}) for amps in _steps(1, 20, 1)]
        + [("/tutorials/iron-saturation/spm-tooth/solve", {"current_a": amps}) for amps in _steps(0, 20, 1)]
    )


# --- Lesson 1 (LearningLessonOneFollowFlux.tsx) ---------------------------------

_FOLLOW_FLUX = "/tutorials/follow-the-flux/solve"
_STEEL_HALF = {"bar": (4.0, 14.0), "plate": (14.0, 4.0)}  # STEEL_SHAPES (:102-134), half width and height
_STEEL_DEFAULTS = {"bar": (28.0, 0.0), "plate": (0.0, 16.0), "puck": (31.0, 0.0)}


def _follow_flux(**overrides: Any) -> dict[str, Any]:
    # followFluxQuery always sends all thirteen values (lessonSolveHttpClient.ts:135-152).
    params = {
        "steel_return": False, "steel_shape": "bar", "steel_center_x_mm": 28, "steel_center_y_mm": 0,
        "magnet_center_x_mm": 0, "magnet_center_y_mm": 0, "magnet_angle_deg": 0,
        "magnet2_enabled": False, "magnet2_center_x_mm": 44, "magnet2_center_y_mm": 0, "magnet2_angle_deg": 0,
        "steel_angle_deg": 0, "mesh_density": "normal",
    }
    params.update(overrides)
    return params


def _rotated_extents(half_w: float, half_h: float, angle_deg: float) -> tuple[float, float]:
    # rotatedRectExtents in the lesson.
    radians = angle_deg * math.pi / 180
    c, s = abs(math.cos(radians)), abs(math.sin(radians))
    return half_w * c + half_h * s, half_w * s + half_h * c


def _snap_coordinate(value: float, limit: float, step: float) -> float:
    # snapSteelCoordinate in the lesson.
    reach = math.floor(limit / step) * step
    return max(-reach, min(reach, round(value / step) * step))


def lesson_1() -> list[LessonRequest]:
    """The magnets stay at the lesson's spots; the steel snaps to the web grid (webLessonGrid.json followFlux)."""
    grid = WEB_GRID["followFlux"]
    step, angle_step = grid["steelStepMm"], grid["angleStepDeg"]
    requests: list[LessonRequest] = [
        (_FOLLOW_FLUX, _follow_flux()),  # open air, magnet at the centre
        (_FOLLOW_FLUX, _follow_flux(magnet_center_x_mm=-20)),  # open air during the pair phase
        # PAIR_LAYOUT (:301-304): attract, then magnet 2 flipped to -180 (repel).
        (_FOLLOW_FLUX, _follow_flux(magnet_center_x_mm=-20, magnet2_enabled=True, magnet2_center_x_mm=20)),
        (_FOLLOW_FLUX, _follow_flux(magnet_center_x_mm=-20, magnet2_enabled=True, magnet2_center_x_mm=20, magnet2_angle_deg=-180)),
    ]
    seen: set[tuple[Any, ...]] = set()
    for shape in ("bar", "plate", "puck"):
        angles = [0] if shape == "puck" else [a for a in range(0, 180, angle_step)]
        for angle in angles:
            if shape == "puck":
                ext_x = ext_y = 8.0
            else:
                ext_x, ext_y = _rotated_extents(*_STEEL_HALF[shape], angle)
            limit_x, limit_y = 48 - ext_x, 32 - ext_y
            reach_x = math.floor(limit_x / step) * step
            reach_y = math.floor(limit_y / step) * step
            spots = {(x, y) for x in _steps(-reach_x, reach_x, step) for y in _steps(-reach_y, reach_y, step)}
            # The shape's own spot (selectSteelShape) stays put through a turn while it fits.
            dx, dy = _STEEL_DEFAULTS[shape]
            spots.add((dx if abs(dx) <= limit_x else _snap_coordinate(dx, limit_x, step),
                       dy if abs(dy) <= limit_y else _snap_coordinate(dy, limit_y, step)))
            for x, y in sorted(spots):
                key = (shape, angle, x, y)
                if key in seen or not _steel_clear_of_magnet(shape, angle, x, y):
                    continue
                seen.add(key)
                requests.append((_FOLLOW_FLUX, _follow_flux(
                    steel_return=True, steel_shape=shape, steel_center_x_mm=x, steel_center_y_mm=y, steel_angle_deg=angle)))
    return requests


def _steel_clear_of_magnet(shape: str, angle: float, x: float, y: float) -> bool:
    """The lesson's overlap rule for the centred magnet (36 x 12 mm): 0.5 mm clearance, or 8.5 mm from a puck's centre."""
    if shape == "puck":
        dx = max(abs(x) - 18, 0.0)
        dy = max(abs(y) - 6, 0.0)
        return math.hypot(dx, dy) >= 8.5
    half_w, half_h = _STEEL_HALF[shape]
    radians = angle * math.pi / 180
    axes = [(1.0, 0.0), (0.0, 1.0), (math.cos(radians), math.sin(radians)), (-math.sin(radians), math.cos(radians))]
    magnet = [(sx * 18, sy * 6) for sx in (-1, 1) for sy in (-1, 1)]
    steel = [(x + ax * math.cos(radians) - ay * math.sin(radians), y + ax * math.sin(radians) + ay * math.cos(radians))
             for ax in (-half_w, half_w) for ay in (-half_h, half_h)]
    for nx, ny in axes:
        a = [px * nx + py * ny for px, py in magnet]
        b = [px * nx + py * ny for px, py in steel]
        if max(a) + 0.5 <= min(b) or max(b) + 0.5 <= min(a):
            return True
    return False


def lesson_5() -> list[LessonRequest]:
    """LessonFiveFieldForce.tsx on the web grid (webLessonGrid.json fieldForce)."""
    grid = WEB_GRID["fieldForce"]
    # Pole-gap presets in LessonFiveFieldForce.tsx (:2070-2072): 4, 8, 12 mm.
    gaps = (4, 8, 12)
    requests: list[LessonRequest] = []
    for gap in gaps:
        # Step 2 (force): current slider -16..16 step 2, combined / wire-only / magnet-only.
        for amps in _steps(-16, 16, 2):
            requests.append(("/tutorials/field-force/solve", {"current_a": amps, "pole_gap_mm": gap}))
            requests.append(("/tutorials/field-force/wire-only/solve", {"current_a": amps, "pole_gap_mm": gap}))
        requests.append(("/tutorials/field-force/magnet-only/solve", {"pole_gap_mm": gap}))
        # Step 3 (angle): effectiveAngleCurrentA(8, angle) for slider 0..360 step 15
        # (includes ANGLE_SWEEP_DEGREES = [0, 30, 45, 60, 90, 180, 270]).
        for angle in range(0, 361, 15):
            projected = 8 * math.sin((angle * math.pi) / 180)
            amps = 0 if abs(projected) < 1e-6 else round(projected, 3)
            requests.append(("/tutorials/field-force/solve", {"current_a": amps, "pole_gap_mm": gap}))
        # Step 4 (motor): +/-8 A at 0..345 step motorLoopAngleStepDeg (360 normalizes to 0).
        for amps in (8, -8):
            for angle in range(0, 360, grid["motorLoopAngleStepDeg"]):
                requests.append(("/tutorials/field-force/motor/solve",
                                 {"current_a": amps, "loop_angle_deg": angle, "pole_gap_mm": gap}))
    return requests


def capstone() -> list[LessonRequest]:
    """ChapterOneLinearMotorCapstone.tsx on the web grid (webLessonGrid.json linearCapstone)."""
    grid = WEB_GRID["linearCapstone"]
    currents = [0.0] + [sign * amps for amps in _range(grid["currentA"]) for sign in (1, -1)]
    requests: list[LessonRequest] = []
    for gap in _range(grid["gapMm"]):
        for spacing in (12, 18, 22):  # PITCH_PRESETS (:48-52)
            for flips in range(16):
                magnets = [1 if flips & (1 << index) else -1 for index in range(4)]
                for amps in currents:
                    requests.append(("/tutorials/chapter-1-capstone/solve", {
                        "current_a": amps, "airgap_mm": gap, "winding_spacing_mm": spacing,
                        **{f"magnet_{index + 1}": magnets[index] for index in range(4)},
                    }))
    return requests


def lesson_9() -> list[LessonRequest]:
    """LessonTwoMagneticCircuit.tsx on the web grid: one design value off the baseline at a time."""
    grid = WEB_GRID["magneticCircuit"]
    baseline = {"airgap_mm": 1.0, "magnet_arc_pct": 74.0, "magnet_thickness_mm": 4.0}  # magneticCircuit.ts:42-46
    designs = [dict(baseline)]
    for key, spec in (("airgap_mm", grid["airgapMm"]), ("magnet_thickness_mm", grid["magnetThicknessMm"]),
                      ("magnet_arc_pct", grid["magnetArcPct"])):
        designs += [{**baseline, key: value} for value in _range(spec) if abs(value - baseline[key]) > 1e-9]
    requests: list[LessonRequest] = []
    for design in designs:
        requests.append(("/tutorials/lesson-1/mesh-preview", {**design, "mesh_density": "coarse"}))
        for amps in _range(grid["phaseCurrentA"]):
            params = {**design, "mesh_density": "coarse", "phase_current_a": amps, "current_angle_deg": 0}
            requests.append(("/tutorials/lesson-1/solve/stream", params))
            requests.append(("/tutorials/lesson-1/field-composition/pm", params))
            if amps > 0:  # the route needs a current for the stator-only field
                requests.append(("/tutorials/lesson-1/field-composition/armature", params))
    return requests


def lesson_6() -> list[LessonRequest]:
    # LessonSixRotorChase.tsx: pole gap always 8 (:84). PM frames: 3 sources at
    # FEM_CHECKPOINT_ANGLES (:97). Electromagnet frames (:1588-1658, :1771-1810).
    path = "/tutorials/rotor-chase/solve"
    angles = [0, 15, 30, 45, 60, 75, 90]
    requests: list[LessonRequest] = []
    for source in ("combined", "stator", "rotor"):
        for angle in angles:
            requests.append((path, {"field_source": source, "rotor_angle_deg": angle, "pole_gap_mm": 8,
                                    "source_kind": "pm", "source_current_a": 0}))
    em = {"pole_gap_mm": 8, "source_kind": "electromagnet"}
    for angle in range(0, 181, 15):
        for amps in (8, -8):
            requests.append((path, {"field_source": "combined", "rotor_angle_deg": angle, "source_current_a": amps, **em}))
    requests.append((path, {"field_source": "combined", "rotor_angle_deg": 90, "source_current_a": 0, **em}))
    for amps in (8, 0, -8):
        requests.append((path, {"field_source": "stator", "rotor_angle_deg": 90, "source_current_a": amps, **em}))
    requests.append((path, {"field_source": "rotor", "rotor_angle_deg": 90, "source_current_a": 0, **em}))
    return requests


def lesson_7() -> list[LessonRequest]:
    # LessonSevenRotatingField.tsx: geometry plus the 4 linear Magneto2D unit basis
    # fields so coilem.com composes every (phase_a_peak_a, phase_b_peak_a, component,
    # phase_sequence) sweep client-side at exact machine precision.
    return [
        ("/tutorials/rotating-field/motor-geometry", {}),
        ("/tutorials/rotating-field/motor-basis", {}),
    ]


def lesson_8() -> list[LessonRequest]:
    # LessonEightThreePhaseMotor.tsx: geometry plus the 5 linear Magneto2D unit basis
    # fields so coilem.com composes every (peak_current_a, component, phase_sequence)
    # sweep client-side at exact machine precision.
    return [
        ("/tutorials/three-phase-motor/geometry", {}),
        ("/tutorials/three-phase-motor/basis", {}),
    ]


def _motor_constants(motor: str, amps: float, turns: int | None = None) -> list[LessonRequest]:
    # A solve, then the playback the lesson asks for with the solve's own current.
    params: dict[str, Any] = {"motor": motor, "turns_per_coil": turns, "phase_current_a_rms": amps}
    return [("/tutorials/motor-constants/solve", params), ("/tutorials/motor-constants/playback", params)]


def lesson_11() -> list[LessonRequest]:
    # motorConstantsLab.ts:13-17; LessonElevenMotorConstants.tsx :366, :435, :474.
    requests: list[LessonRequest] = [
        ("/tutorials/motor-constants/geometry", {"motor": "inrunner"}),
        ("/tutorials/motor-constants/geometry", {"motor": "outrunner"}),
    ]
    for amps in (0, 5, 10):
        requests += _motor_constants("inrunner", amps)
    for amps in (0, 5):
        requests += _motor_constants("outrunner", amps)
    return requests


def lesson_12() -> list[LessonRequest]:
    # rewindingLab.ts:10-15: 36 turns at 0 and 5 A, 18 turns at 0, 5 and 10 A.
    requests: list[LessonRequest] = [
        ("/tutorials/motor-constants/geometry", {"motor": "inrunner", "turns_per_coil": turns}) for turns in (36, 18)
    ]
    for turns, currents in ((36, (0, 5)), (18, (0, 5, 10))):
        for amps in currents:
            requests += _motor_constants("inrunner", amps, turns)
    return requests


def lesson_13() -> list[LessonRequest]:
    # motorConstantKmLab.ts:11-18; no playback.
    requests: list[LessonRequest] = [
        ("/tutorials/motor-constants/geometry", {"motor": "inrunner", "turns_per_coil": turns, "copper_fill": fill})
        for turns, fill in ((36, 0.3), (36, 0.45), (36, 0.6), (18, 0.45), (18, 0.6))
    ]
    for amps, turns in ((5, 36), (10, 36), (10, 18)):
        requests.append(("/tutorials/motor-constants/solve",
                         {"motor": "inrunner", "turns_per_coil": turns, "phase_current_a_rms": amps}))
    return requests


def _build(gap: float, magnet: float, grade: str, iron: float, amps: float | None = None) -> dict[str, Any]:
    return {"airgap_mm": gap, "magnet_thickness_mm": magnet, "magnet_grade": grade, "back_iron_mm": iron,
            "phase_current_a_rms": amps}


def lesson_14() -> list[LessonRequest]:
    # magnetCircuitLab.ts:22-35: nine builds at the route's 5 A (amps omitted).
    builds = [(1, 4, "N42", 12), (2, 4, "N42", 12), (0.5, 4, "N42", 12), (1, 8, "N42", 12), (1, 2, "N42", 12),
              (1, 4, "N52", 12), (1, 4, "N42", 18), (1, 4, "N42", 9), (1, 4, "N42", 15)]
    requests: list[LessonRequest] = []
    for build in builds:
        params = _build(*build)
        requests += [("/tutorials/magnet-circuit/geometry", params), ("/tutorials/magnet-circuit/solve", params),
                     ("/tutorials/magnet-circuit/playback", params)]
    return requests


def lesson_15() -> list[LessonRequest]:
    # peakTorqueLab.ts:19-40: (iron, amps), amps always explicit.
    points = [(12, 5), (12, 40), (12, 80), (12, 20), (12, 60), (18, 80), (18, 5), (18, 60)]
    requests: list[LessonRequest] = []
    for iron, amps in points:
        params = _build(1, 4, "N42", iron, amps)
        requests += [("/tutorials/magnet-circuit/solve", params), ("/tutorials/magnet-circuit/playback", params)]
    return requests


def lesson_16() -> list[LessonRequest]:
    # heatPathLab.ts:21-28: five cases at REFERENCE_A = 10; the base build's geometry on mount.
    requests: list[LessonRequest] = [("/tutorials/magnet-circuit/geometry", _build(1, 4, "N42", 12))]
    for cooling, potted in (("still_air", False), ("forced_air", False), ("liquid_jacket", False),
                            ("forced_air", True), ("liquid_jacket", True)):
        requests.append(("/tutorials/heat-path/solve", {"cooling": cooling, "potted": potted, "phase_current_a_rms": 10}))
    return requests


def lesson_17() -> list[LessonRequest]:
    # slotsPolesLab.ts:19-28.
    requests: list[LessonRequest] = []
    for slots, poles, iron in ((6, 2, 12), (6, 2, 4), (12, 14, 12), (12, 14, 4), (12, 8, 4), (12, 10, 4), (24, 28, 3)):
        params = {"slots": slots, "poles": poles, "back_iron_mm": iron}
        requests += [("/tutorials/slots-poles/geometry", params), ("/tutorials/slots-poles/solve", params),
                     ("/tutorials/slots-poles/playback", params)]
    return requests


def lesson_18() -> list[LessonRequest]:
    # layoutsLab.ts:20-30: eight points; geometry for the four layouts.
    requests: list[LessonRequest] = [
        ("/tutorials/layouts/geometry", {"layout": layout})
        for layout in ("inrunner", "outrunner", "ring_inrunner", "ring_outrunner")
    ]
    points = [(layout, drive) for layout in ("inrunner", "outrunner") for drive in ("amps", "heat", "continuous")]
    points += [("ring_inrunner", "heat"), ("ring_outrunner", "heat")]
    for layout, drive in points:
        params = {"layout": layout, "drive": drive}
        requests += [("/tutorials/layouts/solve", params), ("/tutorials/layouts/playback", params)]
    return requests


def lesson_19() -> list[LessonRequest]:
    # coggingLab.ts:18-40.
    requests: list[LessonRequest] = []
    for poles, arc in ((8, 74), (10, 74), (14, 74), (8, 85), (8, 70)):
        params = {"poles": poles, "magnet_arc_pct": arc}
        requests += [("/tutorials/cogging/geometry", params), ("/tutorials/cogging/solve", params)]
    requests += [("/tutorials/cogging/skew-load", {"skew": skew}) for skew in ("none", "stepped", "full", "half")]
    requests += [("/tutorials/slots-poles/solve", {"slots": 12, "poles": poles, "back_iron_mm": 4}) for poles in (8, 14)]
    return requests


def lesson_20() -> list[LessonRequest]:
    # speedGearLab.ts:11.
    return [("/tutorials/speed-gear/geometry", {})] + [("/tutorials/speed-gear/solve", {"bus_v": bus}) for bus in (48, 24)]


def lesson_21() -> list[LessonRequest]:
    return [("/tutorials/speed-gear/geometry", {}), ("/tutorials/losses/solve", {})]


def lesson_22() -> list[LessonRequest]:
    # armJointLab.ts:49-51.
    requests: list[LessonRequest] = [("/tutorials/speed-gear/geometry", {}), ("/tutorials/arm-joint/motors", {})]
    requests += [("/tutorials/arm-joint/solve", {"stack_mm": stack, "turns": turns})
                 for stack in (10, 20, 40) for turns in (18, 36, 72)]
    return requests


LESSONS: dict[str, Callable[[], list[LessonRequest]]] = {
    "1": lesson_1,
    "2": lesson_2,
    "3": lesson_3,
    "units": units_primer,
    "4": lesson_4,
    "5": lesson_5,
    "6": lesson_6,
    "7": lesson_7,
    "8": lesson_8,
    "9": lesson_9,
    "11": lesson_11,
    "12": lesson_12,
    "13": lesson_13,
    "14": lesson_14,
    "15": lesson_15,
    "16": lesson_16,
    "17": lesson_17,
    "18": lesson_18,
    "19": lesson_19,
    "20": lesson_20,
    "21": lesson_21,
    "22": lesson_22,
}
