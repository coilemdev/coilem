"""A user's core-loss table for a custom steel, and the loss model fitted to it.

coilEM's iron loss uses one model for every steel (``backend/iron_loss.py``):

  p = kh · f · B^alpha + kc · f² · B²   (W/kg, f in Hz, peak B in tesla)

The bundled grades get kh, alpha and kc from published grade limits. A custom
steel can carry its own measured table instead (public issue 309):

- **Input.** UTF-8 CSV in long format, header ``f_Hz,B_T,P_W_per_kg`` in any
  column order, one measured point per row (6 to 2048 rows; the grid may be
  ragged). Peak polarisation J is accepted as B: they differ by μ0·H, about
  0.002 T at 1.5 T. Mass density is required; resistivity is optional.
- **Fit.** Least squares on relative error, with kh > 0, kc ≥ 0 and
  1 ≤ alpha ≤ 3. For each alpha the model is linear in kh and kc, so the fit
  is a bounded one-dimensional search over alpha around a two-term linear
  solve. A table measured at one frequency cannot separate the two terms:
  it needs the lamination thickness and resistivity, kc then comes from
  π²d²/(6·ρ_el·ρ_m), as for the bundled grades, and only kh and alpha are fitted.
- **Stored, not refitted.** The fitted coefficients are saved with the steel
  and solves use them as stored. Loading a steel refits once and refuses
  coefficients that differ from the refit (an edited file).
- **Fit quality.** Mean and maximum relative error are reported. Above
  :data:`WARN_MEAN_ERROR` or :data:`WARN_MAX_ERROR` every result using the
  steel carries a warning; the import is not refused.
- **Range.** Results using the steel report the share of loss above the
  table's own highest frequency and flux density.

Field solutions never change: this is post-processing only.
"""

from __future__ import annotations

import csv
import hashlib
import io
import math
import struct
from dataclasses import dataclass
from typing import Literal

import numpy as np
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

MIN_POINTS = 6
MAX_POINTS = 2048
MAX_FREQUENCY_HZ = 20_000.0
MAX_FLUX_DENSITY_T = 2.5
MAX_LOSS_W_PER_KG = 10_000.0
DENSITY_RANGE_KG_M3 = (6000.0, 9000.0)
RESISTIVITY_RANGE_OHM_M = (5e-8, 2e-6)
ALPHA_RANGE = (1.0, 3.0)
WARN_MEAN_ERROR = 0.10
WARN_MAX_ERROR = 0.25
# A stored coefficient may differ from a refit by this relative amount (platform rounding), no more.
REFIT_TOLERANCE = 1e-6
HEADER = ("f_Hz", "B_T", "P_W_per_kg")

LossPoint = tuple[float, float, float]


@dataclass(frozen=True)
class Fit:
    kh: float
    alpha: float
    kc: float
    mean_error: float
    max_error: float
    method: Literal["three_term", "single_frequency"]


def table_digest(points: list[LossPoint]) -> str:
    return hashlib.sha256(b"".join(
        struct.pack(">ddd", *(0.0 if value == 0 else value for value in point)) for point in points
    )).hexdigest()


def lamination_eddy_kc(thickness_m: float, resistivity_ohm_m: float, density_kg_m3: float) -> float:
    """The classical lamination eddy term, the same formula as the bundled grades use."""

    return math.pi**2 * thickness_m**2 / (6.0 * resistivity_ohm_m * density_kg_m3)


def validate_points(points: list[LossPoint]) -> None:
    """Refuse a table the fit cannot trust, naming the row (header is row 1) and the rule."""

    if not MIN_POINTS <= len(points) <= MAX_POINTS:
        raise ValueError(f"A loss table needs {MIN_POINTS} to {MAX_POINTS} measured points; this one has {len(points)}.")
    seen: dict[tuple[float, float], int] = {}
    for row, (f, b, p) in enumerate(points, start=2):
        if not all(math.isfinite(value) for value in (f, b, p)):
            raise ValueError(f"Row {row}: f_Hz, B_T and P_W_per_kg must be finite numbers.")
        if not 0 < f <= MAX_FREQUENCY_HZ:
            raise ValueError(f"Row {row}: frequency must be above 0 and at most {MAX_FREQUENCY_HZ:,.0f} Hz.")
        if not 0 < b <= MAX_FLUX_DENSITY_T:
            raise ValueError(f"Row {row}: peak flux density must be above 0 and at most {MAX_FLUX_DENSITY_T} T.")
        if not 0 < p <= MAX_LOSS_W_PER_KG:
            raise ValueError(f"Row {row}: loss must be above 0 and at most {MAX_LOSS_W_PER_KG:,.0f} W/kg.")
        if (f, b) in seen:
            raise ValueError(f"Row {row}: the same frequency and flux density as row {seen[(f, b)]}; keep one.")
        seen[(f, b)] = row
    if len({b for _, b, _ in points}) < 2:
        raise ValueError("A loss table needs at least two flux densities.")
    rows = {(f, b): row for (f, b), row in seen.items()}
    for key, axis in (("frequency", 0), ("flux density", 1)):
        groups: dict[float, list[LossPoint]] = {}
        for point in points:
            groups.setdefault(point[1 - axis], []).append(point)
        for group in groups.values():
            ordered = sorted(group, key=lambda point: point[axis])
            for lower, upper in zip(ordered, ordered[1:]):
                if upper[2] <= lower[2]:
                    other = "flux density" if key == "frequency" else "frequency"
                    raise ValueError(
                        f"Row {rows[(upper[0], upper[1])]}: loss must rise with {key} at the same {other}; "
                        f"it does not rise from row {rows[(lower[0], lower[1])]}."
                    )


