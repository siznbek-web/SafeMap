import test from 'node:test';
import assert from 'node:assert/strict';
import type { Incident, PatrolUnit } from '../types/safety.ts';
import { computePredictiveForecast } from './forecastLogic.ts';

const SAMPLE_INCIDENTS: Incident[] = [
  {
    id: 'INC-1',
    title: 'ДТП на перекрёстке',
    category: 'traffic',
    severity: 'high',
    status: 'new',
    regionId: 'tashkent',
    address: 'пр. Навои, 12',
    description: 'Столкновение двух автомобилей',
    location: { lat: 41.32, lng: 69.24 },
    reportedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    anonymous: false,
  },
  {
    id: 'INC-2',
    title: 'Конфликт у метро',
    category: 'public_order',
    severity: 'medium',
    status: 'in_progress',
    regionId: 'tashkent',
    address: 'пл. Чорсу',
    description: 'Нарушение общественного порядка',
    location: { lat: 41.326, lng: 69.234 },
    reportedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    anonymous: true,
  },
  {
    id: 'INC-3',
    title: 'Повреждение светофора',
    category: 'road_hazard',
    severity: 'low',
    status: 'resolved',
    regionId: 'samarkand',
    address: 'ул. Ташкентская',
    description: 'Светофор восстановлен',
    location: { lat: 39.655, lng: 66.97 },
    reportedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    anonymous: false,
  },
];

const SAMPLE_PATROLS: PatrolUnit[] = [
  {
    id: 'PAT-1',
    callsign: 'Беркут-01',
    type: 'car',
    regionId: 'tashkent',
    district: 'Шайхантахур',
    status: 'available',
    location: { lat: 41.31, lng: 69.24 },
    officersCount: 2,
    updatedAt: new Date().toISOString(),
  },
];

test('computePredictiveForecast produces 8 slots for 24h and 7 slots for 7d', () => {
  const f24 = computePredictiveForecast(SAMPLE_INCIDENTS, SAMPLE_PATROLS, 'all', '24h', 'ru');
  assert.equal(f24.slots.length, 8);
  assert.ok(f24.peakSlot.riskIndex >= f24.averageIndex);
  assert.ok(f24.totalExpected > 0);

  const f7 = computePredictiveForecast(SAMPLE_INCIDENTS, SAMPLE_PATROLS, 'all', '7d', 'uz');
  assert.equal(f7.slots.length, 7);
  assert.equal(f7.slots[0].label, 'Du');
  assert.ok(f7.regionAdvice.length >= 2);
});

test('computePredictiveForecast scopes advice to selected region', () => {
  const scoped = computePredictiveForecast(SAMPLE_INCIDENTS, SAMPLE_PATROLS, 'tashkent', '24h', 'ru');
  assert.equal(scoped.regionAdvice.length, 1);
  assert.equal(scoped.regionAdvice[0].regionId, 'tashkent');
  assert.ok(scoped.regionAdvice[0].recommendedExtraPatrols >= 1);
});
