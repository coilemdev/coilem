"""A custom steel's loss table (public issue 309): import, fit, identity and use in iron loss.

Every table here is synthetic, generated from coilEM's own M350-50A
coefficients: no supplier or third-party loss data is committed.
"""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend import steel_loss_table as table
from backend.custom_materials import CustomSteel, SteelImportRequest, import_steel
from backend.iron_loss import M350_50A_LOSS, estimate_iron_loss, grade_limit_coefficients, loss_grade
from backend.models import MotorConfig

ROOT = Path(__file__).resolve().parents[1]
BH_CSV = (ROOT / "materials/electrical-steel/M350-50A.csv").read_text(encoding="utf-8")
FREQUENCIES = (50.0, 100.0, 200.0, 400.0, 1000.0, 2000.0)
FLUX_DENSITIES = (0.2, 0.5, 0.8, 1.0, 1.2, 1.5, 1.8)


def _csv(points, header="f_Hz,B_T,P_W_per_kg") -> str:
    return header + "\n" + "\n".join(f"{f!r},{b!r},{p!r}" for f, b, p in points) + "\n"


def _m350_points(frequencies=FREQUENCIES):
    return [(f, b, M350_50A_LOSS.specific_loss_w_per_kg(f, b)) for f in frequencies for b in FLUX_DENSITIES]


def _steel(points=None, **extra) -> CustomSteel:
    request = {
        "name": "Synthetic M350-50A",
        "source": "Generated from coilEM's M350-50A coefficients",
        "lamination_thickness_mm": 0.5,
        "csv_text": BH_CSV,
        "loss_csv_text": _csv(points or _m350_points()),
        "density_kg_m3": 7650.0,
        **extra,
    }
    return import_steel(SteelImportRequest.model_validate(request))


# --- Fit ------------------------------------------------------------------------------


def test_a_table_from_m350_50a_fits_back_to_its_coefficients() -> None:
    loss = _steel().core_loss

    assert loss.fit_method == "three_term"
    for name in ("kh", "alpha", "kc"):
        assert getattr(loss, name) == pytest.approx(getattr(M350_50A_LOSS, name), rel=1e-3)
    assert loss.fit_max_error < 1e-9


def test_a_single_frequency_table_reproduces_the_grade_limit_coefficients() -> None:
    loss = _steel(_m350_points((50.0,)), resistivity_ohm_m=42.2e-8).core_loss
    grade = grade_limit_coefficients(p10_w_per_kg=1.50, p15_w_per_kg=3.50, thickness_m=0.50e-3, resistivity_ohm_m=42.2e-8, density_kg_m3=7650.0)

    assert loss.fit_method == "single_frequency"
    assert loss.kc == grade.kc
    assert loss.kh == pytest.approx(grade.kh, rel=1e-9)
    assert loss.alpha == pytest.approx(grade.alpha, rel=1e-9)


def test_a_single_frequency_table_needs_thickness_and_resistivity() -> None:
    with pytest.raises(ValueError, match="one frequency cannot separate"):
        _steel(_m350_points((50.0,)))


def test_a_loose_fit_is_kept_with_a_warning() -> None:
    points = [(f, b, p * (1.4 if b == 1.8 else 1.0)) for f, b, p in _m350_points()]
    loss = _steel(points).core_loss

    assert loss.fit_max_error > table.WARN_MAX_ERROR or loss.fit_mean_error > table.WARN_MEAN_ERROR
    assert "fits this steel's table loosely" in loss.fit_warning


def test_alpha_stays_within_its_bounds() -> None:
    # A loss that grows as B^4 at one frequency pushes alpha against its upper bound.
    points = [(50.0, b, 0.02 * 50.0 * b**4) for b in FLUX_DENSITIES] + [(100.0, b, 0.02 * 100.0 * b**4) for b in FLUX_DENSITIES]
    loss = _steel(points).core_loss

    assert loss.alpha == table.ALPHA_RANGE[1]
    assert loss.kc >= 0


