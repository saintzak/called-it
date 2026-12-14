import type { VercelRequest, VercelResponse } from '@vercel/node';

interface Bucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, Bucket>();

export function setCors(res: VercelResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
}

export function handlePreflight(req: VercelRequest, res: VercelResponse): boolean {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function sendJson(
  res: VercelResponse,
  status: number,
  body: unknown,
  cacheControl?: string
): void {
  setCors(res);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (cacheControl) {
    res.setHeader('Cache-Control', cacheControl);
  }
  res.status(status).send(JSON.stringify(body));
}

export function getClientIp(req: VercelRequest): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0]!.trim();
  }
  if (Array.isArray(fwd) && fwd[0]) {
    return fwd[0].trim();
  }
  return req.socket?.remoteAddress || 'unknown';
}

/**
 * Simple in-memory sliding-window rate limiter per IP + scope.
 * Returns true if allowed, false if rate-limited (also writes 429 response).
 */
export function enforceRateLimit(
  req: VercelRequest,
  res: VercelResponse,
  scope: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const ip = getClientIp(req);
  const key = `${scope}:${ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;

  let bucket = rateBuckets.get(key);
  if (!bucket) {
    bucket = { timestamps: [] };
    rateBuckets.set(key, bucket);
  }
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    res.setHeader('Retry-After', String(retryAfterSec));
    sendJson(res, 429, {
      error: 'Too many requests',
      retryAfterSec,
    });
    return false;
  }

  bucket.timestamps.push(now);
  return true;
}

export function queryStr(req: VercelRequest, key: string): string {
  const raw = req.query?.[key];
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw) && typeof raw[0] === 'string') return raw[0].trim();
  return '';
}

export function clearRateBucketsForTest(): void {
  rateBuckets.clear();
}
