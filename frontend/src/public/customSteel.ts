import type { MaterialCatalog, MotorConfig, PublicMaterialModel } from './model';

export interface CustomSteel {
  id: string;
  name: string;
  source: string;
  lamination_thickness_mm: number | null;
  bh_curve: Array<[number, number]>;
  curve_sha256: string;
  /** A measured core-loss table and the coefficients fitted to it (public issue 309). */
  core_loss?: CoreLossTable;
}

export interface CoreLossTable {
  points: Array<[number, number, number]>;
  table_sha256: string;
  density_kg_m3: number;
  resistivity_ohm_m: number | null;
  kh: number;
  alpha: number;
  kc: number;
  fit_method: 'three_term' | 'single_frequency';
  fit_mean_error: number;
  fit_max_error: number;
}

/** Fit-quality thresholds above which iron loss using the steel carries a warning (backend/steel_loss_table.py). */
export const LOSS_FIT_WARN_MEAN = 0.10;
export const LOSS_FIT_WARN_MAX = 0.25;

export function coreLossFitIsLoose(table: CoreLossTable): boolean {
  return table.fit_mean_error > LOSS_FIT_WARN_MEAN || table.fit_max_error > LOSS_FIT_WARN_MAX;
}

/** Specific loss in W/kg from the fitted model, f in Hz and peak B in tesla. */
export function fittedLossWPerKg(table: CoreLossTable, frequencyHz: number, fluxDensityT: number): number {
  return table.kh * frequencyHz * fluxDensityT ** table.alpha + table.kc * frequencyHz ** 2 * fluxDensityT ** 2;
}

function parseCoreLoss(value: unknown): CoreLossTable {
  const table = value as CoreLossTable | null;
  const finite = (number: unknown) => typeof number === 'number' && Number.isFinite(number);
  // The backend checks the table, its checksum and its fit in full; this keeps the shape and drops nothing.
  if (!table || typeof table !== 'object' || !Array.isArray(table.points) || table.points.length < 6 || table.points.length > 2048
    || table.points.some((point) => !Array.isArray(point) || point.length !== 3 || point.some((v) => !finite(v)))
    || typeof table.table_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(table.table_sha256)
    || ![table.density_kg_m3, table.kh, table.alpha, table.kc, table.fit_mean_error, table.fit_max_error].every(finite)
    || !(table.resistivity_ohm_m === null || finite(table.resistivity_ohm_m))
    || (table.fit_method !== 'three_term' && table.fit_method !== 'single_frequency')) {
    throw new Error('Invalid custom steel loss table. Reimport the steel with its loss table.');
  }
  return {
    points: table.points.map(([f, b, p]) => [f, b, p]), table_sha256: table.table_sha256,
    density_kg_m3: table.density_kg_m3, resistivity_ohm_m: table.resistivity_ohm_m,
    kh: table.kh, alpha: table.alpha, kc: table.kc, fit_method: table.fit_method,
    fit_mean_error: table.fit_mean_error, fit_max_error: table.fit_max_error,
  };
}

export type SteelTarget = 'stator' | 'rotor' | 'both';

