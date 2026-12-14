// Builds the plain-language risk report for one Solana token.
// Every flag below comes from a real Coingecko API field. If a field is missing, the flag is skipped (never guessed).
const { cg } = require('./coingecko');

const NET = '/onchain/networks/solana';
const TTL = 60;
const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
const isAddr = (a) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a || '');
const strip = (id) => (id || '').replace(/^solana_/, '');

const fmt = {
  usd(v) {
    if (v == null) return 'n/a';
    const a = Math.abs(v);
    if (a >= 1e9) return '$' + (v / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (v / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return '$' + (v / 1e3).toFixed(1) + 'K';
    if (a >= 0.01) return '$' + v.toFixed(2);
    if (a === 0) return '$0';
    return '$' + v.toPrecision(3);
  },
  pct: (v, d = 1) => (v == null ? 'n/a' : (v > 0 ? '+' : '') + v.toFixed(d) + '%'),
  age(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return m + (m === 1 ? ' minute' : ' minutes');
    const h = Math.round(m / 60);
    if (h < 48) return h + (h === 1 ? ' hour' : ' hours');
    const d = Math.round(h / 24);
    if (d < 60) return d + ' days';
    const mo = Math.round(d / 30.4);
    if (mo < 24) return mo + ' months';
    return (d / 365).toFixed(1) + ' years';
  },
};

const E = {
  info: NET + '/tokens/{address}/info',
  token: NET + '/tokens/{address}?include=top_pools',
  holders: NET + '/tokens/{address}/top_holders',
  trades: NET + '/pools/{pool}/trades',
  pool: NET + '/pools/{pool}',
  trending: NET + '/trending_pools',
  newPools: NET + '/new_pools',
};

function httpErr(msg, status) { return Object.assign(new Error(msg), { status }); }

// If someone pastes a pool address instead of a token mint, find the pool's base token.
async function resolveMint(address) {
  try {
    const info = await cg(NET + '/tokens/' + address + '/info', {}, { ttl: TTL, tpl: E.info });
    return { mint: address, info };
  } catch (e) {
    if (e.status !== 404) throw e;
  }
  try {
    const p = await cg(NET + '/pools/' + address, {}, { ttl: TTL, tpl: E.pool });
    const mint = strip(p.data.relationships.base_token.data.id);
    const info = await cg(NET + '/tokens/' + mint + '/info', {}, { ttl: TTL, tpl: E.info });
    return { mint, info, fromPool: address };
  } catch (e) {
    if (e.status === 404) throw httpErr('Coingecko has no Solana token or pool at this address yet. Check that you copied the token address (mint) correctly.', 404);
    throw e;
  }
}

async function checkToken(address) {
  address = (address || '').trim();
  if (!isAddr(address)) throw httpErr('That does not look like a Solana address. It should be 32-44 letters and numbers.', 400);
  const { mint, info, fromPool } = await resolveMint(address);
  const [tok, holders] = await Promise.all([
    cg(NET + '/tokens/' + mint, { include: 'top_pools' }, { ttl: TTL, tpl: E.token }),
    cg(NET + '/tokens/' + mint + '/top_holders', {}, { ttl: TTL, tpl: E.holders }).catch(() => null),
  ]);
  const ia = info.data.attributes, ta = tok.data.attributes;
  const pools = (tok.included || []).filter((x) => x.type === 'pool').map((p) => ({
    address: p.attributes.address, name: p.attributes.name, dex: strip(p.relationships && p.relationships.dex && p.relationships.dex.data && p.relationships.dex.data.id),
    createdAt: p.attributes.pool_created_at, reserve: num(p.attributes.reserve_in_usd),
    tx24: (p.attributes.transactions || {}).h24 || null, vol24: num((p.attributes.volume_usd || {}).h24),
    change24: num((p.attributes.price_change_percentage || {}).h24),
  }));
  const main = [...pools].sort((a, b) => (b.reserve || 0) - (a.reserve || 0))[0] || null;
  let trades = null;
  if (main) {
    try {
      const t = await cg(NET + '/pools/' + main.address + '/trades', {}, { ttl: TTL, tpl: E.trades });
      trades = (t.data || []).map((x) => ({ kind: x.attributes.kind, usd: num(x.attributes.volume_in_usd), at: x.attributes.block_timestamp }));
    } catch { trades = null; }
  }

  const flags = [];
  const add = (f) => flags.push(f);
  const now = Date.now();

  // 1. Pool age
  const created = pools.map((p) => Date.parse(p.createdAt)).filter((x) => !isNaN(x));
  if (created.length) {
    const age = now - Math.min(...created);
    const h = age / 3.6e6;
    add({ id: 'age', title: 'How new is it?', value: fmt.age(age) + ' old',
      level: h < 24 ? 'risk' : h < 24 * 7 ? 'warn' : 'ok',
      line: h < 24 ? 'Its oldest trading pool is less than a day old. Most rug pulls happen in the first hours or days.'
        : h < 24 * 7 ? 'Its oldest trading pool is less than a week old. Very new tokens are the riskiest.'
        : 'It has been trading for a while. That is not a guarantee, but brand-new tokens are riskier.',
      source: E.token + ' → pool_created_at' });
  }

  // 2. Liquidity
  const liq = num(ta.total_reserve_in_usd) ?? (pools.length ? pools.reduce((s, p) => s + (p.reserve || 0), 0) : null);
  if (liq != null) {
    add({ id: 'liquidity', title: 'Money in the pool (liquidity)', value: fmt.usd(liq),
      level: liq < 5000 ? 'risk' : liq < 50000 ? 'warn' : 'ok',
      line: liq < 5000 ? 'Tiny liquidity. A single sale can crash the price, and you may struggle to sell.'
        : liq < 50000 ? 'Low liquidity. Bigger buys and sells move the price a lot.'
        : 'Healthy liquidity. Buying and selling should not move the price too much.',
      source: E.token + ' → total_reserve_in_usd' });
  }

  // 3. Liquidity vs market cap / FDV
  const mcap = num(ta.market_cap_usd) ?? num(ta.fdv_usd);
  if (liq != null && mcap) {
    const r = (liq / mcap) * 100;
    const thin = r < 1 && liq < 500000;
    add({ id: 'liqratio', title: 'Liquidity vs token value', value: r.toFixed(r < 1 ? 2 : 1) + '% of ' + (ta.market_cap_usd ? 'market cap' : 'FDV') + ' (' + fmt.usd(mcap) + ')',
      level: thin ? 'warn' : 'ok',
      line: thin ? 'The token "value" is much bigger than the real money behind it. The price could drop hard if holders sell.'
        : 'The pool money is reasonable compared to the token value.',
      source: E.token + ' → market_cap_usd / fdv_usd' });
  }

  // 4. Holder concentration
  const dist = ia.holders && ia.holders.distribution_percentage;
  let top10 = dist ? num(dist.top_10) : null;
  const hl = holders && holders.data && holders.data.attributes && holders.data.attributes.holders;
  if (top10 == null && Array.isArray(hl) && hl.length) top10 = hl.slice(0, 10).reduce((s, x) => s + (num(x.percentage) || 0), 0);
  const biggest = Array.isArray(hl) && hl.length ? num(hl[0].percentage) : null;
  if (top10 != null) {
    add({ id: 'holders', title: 'Do a few wallets own most of it?', value: 'Top 10 wallets hold ' + top10.toFixed(1) + '%' + (biggest != null ? ' · biggest ' + biggest.toFixed(1) + '%' : ''),
      level: top10 > 80 ? 'risk' : top10 > 50 || (biggest != null && biggest > 30) ? 'warn' : 'ok',
      line: top10 > 50 || (biggest != null && biggest > 30) ? 'A few wallets own a big share. If they sell, the price can fall fast. (Some may be exchanges, treasuries or pools.)'
        : 'Ownership is spread out. No small group controls most of the supply.',
      source: E.info + ' → holders.distribution_percentage, ' + E.holders });
  }
  const hc = ia.holders ? num(ia.holders.count) : null;
  if (hc != null) {
    add({ id: 'holdercount', title: 'How many holders?', value: hc.toLocaleString('en-US') + ' wallets',
      level: hc < 100 ? 'risk' : hc < 1000 ? 'warn' : 'ok',
      line: hc < 100 ? 'Very few people hold it. It is easy for a small group to control the price.'
        : hc < 1000 ? 'A small community so far.' : 'Lots of wallets hold it.',
      source: E.info + ' → holders.count' });
  }

  // 5. Mint / freeze authority
  if (ia.mint_authority === 'yes' || ia.mint_authority === 'no') {
    const y = ia.mint_authority === 'yes';
    add({ id: 'mint', title: 'Can more tokens be printed?', value: y ? 'Yes, mint authority is ON' : 'No, mint authority is off',
      level: y ? 'risk' : 'ok',
      line: y ? 'Someone can still create new tokens, which can make yours worth less.' : 'Nobody can create extra tokens.',
      source: E.info + ' → mint_authority' });
  }
  if (ia.freeze_authority === 'yes' || ia.freeze_authority === 'no') {
    const y = ia.freeze_authority === 'yes';
    add({ id: 'freeze', title: 'Can your tokens be frozen?', value: y ? 'Yes, freeze authority is ON' : 'No, freeze authority is off',
      level: y ? 'risk' : 'ok',
      line: y ? 'Someone can freeze wallets so you cannot sell. This is a classic trap.' : 'Nobody can freeze your tokens.',
      source: E.info + ' → freeze_authority' });
  }
  if (ia.is_honeypot === 'yes') {
    add({ id: 'honeypot', title: 'Can you sell it?', value: 'Marked as honeypot', level: 'risk',
      line: 'Coingecko marks this token as a honeypot: people may be able to buy but not sell.', source: E.info + ' → is_honeypot' });
  }

  // 6. Developer holding
  const dev = num(ia.developer_holding_percentage);
  if (dev != null && ia.developer_address) {
    add({ id: 'dev', title: 'How much does the creator hold?', value: (dev === 0 ? '0' : dev.toFixed(dev < 1 ? 2 : 1)) + '% of supply',
      level: dev > 20 ? 'risk' : dev > 5 ? 'warn' : 'ok',
      line: dev > 5 ? 'The creator still holds a large bag and could sell it at any time.' : 'The creator holds little or none of the supply.',
      source: E.info + ' → developer_holding_percentage' });
  }

  // 7. Trading activity (24h, top pools)
  const tx = pools.reduce((s, p) => { if (p.tx24) { s.b += p.tx24.buys || 0; s.s += p.tx24.sells || 0; s.bu += p.tx24.buyers || 0; s.se += p.tx24.sellers || 0; } return s; }, { b: 0, s: 0, bu: 0, se: 0 });
  const vol = num(ta.volume_usd && ta.volume_usd.h24) ?? pools.reduce((s, p) => s + (p.vol24 || 0), 0);
  if (pools.length) {
    const total = tx.b + tx.s;
    const sellHeavy = total >= 20 && tx.s > tx.b * 1.5;
    add({ id: 'activity', title: 'Buys vs sells (24h)', value: tx.b.toLocaleString('en-US') + ' buys · ' + tx.s.toLocaleString('en-US') + ' sells · ' + fmt.usd(vol) + ' volume',
      level: total < 20 || vol < 1000 ? 'warn' : sellHeavy ? 'warn' : 'ok',
      line: total < 20 || vol < 1000 ? 'Very little trading. It may be hard to sell when you want to.'
        : sellHeavy ? 'Many more sells than buys in the last 24 hours.' : 'Normal two-way trading in the last 24 hours.',
      source: E.token + ' → included pools transactions.h24, volume_usd' });
  }

  // 8. Recent trades pressure (latest trades on the main pool)
  if (trades && trades.length >= 5) {
    const bv = trades.filter((t) => t.kind === 'buy').reduce((s, t) => s + (t.usd || 0), 0);
    const sv = trades.filter((t) => t.kind === 'sell').reduce((s, t) => s + (t.usd || 0), 0);
    const nb = trades.filter((t) => t.kind === 'buy').length, ns = trades.length - nb;
    const heavy = sv > bv * 2 && sv > 500;
    add({ id: 'recent', title: 'Latest trades right now', value: 'Last ' + trades.length + ': ' + nb + ' buys (' + fmt.usd(bv) + ') · ' + ns + ' sells (' + fmt.usd(sv) + ')',
      level: heavy ? 'warn' : 'ok',
      line: heavy ? 'Right now, much more money is being sold than bought.' : 'No heavy selling in the latest trades.',
      source: E.trades + ' → kind, volume_in_usd' });
  }

  // 9. Big price move
  if (main && main.change24 != null) {
    const c = main.change24;
    if (c <= -50 || c >= 300) {
      add({ id: 'move', title: 'Big price move (24h)', value: fmt.pct(c, 0), level: 'warn',
        line: c <= -50 ? 'The price already fell more than half in 24 hours.' : 'The price shot up very fast. Moves this big can reverse just as fast.',
        source: E.token + ' → price_change_percentage.h24' });
    }
  }

  // 10. Launchpad stage
  const lp = ia.launchpad_details || ta.launchpad_details;
  if (lp && lp.completed === false) {
    add({ id: 'launchpad', title: 'Still on a launchpad?', value: 'Yes, ' + (num(lp.graduation_percentage) ?? 0).toFixed(0) + '% to graduation',
      level: 'warn', line: 'It is still in the launchpad (bonding curve) stage. Most of these tokens never make it to a real DEX pool.',
      source: E.info + ' → launchpad_details' });
  }

  // 11. Coingecko trust score (GT Score)
  const gs = num(ia.gt_score);
  add({ id: 'gtscore', title: 'Coingecko trust score', value: gs == null ? 'Not scored yet' : Math.round(gs) + ' / 100' + (ia.gt_verified ? ' · verified info' : ''),
    level: gs == null ? 'warn' : gs < 25 ? 'risk' : gs < 50 ? 'warn' : 'ok',
    line: gs == null ? 'Coingecko has not scored this token yet, usually because it is too new.'
      : gs < 50 ? 'Low score based on pool, trading, holders and project info.' : 'Decent score based on pool, trading, holders and project info.',
    source: E.info + ' → gt_score, gt_score_details' });

  // 12. Project info / socials
  const socials = [(ia.websites || []).length ? 'website' : null, ia.twitter_handle ? 'X' : null, ia.telegram_handle ? 'Telegram' : null, ia.discord_url ? 'Discord' : null].filter(Boolean);
  add({ id: 'socials', title: 'Real project links?', value: socials.length ? socials.join(', ') : 'None listed',
    level: socials.length ? 'ok' : 'warn',
    line: socials.length ? 'The project lists public links. Check them yourself before buying.' : 'No website or social accounts listed. Hard to know who is behind it.',
    source: E.info + ' → websites, twitter_handle, telegram_handle' });

  const risks = flags.filter((f) => f.level === 'risk').length, warns = flags.filter((f) => f.level === 'warn').length;
  const verdict = risks ? { level: 'risk', label: 'High risk', line: risks + ' red flag' + (risks > 1 ? 's' : '') + ' found. Think twice before buying.' }
    : warns >= 2 ? { level: 'warn', label: 'Be careful', line: warns + ' things to watch. Do your own research first.' }
    : { level: 'ok', label: 'Looks OK', line: 'No red flags in these checks. That is not a guarantee. Only buy what you can afford to lose.' };
  const NAMES = { age: 'Pool age', liquidity: 'Liquidity', holders: 'Top-holder share', holdercount: 'Holder count', mint: 'Mint authority', freeze: 'Freeze authority', dev: 'Creator holding', activity: '24h buys vs sells', recent: 'Latest trades' };
  const have = new Set(flags.map((f) => f.id));
  const skipped = Object.keys(NAMES).filter((k) => !have.has(k)).map((k) => NAMES[k]);
  const order = { risk: 0, warn: 1, ok: 2 };
  flags.sort((a, b) => order[a.level] - order[b.level]);

  return {
    token: { address: mint, name: ia.name, symbol: ia.symbol, image: ia.image_url && !/missing/.test(ia.image_url) ? ia.image_url : null, priceUsd: num(ta.price_usd), coingeckoId: ia.coingecko_coin_id },
    fromPool: fromPool || null,
    mainPool: main ? { address: main.address, name: main.name, dex: main.dex } : null,
    verdict, skipped, counts: { risk: risks, warn: warns, ok: flags.length - risks - warns }, flags,
    checkedAt: new Date().toISOString(),
  };
}

async function listPools(kind) {
  const path = kind === 'new' ? '/new_pools' : '/trending_pools';
  const r = await cg(NET + path, { include: 'base_token,dex' }, { ttl: TTL, tpl: kind === 'new' ? E.newPools : E.trending });
  const toks = new Map((r.included || []).filter((x) => x.type === 'token').map((x) => [x.id, x.attributes]));
  return (r.data || []).slice(0, 12).map((p) => {
    const a = p.attributes, bt = toks.get(p.relationships.base_token.data.id) || {};
    return { pool: a.address, mint: strip(p.relationships.base_token.data.id), name: bt.name || a.name, symbol: bt.symbol || '', image: bt.image_url && !/missing/.test(bt.image_url) ? bt.image_url : null,
      dex: strip(p.relationships.dex && p.relationships.dex.data && p.relationships.dex.data.id), createdAt: a.pool_created_at, liquidity: num(a.reserve_in_usd), volume24: num((a.volume_usd || {}).h24), change24: num((a.price_change_percentage || {}).h24) };
  });
}

module.exports = { checkToken, listPools, fmt, E, isAddr };
