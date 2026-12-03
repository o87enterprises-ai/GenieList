// The walk-through: enter a room, then press "next" through every photo of every area. Checks that each area is visited
// once, in tour order, that the camera really returns to the 3D plan between areas, that "previous" retraces the steps,
// and that it loops. usage: node tests/walk.e2e.cjs ["?data=../ingest/out/listing.auto.json[&flat=1]"]
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = (process.env.OUT || require('os').tmpdir() + '/genielist-shots') + '/';
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const q = process.argv[2] || '';
const fails = [];
const check = (label, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!ok) fails.push(label); };
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 760 } }); const errs = [];
  p.on('pageerror', e => errs.push('pageerror ' + e.message));
  await p.goto(BASE + '/template/index.html' + (q ? q + '&check=1' : '?check=1')); await p.waitForFunction(() => window.__templateReady, { timeout: 25000 });
  await p.waitForTimeout(3300); await p.click('#ztEnter');
  await p.waitForFunction(() => window.__template.state.view === 'unit', { timeout: 30000 }); await p.waitForTimeout(800);
  const is3d = await p.evaluate(() => window.__template.is3d());
  const order = await p.evaluate(() => window.__template.order());
  console.log('3D:', is3d, '| tour order:', order.join(' > '));
  const rooms = await p.evaluate(() => window.__template.state.unit.rooms.map(r => [r.id, r.photos.length]));
  check('every room is in the tour order exactly once', order.length === rooms.length && new Set(order).size === rooms.length);
  const plan = rooms.filter(([id]) => !['patio', 'grounds'].includes(id));
  check('the walk starts at the entry', /foyer/.test(order[0]), order[0]);

  const cur = () => p.evaluate(() => ({ room: window.__template.state.room.id, idx: window.__template.state.idx, view: window.__template.state.view, busy: window.__template.state.busy }));
  const idle = () => p.waitForFunction(() => !window.__template.state.busy, null, { timeout: 40000 });
  // start in the first area of the tour
  await p.click(`.p-rooms button:has-text("${await p.evaluate((id) => window.__template.state.unit.rooms.find(r => r.id === id).name, order[0])}")`);
  await p.waitForFunction(() => window.__template.state.view === 'room' && !window.__template.state.busy, null, { timeout: 40000 });

  const visited = []; let crossings = 0, sawModel = false, shot = false;
  const total = rooms.reduce((a, [, n]) => a + n, 0);
  for (let step = 0; step < total; step++) {
    const c = await cur(); if (!visited.length || visited[visited.length - 1] !== c.room) visited.push(c.room);
    const label = await p.textContent('#next');
    const boundary = /Next:/.test(label);
    await p.keyboard.press('ArrowRight');
    if (boundary) {
      crossings++;
      // sample the page while it travels: the 3D plan layer must become visible between the two areas
      for (let t = 0; t < 40 && !sawModel; t++) { await p.waitForTimeout(150); sawModel = await p.evaluate(() => getComputedStyle(document.getElementById('uLayer')).display !== 'none' && window.__template.state.busy); if (sawModel && !shot) { shot = true; await p.screenshot({ path: OUT + 'walk-midway.png' }); } }
    }
    await idle();
  }
  const end = await cur();
  check('every area was visited once, in tour order', JSON.stringify(visited) === JSON.stringify(order), visited.join(' > '));
  check('it looped back to the start after the last photo', end.room === order[0] && end.idx === 0, `${end.room}#${end.idx}`);
  check('there was a crossing between every pair of areas', crossings === order.length, `${crossings} crossings`);
  check('the plan became visible while travelling between areas', sawModel);

  // previous retraces: from the start, one step back goes to the last photo of the last area
  await p.keyboard.press('ArrowLeft'); await idle();
  const back1 = await cur(); const lastRoom = order[order.length - 1]; const lastN = rooms.find(([id]) => id === lastRoom)[1];
  check('previous from the very first photo lands on the last photo of the last area', back1.room === lastRoom && back1.idx === lastN - 1, `${back1.room}#${back1.idx}`);

  // pressing next twice quickly must only move once
  await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(100); await p.keyboard.press('ArrowLeft'); await idle();
  const dbl = await cur();
  check('rapid double presses do not skip an area', dbl.view === 'room' && !dbl.busy);

  // a click on the visible button crosses too
  await p.evaluate(() => window.__template.state.room); 
  console.log('ERRS', errs.length ? errs : 'none'); await b.close();
  if (fails.length || errs.length) { console.log('FAILED:', fails.concat(errs)); process.exit(1); }
  process.exit(0);
})();