export function parseCustomSteels(value: unknown): Record<string, CustomSteel> {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 16) {
    throw new Error('Expected at most 16 embedded custom steel definitions.');
  }
  const materials: Record<string, CustomSteel> = {};
  for (const [id, raw] of Object.entries(value)) {
    const item = raw as CustomSteel | null;
    if (!/^custom:[a-f0-9]{64}$/.test(id) || !item || item.id !== id
      || typeof item.name !== 'string' || !item.name.trim() || item.name.length > 120
      || typeof item.source !== 'string' || !item.source.trim() || item.source.length > 500
      || typeof item.curve_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.curve_sha256)
      || (item.lamination_thickness_mm !== null && (typeof item.lamination_thickness_mm !== 'number'
        || !Number.isFinite(item.lamination_thickness_mm) || item.lamination_thickness_mm <= 0 || item.lamination_thickness_mm > 10))
      || !Array.isArray(item.bh_curve) || item.bh_curve.length < 3 || item.bh_curve.length > 4096) {
      throw new Error('Invalid embedded custom steel definition. Reimport its CSV.');
    }
    item.bh_curve.forEach((point, index) => {
      if (!Array.isArray(point) || point.length !== 2 || point.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
        throw new Error(`Custom steel point ${index + 1} must contain two finite numbers.`);
      }
      const [b, h] = point;
      if (b < 0 || b > 5 || h < 0 || h > 1e7 || (index === 0 && (b !== 0 || h !== 0))) {
        throw new Error('Custom steel must start at (0,0), with B in 0–5 T and H in 0–10,000,000 A/m.');
      }
      if (index > 0) {
        const [previousB, previousH] = item.bh_curve[index - 1];
        const mu = b / (4 * Math.PI * 1e-7 * h);
        if (b <= previousB || h <= previousH || mu < 1 || mu > 1e6) {
          throw new Error(`Custom steel point ${index + 1}: B and H must increase and use valid steel units.`);
        }
      }
    });
    materials[id] = {
      id, name: item.name, source: item.source, lamination_thickness_mm: item.lamination_thickness_mm,
      curve_sha256: item.curve_sha256, bh_curve: item.bh_curve.map(([b, h]) => [b, h]),
      // A steel without a table keeps exactly the shape older versions saved.
      ...(item.core_loss === undefined || item.core_loss === null ? {} : { core_loss: parseCoreLoss(item.core_loss) }),
    };
  }
  return materials;
}

export function steelDisplayName(config: MotorConfig, id: string): string {
  return config.materials.custom_steels?.[id]?.name ?? id;
}

export function customSteelModel(material: CustomSteel): PublicMaterialModel {
  const last = material.bh_curve[material.bh_curve.length - 1];
  return {
    id: material.id, display_name: `${material.name} · Custom`, kind: 'electrical_steel',
    model_kind: 'nonlinear_bh', model_revision: 'user-supplied/v1', model_hash: material.id.slice(7),
    properties: {
      initial_relative_permeability: material.bh_curve[1][0] / (4 * Math.PI * 1e-7 * material.bh_curve[1][1]),
      curve_min_T: 0, curve_max_T: last[0], curve_max_H_A_per_m: last[1],
      source_description: material.source,
      ...(material.lamination_thickness_mm === null ? {} : { lamination_thickness_mm: material.lamination_thickness_mm }),
    },
    capabilities: { material_curve: true, saturation_visualization: true, hysteresis_loop: false,
      demagnetization_assessment: false, temperature_dependence: false, core_loss: material.core_loss !== undefined },
    curve: { x_quantity: 'field_strength', x_unit: 'A/m', x_scale: 'log1p', y_quantity: 'flux_density', y_unit: 'T',
      points: material.bh_curve.map(([b, h]) => [h, b]) },
    limitations: [`Source: ${material.source}`, 'User-supplied data; not a bundled validation reference.',
      `Data ends at ${last[0]} T. Higher fields use linear extrapolation of the final segment.`,
      material.core_loss
        ? `Core loss fitted to an imported table up to ${Math.max(...material.core_loss.points.map(([f]) => f))} Hz and ${Math.max(...material.core_loss.points.map(([, b]) => b))} T (mean error ${(material.core_loss.fit_mean_error * 100).toFixed(1)}%). Hysteresis-loop and temperature data are not included.`
        : 'Core-loss, hysteresis and temperature data are not included.'],
  };
}

export function projectMaterialCatalog(catalog: MaterialCatalog, config: MotorConfig): MaterialCatalog {
  const custom = Object.values(config.materials.custom_steels ?? {});
  return { ...catalog, steels: ['M350-50A', ...custom.map((item) => item.id)],
    models: { ...catalog.models, ...Object.fromEntries(custom.map((item) => [item.id, customSteelModel(item)])) } };
}
