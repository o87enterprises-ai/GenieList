// The 3D model must be visible on screen at every window size. This looks at real screenshots, because a canvas can hold
// the right pixels and still be dropped by the browser's compositor (that happened when an opaque panel overlapped it).
// usage: node tests/layout.e2e.cjs
const BASE = process.env.BASE || 'http://localhost:8765';
const { chromium } = require('playwright'); const decode = require('./png.cjs');
const sizes = [[1440, 860, false], [1024, 768, false], [900, 700, false], [820, 900, false], [600, 900, false], [390, 800, true]];
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const fails = [];
  for (const [w, h, mob] of sizes) {
    const m = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: mob, isMobile: mob });
    await m.goto(BASE + '/template/index.html?data=../ingest/out/listing.auto.json&check=1'); await m.waitForFunction(() => window.__templateReady, { timeout: 25000 }); await m.waitForTimeout(3300);
    await m.evaluate(() => document.getElementById('ztEnter').click());
    await m.waitForFunction(() => window.__template.state.view === 'unit', { timeout: 40000 }); await m.waitForTimeout(1500);
    const [l, t, r, bt] = await m.evaluate(() => { const q = document.getElementById('unitPanel').getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
    const img = decode(await m.screenshot());
    let n = 0;
    for (let y = 70; y < img.h; y += 3) for (let x = 0; x < img.w; x += 3) {
      if (x >= l && x <= r && y >= t && y <= bt) continue;                 // not the panel
      const [R, G, B] = img.at(x, y);
      if ((R + G + B) / 3 > 110 && !(R > 180 && B < 90)) n++;              // light walls / wood, and not a gold hotspot
    }
    const ok = n > 1500; console.log(`${ok ? 'ok  ' : 'FAIL'} ${w}x${h}${mob ? ' (phone)' : ''}: ${n} model pixels visible outside the panel`);
    if (!ok) fails.push(`${w}x${h}`); await m.close();
  }
  await b.close(); if (fails.length) { console.log('FAILED at', fails.join(', ')); process.exit(1); } process.exit(0);
})();
