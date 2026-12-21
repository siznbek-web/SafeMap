import test from 'node:test';
import assert from 'node:assert/strict';
import type { Incident, PatrolUnit } from '../types/safety.ts';
import {
  buildIncidentTimeline,
  buildRecommendations,
  buildRiskHeatmap,
  rankRegionsByRisk,
} from './commandCenterLogic.ts';

const now = new Date('2026-12-21T15:30:00Z');

function inc(id: string, regionId: string, severity: Incident['severity'], minsAgo: number, status: Incident['status'] = 'new'): Incident {
  const ts = new Date(now.getTime() - minsAgo * 60_000).toISOString();
  return {
    id, title: id, category: 'traffic', severity, status, regionId, address: '', description: '',
    location: { lat: 41.3, lng: 69.2 }, reportedAt: ts, updatedAt: ts, anonymous: true,
  };
}

function patrol(id: string, regionId: string, status: PatrolUnit['status']): PatrolUnit {
  return { id, callsign: id, type: 'car', regionId, district: '', status, location: { lat: 41.3, lng: 69.2 }, officersCount: 2 } as PatrolUnit;
}

test('timeline splits confirmed facts from forecast hours', () => {
  const points = buildIncidentTimeline([inc('a', 'tashkent', 'high', 10), inc('b', 'tashkent', 'low', 70)], now, 12, 6);
  assert.equal(points.length, 18);
  assert.equal(points.filter((p) => p.kind === 'fact').length, 12);
  assert.equal(points.filter((p) => p.kind === 'forecast').length, 6);
  assert.equal(points.filter((p) => p.kind === 'fact').reduce((a, p) => a + p.value, 0), 2);
  assert.ok(points.filter((p) => p.kind === 'forecast').every((p) => p.value > 0));
});

test('regions with severe load and no free crews rank first', () => {
  const ranked = rankRegionsByRisk(
    [inc('a', 'tashkent', 'high', 5), inc('b', 'tashkent', 'high', 5), inc('c', 'samarkand', 'low', 5), inc('d', 'bukhara', 'high', 5, 'resolved')],
    [patrol('p1', 'samarkand', 'available'), patrol('p2', 'tashkent', 'on_scene')]
  );
  assert.equal(ranked[0].regionId, 'tashkent');
  assert.equal(ranked[0].level, 'high');
  assert.equal(ranked.find((r) => r.regionId === 'bukhara')?.active, 0);
  const heat = buildRiskHeatmap(ranked, 3);
  assert.equal(heat.length, 3);
  assert.ok(heat[0].cells.every((c) => c >= 0 && c <= 1));
  const recs = buildRecommendations(ranked, (ru) => ru);
  assert.equal(recs[0].regionId, 'tashkent');
  assert.ok(recs[0].extraPatrols >= 1);
  assert.ok(recs[0].reasons.length >= 2);
});
