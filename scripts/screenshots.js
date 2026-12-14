// Headless screenshots of the live (or local) site. Usage: BASE=https://... node scripts/screenshots.js outDir NEW_MINT
const { chromium } = require('playwright-core');
const fs = require('fs');
const out = process.argv[2] || 'docs/screenshots', newMint = process.argv[3];
const base = process.env.BASE || 'http://127.0.0.1:3000';
const exe = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const shot = async (vp, mobile, addr, name) => {
    const pg = await (await b.newContext({ viewport: vp, deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile })).newPage();
    pg.on('pageerror', (e) => console.log('page error:', e.message));
    await pg.goto(base + '/?t=' + addr); await pg.waitForSelector('.verdict', { timeout: 60000 });
    await pg.click('#show-card'); await pg.waitForSelector('#preview img', { timeout: 60000 }); await pg.waitForTimeout(1200);
    await pg.locator('#result').scrollIntoViewIfNeeded();
    await pg.screenshot({ path: out + '/' + name + '.png', fullPage: mobile ? false : false });
    await pg.close();
  };
  await shot({ width: 1280, height: 900 }, false, 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', '01-desktop-bonk');
  if (newMint) await shot({ width: 1280, height: 900 }, false, newMint, '02-desktop-new-token');
  await shot({ width: 390, height: 844 }, true, 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', '03-mobile-bonk');
  if (newMint) await shot({ width: 390, height: 844 }, true, newMint, '04-mobile-new-token');
  // home (hero + lists)
  const pg = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await pg.goto(base + '/'); await pg.waitForSelector('.pool', { timeout: 60000 }); await pg.waitForTimeout(1500);
  await pg.screenshot({ path: out + '/00-home.png' });
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
