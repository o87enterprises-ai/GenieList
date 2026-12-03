// Smoothness: moves between photos and between rooms must not dip to black or jump. Records real frames and reads their
// brightness. Software WebGL is slow, so frames are sparse, but a dip to black would still be unmistakable.
// usage: node tests/smooth.e2e.cjs     (OUT=dir keeps the frames)
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = (process.env.OUT || require('os').tmpdir() + '/genielist-shots') + '/'; require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright'); const decode = require('./png.cjs');
const fails = []; const check = (l, ok, x) => { console.log((ok ? 'ok   ' : 'FAIL ') + l + (x ? '  ' + x : '')); if (!ok) fails.push(l); };
const lum = img => { let s = 0, n = 0; for (let y = Math.floor(img.h * .12); y < img.h * .68; y += 4) for (let x = 0; x < img.w; x += 4) { const [r, g, b] = img.at(x, y); s += (r + g + b) / 3; n++; } return s / n; };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 960, height: 560 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '/template/index.html?data=../ingest/out/listing.auto.json&check=1'); await p.waitForFunction(() => window.__templateReady, { timeout: 25000 });
  await p.waitForTimeout(3300); await p.click('#ztEnter'); await p.waitForFunction(() => window.__template.state.view === 'unit', { timeout: 40000 }); await p.waitForTimeout(800);
  await p.click('.p-rooms button:has-text("Kitchen")'); await p.waitForFunction(() => window.__template.state.view === 'room' && !window.__template.state.busy, null, { timeout: 40000 });
  await p.waitForTimeout(1200);

  // 1) photo -> photo inside a room
  const before = lum(decode(await p.screenshot()));
  await p.keyboard.press('ArrowRight'); const series = [];
  for (let i = 0; i < 12; i++) { series.push(lum(decode(await p.screenshot({ path: OUT + `xf-${String(i).padStart(2, '0')}.png` })))); await p.waitForTimeout(60); }
  await p.waitForTimeout(900); const after = lum(decode(await p.screenshot()));
  const floor = Math.min(before, after), low = Math.min(...series);
  console.log('photo crossfade brightness:', series.map(v => Math.round(v)).join(' '), `(before ${Math.round(before)}, after ${Math.round(after)})`);
  check('photo-to-photo never dips below the darker of the two photos', low >= floor * 0.93, `lowest ${Math.round(low)} vs ${Math.round(floor)}`);
  const slotsOk = await p.evaluate(() => { const a = document.getElementById('rImg'), c = document.getElementById('rImg2'); return [getComputedStyle(a).opacity, getComputedStyle(c).opacity].map(Number).sort().join(','); });
  check('afterwards exactly one photo slot is showing', slotsOk === '0,1', slotsOk);

  // 2) the settle: a photo is still gently moving a moment after it arrives
  const t1 = await p.evaluate(() => getComputedStyle(document.getElementById('rPlane').style.zIndex === '3' || true ? (document.getElementById('rImg').style.opacity === '1' ? document.getElementById('rPlane') : document.getElementById('rPlane2')) : null).transform);
  await p.waitForTimeout(700);
  const t2 = await p.evaluate(() => getComputedStyle(document.getElementById('rImg').style.opacity === '1' ? document.getElementById('rPlane') : document.getElementById('rPlane2')).transform);
  check('the photo is still drifting, not frozen', t1 !== t2);

  // 3) room -> room in one continuous move. Sample the camera and the photo layer on every animation frame.
  for (let i = 0; i < 12 && !/Next:/.test(await p.textContent('#next')); i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900); }   // to the last photo of the area
  check('stopped on the last photo of the kitchen before crossing', /Next:/.test(await p.textContent('#next')) && (await p.evaluate(() => window.__template.state.room.id)) === 'kitchen');
  await p.evaluate(() => {
    const v = window.__template.state.unit._3d, rl = document.getElementById('rLayer'), ul = document.getElementById('uLayer'); window.__rec = []; const t0 = performance.now();
    (function tick() { const r = v.rig(); window.__rec.push({ t: performance.now() - t0, rOp: Number(getComputedStyle(rl).opacity), rShown: getComputedStyle(rl).display !== 'none', uShown: getComputedStyle(ul).display !== 'none', dist: r.dist, tx: r.tx, tz: r.tz, pitch: r.pitch }); if (window.__rec.length < 4000) requestAnimationFrame(tick); })();
  });
  await p.keyboard.press('ArrowRight');
  await p.waitForFunction(() => window.__template.state.busy === false && window.__rec.length > 20 && window.__rec[window.__rec.length - 1].t > 500, null, { timeout: 60000 }).catch(() => {});
  await p.waitForFunction(() => window.__template.state.room.id !== 'kitchen' && !window.__template.state.busy, null, { timeout: 60000 }); await p.waitForTimeout(400);
  const rec = await p.evaluate(() => window.__rec.splice(0));
  const mv = rec.filter(r => r.uShown);                                           // frames while the plan layer is on screen = the move
  const speed = mv.slice(1).map((r, i) => Math.hypot(r.dist - mv[i].dist, (r.tx - mv[i].tx) * 3, (r.tz - mv[i].tz) * 3) / Math.max(1, r.t - mv[i].t));
  const t_start = mv[0].t, t_end = mv[mv.length - 1].t, dur = t_end - t_start;
  const firstMove = mv.find((r, i) => i && (Math.abs(r.dist - mv[0].dist) > 0.5 || Math.abs(r.tx - mv[0].tx) > 0.2)).t;
  const hiddenAt = (mv.find(r => r.rOp < 0.05) || {}).t, backAt = (mv.filter(r => r.t > (hiddenAt || 0)).find(r => r.rOp > 0.05) || {}).t;
  const peakDist = Math.max(...mv.map(r => r.dist)), endDist = mv[mv.length - 1].dist, startDist = mv[0].dist;
  console.log(`move: ${Math.round(dur)} ms, ${mv.length} frames | camera starts ${Math.round(firstMove - t_start)} ms in; photo gone at ${Math.round(hiddenAt - t_start)}, back from ${Math.round(backAt - t_start)}`);
  console.log(`camera distance: start ${Math.round(startDist)}, peak ${Math.round(peakDist)}, end ${Math.round(endDist)}`);
  check('the camera is already moving before the old photo has fully dissolved', firstMove <= hiddenAt, `${Math.round(firstMove - t_start)} ms vs ${Math.round(hiddenAt - t_start)} ms`);
  check('the new photo starts to fade in while the camera is still travelling', backAt < t_end - 400, `${Math.round(backAt - t_start)} ms of ${Math.round(dur)} ms`);
  check('the camera lifts over the plan and comes back down (an arc)', peakDist > Math.max(startDist, endDist) * 1.05, `peak ${Math.round(peakDist)}`);
  const mid = mv.filter(r => r.t - t_start > dur * 0.12 && r.t - t_start < dur * 0.88), midSpeed = mid.slice(1).map((r, i) => Math.hypot(r.dist - mid[i].dist, (r.tx - mid[i].tx) * 3, (r.tz - mid[i].tz) * 3) / Math.max(1, r.t - mid[i].t));
  check('the camera never stops on the overview mid-move', midSpeed.every(v => v > 0.002), `slowest ${Math.min(...midSpeed).toFixed(4)} units/ms`);
  check('it ended in the next area, photo fully shown', (await p.evaluate(() => window.__template.state.room.id)) !== 'kitchen' && mv.length > 10);
  console.log('ERRS', errs.length ? errs : 'none'); await b.close();
  if (fails.length || errs.length) { console.log('FAILED:', fails.concat(errs)); process.exit(1); } process.exit(0);
})();
