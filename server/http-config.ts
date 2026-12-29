import type { RequestHandler } from 'express';
export function allowedOrigins(value = process.env.API_ALLOWED_ORIGINS ?? ''): Set<string> {
  const origins = value.split(',').map(s => s.trim()).filter(Boolean);
  for (const origin of origins) {
    const url = new URL(origin);
    if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) throw new Error('API_ALLOWED_ORIGINS must contain exact HTTP(S) origins.');
  }
  if (process.env.NODE_ENV === 'production' && !origins.length) throw new Error('API_ALLOWED_ORIGINS is required in production.');
  return new Set(origins);
}
export function cors(origins: Set<string>): RequestHandler {
  return (req, res, next) => {
    const origin = req.headers.origin;
    res.vary('Origin');
    if (origin) {
      const local = process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
      if (!origins.has(origin) && !local) { res.status(403).json({error:'Origin is not allowed.'}); return; }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition');
    }
    if (req.method === 'OPTIONS') { res.sendStatus(204); return; }
    next();
  };
}
