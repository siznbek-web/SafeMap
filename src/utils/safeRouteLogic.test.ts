import test from 'node:test';
import assert from 'node:assert/strict';
import type { Incident } from '../types/safety.ts';
import {
  evaluateCorridorSafety,
  generateSafeRoutes,
  pointToSegmentDistanceKm,
  rankComputedRoutes,
} from './safeRouteLogic.ts';
import {
  getRegionBounds,
  isPointInBounds,
  UZBEKISTAN_MAP_BOUNDS,
} from './safetyLogic.ts';

function makeIncident(overrides: Partial<Incident>): Incident {
  return {
    id: 'INC-100',
    title: 'Test incident',
    category: 'public_order',
    severity: 'high',
    status: 'new',
    regionId: 'tashkent',
    address: 'Tashkent',
    description: 'Description for testing safety routing',
    location: { lat: 41.31, lng: 69.25 },
    reportedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    anonymous: true,
    ...overrides,
  };
}

test('pointToSegmentDistanceKm returns near 0 for point directly on segment', () => {
  const a = { lat: 41.30, lng: 69.20 };
  const b = { lat: 41.30, lng: 69.30 };
  const p = { lat: 41.30, lng: 69.25 };
  assert.ok(pointToSegmentDistanceKm(p, a, b) < 0.01);
});

test('evaluateCorridorSafety penalizes high-risk active incidents and ignores resolved ones', () => {
  const path = [
    { lat: 41.30, lng: 69.20 },
    { lat: 41.30, lng: 69.30 },
  ];
  const activeHigh = makeIncident({ id: 'INC-1', severity: 'high', status: 'new', location: { lat: 41.30, lng: 69.25 } });
  const resolvedHigh = makeIncident({ id: 'INC-2', severity: 'high', status: 'resolved', location: { lat: 41.30, lng: 69.25 } });

  const dangerEval = evaluateCorridorSafety(path, [activeHigh], 'walk');
  const clearEval = evaluateCorridorSafety(path, [resolvedHigh], 'walk');

  assert.ok(dangerEval.safetyScore < 70);
  assert.equal(dangerEval.highRiskCount, 1);
  assert.equal(clearEval.safetyScore, 100);
  assert.equal(clearEval.nearbyIncidents.length, 0);
});

test('generateSafeRoutes returns 3 distinct options where safest avoids central incident', () => {
  const origin = { lat: 41.30, lng: 69.20 };
  const destination = { lat: 41.30, lng: 69.30 };
  const blockingIncidents: Incident[] = [
    makeIncident({ id: 'INC-1', severity: 'high', location: { lat: 41.30, lng: 69.24 } }),
    makeIncident({ id: 'INC-2', severity: 'high', location: { lat: 41.30, lng: 69.26 } }),
  ];

  const routes = generateSafeRoutes(origin, destination, blockingIncidents, 'walk');
  assert.equal(routes.length, 3);
  const safest = routes.find((r) => r.kind === 'safest')!;
  const direct = routes.find((r) => r.kind === 'direct')!;
  assert.ok(safest.safetyScore > direct.safetyScore);
  assert.ok(safest.avoidedCount > 0);
});

test('rankComputedRoutes ranks real road routes by safety score and preserves steps', () => {
  const hazard = makeIncident({
    id: 'INC-H',
    severity: 'high',
    location: { lat: 41.30, lng: 69.25 },
  });
  const riskyRoad = {
    points: [
      { lat: 41.30, lng: 69.20 },
      { lat: 41.30, lng: 69.30 },
    ],
    distanceMeters: 8400,
    durationSeconds: 720,
    steps: [{ instruction: 'Head east', distanceMeters: 8400 }],
  };
  const safeDetour = {
    points: [
      { lat: 41.30, lng: 69.20 },
      { lat: 41.34, lng: 69.25 },
      { lat: 41.30, lng: 69.30 },
    ],
    distanceMeters: 10200,
    durationSeconds: 900,
    steps: [{ instruction: 'Take northern bypass', distanceMeters: 10200 }],
  };

  const ranked = rankComputedRoutes([riskyRoad, safeDetour], [hazard], 'drive');
  assert.equal(ranked.length, 2);
  assert.equal(ranked[0].kind, 'safest');
  assert.equal(ranked[0].source, 'google_routes');
  assert.equal(ranked[0].distanceKm, 10.2);
  assert.equal(ranked[0].avoidedCount, 1);
  assert.equal(ranked[0].steps?.[0]?.instruction, 'Take northern bypass');
});

test('region map bounds strictly enclose regional points and stay inside Uzbekistan bounds', () => {
  const tashkentBounds = getRegionBounds('tashkent');
  assert.ok(isPointInBounds({ lat: 41.3111, lng: 69.2797 }, tashkentBounds));
  assert.ok(!isPointInBounds({ lat: 39.6542, lng: 66.9597 }, tashkentBounds)); // Samarkand outside Tashkent lock
  assert.ok(isPointInBounds({ lat: 39.6542, lng: 66.9597 }, UZBEKISTAN_MAP_BOUNDS));
  assert.ok(!isPointInBounds({ lat: 55.7558, lng: 37.6173 }, UZBEKISTAN_MAP_BOUNDS)); // Moscow outside Uzbekistan
});
