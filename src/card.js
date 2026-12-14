// Renders the shareable 1200x675 risk card PNG on the server (no browser needed).
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');
GlobalFonts.registerFromPath(path.join(__dirname, '../public/fonts/Inter.ttf'), 'Inter');
GlobalFonts.registerFromPath(path.join(__dirname, '../public/fonts/JetBrainsMono.ttf'), 'JBMono');

const W = 1200, H = 675;
const C = { bg: '#0b0f1a', panel: '#131a2a', line: '#222c42', text: '#f2f5fb', mute: '#8c97ad', ok: '#22d39a', warn: '#ffb547', risk: '#ff5d6c' };
const ICON = { ok: '✓', warn: '!', risk: '✕' };

async function img(url) {
  if (!url) return null;
  try { const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); return await loadImage(Buffer.from(await r.arrayBuffer())); } catch { return null; }
}
function fit(ctx, t, w) { if (ctx.measureText(t).width <= w) return t; while (t.length > 3 && ctx.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }

async function renderCard(r) {
  const cv = createCanvas(W, H), ctx = cv.getContext('2d');
  const vc = C[r.verdict.level];
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(200, 120, 0, 200, 120, 650); g.addColorStop(0, vc + '38'); g.addColorStop(1, vc + '00'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

  ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  ctx.fillStyle = C.text; ctx.font = '800 22px Inter'; ctx.letterSpacing = '3px'; ctx.fillText('CHECK BEFORE YOU BUY', 60, 54); ctx.letterSpacing = '0px';
  ctx.fillStyle = C.mute; ctx.font = '500 19px Inter'; ctx.textAlign = 'right';
  ctx.fillText('Solana token check · ' + r.checkedAt.slice(0, 10) + ' ' + r.checkedAt.slice(11, 16) + ' UTC', W - 60, 54);

  // token
  const logo = await img(r.token.image);
  ctx.save(); ctx.beginPath(); ctx.arc(60 + 36, 130 + 36, 36, 0, Math.PI * 2); ctx.clip();
  if (logo) ctx.drawImage(logo, 60, 130, 72, 72); else { ctx.fillStyle = '#26314a'; ctx.fillRect(60, 130, 72, 72); ctx.fillStyle = C.text; ctx.font = '800 32px Inter'; ctx.textAlign = 'center'; ctx.fillText((r.token.symbol || '?')[0].toUpperCase(), 96, 168); }
  ctx.restore();
  ctx.textAlign = 'left'; ctx.fillStyle = C.text; ctx.font = '800 38px Inter'; ctx.fillText(fit(ctx, r.token.name || 'Unknown', 330), 150, 152);
  ctx.fillStyle = C.mute; ctx.font = '500 20px JBMono'; ctx.fillText((r.token.symbol || '') + ' · ' + r.token.address.slice(0, 4) + '…' + r.token.address.slice(-4), 150, 188);

  // verdict
  ctx.fillStyle = vc + '22'; ctx.beginPath(); ctx.roundRect(60, 238, 430, 150, 24); ctx.fill();
  ctx.strokeStyle = vc + '88'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = C.mute; ctx.font = '700 16px Inter'; ctx.letterSpacing = '2px'; ctx.fillText('VERDICT', 88, 272); ctx.letterSpacing = '0px';
  ctx.fillStyle = vc; ctx.font = '800 58px Inter'; ctx.fillText(r.verdict.label, 86, 326);
  ctx.fillStyle = C.text; ctx.font = '500 18px Inter'; ctx.fillText(fit(ctx, r.verdict.line, 380), 88, 366);

  // counts
  const cnt = [['risk', r.counts.risk, 'red flags'], ['warn', r.counts.warn, 'to watch'], ['ok', r.counts.ok, 'passed']];
  cnt.forEach(([lv, n, label], i) => {
    const x = 60 + i * 146;
    ctx.fillStyle = C.panel; ctx.beginPath(); ctx.roundRect(x, 410, 134, 96, 18); ctx.fill();
    ctx.fillStyle = C[lv]; ctx.font = '800 40px Inter'; ctx.fillText(String(n), x + 20, 446);
    ctx.fillStyle = C.mute; ctx.font = '600 17px Inter'; ctx.fillText(label, x + 20, 484);
  });

  // flags
  const fx = 530, fw = W - 60 - fx;
  const shown = r.flags.slice(0, 7);
  shown.forEach((f, i) => {
    const y = 104 + i * 70;
    ctx.fillStyle = C.panel; ctx.beginPath(); ctx.roundRect(fx, y, fw, 60, 14); ctx.fill();
    ctx.fillStyle = C[f.level]; ctx.beginPath(); ctx.arc(fx + 30, y + 30, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.bg; ctx.font = '800 17px Inter'; ctx.textAlign = 'center'; ctx.fillText(ICON[f.level], fx + 30, y + 31);
    ctx.textAlign = 'left'; ctx.fillStyle = C.text; ctx.font = '700 19px Inter'; ctx.fillText(fit(ctx, f.title, fw - 80), fx + 58, y + 20);
    ctx.fillStyle = C.mute; ctx.font = '500 16px Inter'; ctx.fillText(fit(ctx, f.value, fw - 80), fx + 58, y + 43);
  });
  if (r.flags.length > shown.length) { ctx.fillStyle = C.mute; ctx.font = '500 16px Inter'; ctx.fillText('+ ' + (r.flags.length - shown.length) + ' more checks in the app', fx, 104 + 7 * 70 + 6); }

  ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(60, 618); ctx.lineTo(W - 60, 618); ctx.stroke();
  ctx.textAlign = 'left'; ctx.fillStyle = C.text; ctx.font = '700 19px Inter'; ctx.fillText('Data by Coingecko API', 60, 645);
  ctx.fillStyle = C.mute; ctx.font = '500 16px Inter'; ctx.textAlign = 'right';
  ctx.fillText('Rules-based signals only. No predictions. Not financial advice.', W - 60, 645);
  return cv.toBuffer('image/png');
}
module.exports = { renderCard };
