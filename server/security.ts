import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { Incident } from '../src/types/safety.ts';

/**
 * Security middleware for the SafeMap AI Express server.
 * - Strict security headers (CSP-light, no sniffing, no framing by foreign origins).
 * - In-memory sliding-window rate limiting per IP (no external deps).
 * - Bearer-token guard for privileged mutation endpoints.
 * - PII stripping for every public snapshot / broadcast.
 */

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(self), camera=(self), microphone=(self), payment=()'
  );
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

function clientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0]!.trim();
  }
  return req.socket.remoteAddress ?? 'unknown';
}

interface RateLimitOptions {
  windowMs: number;
  max: number;
  name: string;
}

/** Sliding-window limiter. Memory is bounded by periodic pruning. */
export function rateLimit({ windowMs, max, name }: RateLimitOptions) {
  const hits = new Map<string, number[]>();

  const prune = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, stamps] of hits) {
      const fresh = stamps.filter((s) => s > cutoff);
      if (fresh.length === 0) hits.delete(key);
      else hits.set(key, fresh);
    }
  }, Math.max(windowMs, 30_000));
  prune.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${name}:${clientIp(req)}`;
    const now = Date.now();
    const cutoff = now - windowMs;
    const stamps = (hits.get(key) ?? []).filter((s) => s > cutoff);
    if (stamps.length >= max) {
      const retryAfterSec = Math.ceil((stamps[0]! + windowMs - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfterSec)));
      res.status(429).json({
        message: 'Слишком много запросов. Подождите немного и повторите попытку.',
      });
      return;
    }
    stamps.push(now);
    hits.set(key, stamps);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - stamps.length)));
    next();
  };
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * Privileged operator endpoints (status changes, dispatch, patrol management)
 * require `Authorization: Bearer <ADMIN_API_TOKEN>`. If the token is not
 * configured, these endpoints are disabled entirely (fail closed).
 * Live app traffic goes through Firestore, which enforces admin rules itself.
 */
export function requireAdminToken(req: Request, res: Response, next: NextFunction) {
  const expected = process.env.ADMIN_API_TOKEN;
  if (!expected || expected.length < 24) {
    res.status(503).json({
      message: 'Служебный API отключён: ADMIN_API_TOKEN не настроен на сервере.',
    });
    return;
  }
  const header = req.headers.authorization ?? '';
  const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!provided || !safeEqual(provided, expected)) {
    res.status(401).json({ message: 'Требуется авторизация оператора.' });
    return;
  }
  next();
}

/** Staff self-registration requires an access code issued by the duty office. */
export function verifyStaffCode(code: unknown): boolean {
  const expected = process.env.STAFF_ACCESS_CODE;
  if (!expected || typeof code !== 'string' || code.trim().length === 0) return false;
  return safeEqual(code.trim().toUpperCase(), expected.trim().toUpperCase());
}

export function stripIncidentPii(incident: Incident): Incident {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { reporterContact: _contact, ...rest } = incident;
  return rest as Incident;
}

export function publicSnapshot<T extends { incidents: Incident[] }>(snapshot: T): T {
  return {
    ...snapshot,
    incidents: snapshot.incidents.map(stripIncidentPii),
  };
}
