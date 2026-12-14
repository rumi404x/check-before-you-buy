// CoinGecko Pro API client. The key is read from the environment on the server only.
// It is never logged, never put in error messages and never sent to the browser.
const BASE = 'https://pro-api.coingecko.com/api/v3';
const cache = new Map();      // url -> { t, data }
const inflight = new Map();   // url -> Promise
const stats = new Map();      // endpoint template -> { calls, cacheHits, lastFetch, lastMs, lastError }

function key() {
  const k = process.env.COINGECKO_API_KEY;
  if (!k) throw Object.assign(new Error('COINGECKO_API_KEY is not set on the server'), { status: 500 });
  return k;
}

function stat(tpl) {
  if (!stats.has(tpl)) stats.set(tpl, { endpoint: tpl, calls: 0, cacheHits: 0, lastFetch: null, lastMs: null, lastError: null });
  return stats.get(tpl);
}

// cg('/simple/price', {ids:'solana'}, { ttl: 60, tpl: '/simple/price' })
async function cg(path, params = {}, { ttl = 60, tpl = path } = {}) {
  const qs = new URLSearchParams(params).toString();
  const url = BASE + path + (qs ? '?' + qs : '');
  const s = stat(tpl);
  const hit = cache.get(url);
  if (hit && Date.now() - hit.t < ttl * 1000) { s.cacheHits++; return hit.data; }
  if (inflight.has(url)) return inflight.get(url);
  const p = (async () => {
    const t0 = Date.now();
    try {
      s.calls++;
      const r = await fetch(url, { headers: { 'x-cg-pro-api-key': key(), accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!r.ok) {
        const err = new Error(`CoinGecko API ${r.status} for ${tpl}`);
        err.status = r.status;
        throw err;
      }
      const data = await r.json();
      cache.set(url, { t: Date.now(), data });
      s.lastFetch = new Date().toISOString(); s.lastMs = Date.now() - t0; s.lastError = null;
      return data;
    } catch (e) {
      s.lastError = e.message;
      // serve stale data (up to 15 min old) rather than failing the dashboard
      if (hit && Date.now() - hit.t < 15 * 60 * 1000) return hit.data;
      if (!e.status) e.status = 502;
      throw e;
    } finally { inflight.delete(url); }
  })();
  inflight.set(url, p);
  return p;
}

const getStats = () => [...stats.values()];
module.exports = { cg, getStats };
