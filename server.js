const path = require('path');
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* no .env file: use the real environment */ }
const express = require('express');
const { cg, getStats } = require('./src/coingecko');
const { checkToken, listPools, E } = require('./src/check');
const { renderCard } = require('./src/card');

if (!process.env.COINGECKO_API_KEY) console.warn('COINGECKO_API_KEY is not set. Copy .env.example to .env and add your own key.');

const app = express();
app.disable('x-powered-by');
const wrap = (fn) => async (req, res) => {
  try { res.set('Cache-Control', 'no-store'); res.json(await fn(req)); }
  catch (e) { res.status(e.status && e.status >= 400 && e.status < 600 ? e.status : 502).json({ error: e.message }); }
};

app.get('/api/health', wrap(async () => { await cg('/ping', {}, { ttl: 30 }); return { ok: true, time: new Date().toISOString() }; }));
app.get('/api/check/:address', wrap((req) => checkToken(req.params.address)));
app.get('/api/check/:address/card.png', async (req, res) => {
  try {
    const r = await checkToken(req.params.address);
    const png = await renderCard(r);
    res.set({ 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
    if (req.query.download) res.set('Content-Disposition', 'attachment; filename="check-' + (r.token.symbol || 'token').replace(/[^A-Za-z0-9]/g, '') + '.png"');
    res.send(png);
  } catch (e) { res.status(e.status && e.status >= 400 && e.status < 600 ? e.status : 502).json({ error: e.message }); }
});
app.get('/api/pools/trending', wrap(async () => ({ pools: await listPools('trending'), updatedAt: new Date().toISOString() })));
app.get('/api/pools/new', wrap(async () => ({ pools: await listPools('new'), updatedAt: new Date().toISOString() })));

// Which Coingecko endpoint powers which check (shown in the "How it works" section)
const HOW = [
  { check: 'How new is it? (pool age)', endpoint: E.token, field: 'included pools → pool_created_at' },
  { check: 'Money in the pool (liquidity)', endpoint: E.token, field: 'total_reserve_in_usd' },
  { check: 'Liquidity vs token value', endpoint: E.token, field: 'market_cap_usd / fdv_usd' },
  { check: 'Do a few wallets own most of it?', endpoint: E.info + ' + ' + E.holders, field: 'holders.distribution_percentage.top_10, holders[].percentage' },
  { check: 'How many holders?', endpoint: E.info, field: 'holders.count' },
  { check: 'Can more tokens be printed? / Can tokens be frozen?', endpoint: E.info, field: 'mint_authority, freeze_authority' },
  { check: 'How much does the creator hold?', endpoint: E.info, field: 'developer_holding_percentage' },
  { check: 'Buys vs sells (24h) + big price move', endpoint: E.token, field: 'pools transactions.h24, volume_usd.h24, price_change_percentage.h24' },
  { check: 'Latest trades right now', endpoint: E.trades, field: 'kind, volume_in_usd' },
  { check: 'Still on a launchpad?', endpoint: E.info, field: 'launchpad_details' },
  { check: 'Coingecko trust score', endpoint: E.info, field: 'gt_score, gt_verified' },
  { check: 'Real project links?', endpoint: E.info, field: 'websites, twitter_handle, telegram_handle, discord_url' },
  { check: 'Trending + brand-new token lists', endpoint: E.trending + ' , ' + E.newPools, field: 'include=base_token,dex' },
];
app.get('/api/meta', (req, res) => { res.set('Cache-Control', 'no-store'); res.json({ how: HOW, stats: getStats(), cacheSeconds: 60, base: 'https://pro-api.coingecko.com/api/v3' }); });

app.use(express.static(path.join(__dirname, 'public'), { etag: false, maxAge: 0 }));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (require.main === module && !process.env.VERCEL) {
  const PORT = Number(process.env.PORT) || 3000, HOST = process.env.HOST || '127.0.0.1';
  app.listen(PORT, HOST, () => console.log('Check Before You Buy running at http://' + HOST + ':' + PORT));
}
module.exports = app;
