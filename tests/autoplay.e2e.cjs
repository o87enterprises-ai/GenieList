// Autoplay: "Play tour" walks every area once in tour order and finishes on the 3D plan; Pause holds; stepping by hand
// keeps it playing; Esc stops it. Uses ?dwell=300 so a lap takes a minute or two even with slow software WebGL.
// usage: node tests/autoplay.e2e.cjs ["?data=../ingest/out/listing.auto.json"]
const BASE = process.env.BASE || 'http://localhost:8765';
const { chromium } = require('playwright');
const q = (process.argv[2] || '?data=../ingest/out/listing.auto.json') + '&dwell=300&check=1';
const fails = []; const check = (l, ok, x) => { console.log((ok ? 'ok   ' : 'FAIL ') + l + (x ? '  ' + x : '')); if (!ok) fails.push(l); };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASE + '/template/index.html' + q); await p.waitForFunction(() => window.__templateReady, { timeout: 25000 });
  await p.waitForTimeout(3300); await p.click('#ztEnter'); await p.waitForFunction(() => window.__template.state.view === 'unit', { timeout: 40000 }); await p.waitForTimeout(800);
  const order = await p.evaluate(() => window.__template.order());
  const S = () => p.evaluate(() => ({ view: window.__template.state.view, room: window.__template.state.room && window.__template.state.room.id, idx: window.__template.state.idx, busy: window.__template.state.busy, playing: window.__template.playing() }));

  // 1) a full lap
  check('"Play tour" is offered on the plan', await p.isVisible('#pPlay'));
  await p.click('#pPlay');
  const visited = []; let sawBar = false, t0 = Date.now();
  while (Date.now() - t0 < 600000) {
    const s = await S(); if (s.room && visited[visited.length - 1] !== s.room) visited.push(s.room);
    if (!sawBar && s.view === 'room' && !s.busy) sawBar = await p.evaluate(() => getComputedStyle(document.getElementById('prog')).animationName === 'prog');
    if (s.view === 'unit' && !s.playing && visited.length) break; await p.waitForTimeout(150);
  }
  const end = await S();
  check('it visited every area once, in tour order', JSON.stringify(visited) === JSON.stringify(order), visited.join(' > '));
  check('it finished back on the plan and stopped', end.view === 'unit' && !end.playing, JSON.stringify(end));
  check('the countdown bar ran while it played', sawBar);
  await p.waitForFunction(() => !window.__template.state.busy, null, { timeout: 40000 });

  // 2) pause holds still, resume carries on
  await p.click('#pPlay'); await p.waitForFunction(() => window.__template.state.view === 'room' && !window.__template.state.busy, null, { timeout: 40000 });
  check('the room bar shows Pause while playing', (await p.textContent('#rbPlay')).trim() === 'Pause');
  await p.click('#rbPlay'); const held = await S(); await p.waitForTimeout(1500); const held2 = await S();
  check('Pause holds the current photo', !held2.playing && held.room === held2.room && held.idx === held2.idx, `${held2.room}#${held2.idx}`);
  check('the button says Play tour again', (await p.textContent('#rbPlay')).trim() === 'Play tour');
  await p.click('#rbPlay'); await p.waitForTimeout(500);
  const moved0 = await S(); await p.waitForFunction(([r, i]) => window.__template.state.room.id !== r || window.__template.state.idx !== i, [moved0.room, moved0.idx], { timeout: 30000 });
  check('resuming carries on', (await S()).playing);

  // 3) stepping by hand while playing keeps it playing
  await p.waitForFunction(() => !window.__template.state.busy, null, { timeout: 40000 });
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
  check('a manual next does not stop it', (await S()).playing);

  // 4) Esc stops and returns to the plan
  await p.keyboard.press('Escape'); await p.waitForFunction(() => window.__template.state.view === 'unit' && !window.__template.state.busy, null, { timeout: 40000 });
  const esc = await S(); check('Esc stops it and returns to the plan', !esc.playing && esc.view === 'unit');
  console.log('ERRS', errs.length ? errs : 'none'); await b.close();
  if (fails.length || errs.length) { console.log('FAILED:', fails.concat(errs)); process.exit(1); } process.exit(0);
})();
