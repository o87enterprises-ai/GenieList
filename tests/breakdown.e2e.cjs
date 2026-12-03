// The exploded-view breakdown: building -> assembled house -> roof lifts -> layers part -> settles into the 3D plan.
// Checks the captions arrive in order, the layers really separate, tap-to-skip, replay, and that a second visit is quick.
const BASE = process.env.BASE || 'http://localhost:8765';
const { chromium } = require('playwright');
let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const view = p => p.evaluate(() => window.__template.state.view);
const stage = p => p.evaluate(() => window.__template.state.unit._3d.stage());
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const open = async (vp, mobile) => {
    const p = await b.newPage({ viewport: vp, isMobile: !!mobile, hasTouch: !!mobile }); const errs = []; p.errs = errs;
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.goto(BASE + '/template/index.html?check=1'); await p.waitForFunction(() => window.__templateReady); await p.waitForTimeout(3200); return p;
  };

  // 1) full run: captions in order, layers part, ends on the plan
  let p = await open({ width: 1280, height: 760 });
  await p.click('#ztEnter', { force: true });
  const seen = [], peak = { roof: 0, sep: 0 }; const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    const cap = await p.textContent('#stageCapText'); if (cap && seen[seen.length - 1] !== cap) seen.push(cap);
    const s = await stage(p).catch(() => null); if (s) { peak.roof = Math.max(peak.roof, s.roof * (1 - s.cut)); peak.sep = Math.max(peak.sep, s.sep * (1 - s.cut)); }
    if (await view(p) === 'unit') break; await p.waitForTimeout(150);
  }
  ok(seen.join('|') === 'The building, as built|The roof lifts off|Floor, walls and roof, pulled apart|…and the floor plan reads', 'captions in order: ' + seen.join(' > '));
  ok(peak.roof > 0.9 && peak.sep > 0.9, 'roof lifted and floor parted before collapsing (roof ' + peak.roof.toFixed(2) + ', floor ' + peak.sep.toFixed(2) + ')');
  ok(await view(p) === 'unit', 'ends on the 3D floor plan');
  const s = await stage(p); ok(s.cut === 1, 'collapsed to the cutaway the rest of the tour uses');
  ok(!(await p.evaluate(() => document.getElementById('pReplay').hidden)), 'replay button is offered in 3D');
  ok(await p.evaluate(() => document.getElementById('unitPanel').classList.contains('on')), 'info panel is back');

  // 2) back to the building and in again: no second full breakdown
  await p.click('[data-action="back"]'); await p.waitForFunction(() => window.__template.state.view === 'building', null, { timeout: 15000 }); await p.waitForTimeout(800);
  await p.waitForSelector('#zoneTag.on', { timeout: 8000 });
  const t1 = Date.now(); await p.click('#ztEnter');
  let capSeen = false, cutDipped = false;
  while (Date.now() - t1 < 40000) {
    if (await p.evaluate(() => document.getElementById('stageCap').classList.contains('on'))) capSeen = true;
    const sg = await stage(p); if (sg.cut < 1) cutDipped = true;
    if (await view(p) === 'unit') break; await p.waitForTimeout(200);
  }
  ok(await view(p) === 'unit' && !capSeen && !cutDipped, 'second visit goes straight to the plan, no breakdown (' + (Date.now() - t1) + ' ms; software GL can be slow here)');

  // 3) replay rebuilds and re-explodes, then lands back on the plan
  await p.waitForTimeout(800); await p.click('#pReplay');
  await p.waitForFunction(() => document.getElementById('app').dataset.view === 'zoom', null, { timeout: 5000 });
  const mid = await p.evaluate(() => document.getElementById('unitPanel').classList.contains('on')); ok(!mid, 'panel steps aside during the replay');
  await p.waitForFunction(() => document.getElementById('app').dataset.view === 'unit', null, { timeout: 30000 }); await p.waitForTimeout(500);
  ok((await stage(p)).cut === 1 && await p.evaluate(() => document.getElementById('unitPanel').classList.contains('on')), 'replay ends on the plan with the panel back');
  ok(p.errs.length === 0, 'no page errors' + (p.errs.length ? ': ' + p.errs : '')); await p.close();

  // 4) tap to skip
  p = await open({ width: 1280, height: 760 });
  await p.click('#ztEnter', { force: true }); await p.waitForTimeout(2500);
  ok(await view(p) !== 'unit', 'still mid-breakdown 2.5 s in');
  const t2 = Date.now(); await p.mouse.click(300, 300);
  await p.waitForFunction(() => window.__template.state.view === 'unit', null, { timeout: 8000 });
  ok(Date.now() - t2 < 4500, 'tap skips to the plan (' + (Date.now() - t2) + ' ms)'); await p.close();

  // 5) phone
  p = await open({ width: 390, height: 800 }, true);
  await p.tap('#ztEnter'); await p.waitForFunction(() => window.__template.state.view === 'unit', null, { timeout: 40000 });
  ok(true, 'phone: breakdown plays through to the plan'); ok(p.errs.length === 0, 'phone: no page errors' + (p.errs.length ? ': ' + p.errs : '')); await p.close();
  await b.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
