const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const ICON = { ok: '✓', warn: '!', risk: '✕' };
const usd = (v) => v == null ? 'n/a' : v >= 1e6 ? '$' + (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? '$' + (v / 1e3).toFixed(1) + 'K' : '$' + v.toFixed(0);
const ago = (t) => { const m = Math.max(0, (Date.now() - Date.parse(t)) / 60000); return m < 60 ? Math.round(m) + 'm' : m < 2880 ? Math.round(m / 60) + 'h' : Math.round(m / 1440) + 'd'; };
const logo = (src, sym) => src ? '<img src="' + esc(src) + '" alt="" onerror="this.outerHTML=\'<div class=ph>' + esc((sym || '?')[0]) + '</div>\'">' : '<div class="ph">' + esc((sym || '?')[0]) + '</div>';
let newest = null;

async function check(a) {
  a = (a || '').trim(); if (!a) return;
  $('#q').value = a; history.replaceState(null, '', '?t=' + encodeURIComponent(a));
  $('#result').innerHTML = '<div class="card load">Checking the token with Coingecko data…</div>';
  $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    const r = await fetch('/api/check/' + encodeURIComponent(a)); const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Something went wrong');
    render(j);
  } catch (e) { $('#result').innerHTML = '<div class="card err">' + esc(e.message) + '</div>'; }
}
function render(j) {
  const t = j.token, png = '/api/check/' + t.address + '/card.png';
  $('#result').innerHTML = '<div class="card">' +
    '<div class="tok">' + logo(t.image, t.symbol) + '<div><h3>' + esc(t.name) + ' <span style="color:var(--mute);font-size:16px">' + esc(t.symbol) + '</span></h3><div class="mono">' + esc(t.address) + '</div></div></div>' +
    '<div class="verdict v-' + j.verdict.level + '"><div class="l">VERDICT</div><div class="v">' + esc(j.verdict.label) + '</div><div>' + esc(j.verdict.line) + '</div>' +
    '<div class="counts"><span style="color:var(--risk)">' + j.counts.risk + ' red flags</span><span style="color:var(--warn)">' + j.counts.warn + ' to watch</span><span style="color:var(--ok)">' + j.counts.ok + ' passed</span></div></div>' +
    '<div class="flags">' + j.flags.map((f) => '<div class="flag"><div class="ic ' + f.level + '">' + ICON[f.level] + '</div><div><div class="t">' + esc(f.title) + '</div><div class="val">' + esc(f.value) + '</div><div class="why">' + esc(f.line) + '</div><div class="src">' + esc(f.source) + '</div></div></div>').join('') + '</div>' +
    (j.skipped && j.skipped.length ? '<div class="note">Skipped (Coingecko has no data for this token yet): ' + esc(j.skipped.join(', ')) + '</div>' : '') +
    '<div class="actions"><button id="show-card">🖼️ Make share card</button><a href="' + png + '?download=1">⬇️ Download PNG</a>' + (j.mainPool ? '<a target="_blank" rel="noopener" href="https://www.geckoterminal.com/solana/pools/' + esc(j.mainPool.address) + '">View pool ↗</a>' : '') + '<a target="_blank" rel="noopener" href="https://solscan.io/token/' + esc(t.address) + '">Solscan ↗</a></div>' +
    '<div class="preview" id="preview"></div>' +
    '<div class="attr">Data by Coingecko API · checked ' + new Date(j.checkedAt).toLocaleTimeString() + ' · rules-based signals, not financial advice</div></div>';
  $('#show-card').onclick = () => { $('#preview').innerHTML = '<div class="load">Drawing your card…</div>'; const im = new Image(); im.onload = () => { $('#preview').innerHTML = ''; $('#preview').append(im); }; im.src = png + '?t=' + Date.now(); };
}
async function loadPools(k) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.k === k));
  $('#pools').innerHTML = '<div class="load">Loading…</div>';
  try {
    const j = await (await fetch('/api/pools/' + k)).json();
    if (k === 'new' && j.pools[0]) newest = j.pools[0].mint;
    $('#pools').innerHTML = j.pools.map((p) => '<button class="pool" data-a="' + esc(p.mint) + '">' + logo(p.image, p.symbol) + '<div style="min-width:0"><div class="n">' + esc(p.name) + '</div><div class="m">' + ago(p.createdAt) + ' old · liq ' + usd(p.liquidity) + ' · ' + esc(p.dex) + '</div></div><span class="c">Check →</span></button>').join('');
  } catch { $('#pools').innerHTML = '<div class="err">Could not load the list.</div>'; }
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) check(b.dataset.a); const tb = e.target.closest('.tabs button'); if (tb) loadPools(tb.dataset.k); });
$('#f').onsubmit = (e) => { e.preventDefault(); check($('#q').value); };
$('#try-new').onclick = async () => { if (!newest) await loadPools('new'); if (newest) check(newest); };
fetch('/api/meta').then((r) => r.json()).then((m) => { $('#how').innerHTML = m.how.map((h) => '<tr><td>' + esc(h.check) + '</td><td><code>' + esc(h.endpoint) + '</code></td><td>' + esc(h.field) + '</td></tr>').join(''); });
loadPools('new');
const t0 = new URLSearchParams(location.search).get('t'); if (t0) check(t0);
