"""The Results card says why copper heat blocks a thermal estimate and what to change."""

import re

from backend.thermal_guidance import explain_unavailable
from backend.thermal_network import INSULATION_LIMIT_C, thermal_estimate
from tests.test_thermal_network import inputs, records


def _scaled_current(losses, factor):
    """The same operating point at ``factor`` times the current: copper loss goes with its square."""
    return losses.model_copy(update={
        "phase_current_rms_A": losses.phase_current_rms_A * factor,
        "copper_loss_W": losses.copper_loss_W * factor**2,
    })


def test_too_hot_reason_gives_the_loss_the_temperature_and_a_current_that_settles():
    config, winding, losses, iron = records()
    entered = inputs()
    result = thermal_estimate(config, entered, winding, losses, iron, with_copper_feedback=True)
    assert "outside -50 to 250 C" in result.status_reason  # the physics reason this rewrites

    reason = explain_unavailable(result, config, entered, winding, losses, iron).status_reason
    copper = 3 * losses.phase_current_rms_A**2 * winding.phase_resistance_20C_ohm
    assert "the winding would settle above 250 °C" in reason
    assert f"The {copper:.0f} W of copper loss" in reason
    assert "lower the phase current" in reason and "Forced air or Liquid jacket" in reason
    assert "Raise the cooling values" not in reason  # the old one-line advice is replaced

    params = config.solve_params
    match = re.search(rf"about ([0-9.]+) A {params.current_amplitude_convention} instead of", reason)
    assert match, reason
    factor = float(match.group(1)) / params.current_amplitude_A
    assert 0 < factor < 1
    # The suggested current gives a real estimate within the insulation limit with the same cooling.
    settled = thermal_estimate(config, entered, winding, _scaled_current(losses, factor), iron, with_copper_feedback=True)
    assert settled.status != "unavailable", settled.status_reason
    limit = INSULATION_LIMIT_C[entered.insulation_class] - entered.hotspot_allowance_K
    assert max(settled.nodes[n].temperature_C for n in ("winding", "end_winding")) <= limit + 1e-6


def test_no_equilibrium_keeps_its_name_and_explains_it():
    config, winding, losses, iron = records()
    entered = inputs(housing_h_W_m2K=.0001)
    result = thermal_estimate(config, entered, winding, losses, iron, with_copper_feedback=True)
    explained = explain_unavailable(result, config, entered, winding, losses, iron)
    assert explained.status == "unavailable" and not explained.nodes
    assert explained.status_reason.startswith("No stable thermal equilibrium at this current: the ")
    assert "faster than still air can carry it away" in explained.status_reason
    assert "copper loss in the design" in explained.status_reason


def test_other_cooling_is_told_to_raise_its_values():
    config, winding, losses, iron = records()
    entered = inputs(cooling="forced_air")
    result = thermal_estimate(config, entered, winding, losses, iron, with_copper_feedback=True)
    reason = explain_unavailable(result, config, entered, winding, losses, iron).status_reason
    assert "faster than" not in reason and "With forced air the winding" in reason
    assert "raise the heat-transfer values" in reason and "Forced air or Liquid jacket" not in reason


def test_other_results_are_left_alone():
    config, winding, losses, iron = records()
    missing = iron.model_copy(update={"status": "unavailable", "iron_loss_W": None})
    unrelated = thermal_estimate(config, inputs(), winding, losses, missing, with_copper_feedback=True)
    assert explain_unavailable(unrelated, config, inputs(), winding, losses, missing) is unrelated
    cooled = inputs(housing_h_W_m2K=500, end_space_h_W_m2K=500)
    available = thermal_estimate(config, cooled, winding, losses, iron, with_copper_feedback=True)
    assert available.status != "unavailable"
    assert explain_unavailable(available, config, cooled, winding, losses, iron) is available
