// Browser smoke test (Playwright). Prints what it checks and exits 1 on page errors or a failed validation.
// usage: node tests/NAME.e2e.js   (serve the repo root first:  python3 -m http.server 8765)
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = (process.env.OUT || require('os').tmpdir() + '/genielist-shots') + '/';
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const out=OUT;
const q=process.argv[2]||'';
(async()=>{
  const b=await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const errs=[];
  const p=await b.newPage({viewport:{width:1440,height:860}});
  p.on('pageerror',e=>errs.push('pageerror '+e.message)); p.on('console',m=>m.type()==='error'&&errs.push('console '+m.text()));
  await p.goto(BASE+'/template/index.html'+(q?q+'&check=1':'?check=1'));
  await p.waitForFunction(()=>window.__templateReady,{timeout:20000});
  { const r=await p.evaluate(()=>window.__templateReady); console.log('ready',JSON.stringify(r)); if(r.errors.length||r.missing.length) errs.push('template validation failed: '+JSON.stringify(r)); }
  await p.waitForTimeout(3600); await p.screenshot({path:out+'a1-building.png'});
  console.log('tag on:',await p.evaluate(()=>document.getElementById('zoneTag').classList.contains('on')));
  await p.click('#ztEnter');
  await p.waitForTimeout(700); await p.screenshot({path:out+'a2-push.png'});
  await p.waitForTimeout(1100); await p.screenshot({path:out+'a3-dive-in.png'});
  await p.waitForFunction(()=>window.__template.state.view==='unit',{timeout:15000});
  console.log('3D unit view:',await p.evaluate(()=>window.__template.is3d()),'| canvas present:',await p.evaluate(()=>!!document.querySelector('canvas.unit3d')));
  await p.waitForTimeout(1200); await p.screenshot({path:out+'a4-unit.png'});
  await p.click('.dot button[aria-label="Go to Kitchen"]',{force:true});
  await p.waitForTimeout(900); await p.screenshot({path:out+'a5-room-dive.png'});
  await p.waitForFunction(()=>window.__template.state.view==='room',{timeout:15000});
  await p.waitForTimeout(900); await p.screenshot({path:out+'a6-room.png'});
  await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900);
  console.log('caption:',await p.textContent('#rbCaption'));
  await p.click('#rbChips button:has-text("Patio")'); await p.waitForFunction(()=>window.__template.state.room.id==='patio'&&!window.__template.state.busy);
  console.log('chip room:',await p.evaluate(()=>window.__template.state.room.id), await p.evaluate(()=>window.__template.state.view));
  await p.keyboard.press('Escape'); await p.waitForFunction(()=>window.__template.state.view==='unit'&&!window.__template.state.busy,{timeout:10000});
  console.log('esc1 -> unit');
  await p.keyboard.press('Escape'); await p.waitForFunction(()=>window.__template.state.view==='building'&&!window.__template.state.busy,{timeout:12000});
  console.log('esc2 -> building');
  await p.waitForTimeout(600); await p.screenshot({path:out+'a7-back.png'});
  // mobile
  await p.close();                       // one 3D page at a time: two software-GL pages starve each other
  const m=await b.newPage({viewport:{width:390,height:800},deviceScaleFactor:2,hasTouch:true,isMobile:true});
  await m.goto(BASE+'/template/index.html'+(q?q+'&check=1':'?check=1')); await m.waitForFunction(()=>window.__templateReady);
  await m.waitForTimeout(3800); await m.screenshot({path:out+'m1-building.png'});
  await m.tap('#ztEnter'); await m.waitForFunction(()=>window.__template.state.view==='unit',{timeout:15000}); await m.waitForTimeout(1500);
  await m.screenshot({path:out+'m2-unit.png'});
  await m.tap('.dot button[aria-label="Go to Bedroom"]',{force:true});   // the hotspots drift slightly with the idle sway await m.waitForFunction(()=>window.__template.state.view==='room',{timeout:15000}); await m.waitForTimeout(1000);
  await m.screenshot({path:out+'m3-room.png'});
  console.log('ERRS',errs.length?errs:'none'); await b.close(); process.exit(errs.length?1:0);
})();