def parse_csv(text: str) -> list[LossPoint]:
    text = text.lstrip("﻿")
    lines = [line for line in text.splitlines() if line.strip() and not line.lstrip().startswith("#")]
    try:
        rows = list(csv.reader(io.StringIO("\n".join(lines)), strict=True))
    except csv.Error as exc:
        raise ValueError(f"Invalid CSV: {exc}") from exc
    header = [value.strip() for value in rows[0]] if rows else []
    if sorted(header) != sorted(HEADER):
        raise ValueError("The loss table header must name f_Hz, B_T and P_W_per_kg, in any order.")
    order = [header.index(name) for name in HEADER]
    points: list[LossPoint] = []
    for row, values in enumerate(rows[1:], start=2):
        if len(values) != 3:
            if len(values) > 3 or any(";" in value for value in values):
                raise ValueError(
                    f"Row {row}: this looks like decimal commas (1,5). Save the table comma-separated "
                    "with decimal points (1.5)."
                )
            raise ValueError(f"Row {row}: expected three numbers: f_Hz, B_T and P_W_per_kg.")
        try:
            numbers = [float(values[index]) for index in order]
        except ValueError as exc:
            raise ValueError(f"Row {row}: expected three numbers: f_Hz, B_T and P_W_per_kg.") from exc
        points.append((numbers[0], numbers[1], numbers[2]))
    validate_points(points)
    return points


def _two_term(hysteresis: np.ndarray, eddy: np.ndarray, measured: np.ndarray, kc: float | None) -> tuple[float, float]:
    """kh, kc minimising relative error for a fixed alpha (kc fixed when given), kc >= 0."""

    weight = 1.0 / measured
    if kc is not None:
        a = hysteresis * weight
        target = (measured - kc * eddy) * weight
        return float(a @ target / (a @ a)), kc
    matrix = np.column_stack([hysteresis * weight, eddy * weight])
    solution, *_ = np.linalg.lstsq(matrix, np.ones_like(measured), rcond=None)
    kh, fitted_kc = float(solution[0]), float(solution[1])
    if fitted_kc < 0:
        a = hysteresis * weight
        return float(a.sum() / (a @ a)), 0.0
    return kh, fitted_kc


def fit_points(points: list[LossPoint], kc: float | None = None) -> Fit:
    """Fit kh, alpha and kc (or kh and alpha with ``kc`` given) on relative error."""

    data = np.asarray(points, dtype=float)
    f, b, measured = data[:, 0], data[:, 1], data[:, 2]
    eddy = f**2 * b**2

    def solve(alpha: float) -> tuple[float, float, float]:
        kh, kc_value = _two_term(f * b**alpha, eddy, measured, kc)
        error = (kh * f * b**alpha + kc_value * eddy) / measured - 1.0
        return float(error @ error), kh, kc_value

    low, high = ALPHA_RANGE
    grid = np.linspace(low, high, 201)
    costs = [solve(float(alpha))[0] for alpha in grid]
    best = int(np.argmin(costs))
    a, c = float(grid[max(best - 1, 0)]), float(grid[min(best + 1, len(grid) - 1)])
    golden = (math.sqrt(5) - 1) / 2
    x1, x2 = c - golden * (c - a), a + golden * (c - a)
    f1, f2 = solve(x1)[0], solve(x2)[0]
    for _ in range(80):
        if f1 <= f2:
            c, x2, f2 = x2, x1, f1
            x1 = c - golden * (c - a)
            f1 = solve(x1)[0]
        else:
            a, x1, f1 = x1, x2, f2
            x2 = a + golden * (c - a)
            f2 = solve(x2)[0]
    alpha = (a + c) / 2
    if costs[best] < solve(alpha)[0]:
        alpha = float(grid[best])  # the bound itself, when the best alpha lies on it
    _, kh, kc_value = solve(alpha)
    if not kh > 0:
        raise ValueError("The table leaves no positive hysteresis loss; check that P_W_per_kg is loss per kilogram.")
    errors = np.abs((kh * f * b**alpha + kc_value * eddy) / measured - 1.0)
    return Fit(
        kh=kh,
        alpha=alpha,
        kc=kc_value,
        mean_error=float(errors.mean()),
        max_error=float(errors.max()),
        method="single_frequency" if kc is not None else "three_term",
    )


