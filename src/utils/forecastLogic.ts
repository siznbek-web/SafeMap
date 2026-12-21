import type {
  ForecastHorizon,
  ForecastRegionAdvice,
  ForecastResult,
  ForecastSlot,
  Incident,
  IncidentCategory,
  Language,
  PatrolUnit,
  SeverityLevel,
} from '../types/safety.ts';
import { UZBEKISTAN_REGIONS } from './safetyLogic.ts';

export const HOURLY_PROFILE = [
  0.52, 0.44, 0.39, 0.36, 0.42, 0.56, 0.72, 0.88,
  0.94, 0.91, 0.86, 0.89, 0.95, 0.92, 0.96, 1.02,
  1.12, 1.24, 1.32, 1.28, 1.15, 0.96, 0.78, 0.62,
];

const WEEKDAY_PROFILE = [0.92, 0.88, 0.95, 1.02, 1.18, 1.26, 1.06];

const DAY_LABELS_RU = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const DAY_LABELS_UZ = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];

function pickDominantCategory(
  incidents: Incident[],
  slotIndex: number,
  horizon: ForecastHorizon
): IncidentCategory {
  if (incidents.length === 0) return 'public_order';
  const weights: Partial<Record<IncidentCategory, number>> = {};
  for (const inc of incidents) {
    let w = inc.severity === 'high' ? 2.2 : inc.severity === 'medium' ? 1.4 : 0.9;
    // Evening / night windows weight public order & lighting higher; rush hours weight traffic.
    if (horizon === '24h') {
      const hour = slotIndex * 3;
      if ((hour >= 7 && hour <= 10) || (hour >= 16 && hour <= 19)) {
        if (inc.category === 'traffic' || inc.category === 'road_hazard') w *= 1.45;
      } else if (hour >= 20 || hour <= 4) {
        if (inc.category === 'public_order' || inc.category === 'lighting' || inc.category === 'theft') {
          w *= 1.4;
        }
      }
    }
    weights[inc.category] = (weights[inc.category] ?? 0) + w;
  }
  const sorted = Object.entries(weights).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
  return (sorted[0]?.[0] as IncidentCategory) ?? 'other';
}

export function computePredictiveForecast(
  incidents: Incident[],
  patrols: PatrolUnit[],
  regionId: string,
  horizon: ForecastHorizon,
  lang: Language = 'ru'
): ForecastResult {
  const scopedIncidents = incidents.filter((inc) =>
    regionId === 'all' ? true : inc.regionId === regionId
  );
  const activeIncidents = scopedIncidents.filter(
    (inc) => inc.status === 'new' || inc.status === 'in_progress'
  );
  const baseWeight = Math.max(
    1,
    activeIncidents.reduce(
      (sum, inc) =>
        sum + (inc.severity === 'high' ? 16 : inc.severity === 'medium' ? 10 : 5),
      0
    )
  );
  const baseIntensity = Math.min(92, Math.max(18, Math.round(baseWeight * (regionId === 'all' ? 0.65 : 1.35))));

  let rawSlots: Array<{ id: string; label: string; factor: number; expected: number }> = [];

  if (horizon === 'now') {
    const baseHour = 12;
    rawSlots = [0, 1, 2, 3, 4, 5].map((idx) => {
      const h = (baseHour - 5 + idx + 24) % 24;
      const factor = HOURLY_PROFILE[h] * (idx === 5 ? 1.04 : 0.94 + idx * 0.02);
      const expected = Math.max(
        0,
        Math.round((activeIncidents.length * factor) / 3.2)
      );
      return {
        id: `now-${idx}`,
        label: `${String(h).padStart(2, '0')}:00`,
        factor,
        expected,
      };
    });
  } else if (horizon === '24h') {
    rawSlots = [0, 3, 6, 9, 12, 15, 18, 21].map((hour, idx) => {
      const avgFactor =
        (HOURLY_PROFILE[hour] +
          HOURLY_PROFILE[(hour + 1) % 24] +
          HOURLY_PROFILE[(hour + 2) % 24]) /
        3;
      const expected = Math.max(
        1,
        Math.round(Math.max(1, activeIncidents.length) * avgFactor * 0.42)
      );
      return {
        id: `24h-${idx}`,
        label: `${String(hour).padStart(2, '0')}:00`,
        factor: avgFactor,
        expected,
      };
    });
  } else {
    const dayLabels = lang === 'uz' ? DAY_LABELS_UZ : DAY_LABELS_RU;
    rawSlots = WEEKDAY_PROFILE.map((factor, idx) => {
      const expected = Math.max(
        1,
        Math.round(Math.max(1, activeIncidents.length) * factor * 1.15)
      );
      return {
        id: `7d-${idx}`,
        label: dayLabels[idx],
        factor,
        expected,
      };
    });
  }

  const maxIndexRaw = Math.max(1, ...rawSlots.map((s) => Math.round(baseIntensity * s.factor)));
  const slots: ForecastSlot[] = rawSlots.map((slot, idx) => {
    const riskIndex = Math.min(98, Math.max(12, Math.round(baseIntensity * slot.factor)));
    return {
      id: slot.id,
      label: slot.label,
      riskIndex,
      expectedIncidents: slot.expected,
      dominantCategory: pickDominantCategory(activeIncidents, idx, horizon),
      isPeak: Math.round(baseIntensity * slot.factor) === maxIndexRaw,
    };
  });

  // Guarantee single clear peak slot for summary display.
  let peakSlot = slots[0];
  for (const s of slots) {
    if (s.riskIndex > peakSlot.riskIndex) peakSlot = s;
  }

  const averageIndex = Math.round(
    slots.reduce((acc, s) => acc + s.riskIndex, 0) / Math.max(1, slots.length)
  );
  const totalExpected = slots.reduce((acc, s) => acc + s.expectedIncidents, 0);

  const horizonMultiplier = horizon === '7d' ? 1.25 : horizon === '24h' ? 1.12 : 1.0;
  const cities = UZBEKISTAN_REGIONS.filter((r) =>
    regionId === 'all' ? r.id !== 'all' : r.id === regionId
  );

  const regionAdvice: ForecastRegionAdvice[] = cities
    .map((city) => {
      const activeCount = incidents.filter(
        (i) => i.regionId === city.id && (i.status === 'new' || i.status === 'in_progress')
      ).length;
      const highCount = incidents.filter(
        (i) =>
          i.regionId === city.id &&
          i.severity === 'high' &&
          (i.status === 'new' || i.status === 'in_progress')
      ).length;
      const patrolCount = patrols.filter((p) => p.regionId === city.id).length;
      const projectedLoad = Math.round((activeCount * 1.1 + highCount * 0.8) * horizonMultiplier * 10) / 10;
      const ratio = projectedLoad / Math.max(1, patrolCount);
      const recommendedExtraPatrols = ratio >= 1.7 ? 2 : ratio >= 1.15 ? 1 : 0;
      const riskLevel: SeverityLevel =
        highCount >= 2 || projectedLoad >= 4.5
          ? 'high'
          : activeCount >= 2 || projectedLoad >= 2.2
            ? 'medium'
            : 'low';
      return {
        regionId: city.id,
        activeCount,
        patrolCount,
        projectedLoad,
        recommendedExtraPatrols,
        riskLevel,
      };
    })
    .sort((a, b) => b.projectedLoad - a.projectedLoad);

  return {
    horizon,
    slots,
    peakSlot,
    averageIndex,
    totalExpected,
    regionAdvice,
  };
}
