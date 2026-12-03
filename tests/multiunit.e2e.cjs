// Browser smoke test (Playwright). Prints what it checks and exits 1 on page errors or a failed validation.
// usage: node tests/NAME.e2e.js   (serve the repo root first:  python3 -m http.server 8765)
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = (process.env.OUT || require('os').tmpdir() + '/genielist-shots') + '/';
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const out=OUT;
const U=BASE+'/template/index.html?data=multiunit.json&check=1';
const st=(p,ex)=>p.evaluate(ex);
(async()=>{
  const b=await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const errs=[];
  const p=await b.newPage({viewport:{width:1440,height:860}});
  p.on('pageerror',e=>errs.push('pageerror '+e.message)); p.on('console',m=>m.type()==='error'&&errs.push('console '+m.text()));
  await p.goto(U); await p.waitForFunction(()=>window.__templateReady,{timeout:20000});
  console.log('ready',JSON.stringify(await st(p,()=>window.__templateReady)));
  await p.waitForTimeout(3600);
  console.log('single-zone auto-hover must be OFF:',await st(p,()=>document.getElementById('zoneTag').classList.contains('on')));
  const zones=await p.$$('.zone');
  const tagText=()=>st(p,()=>[document.getElementById('ztTitle').textContent,document.getElementById('ztStatus').textContent,document.getElementById('ztPrice').textContent].join(' | '));
  for(let i=0;i<3;i++){ const bb=await zones[i].boundingBox(); await p.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2); await p.waitForTimeout(500); console.log('hover zone',i,'->',await tagText()); if(i===0) await p.screenshot({path:out+'x1-hover-left.png'}); if(i===2) await p.screenshot({path:out+'x2-hover-right.png'}); }
  await p.mouse.move(700,780); await p.waitForTimeout(800);
  console.log('tag cleared after leaving:',!(await st(p,()=>document.getElementById('zoneTag').classList.contains('on'))));
  // enter zone 3 (Sold) -> its rooms only
  const bb3=await zones[2].boundingBox(); await p.mouse.move(bb3.x+bb3.width/2,bb3.y+bb3.height/2); await p.waitForTimeout(400); await p.click('#ztEnter');
  await p.waitForFunction(()=>window.__template.state.view==='unit',{timeout:15000}); await p.waitForTimeout(1300);
  console.log('unit3 panel:',await st(p,()=>[pTitle.textContent,pEyebrow.textContent,pPrice.textContent,[...document.querySelectorAll('#pRooms button span')].map(s=>s.textContent).join(',')].join(' | ')));
  await p.screenshot({path:out+'x3-unit3.png'});
  await p.click('#pRooms button:has-text("Bath")'); await p.waitForFunction(()=>window.__template.state.view==='room',{timeout:15000});
  console.log('chips in unit3 room:',await st(p,()=>[...document.querySelectorAll('#rbChips button')].map(s=>s.textContent).join(',')));
  await p.keyboard.press('Escape'); await p.waitForFunction(()=>window.__template.state.view==='unit'&&!window.__template.state.busy,{timeout:10000});
  await p.keyboard.press('Escape'); await p.waitForFunction(()=>window.__template.state.view==='building'&&!window.__template.state.busy,{timeout:12000});
  console.log('back at building, hover after return:',await st(p,()=>document.getElementById('zoneTag').classList.contains('on')));
  // enter zone 1 (Reserved, 2 bed)
  const bb1=await zones[0].boundingBox(); await p.mouse.move(bb1.x+bb1.width/2,bb1.y+bb1.height/2); await p.waitForTimeout(400); await p.click('.zone >> nth=0');
  await p.waitForFunction(()=>window.__template.state.view==='unit',{timeout:15000}); await p.waitForTimeout(1200);
  console.log('unit1 panel:',await st(p,()=>[pTitle.textContent,pEyebrow.textContent,pPrice.textContent,[...document.querySelectorAll('#pRooms button span')].map(s=>s.textContent).join(',')].join(' | ')));
  await p.screenshot({path:out+'x4-unit1.png'});
  // phone: tap-select then tap-enter
  const m=await b.newPage({viewport:{width:390,height:800},deviceScaleFactor:2,hasTouch:true,isMobile:true});
  await m.goto(U); await m.waitForFunction(()=>window.__templateReady); await m.waitForTimeout(3800);
  await m.screenshot({path:out+'x5-m-building.png'});
  const mz=await m.$$('.zone'); const mb=await mz[2].boundingBox();
  await m.touchscreen.tap(mb.x+mb.width/2,mb.y+mb.height/2); await m.waitForTimeout(600);
  console.log('mobile 1st tap selects (must stay on building, not busy, card on):',await m.evaluate(()=>[document.getElementById('app').dataset.view,window.__template.state.busy,document.getElementById('zoneTag').classList.contains('on'),document.getElementById('ztTitle').textContent].join(' | ')));
  await m.screenshot({path:out+'x6-m-selected.png'});
  await m.touchscreen.tap(mb.x+mb.width/2,mb.y+mb.height/2); await m.waitForFunction(()=>window.__template.state.view==='unit',{timeout:15000});
  console.log('mobile 2nd tap enters unit:',await m.evaluate(()=>pTitle.textContent));
  console.log('ERRS',errs.length?errs:'none'); await b.close(); process.exit(errs.length?1:0);
})();
