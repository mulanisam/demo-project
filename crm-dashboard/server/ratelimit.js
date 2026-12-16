// Request limits per visitor, shared by every Tendr process through Valkey (PoultryBook's Docker valkey,
// VALKEY_URL=redis://127.0.0.1:6379/3). Without Valkey (or if it stops) each process counts on its own.
// A limiter never takes the site down: if counting fails, the request goes through.
import { createClient } from 'redis';

let valkey = null;
if (process.env.VALKEY_URL) {
  valkey = createClient({ url: process.env.VALKEY_URL, socket: { reconnectStrategy: (n) => Math.min(n * 500, 5000), connectTimeout: 2000 } });
  valkey.on('error', () => {}); // logged once below; counting falls back to memory meanwhile
  valkey.connect().then(() => console.log('[tendr] valkey connected (shared rate limits)')).catch((e) => console.warn('[tendr] valkey not reachable, limits per process:', e.message));
}
const local = new Map();
setInterval(() => { const t = Date.now(); for (const [k, v] of local) if (v.reset < t) local.delete(k); }, 60e3).unref();

async function hit(key, windowSec) {
  if (valkey?.isReady) {
    const k = `tendr:rl:${key}:${Math.floor(Date.now() / 1000 / windowSec)}`;
    const [n] = await valkey.multi().incr(k).expire(k, windowSec + 1).exec();
    return Number(n);
  }
  const now = Date.now(); const e = local.get(key);
  if (!e || e.reset < now) { local.set(key, { n: 1, reset: now + windowSec * 1000 }); return 1; }
  return ++e.n;
}

/** limit(name, max per window, windowSec, keyFn) -> express middleware answering 429 past the limit */
export const limit = (name, max, windowSec, keyFn) => async (req, res, next) => {
  try {
    const n = await hit(`${name}:${keyFn(req)}`, windowSec);
    if (n > max) { res.setHeader('Retry-After', String(windowSec)); return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' }); }
  } catch { /* never block on a counting failure */ }
  next();
};
export const clientIp = (req) => req.get('cf-connecting-ip') || req.ip || 'unknown';
export const valkeyReady = () => !!valkey?.isReady;
