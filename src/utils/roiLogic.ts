import type { Incident, RoiInputs, RoiResult } from '../types/safety.ts';
import { CATEGORY_LABELS, getRegionName, INCIDENT_STATUS_LABELS, SEVERITY_LABELS } from './safetyLogic.ts';

export const DEFAULT_ROI_INPUTS: RoiInputs = {
  districtsCount: 12,
  patrolsPerDistrict: 6,
  avgResponseMinutes: 14,
  targetReductionPct: 28,
  shiftHourlyCostUzs: 145000,
  pilotBudgetMlnUzs: 480,
};

export function calculateRoi(inputs: RoiInputs): RoiResult {
  const districtsCount = Math.max(1, Math.min(200, Math.round(inputs.districtsCount)));
  const patrolsPerDistrict = Math.max(1, Math.min(60, Math.round(inputs.patrolsPerDistrict)));
  const avgResponseMinutes = Math.max(4, Math.min(60, inputs.avgResponseMinutes));
  const targetReductionPct = Math.max(5, Math.min(60, inputs.targetReductionPct));
  const shiftHourlyCostUzs = Math.max(20000, Math.min(1000000, inputs.shiftHourlyCostUzs));
  const pilotBudgetMlnUzs = Math.max(50, Math.min(50000, inputs.pilotBudgetMlnUzs));

  const totalPatrols = districtsCount * patrolsPerDistrict;
  const minutesSavedPerCall = Number(
    ((avgResponseMinutes * targetReductionPct) / 100).toFixed(1)
  );

  // Conservative operational assumptions: 3.5 dispatched calls per patrol shift/day, 365 days.
  const annualCalls = totalPatrols * 3.5 * 365;
  const savedHoursPerYear = (annualCalls * minutesSavedPerCall) / 60;
  // Direct fuel + dispatch idle + crew-time efficiency value (UZS -> mln UZS).
  const annualFuelAndTimeSavingsMln = Number(
    ((savedHoursPerYear * shiftHourlyCostUzs * 0.22) / 1_000_000).toFixed(1)
  );

  // Avoided escalation/repeat-dispatch cost estimate per faster response.
  const annualPreventedDelayValueMln = Number(
    ((annualCalls * 0.04 * (targetReductionPct / 25) * 420_000) / 1_000_000).toFixed(1)
  );

  const annualGrossSavingsMln = Number(
    (annualFuelAndTimeSavingsMln + annualPreventedDelayValueMln).toFixed(1)
  );
  const monthlySavingsMln = annualGrossSavingsMln / 12;
  const paybackMonths =
    monthlySavingsMln > 0
      ? Number((pilotBudgetMlnUzs / monthlySavingsMln).toFixed(1))
      : 99;
  const netYear1Mln = Number((annualGrossSavingsMln - pilotBudgetMlnUzs).toFixed(1));
  const roiPercent = Math.round((netYear1Mln / pilotBudgetMlnUzs) * 100);

  // Ramp adoption smoothly during first 2 months while normalizing year total to annualGrossSavingsMln.
  const rawRamp = [0.45, 0.78, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
  const rampSum = rawRamp.reduce((acc, w) => acc + w, 0);
  let cumulative = 0;
  const monthlyCurve = rawRamp.map((weight, idx) => {
    const month = idx + 1;
    cumulative += (annualGrossSavingsMln * weight) / rampSum;
    return {
      month,
      cumulativeSavingsMln:
        month === 12 ? annualGrossSavingsMln : Number(cumulative.toFixed(1)),
      investmentMln: pilotBudgetMlnUzs,
    };
  });

  return {
    totalPatrols,
    annualFuelAndTimeSavingsMln,
    annualPreventedDelayValueMln,
    annualGrossSavingsMln,
    paybackMonths,
    netYear1Mln,
    roiPercent,
    minutesSavedPerCall,
    monthlyCurve,
  };
}

/**
 * Neutralize spreadsheet formula injection characters before RFC 4180 quoting.
 */
export function escapeCsvCell(raw: string | number | boolean | null | undefined): string {
  const str = String(raw ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function buildIncidentsCsv(incidents: Incident[]): string {
  const header = [
    'ID',
    'Заголовок',
    'Регион',
    'Категория',
    'Риск',
    'Статус',
    'Адрес',
    'Широта',
    'Долгота',
    'Дата',
  ]
    .map(escapeCsvCell)
    .join(';');

  const rows = incidents.map((inc) =>
    [
      inc.id,
      inc.title,
      getRegionName(inc.regionId),
      CATEGORY_LABELS[inc.category],
      SEVERITY_LABELS[inc.severity],
      INCIDENT_STATUS_LABELS[inc.status],
      inc.address,
      inc.location.lat.toFixed(5),
      inc.location.lng.toFixed(5),
      inc.reportedAt,
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  // Prefix UTF-8 BOM so Microsoft Excel opens Cyrillic & Uzbek characters properly.
  return `\uFEFF${[header, ...rows].join('\n')}`;
}