def fit_table(points: list[LossPoint], *, density_kg_m3: float, resistivity_ohm_m: float | None, thickness_mm: float | None) -> Fit:
    if len({f for f, _, _ in points}) >= 2:
        return fit_points(points)
    if resistivity_ohm_m is None or thickness_mm is None:
        raise ValueError(
            "A table measured at one frequency cannot separate hysteresis from eddy-current loss. "
            "Add the lamination thickness and resistivity, or points at a second frequency."
        )
    return fit_points(points, kc=lamination_eddy_kc(thickness_mm * 1e-3, resistivity_ohm_m, density_kg_m3))


class CoreLossTable(BaseModel):
    """A custom steel's measured loss table and the coefficients fitted to it."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)
    points: list[tuple[float, float, float]] = Field(min_length=MIN_POINTS, max_length=MAX_POINTS)
    table_sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    density_kg_m3: float = Field(ge=DENSITY_RANGE_KG_M3[0], le=DENSITY_RANGE_KG_M3[1])
    resistivity_ohm_m: float | None = Field(default=None, ge=RESISTIVITY_RANGE_OHM_M[0], le=RESISTIVITY_RANGE_OHM_M[1])
    kh: float = Field(gt=0)
    alpha: float = Field(ge=ALPHA_RANGE[0], le=ALPHA_RANGE[1])
    kc: float = Field(ge=0)
    fit_method: Literal["three_term", "single_frequency"]
    fit_mean_error: float = Field(ge=0)
    fit_max_error: float = Field(ge=0)

    @field_validator("points", mode="before")
    @classmethod
    def numeric_points(cls, value):
        if not isinstance(value, (list, tuple)) or any(
            not isinstance(point, (list, tuple)) or len(point) != 3
            or any(isinstance(number, bool) or not isinstance(number, (int, float)) for number in point)
            for point in value
        ):
            raise ValueError("Loss points must each hold numeric f_Hz, B_T and P_W_per_kg.")
        return [tuple(float(number) for number in point) for point in value]

    @model_validator(mode="after")
    def check_table(self):
        validate_points(self.points)
        if self.table_sha256 != table_digest(self.points):
            raise ValueError("Loss table checksum mismatch; reimport the original CSV.")
        return self

    @property
    def max_frequency_hz(self) -> float:
        return max(f for f, _, _ in self.points)

    @property
    def max_flux_density_t(self) -> float:
        return max(b for _, b, _ in self.points)

    @property
    def fit_warning(self) -> str | None:
        if self.fit_mean_error <= WARN_MEAN_ERROR and self.fit_max_error <= WARN_MAX_ERROR:
            return None
        return (
            f"The loss model fits this steel's table loosely (mean error {self.fit_mean_error:.0%}, "
            f"largest {self.fit_max_error:.0%}); treat its iron loss as approximate."
        )

    def check_against(self, thickness_mm: float | None) -> None:
        """Refuse stored coefficients that a refit of the same table does not give."""

        refit = fit_table(self.points, density_kg_m3=self.density_kg_m3, resistivity_ohm_m=self.resistivity_ohm_m, thickness_mm=thickness_mm)
        for name in ("kh", "alpha", "kc"):
            stored, fresh = getattr(self, name), getattr(refit, name)
            if abs(stored - fresh) > REFIT_TOLERANCE * max(abs(fresh), 1e-12):
                raise ValueError("The stored loss coefficients do not match the loss table; reimport the table.")
        if self.fit_method != refit.method:
            raise ValueError("The stored loss coefficients do not match the loss table; reimport the table.")


def build_table(
    csv_text: str,
    *,
    density_kg_m3: float,
    resistivity_ohm_m: float | None,
    thickness_mm: float | None,
) -> CoreLossTable:
    if not DENSITY_RANGE_KG_M3[0] <= density_kg_m3 <= DENSITY_RANGE_KG_M3[1]:
        raise ValueError("Mass density must be between 6000 and 9000 kg/m³.")
    if resistivity_ohm_m is not None and not RESISTIVITY_RANGE_OHM_M[0] <= resistivity_ohm_m <= RESISTIVITY_RANGE_OHM_M[1]:
        raise ValueError("Resistivity must be between 5e-8 and 2e-6 Ω·m (5 to 200 µΩ·cm).")
    points = parse_csv(csv_text)
    fit = fit_table(points, density_kg_m3=density_kg_m3, resistivity_ohm_m=resistivity_ohm_m, thickness_mm=thickness_mm)
    return CoreLossTable(
        points=points,
        table_sha256=table_digest(points),
        density_kg_m3=density_kg_m3,
        resistivity_ohm_m=resistivity_ohm_m,
        kh=fit.kh,
        alpha=fit.alpha,
        kc=fit.kc,
        fit_method=fit.method,
        fit_mean_error=fit.mean_error,
        fit_max_error=fit.max_error,
    )
