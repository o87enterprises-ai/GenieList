// Browser smoke test (Playwright). Prints what it checks and exits 1 on page errors or a failed validation.
// usage: node tests/NAME.e2e.js   (serve the repo root first:  python3 -m http.server 8765)
const BASE = process.env.BASE || 'http://localhost:8765';
const OUT = (process.env.OUT || require('os').tmpdir() + '/genielist-shots') + '/';
require('fs').mkdirSync(OUT, { recursive: true });
const { chromium } = require('playwright');
const out=OUT;
const U=BASE+'/editor/index.html';
(async()=>{
  const b=await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const errs=[];
  const ctx=await b.newContext({viewport:{width:1440,height:900}}); const p=await ctx.newPage();
  p.on('pageerror',e=>errs.push('pageerror '+e.message)); p.on('console',m=>m.type()==='error'&&errs.push('console '+m.text()));
  await p.goto(U); await p.waitForSelector('#steps .step');
  const st=()=>p.evaluate(()=>window.__editor.state());
  console.log('header:',await p.textContent('#hdTitle'),'|',await p.textContent('#hdStatus'));
  console.log('badges:',await p.$$eval('.step',els=>els.map(e=>e.textContent.trim())));
  await p.screenshot({path:out+'e1-details.png'});
  // details edit
  await p.fill('#f-property\\.price','155000'); 
  console.log('price in state:',(await st()).listing.property.price);
  // building: drag the zone
  await p.click('.step:has-text("Building")'); await p.waitForSelector('.zone-box'); await p.waitForTimeout(400);
  const before=(await st()).listing.building.zones[0].rect.x;
  const bb=await (await p.$('.zone-box')).boundingBox();
  await p.mouse.move(bb.x+bb.width/2,bb.y+bb.height/2); await p.mouse.down(); await p.mouse.move(bb.x+bb.width/2-80,bb.y+bb.height/2+10,{steps:6}); await p.mouse.up();
  console.log('zone x',before,'->',(await st()).listing.building.zones[0].rect.x);
  // resize via handle
  const hd=await (await p.$('.hd.se')).boundingBox(); const w0=(await st()).listing.building.zones[0].rect.w;
  await p.mouse.move(hd.x+10,hd.y+10); await p.mouse.down(); await p.mouse.move(hd.x+50,hd.y+30,{steps:5}); await p.mouse.up();
  console.log('zone w',w0,'->',(await st()).listing.building.zones[0].rect.w);
  await p.screenshot({path:out+'e2-building.png'});
  // plan
  await p.click('.step:has-text("Floor plan")'); await p.waitForSelector('.dot'); await p.waitForTimeout(400);
  console.log('plan todos:',await p.$$eval('.todo',els=>els.map(e=>e.textContent.trim())));
  const dot=await (await p.$('.dot[aria-label="Hall hotspot"]')).boundingBox(); const hall0=JSON.stringify((await st()).listing.units.u1.rooms.find(r=>r.id==='hall').plan);
  await p.mouse.move(dot.x+15,dot.y+15); await p.mouse.down(); await p.mouse.move(dot.x+15,dot.y-30,{steps:6}); await p.mouse.up();
  console.log('hall hotspot',hall0,'->',JSON.stringify((await st()).listing.units.u1.rooms.find(r=>r.id==='hall').plan));
  await p.waitForSelector('.room');
  const sizeInp=p.locator('.room:has(input[value="Bedroom"]) input').nth(1); await sizeInp.fill('14\'3" x 9\'11"');
  console.log('after editing bedroom size: done items in DOM',await p.$$eval('.todo.done',els=>els.length),'| header:',await p.textContent('#hdStatus'));
  await p.screenshot({path:out+'e3-plan.png'});
  // photos
  await p.click('.step:has-text("Photos")'); await p.waitForSelector('.ph'); await p.waitForTimeout(500);
  console.log('flagged photos:',await p.$$eval('.ph.flag',els=>els.length));
  await p.screenshot({path:out+'e4-photos.png',fullPage:false});
  const s0=await st(); const count=n=>s0.listing.units.u1.rooms.find(r=>r.id===n).photos.length;
  // move photo 06 (flagged, in living) to Hall using the select
  const card=p.locator('.ph.flag').first(); const src=await card.locator('img').getAttribute('src');
  await card.locator('select').selectOption({label:'Living Room'});
  await p.waitForTimeout(300);
  const s1=await st(); const inHall=s1.listing.units.u1.rooms.find(r=>r.id==='living').photos.some(x=>x.src===src);
  console.log('moved',src.split('/').pop(),'to Living Room:',inHall,'| flags left:',await p.$$eval('.ph.flag',els=>els.length));
  // drag and drop (synthesized events: a real mouse drag to an off-screen target is unreliable in automation)
  const ksrc=await p.locator('.strip[data-room="kitchen"] .ph').first().locator('img').getAttribute('src');
  await p.evaluate((src)=>{ const dt=new DataTransfer(); const card=[...document.querySelectorAll('.strip[data-room="kitchen"] .ph')][0]; card.dispatchEvent(new DragEvent('dragstart',{dataTransfer:dt,bubbles:true}));
    const t=document.querySelector('.strip[data-room="__unused__"]'); t.dispatchEvent(new DragEvent('dragover',{dataTransfer:dt,bubbles:true,cancelable:true})); t.dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true})); },ksrc);
  await p.waitForTimeout(300);
  console.log('dropped into Not used:',(await st()).unassigned.some(x=>x.src===ksrc));
  // review
  await p.click('.step:has-text("Review")'); await p.waitForFunction(()=>document.querySelector('#vcheck')&&!document.querySelector('#vcheck .ic').textContent.includes('…'),{timeout:30000});
  console.log('review checks:',await p.$$eval('.chk',els=>els.map(e=>e.textContent.trim())));
  { const v=await p.textContent('#vcheck'); if(!/passes/.test(v)) errs.push('editor export failed template validation: '+v); }
  await p.screenshot({path:out+'e5-review.png'});
  // export + validity
  const exp=await p.evaluate(()=>window.__editor.exportListing());
  console.log('export has price',exp.property.price,'| kitchen photos',exp.units.u1.rooms.find(r=>r.id==='kitchen').photos.length,'(was 6)');
  // preview overlay
  await p.click('#btnPreview'); await p.waitForTimeout(3500); await p.screenshot({path:out+'e6-preview.png'});
  await p.click('.seg button[data-size="phone"]'); await p.waitForTimeout(1500); await p.screenshot({path:out+'e7-preview-phone.png'});
  await p.click('#pvClose');
  // reload keeps edits
  await p.reload(); await p.waitForSelector('#steps .step');
  console.log('after reload price:',(await st()).listing.property.price,'| restored:',!!(await st()).restored);
  console.log('ERRS',errs.length?errs:'none'); await b.close(); process.exit(errs.length?1:0);
})();
