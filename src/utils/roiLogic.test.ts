import test from 'node:test';
import assert from 'node:assert/strict';
import type { Incident } from '../types/safety.ts';
import {
  buildIncidentsCsv,
  calculateRoi,
  DEFAULT_ROI_INPUTS,
  escapeCsvCell,
} from './roiLogic.ts';

test('calculateRoi computes coherent positive savings and 12-month curve', () => {
  const result = calculateRoi(DEFAULT_ROI_INPUTS);
  assert.equal(result.totalPatrols, 72);
  assert.equal(result.monthlyCurve.length, 12);
  assert.ok(result.annualGrossSavingsMln > 0);
  assert.ok(result.paybackMonths > 0 && result.paybackMonths < 24);
  assert.ok(result.monthlyCurve[11].cumulativeSavingsMln > result.monthlyCurve[0].cumulativeSavingsMln);
  assert.equal(result.monthlyCurve[11].cumulativeSavingsMln, result.annualGrossSavingsMln);
});

test('calculateRoi responds monotonically to pilot budget increase', () => {
  const lowBudget = calculateRoi({ ...DEFAULT_ROI_INPUTS, pilotBudgetMlnUzs: 300 });
  const highBudget = calculateRoi({ ...DEFAULT_ROI_INPUTS, pilotBudgetMlnUzs: 900 });
  assert.ok(highBudget.paybackMonths > lowBudget.paybackMonths);
  assert.ok(lowBudget.roiPercent > highBudget.roiPercent);
});

test('escapeCsvCell neutralizes spreadsheet formula injection', () => {
  assert.equal(escapeCsvCell('=CMD()'), `"'=CMD()"`);
  assert.equal(escapeCsvCell('+1+2'), `"'+1+2"`);
  assert.equal(escapeCsvCell('Безопасный "текст"'), `"Безопасный ""текст"""`);
});

test('buildIncidentsCsv includes UTF-8 BOM and incident fields', () => {
  const sample: Incident = {
    id: 'INC-999',
    title: 'Сигнал SOS',
    category: 'fire_emergency',
    severity: 'high',
    status: 'new',
    regionId: 'tashkent',
    address: 'ул. Навои, 1',
    description: 'Проверка CSV',
    location: { lat: 41.31, lng: 69.25 },
    reportedAt: '2026-12-21T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    anonymous: true,
  };
  const csv = buildIncidentsCsv([sample]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('INC-999'));
  assert.ok(csv.includes('Сигнал SOS'));
});