# --- Input checks ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("f,B,P\n1,1,1\n", "header must name f_Hz, B_T and P_W_per_kg"),
        (_csv(_m350_points()[:5]), "6 to 2048 measured points"),
        (_csv([*_m350_points()[:6], (50.0, 0.2, 9.0)]), "Row 8: the same frequency and flux density as row 2"),
        (_csv([(50.0, 0.0, 1.0), *_m350_points()[1:7]]), "Row 2: peak flux density"),
        (_csv([(25_000.0, 1.0, 1.0), *_m350_points()[:6]]), "Row 2: frequency"),
        (_csv([(50.0, 1.0, 20_000.0), *_m350_points()[1:7]]), "Row 2: loss must be above 0"),
        (_csv([(50.0, 1.0, float("nan")), *_m350_points()[1:7]]), "Row 2: f_Hz, B_T and P_W_per_kg must be finite"),
        (_csv([(f, 1.0, p) for f, _, p in _m350_points()[::7][:6]]), "at least two flux densities"),
        ("f_Hz;B_T;P_W_per_kg\n50;1,5;3,5\n", "header must name"),
        ("f_Hz,B_T,P_W_per_kg\n50,1,5,3,5\n" + "50,1.0,1.5\n" * 6, "Row 2: this looks like decimal commas"),
        ("B_T,P_W_per_kg,f_Hz\nx,1,1\n", "Row 2: expected three numbers"),
    ],
)
def test_a_table_the_fit_cannot_trust_is_refused_by_row_and_rule(text: str, message: str) -> None:
    with pytest.raises(ValueError, match=message):
        table.parse_csv(text)


def test_loss_must_rise_with_flux_density_and_with_frequency() -> None:
    falling_b = [(f, b, 0.01 if (f, b) == (50.0, 1.0) else p) for f, b, p in _m350_points()]
    with pytest.raises(ValueError, match="loss must rise with flux density at the same frequency"):
        table.parse_csv(_csv(falling_b))
    falling_f = [(f, b, p if f != 100.0 else p / 3) for f, b, p in _m350_points()]
    with pytest.raises(ValueError, match="loss must rise with frequency at the same flux density"):
        table.parse_csv(_csv(falling_f))


def test_columns_may_come_in_any_order() -> None:
    points = _m350_points()
    text = "P_W_per_kg,f_Hz,B_T\n" + "\n".join(f"{p!r},{f!r},{b!r}" for f, b, p in points)
    assert table.parse_csv(text) == points


@pytest.mark.parametrize(
    ("extra", "message"),
    [
        ({"density_kg_m3": None}, "needs the steel's mass density"),
        ({"density_kg_m3": 5000.0}, "between 6000 and 9000"),
        ({"resistivity_ohm_m": 1e-5}, "Resistivity must be between"),
    ],
)
def test_density_is_required_and_values_are_range_checked(extra, message) -> None:
    with pytest.raises(ValueError, match=message):
        _steel(**extra)


def test_density_without_a_table_is_refused() -> None:
    request = SteelImportRequest(name="x", source="y", csv_text=BH_CSV, density_kg_m3=7650.0)
    with pytest.raises(ValueError, match="only with a loss table"):
        import_steel(request)


# --- Identity -------------------------------------------------------------------------


def test_steels_without_a_table_keep_their_identity_and_saved_form() -> None:
    plain = import_steel(SteelImportRequest(name="Synthetic M350-50A", source="Generated", lamination_thickness_mm=0.5, csv_text=BH_CSV))
    prius = json.loads((ROOT / "backend/reference_models/pyleecan_prius_2004_config.json").read_text(encoding="utf-8"))
    steel_id = prius["materials"]["stator_steel"]

    config = MotorConfig.model_validate(prius)
    assert config.materials.custom_steels[steel_id].id == steel_id
    assert "core_loss" not in config.model_dump(mode="json")["materials"]["custom_steels"][steel_id]
    assert "core_loss" not in plain.model_dump(mode="json")


def test_a_table_gives_the_steel_a_new_identity() -> None:
    with_table = _steel()
    plain = import_steel(SteelImportRequest(name=with_table.name, source=with_table.source, lamination_thickness_mm=0.5, csv_text=BH_CSV))
    assert with_table.id != plain.id
    assert with_table.id == CustomSteel.model_validate(with_table.model_dump(mode="json")).id
    assert _steel(density_kg_m3=7700.0).id != with_table.id


def test_edited_coefficients_or_table_are_refused() -> None:
    saved = _steel().model_dump(mode="json")
    edited = json.loads(json.dumps(saved))
    edited["core_loss"]["kh"] *= 1.01
    with pytest.raises(ValidationError, match="do not match the loss table"):
        CustomSteel.model_validate(edited)
    edited = json.loads(json.dumps(saved))
    edited["core_loss"]["points"][0][2] *= 1.01
    with pytest.raises(ValidationError, match="checksum mismatch"):
        CustomSteel.model_validate(edited)


# --- Iron loss ------------------------------------------------------------------------


def _config_with(steel: CustomSteel) -> MotorConfig:
    from tests.test_iron_loss import CONFIG

    materials = CONFIG.materials.model_copy(update={"stator_steel": steel.id, "custom_steels": {steel.id: steel}})
    return CONFIG.model_copy(update={"materials": materials})


