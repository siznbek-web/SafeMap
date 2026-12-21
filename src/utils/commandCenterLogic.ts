import type { Incident, PatrolUnit, SeverityLevel } from '../types/safety.ts';
import { HOURLY_PROFILE } from './forecastLogic.ts';
import { UZBEKISTAN_REGIONS } from './safetyLogic.ts';

/* Deterministic, explainable numbers for the analytics command centre. */

export interface TimelinePoint {
  hour: number;
  label: string;
  value: number;
  kind: 'fact' | 'forecast';
}

const SEVERITY_WEIGHT: Record<SeverityLevel, number> = { high: 3, medium: 2, low: 1 };

function isActive(i: Incident): boolean {
  return i.status === 'new' || i.status === 'in_progress';
}

/**
 * Hourly incident counts for the past `pastHours` (confirmed reports) followed by
 * `futureHours` of forecast scaled by the typical daily load profile.
 */
export function buildIncidentTimeline(
  incidents: Incident[],
  now: Date,
  pastHours = 12,
  futureHours = 6
): TimelinePoint[] {
  const hourStart = new Date(now);
  hourStart.setMinutes(0, 0, 0);
  const startMs = hourStart.getTime() - (pastHours - 1) * 3_600_000;
  const points: TimelinePoint[] = [];
  for (let i = 0; i < pastHours; i++) {
    const from = startMs + i * 3_600_000;
    const to = from + 3_600_000;
    const hour = new Date(from).getHours();
    const value = incidents.filter((inc) => {
      const ts = Date.parse(inc.reportedAt);
      return ts >= from && ts < to;
    }).length;
    points.push({ hour, label: `${String(hour).padStart(2, '0')}:00`, value, kind: 'fact' });
  }
  const pastTotal = points.reduce((acc, p) => acc + p.value, 0);
  const profileMean = HOURLY_PROFILE.reduce((a, b) => a + b, 0) / HOURLY_PROFILE.length;
  // Recent reports weigh more than the 12h average, with a floor so the forecast is never empty.
  const recent = points.slice(-3).reduce((acc, p) => acc + p.value, 0) / 3;
  const baseRate = Math.max(0.4, (pastTotal / pastHours) * 0.5 + recent * 0.5);
  for (let i = 1; i <= futureHours; i++) {
    const hour = (hourStart.getHours() + i) % 24;
    const value = Math.round(baseRate * (HOURLY_PROFILE[hour] / profileMean) * 10) / 10;
    points.push({ hour, label: `${String(hour).padStart(2, '0')}:00`, value, kind: 'forecast' });
  }
  return points;
}

export interface RegionRisk {
  regionId: string;
  score: number;
  level: SeverityLevel;
  active: number;
  high: number;
  availablePatrols: number;
  totalPatrols: number;
}

/** Risk 0–100 per region: severity-weighted active load against free crews. */
export function rankRegionsByRisk(incidents: Incident[], patrols: PatrolUnit[]): RegionRisk[] {
  return UZBEKISTAN_REGIONS.filter((r) => r.id !== 'all')
    .map((region) => {
      const active = incidents.filter((i) => i.regionId === region.id && isActive(i));
      const load = active.reduce((acc, i) => acc + SEVERITY_WEIGHT[i.severity], 0);
      const regionPatrols = patrols.filter((p) => p.regionId === region.id);
      const availablePatrols = regionPatrols.filter((p) => p.status === 'available').length;
      const score = Math.min(100, Math.round((load * 16) / (1 + availablePatrols * 0.6)));
      const highCount = active.filter((i) => i.severity === 'high').length;
      const level: SeverityLevel =
        highCount >= 2 || score >= 55 ? 'high' : score >= 25 || active.length >= 2 ? 'medium' : 'low';
      return {
        regionId: region.id,
        score,
        level,
        active: active.length,
        high: highCount,
        availablePatrols,
        totalPatrols: regionPatrols.length,
      };
    })
    .sort((a, b) => b.score - a.score || b.active - a.active);
}

export const HEAT_WINDOWS = [0, 4, 8, 12, 16, 20] as const;

/** Forecast intensity (0–1) per region and 4-hour window of the day. */
export function buildRiskHeatmap(ranked: RegionRisk[], rows = 6): Array<{ regionId: string; cells: number[] }> {
  const windowFactor = HEAT_WINDOWS.map(
    (start) => (HOURLY_PROFILE[start] + HOURLY_PROFILE[start + 1] + HOURLY_PROFILE[start + 2] + HOURLY_PROFILE[start + 3]) / 4
  );
  const maxFactor = Math.max(...windowFactor);
  return ranked.slice(0, rows).map((r) => ({
    regionId: r.regionId,
    cells: windowFactor.map((f) => {
      const base = 0.08 + (r.score / 100) * 0.92;
      return Math.round(Math.min(1, base * (f / maxFactor)) * 100) / 100;
    }),
  }));
}

export interface Recommendation {
  regionId: string;
  priority: SeverityLevel;
  extraPatrols: number;
  peakWindow: string;
  reasons: string[];
}

/** Turn the ranking into actionable advice, each with the reasons that produced it. */
export function buildRecommendations(
  ranked: RegionRisk[],
  t: (ru: string, uz: string) => string,
  limit = 3
): Recommendation[] {
  const peakHour = HOURLY_PROFILE.indexOf(Math.max(...HOURLY_PROFILE));
  const peakWindow = `${String(peakHour - 1).padStart(2, '0')}:00–${String(peakHour + 2).padStart(2, '0')}:00`;
  return ranked
    .filter((r) => r.active > 0)
    .slice(0, limit)
    .map((r) => {
      const reasons: string[] = [];
      reasons.push(
        t(
          `${r.active} активных обращений, из них ${r.high} высокого риска`,
          `${r.active} ta faol murojaat, shundan ${r.high} tasi yuqori xavfli`
        )
      );
      reasons.push(
        r.availablePatrols === 0
          ? t('нет свободных экипажей в регионе', 'hududda bo‘sh ekipaj yo‘q')
          : t(
              `свободно ${r.availablePatrols} из ${r.totalPatrols} экипажей`,
              `${r.totalPatrols} ta ekipajdan ${r.availablePatrols} tasi bo‘sh`
            )
      );
      reasons.push(t(`исторический пик нагрузки ${peakWindow}`, `yuklama cho‘qqisi ${peakWindow}`));
      const extraPatrols = r.level === 'high' ? 2 : r.level === 'medium' || r.availablePatrols === 0 ? 1 : 0;
      return { regionId: r.regionId, priority: r.level, extraPatrols, peakWindow, reasons };
    });
}
