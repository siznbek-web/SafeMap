import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyWsMessage,
  computeRiskZones,
  estimateEtaMinutes,
  filterIncidents,
  findNearestAvailablePatrol,
  findNearestRegionId,
  haversineDistanceKm,
  validateIncidentInput,
} from './safetyLogic.ts';
import type { Incident, PatrolUnit, SafetyStateSnapshot } from '../types/safety.ts';

const baseIncident: Incident = {
  id: 'INC-101',
  title: 'ДТП на перекрёстке Навои',
  category: 'traffic',
  severity: 'high',
  status: 'new',
  regionId: 'tashkent',
  address: 'пр. Навои, 12',
  description: 'Столкновение двух легковых автомобилей, требуется регулирование.',
  location: { lat: 41.321, lng: 69.254 },
  reportedAt: '2026-12-21T09:00:00.000Z',
  updatedAt: '2026-12-21T09:00:00.000Z',
  anonymous: true,
};

const basePatrols: PatrolUnit[] = [
  {
    id: 'PAT-1',
    callsign: 'Беркут-01',
    type: 'car',
    regionId: 'tashkent',
    district: 'Юнусабад',
    status: 'en_route',
    location: { lat: 41.322, lng: 69.255 },
    officersCount: 2,
    updatedAt: '2026-12-21T09:00:00.000Z',
  },
  {
    id: 'PAT-2',
    callsign: 'Сокол-04',
    type: 'car',
    regionId: 'tashkent',
    district: 'Мирзо-Улугбек',
    status: 'available',
    location: { lat: 41.335, lng: 69.295 },
    officersCount: 2,
    updatedAt: '2026-12-21T09:00:00.000Z',
  },
  {
    id: 'PAT-3',
    callsign: 'Щит-09',
    type: 'traffic',
    regionId: 'tashkent',
    district: 'Шайхантахур',
    status: 'available',
    location: { lat: 41.324, lng: 69.242 },
    officersCount: 2,
    updatedAt: '2026-12-21T09:00:00.000Z',
  },
];

test('haversineDistanceKm returns 0 for identical coordinates and accurate inter-city range', () => {
  assert.equal(
    haversineDistanceKm({ lat: 41.2995, lng: 69.2401 }, { lat: 41.2995, lng: 69.2401 }),
    0
  );
  const tashkentToSamarkand = haversineDistanceKm(
    { lat: 41.2995, lng: 69.2401 },
    { lat: 39.6542, lng: 66.9597 }
  );
  assert.ok(tashkentToSamarkand > 260 && tashkentToSamarkand < 285);
});

test('estimateEtaMinutes accounts for patrol speed and stays >= 1 minute', () => {
  assert.equal(estimateEtaMinutes(0, 'car'), 1);
  assert.ok(estimateEtaMinutes(5, 'traffic') <= estimateEtaMinutes(5, 'car'));
  assert.ok(estimateEtaMinutes(3, 'foot') > estimateEtaMinutes(3, 'car'));
});

test('findNearestAvailablePatrol skips busy units and picks closest available patrol', () => {
  const match = findNearestAvailablePatrol(baseIncident.location, basePatrols, 'tashkent');
  assert.ok(match);
  assert.equal(match.patrol.id, 'PAT-3');
  assert.ok(match.distanceKm < 2);
  assert.ok(match.etaMinutes >= 1);
});

test('findNearestAvailablePatrol returns null when all patrols are occupied', () => {
  const busy = basePatrols.map((p) => ({ ...p, status: 'reserve' as const }));
  assert.equal(findNearestAvailablePatrol(baseIncident.location, busy), null);
});

test('findNearestRegionId maps coordinates to nearest Uzbekistan city', () => {
  assert.equal(findNearestRegionId({ lat: 39.66, lng: 66.97 }), 'samarkand');
  assert.equal(findNearestRegionId({ lat: 42.45, lng: 59.6 }), 'nukus');
});

test('validateIncidentInput enforces required fields and Uzbekistan bounds', () => {
  const emptyErrors = validateIncidentInput({ anonymous: false });
  assert.ok(emptyErrors.title);
  assert.ok(emptyErrors.address);
  assert.ok(emptyErrors.description);
  assert.ok(emptyErrors.location);
  assert.ok(emptyErrors.reporterContact);

  const outsideErrors = validateIncidentInput({
    title: 'Проверка координат',
    category: 'traffic',
    severity: 'medium',
    regionId: 'tashkent',
    address: 'Тестовый адрес',
    description: 'Тестовое описание происшествия для проверки границ.',
    location: { lat: 55.75, lng: 37.61 },
    anonymous: true,
  });
  assert.ok(outsideErrors.location);

  const validErrors = validateIncidentInput({
    title: 'Не работает светофор',
    category: 'road_hazard',
    severity: 'medium',
    regionId: 'tashkent',
    address: 'ул. Амира Темура, 45',
    description: 'На оживлённом перекрёстке отключён светофор, затруднено движение.',
    location: { lat: 41.311, lng: 69.279 },
    anonymous: true,
  });
  assert.deepEqual(validErrors, {});
});

test('computeRiskZones clusters nearby active incidents and ignores resolved ones', () => {
  const nearby: Incident = {
    ...baseIncident,
    id: 'INC-102',
    severity: 'medium',
    location: { lat: 41.326, lng: 69.259 },
  };
  const resolved: Incident = {
    ...baseIncident,
    id: 'INC-103',
    status: 'resolved',
    location: { lat: 39.654, lng: 66.959 },
  };
  const zones = computeRiskZones([baseIncident, nearby, resolved]);
  assert.equal(zones.length, 1);
  assert.equal(zones[0].incidentCount, 2);
  assert.equal(zones[0].riskScore, 55);
  assert.equal(zones[0].riskLevel, 'high');
});

test('filterIncidents filters by region, severity, status, and search query', () => {
  const second: Incident = {
    ...baseIncident,
    id: 'INC-202',
    regionId: 'bukhara',
    severity: 'low',
    status: 'resolved',
    title: 'Отсутствует освещение в парке',
  };
  assert.equal(
    filterIncidents([baseIncident, second], {
      regionId: 'bukhara',
      severity: 'all',
      status: 'all',
      search: '',
    }).length,
    1
  );
  assert.equal(
    filterIncidents([baseIncident, second], {
      regionId: 'all',
      severity: 'all',
      status: 'all',
      search: 'свещ',
    })[0].id,
    'INC-202'
  );
});

test('applyWsMessage is idempotent on duplicate incident:created events', () => {
  const initial: SafetyStateSnapshot = {
    incidents: [baseIncident],
    patrols: basePatrols,
    alerts: [],
    lastAiReport: null,
    connectedClients: 1,
  };
  const afterDup = applyWsMessage(initial, { type: 'incident:created', payload: baseIncident });
  assert.equal(afterDup.incidents.length, 1);

  const created = { ...baseIncident, id: 'INC-999' };
  const afterNew = applyWsMessage(initial, { type: 'incident:created', payload: created });
  assert.equal(afterNew.incidents.length, 2);
  assert.equal(afterNew.incidents[0].id, 'INC-999');
});