def test_iron_loss_with_the_fitted_m350_table_matches_the_bundled_grade() -> None:
    from tests.test_iron_loss import CONFIG, _cycle, _samples

    samples = _samples(1.2, pole_pitches=2)
    bundled = estimate_iron_loss(CONFIG, samples, _cycle())
    custom = estimate_iron_loss(_config_with(_steel()), samples, _cycle())

    assert custom.status == "experimental"
    assert custom.iron_loss_W == pytest.approx(bundled.iron_loss_W, rel=1e-3)
    assert custom.validated_max_frequency_Hz == 2000.0
    assert custom.validated_max_flux_density_T == 1.8
    assert "Fitted to the loss table imported with Synthetic M350-50A" in custom.status_reason


def test_a_custom_steel_without_a_table_still_has_no_iron_loss() -> None:
    from tests.test_iron_loss import _cycle, _samples

    plain = import_steel(SteelImportRequest(name="Plain", source="Generated", csv_text=BH_CSV))
    record = estimate_iron_loss(_config_with(plain), _samples(1.0, pole_pitches=2), _cycle())

    assert record.status == "unavailable"
    assert "custom steel imported with a loss table" in record.status_reason
    assert loss_grade(_config_with(plain)) is None


def test_a_loose_fit_warns_on_every_iron_loss_result() -> None:
    from tests.test_iron_loss import _cycle, _samples

    points = [(f, b, p * (1.4 if b == 1.8 else 1.0)) for f, b, p in _m350_points()]
    record = estimate_iron_loss(_config_with(_steel(points)), _samples(1.0, pole_pitches=2), _cycle())
    assert "treat its iron loss as approximate" in record.status_reason


def test_the_fit_is_deterministic() -> None:
    first, second = _steel().core_loss, _steel().core_loss
    assert (first.kh, first.alpha, first.kc) == (second.kh, second.alpha, second.kc)
    assert math.isfinite(first.fit_mean_error)


# --- Python client --------------------------------------------------------------------


def test_the_client_builds_a_steel_with_a_loss_table_from_paths(tmp_path: Path) -> None:
    from backend import client as coilem

    bh = tmp_path / "bh.csv"
    bh.write_text(BH_CSV, encoding="utf-8")
    loss_file = tmp_path / "loss.csv"
    loss_file.write_text(_csv(_m350_points()), encoding="utf-8")

    steel = coilem.custom_steel("Synthetic M350-50A", source="Generated", bh_csv=bh, loss_csv=loss_file, density_kg_m3=7650)
    materials = coilem.Materials(stator_steel=steel.id, rotor_steel=steel.id, custom_steels={steel.id: steel})

    assert materials.custom_steels[steel.id].core_loss.kh == pytest.approx(M350_50A_LOSS.kh, rel=1e-3)


def test_a_motor_keeps_a_steel_given_inside_a_mapping_as_json(tmp_path: Path) -> None:
    """The form docs/PYTHON_CLIENT.md shows: the steel object inside the materials mapping."""

    from backend import client as coilem

    steel = coilem.custom_steel("Synthetic M350-50A", source="Generated", bh_csv=BH_CSV,
                                loss_csv=_csv(_m350_points()), density_kg_m3=7650)
    change = {"stator_steel": steel.id, "rotor_steel": steel.id, "custom_steels": {steel.id: steel}}
    as_json = coilem.Materials(**change).model_dump(mode="json")["custom_steels"]
    loaded = coilem.Motor.load("benchmarks/abcd-v1.9/fixtures/spm_8p12s_concentrated__baseline__native.json")
    typed = {name: getattr(loaded, name) for name in ("stator", "rotor", "winding")}
    motors = {
        "replace": loaded.replace(materials=change),
        "replace, with custom steels already there": loaded.replace(materials={"custom_steels": {}}).replace(materials=change),
        "typed in": coilem.Motor(topology="SPM", **typed, materials=change),
        "from a request": coilem.Motor.from_request({**loaded.to_request(), "materials": change}),
    }
    for name, motor in motors.items():
        assert motor.to_request()["materials"]["custom_steels"] == as_json, name
        json.dumps(coilem.build_request(motor))
        saved = coilem.Motor.load(motor.save(tmp_path / "motor.json"))
        assert saved.to_request() == motor.to_request(), name
        assert saved.materials.custom_steels[steel.id].core_loss.kh == steel.core_loss.kh, name


def test_the_client_names_the_problem_as_an_input_error() -> None:
    from backend import client as coilem

    with pytest.raises(coilem.InputError, match="needs the steel's mass density") as caught:
        coilem.custom_steel("x", source="y", bh_csv=BH_CSV, loss_csv=_csv(_m350_points()))
    assert caught.value.field == "custom_steel"
