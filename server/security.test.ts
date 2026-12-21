import test from 'node:test';
import assert from 'node:assert/strict';
import { publicSnapshot, rateLimit, requireAdminToken, stripIncidentPii, verifyStaffCode } from './security.ts';
import type { Incident } from '../src/types/safety.ts';

function mockRes() {
  const res: { statusCode: number; body: unknown; headers: Record<string, string>; status: (c: number) => typeof res; json: (b: unknown) => typeof res; setHeader: (k: string, v: string) => void } = {
    statusCode: 200,
    body: undefined,
    headers: {},
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    setHeader(k, v) { this.headers[k] = v; },
  };
  return res;
}
const req = (headers: Record<string, string> = {}) => ({ headers, socket: { remoteAddress: '10.0.0.1' } }) as never;

const incident = {
  id: 'INC-1', title: 't', category: 'other', severity: 'low', status: 'new', regionId: 'tashkent',
  address: 'a', description: 'd', location: { lat: 41.3, lng: 69.2 }, reportedAt: '', updatedAt: '',
  anonymous: false, reporterContact: '+998901234567',
} as Incident;

test('stripIncidentPii removes reporter phone', () => {
  assert.equal('reporterContact' in stripIncidentPii(incident), false);
  const snap = publicSnapshot({ incidents: [incident], patrols: [] });
  assert.equal(JSON.stringify(snap).includes('+998901234567'), false);
});

test('rateLimit blocks after max requests with 429', () => {
  const mw = rateLimit({ name: 't', windowMs: 60_000, max: 2 });
  let passed = 0;
  for (let i = 0; i < 3; i++) {
    const res = mockRes();
    mw(req(), res as never, () => { passed++; });
    if (i === 2) assert.equal(res.statusCode, 429);
  }
  assert.equal(passed, 2);
});

test('requireAdminToken fails closed without configured token', () => {
  delete process.env.ADMIN_API_TOKEN;
  const res = mockRes();
  let called = false;
  requireAdminToken(req({ authorization: 'Bearer anything' }), res as never, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res.statusCode, 503);
});

test('requireAdminToken accepts only the exact bearer token', () => {
  process.env.ADMIN_API_TOKEN = 'x'.repeat(32);
  const bad = mockRes();
  let called = false;
  requireAdminToken(req({ authorization: `Bearer ${'y'.repeat(32)}` }), bad as never, () => { called = true; });
  assert.equal(bad.statusCode, 401);
  requireAdminToken(req({ authorization: `Bearer ${'x'.repeat(32)}` }), mockRes() as never, () => { called = true; });
  assert.equal(called, true);
});

test('verifyStaffCode is case-insensitive and rejects empty codes', () => {
  process.env.STAFF_ACCESS_CODE = 'TEST-STAFF-CODE';
  assert.equal(verifyStaffCode('test-staff-code'), true);
  assert.equal(verifyStaffCode(''), false);
  assert.equal(verifyStaffCode('WRONG'), false);
});
