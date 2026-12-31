/* Listing tour template, Solenne-style.
   building (exterior, hover a unit) -> unit (floor plan + hotspots) -> room (photos).
   Every view is an image on a pixel-sized "plane" that is moved with CSS transforms. Between views the camera
   pushes in, then either plays an optional clip (listing.json "clips") or falls back to a code dive + dissolve.
   Nothing about a particular listing lives in this file; it all comes from listing.json (or ?data=other.json). */
(function () {
  if (/[?&]embed=1/.test(location.search)) document.documentElement.classList.add('embed-mode');
  var $ = function (id) { return document.getElementById(id); };
  var app = $('app');
  var DATA_URL = window.TOUR_DATA || new URLSearchParams(location.search).get('data') ||
    (/^#[a-z0-9-]+$/.test(location.hash) ? location.hash.slice(1) + '.json' : 'listing.json');
  var D, UNITS = {}, ZONES = [], CLIPS = {};
  var state = { view: 'building', zone: null, unit: null, room: null, idx: 0, busy: false, hover: null };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  var portrait = function () { return innerWidth / innerHeight < 1; };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  var bLayer = $('bLayer'), bPlane = $('bPlane'), bImg = $('bImg'), zonesEl = $('zones');
  var uLayer = $('uLayer'), uPlane = $('uPlane'), uImg = $('uImg'), dotsEl = $('dots'), masksEl = $('masks');
  var rLayer = $('rLayer'), rPlane = $('rPlane'), rImg = $('rImg');
  var clip = $('clip'), flash = $('flash'), tag = $('zoneTag'), panel = $('unitPanel'), roomBar = $('roomBar');

  /* =============== validation =============== */
  function pct(n) { return typeof n === 'number' && n >= 0 && n <= 100; }
  function rectOk(r) { return r && ['x', 'y', 'w', 'h'].every(function (k) { return pct(r[k]); }); }

  // { errors, warnings }. Errors mean the page cannot render; warnings mean it can, but something is off.
  function validate(d) {
    var e = [], w = [];
    var need = function (c, m) { if (!c) e.push(m); };
    if (!d || typeof d !== 'object') return { errors: ['listing.json is not an object'], warnings: w };
    need(d.schemaVersion === 2, 'schemaVersion must be 2');
    // Listing details are all optional: a tour can be just a floor plan and photos.
    var p = d.property || {};
    if (p.price !== undefined) need(typeof p.price === 'number' && p.price > 0, 'property.price must be a positive number');

    var b = d.building || {};
    if (d.building) need(b.image, 'building.image is required');       // no building: the tour opens on the floor plan
    if (b.crop) need(rectOk(b.crop), 'building.crop must have x, y, w, h from 0 to 100');
    if (d.viewer && d.viewer.photoCrop) need(rectOk(d.viewer.photoCrop), 'viewer.photoCrop must have x, y, w, h from 0 to 100');
    if (d.building) need(Array.isArray(b.zones) && b.zones.length, 'building.zones[] needs at least one zone');
    var units = d.units || {};
    need(Object.keys(units).length, 'units{} needs at least one unit');
    (b.zones || []).forEach(function (z, i) {
      var t = 'building.zones[' + i + ']';
      if (!units[z.unit]) e.push(t + ': unit "' + z.unit + '" is not defined in units{}');
      if (!rectOk(z.rect)) e.push(t + ': rect needs x, y, w, h from 0 to 100 (percent of the building image)');
    });

    var zs = (b.zones || []).filter(function (z) { return rectOk(z.rect); });
    zs.forEach(function (a, i) { zs.slice(i + 1).forEach(function (c, k) {
      var A = a.rect, B = c.rect;
      if (A.x < B.x + B.w && B.x < A.x + A.w && A.y < B.y + B.h && B.y < A.y + A.h) w.push('building.zones[' + i + '] and [' + (i + 1 + k) + '] overlap, so the one drawn later will win the hover');
    }); });
    Object.keys(units).forEach(function (uid) {
      var u = units[uid], t = 'units.' + uid;
      need(u.plan && u.plan.image, t + '.plan.image is required');
      if (u.plan && u.plan.crop) need(rectOk(u.plan.crop), t + '.plan.crop must have x, y, w, h from 0 to 100');
      if (u.tourOrder !== undefined) {
        var known = (u.rooms || []).map(function (r) { return r.id; });
        if (!Array.isArray(u.tourOrder) || u.tourOrder.some(function (id) { return known.indexOf(id) < 0; })) e.push(t + '.tourOrder must list ids of rooms in this unit');
      }
      var mdl = u.plan && u.plan.model;
      if (mdl) {
        var okRects = function (a) { return Array.isArray(a) && a.every(function (q) { return Array.isArray(q) && q.length === 4 && q.every(function (n) { return typeof n === 'number' && n >= 0 && n <= 100; }); }); };
        if (!(Array.isArray(mdl.size) && mdl.size.length === 2 && mdl.size[0] > 0 && mdl.size[1] > 0)) e.push(t + '.plan.model.size must be [width, height] in pixels');
        else if (!okRects(mdl.walls) || !okRects(mdl.floor) || !mdl.floor.length) e.push(t + '.plan.model needs floor[] and walls[] as [x, y, w, h] rectangles from 0 to 100');
      }
      ((u.plan && u.plan.mask) || []).forEach(function (m, i) { if (!rectOk(m)) e.push(t + '.plan.mask[' + i + '] needs x, y, w, h from 0 to 100'); });
      if (!Array.isArray(u.rooms) || !u.rooms.length) { e.push(t + '.rooms[] needs at least one room'); return; }
      var ids = {};
      u.rooms.forEach(function (r, i) {
        var rt = t + '.rooms[' + i + ']' + (r && r.id ? ' (' + r.id + ')' : '');
        if (!r || !r.id || !r.name) { e.push(rt + ': id and name are required'); return; }
        if (ids[r.id]) e.push(rt + ': duplicate id "' + r.id + '"'); ids[r.id] = 1;
        if (!Array.isArray(r.photos) || !r.photos.length) e.push(rt + ': needs at least one photo');
        else r.photos.forEach(function (ph, j) { if (!ph || !ph.src) e.push(rt + '.photos[' + j + ']: src is required'); });
        if (r.plan === null || r.plan === undefined) return; // off-plan rooms (patio, grounds) are fine
        if (!(pct(r.plan.x) && pct(r.plan.y))) e.push(rt + ': plan.x / plan.y must be numbers from 0 to 100 (percent of the plan image)');
      });
      if (!u.rooms.some(function (r) { return r.plan; })) w.push(t + ': no room has a plan position, so the floor plan will have no hotspots');
    });

    Object.keys(d.clips || {}).forEach(function (k) {
      var m = /^(.+?)_(enter|.+)$/.exec(k), c = d.clips[k];
      if (!m || !units[m[1]]) { e.push('clips.' + k + ': key must be "<unitId>_enter" or "<unitId>_<roomId>"'); return; }
      if (m[2] !== 'enter' && !(units[m[1]].rooms || []).some(function (r) { return r.id === m[2]; })) e.push('clips.' + k + ': unknown room "' + m[2] + '"');
      if (!c || !c.src) e.push('clips.' + k + '.src is required');
    });
    if (d.viewer && d.viewer.autoplayMs !== undefined && !(typeof d.viewer.autoplayMs === 'number' && d.viewer.autoplayMs >= 500)) e.push('viewer.autoplayMs must be a number of milliseconds, 500 or more');
    var t = d.tour || {};
    if (t.type && ['rooms', 'walkthrough', 'embed'].indexOf(t.type) < 0) e.push('tour.type must be rooms, walkthrough or embed');
    if (t.type === 'embed' && !t.embedUrl) e.push('tour.type is "embed" but tour.embedUrl is empty');
    return { errors: e, warnings: w };
  }

  // Every referenced image must load, and every clip must exist. Resolves to the lists of missing paths.
  function checkAssets(d) {
    var imgs = [d.building && d.building.image];
    Object.keys(d.units || {}).forEach(function (k) {
      var u = d.units[k]; imgs.push(u.plan && u.plan.image);
      (u.rooms || []).forEach(function (r) { (r.photos || []).forEach(function (p) { imgs.push(p.src); }); });
    });
    imgs = imgs.filter(Boolean).filter(function (s, i, a) { return a.indexOf(s) === i; });
    var vids = [];
    Object.keys(d.clips || {}).forEach(function (k) { var c = d.clips[k]; if (c.src) vids.push(c.src); if (c.rev) vids.push(c.rev); });
    var img = function (s) { return new Promise(function (res) { var im = new Image(); im.onload = function () { res(null); }; im.onerror = function () { res(s); }; im.src = s; }); };
    var vid = function (s) { return fetch(s, { method: 'HEAD' }).then(function (r) { return r.ok ? null : s; }, function () { return s; }); };
    return Promise.all(imgs.map(img).concat(vids.map(vid))).then(function (r) {
      return { images: imgs.length, clips: vids.length, missing: r.filter(Boolean) };
    });
  }

  /* =============== small helpers =============== */
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
  var webUrl = function (u) { return /^https?:\/\//i.test(u || ''); };   // listing links are typed by users: never run javascript: ones
  var money = function (n) { return '$' + Number(n).toLocaleString('en-US'); };
  var show = function (n) { n.classList.remove('hidden'); };
  var hide = function (n) { n.classList.add('hidden'); };
  var fade = function (n, to, ms) { n.style.transition = 'opacity ' + ms + 'ms ease'; n.getBoundingClientRect(); n.style.opacity = to; };
  var preload = function (src) { var i = new Image(); i.src = src; };
  function loadImg(img, src) {
    return new Promise(function (res) {
      if (img.getAttribute('src') === src && img.complete && img.naturalWidth) return res();
      img.onload = function () { res(); }; img.onerror = function () { res(); }; img.src = src;
    });
  }
  function sizePlane(plane, img) { plane.style.width = img.naturalWidth + 'px'; plane.style.height = img.naturalHeight + 'px'; }
  // crop is percent of the full image; returns pixels.
  function cropPx(img, c) {
    c = c || { x: 0, y: 0, w: 100, h: 100 };
    var W = img.naturalWidth, H = img.naturalHeight;
    return { x: c.x / 100 * W, y: c.y / 100 * H, w: c.w / 100 * W, h: c.h / 100 * H };
  }
  function clipCrop(plane, c) {
    plane.style.clipPath = c ? 'inset(' + c.y + '% ' + (100 - c.x - c.w) + '% ' + (100 - c.y - c.h) + '% ' + c.x + '%)' : '';
  }
  // transform: { s, tx, ty } maps plane pixels to screen pixels.
  function setT(n, t, ms, ease) {
    n.style.transition = ms ? 'transform ' + ms + 'ms ' + (ease || 'var(--ease)') : 'none';
    n.style.transform = 'translate3d(' + t.tx + 'px,' + t.ty + 'px,0) scale(' + t.s + ')';
  }
  function fitRect(r, a) { // largest scale where r fits inside area a, centred
    var s = Math.min(a.w / r.w, a.h / r.h);
    return { s: s, tx: a.x + (a.w - r.w * s) / 2 - r.x * s, ty: a.y + (a.h - r.h * s) / 2 - r.y * s };
  }
  function coverRect(r, cx, cy) { // smallest scale where r covers the screen, kept as close to (cx,cy) as the edges allow
    var vw = innerWidth, vh = innerHeight, s = Math.max(vw / r.w, vh / r.h);
    var tx = vw / 2 - cx * s, ty = vh / 2 - cy * s;
    return { s: s, tx: Math.min(-r.x * s, Math.max(vw - (r.x + r.w) * s, tx)), ty: Math.min(-r.y * s, Math.max(vh - (r.y + r.h) * s, ty)) };
  }
  function scaleAbout(t, k) { // same view, k times closer to the screen centre
    var vw = innerWidth, vh = innerHeight;
    return { s: t.s * k, tx: vw / 2 - (vw / 2 - t.tx) * k, ty: vh / 2 - (vh / 2 - t.ty) * k };
  }

  /* =============== geometry per view =============== */
  var curB = null;
  function zonePx(z) {
    var W = bImg.naturalWidth, H = bImg.naturalHeight;
    return { x: z.rect.x / 100 * W, y: z.rect.y / 100 * H, w: z.rect.w / 100 * W, h: z.rect.h / 100 * H };
  }
  function zonesUnion() { // bounding box of every zone, in image pixels
    var a = ZONES.map(zonePx), x0 = Math.min.apply(null, a.map(function (r) { return r.x; })), y0 = Math.min.apply(null, a.map(function (r) { return r.y; }));
    var x1 = Math.max.apply(null, a.map(function (r) { return r.x + r.w; })), y1 = Math.max.apply(null, a.map(function (r) { return r.y + r.h; }));
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  function buildingRest() {
    var r = cropPx(bImg, D.building.crop), z = zonesUnion(), vw = innerWidth, vh = innerHeight;
    if (portrait()) { // phones: fit all the zones across the screen and letterbox, instead of cropping them
      var s = Math.min(Math.max(vw / r.w, vh / r.h), vw * 0.94 / z.w);
      return { s: s, tx: vw / 2 - (z.x + z.w / 2) * s, ty: vh * 0.4 - (z.y + z.h / 2) * s };
    }
    return coverRect(r, r.x + r.w / 2, r.y + r.h / 2);
  }
  function zoomT(z) { // camera pushed into a zone
    var r = zonePx(z), rest = buildingRest(), vw = innerWidth, vh = innerHeight;
    var fit = fitRect(r, { x: vw * .1, y: vh * .12, w: vw * .8, h: vh * .76 });
    var s = Math.max(rest.s * 1.5, Math.min(fit.s, rest.s * 2.6)), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    var c = cropPx(bImg, D.building.crop); // never pan past the cropped photo, or its edge shows
    return { s: s, tx: Math.min(-c.x * s, Math.max(vw - (c.x + c.w) * s, vw / 2 - cx * s)), ty: Math.min(-c.y * s, Math.max(vh - (c.y + c.h) * s, vh / 2 - cy * s)) };
  }
  function unitRest(u) { // plan resting spot: left of the info panel, or the top of a phone
    var r = cropPx(uImg, u.plan.crop), vw = innerWidth, vh = innerHeight, a;
    if (portrait() || vw <= 820) a = { x: 8, y: 66, w: vw - 16, h: vh * 0.46 - 66 };
    else a = { x: 16, y: 76, w: vw - 410 - 40, h: vh - 76 - 44 };
    return fitRect(r, a);
  }
  function unitFrame(u) { var r = cropPx(uImg, u.plan.crop); return coverRect(r, r.x + r.w / 2, r.y + r.h / 2); }
  var photoCrop = function () { return D.viewer && D.viewer.photoCrop; };
  function sizeRoom() { sizePlane(rPlane, rImg); clipCrop(rPlane, photoCrop()); }
  function roomFit(img) {
    var r = cropPx(img || rImg, photoCrop()), vw = innerWidth, vh = innerHeight, s, tx, ty;
    if (portrait()) { // phones: fit the width (letterboxed) rather than cropping a landscape photo to a strip
      s = vw / r.w; tx = (vw - r.w * s) / 2 - r.x * s; ty = vh * 0.36 - r.h * s / 2 - r.y * s;
    } else {
      s = Math.max(vw / r.w, vh / r.h); tx = (vw - r.w * s) / 2 - r.x * s; ty = (vh - r.h * s) / 2 - r.y * s;
    }
    return { s: s, tx: tx, ty: ty };
  }
  var syncDots = function (t) { dotsEl.style.setProperty('--inv', 1 / t.s); };

  /* ---- the room photo: two slots, so one photo can dissolve into the next without ever dipping through black ---- */
  var DRIFT_EASE = 'cubic-bezier(.16,.8,.2,1)';
  var slots = [{ plane: rPlane, img: rImg }, { plane: $('rPlane2'), img: $('rImg2') }], act = 0;
  function useSlot(i) { act = i; rPlane = slots[i].plane; rImg = slots[i].img; }
  function layoutSlot(sl) { sizePlane(sl.plane, sl.img); clipCrop(sl.plane, photoCrop()); }
  // A photo never sits dead still: it arrives slightly pushed in and drifts back to its frame, slowly, like a camera settling.
  function settle(sl, fromK, ms) {
    var rf = roomFit(sl.img);
    if (reduce || !ms) { setT(sl.plane, rf); return; }
    var a = scaleAbout(rf, fromK); a.tx += (state.idx % 2 ? -1 : 1) * innerWidth * 0.012;      // a hint of sideways drift, alternating
    setT(sl.plane, a); sl.plane.getBoundingClientRect(); setT(sl.plane, rf, ms, DRIFT_EASE);
  }
  async function showPhotoNow(src) {                      // straight onto the active slot, the other one cleared
    var sl = slots[act], o = slots[1 - act];
    await loadImg(sl.img, src); layoutSlot(sl);
    o.img.style.transition = 'none'; o.img.style.opacity = 0; sl.img.style.transition = 'none'; sl.img.style.opacity = 1;
    sl.plane.style.zIndex = 2; o.plane.style.zIndex = 1; setT(sl.plane, roomFit(sl.img));
  }
  // The next photo fades in ON TOP of the current one, which stays fully visible until the new one is fully there.
  // (Fading both at once makes the picture dip toward black half-way.)
  async function crossfadePhoto(src, alt, ms) {
    var from = slots[act], to = slots[1 - act];
    await loadImg(to.img, src); layoutSlot(to); to.img.alt = alt;
    to.plane.style.zIndex = 3; from.plane.style.zIndex = 2;
    to.img.style.transition = 'none'; to.img.style.opacity = 0; to.img.getBoundingClientRect();
    settle(to, 1.05, play.on ? dwellMs() + 2600 : 9000);
    to.img.style.transition = 'opacity ' + (reduce ? 0 : ms) + 'ms ease-in-out'; to.img.style.opacity = 1;
    useSlot(1 - act);
    await wait(reduce ? 0 : ms);
    from.img.style.transition = 'none'; from.img.style.opacity = 0;
  }


  /* ---- the 3D cutaway, when the unit has a model and the browser has WebGL ---- */
  var FORCE_FLAT = new URLSearchParams(location.search).get('flat') === '1';     // ?flat=1 forces the 2D plan
  var g3 = function (u) { return u && u._3d; };
  var uT = function (t, ms, ease) { if (!g3(state.unit)) setT(uPlane, t, ms, ease); };   // 2D plan moves only in 2D mode
  var dotRefs = [];
  function panelInset() { return (portrait() || innerWidth <= 820) ? { r: 0, b: Math.round(innerHeight * 0.52) } : { r: 410, b: 0 }; }
  function placeDots() {                                                          // keep each hotspot on its room as the camera moves
    var u = state.unit; if (!g3(u)) return;
    dotRefs.forEach(function (d) {
      var p = u._3d.project(d.room.plan.x, d.room.plan.y, 17);   // floats just above the wall tops so near walls never hide it
      d.el.style.left = p.x + 'px'; d.el.style.top = p.y + 'px';
    });
  }
  function fit3d(u) { var v = u._3d, i = panelInset(); v.resize(); v.setInset(i.r, i.b); }

  /* =============== clips (optional) =============== */
  var blobs = {};
  function warm(src) {
    if (!src || reduce) return null;
    if (!blobs[src]) blobs[src] = fetch(src).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(URL.createObjectURL).catch(function () { return null; });
    return blobs[src];
  }
  var clipFor = function (key) { return CLIPS[key] || null; };
  async function playClip(src, rate) {
    if (!src || reduce) return false;
    var url = await warm(src); if (!url) return false;
    clip.src = url; clip.playbackRate = clip.defaultPlaybackRate = rate || 1.2;
    try {
      await new Promise(function (res, rej) { clip.oncanplay = res; clip.onerror = rej; clip.load(); });
      clip.currentTime = 0; await clip.play();
    } catch (err) { return false; }
    show(clip);
    await new Promise(function (res) { clip.onended = res; });
    return true;
  }
  var endClip = function () { hide(clip); clip.pause(); };

  /* =============== building: zones, hover card =============== */
  var NS = 'http://www.w3.org/2000/svg';
  function buildZones() {
    var W = bImg.naturalWidth, H = bImg.naturalHeight;
    zonesEl.setAttribute('viewBox', '0 0 ' + W + ' ' + H); zonesEl.setAttribute('preserveAspectRatio', 'none');
    zonesEl.innerHTML = '';
    ZONES.forEach(function (z) {
      var r = zonePx(z), n = document.createElementNS(NS, 'rect');
      n.setAttribute('x', r.x); n.setAttribute('y', r.y); n.setAttribute('width', r.w); n.setAttribute('height', r.h);
      n.setAttribute('rx', 6); n.setAttribute('class', 'zone'); n.setAttribute('tabindex', '0'); n.setAttribute('role', 'button');
      n.setAttribute('aria-label', 'Explore ' + z.label);
      n.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch' && state.view === 'building' && !state.busy) setHover(z); });
      n.addEventListener('focus', function () { if (state.view === 'building' && n.matches(':focus-visible')) setHover(z); }); // keyboard only: a tap also focuses, and would count as the first of two taps
      n.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enterUnit(z); } });
      n.addEventListener('click', function () {
        if (state.view !== 'building' || state.busy) return;
        if (coarse && state.hover !== z) { setHover(z); return; } // touch: first tap selects, second enters
        enterUnit(z);
      });
      z.el = n; zonesEl.appendChild(n);
    });
  }
  var unitField = function (u, k) { return u[k] !== undefined ? u[k] : D.property[k]; };
  function specLine(u) {                               // only what the listing gives
    return [['beds', ' Bed'], ['baths', ' Bath'], ['sqft', ' SF']].filter(function (s) { return unitField(u, s[0]); })
      .map(function (s) { return Number(unitField(u, s[0])).toLocaleString() + s[1]; }).join(' · ');
  }
  function statusClass(s) { s = String(s || '').toLowerCase(); return s === 'sold' ? ' sold' : (s === 'pending' || s === 'reserved' || s === 'hold') ? ' hold' : ''; }

  function showTag(z) {
    var u = UNITS[z.unit];
    $('ztEyebrow').textContent = D.property.auto ? '' : D.property.address || '';
    $('ztTitle').textContent = z.label || u.name;
    $('ztSpec').textContent = specLine(u);
    var st = $('ztStatus'); st.textContent = unitField(u, 'status') || 'Available'; st.className = 'pill' + statusClass(unitField(u, 'status'));
    $('ztPrice').textContent = unitField(u, 'price') ? money(unitField(u, 'price')) : '';
    $('ztEnter').textContent = 'Enter ' + (z.label || u.name);
    if (!portrait() && curB) {
      var r = zonePx(z), x = (r.x + r.w) * curB.s + curB.tx + 14, y = (r.y + r.h / 2) * curB.s + curB.ty - 90;
      if (x + 290 > innerWidth - 12) x = r.x * curB.s + curB.tx - 290 - 14; // no room on the right: sit left of the zone
      x = Math.max(12, Math.min(x, innerWidth - 302)); y = Math.max(70, Math.min(y, innerHeight - 260));
      tag.style.left = x + 'px'; tag.style.top = y + 'px';
    }
    tag.classList.add('on');
  }
  function setHover(z) {
    if (state.hover === z) return;
    if (state.hover) state.hover.el.classList.remove('on');
    state.hover = z;
    if (z) { z.el.classList.add('on'); showTag(z); } else tag.classList.remove('on');
  }
  $('ztEnter').addEventListener('click', function () { if (state.hover) enterUnit(state.hover); });
  var leaveTimer = null;
  var armLeave = function () { if (ZONES.length < 2 || coarse) return; clearTimeout(leaveTimer); leaveTimer = setTimeout(function () { if (state.view === 'building' && !state.busy) setHover(null); }, 350); };
  var cancelLeave = function () { clearTimeout(leaveTimer); };
  zonesEl.addEventListener('pointerleave', armLeave);
  tag.addEventListener('pointerenter', cancelLeave);
  tag.addEventListener('pointerleave', armLeave);
  // the overlay spans the whole photo, so pointer-over-empty-space (not a zone) is what counts as leaving
  zonesEl.addEventListener('pointermove', function (e) { if (e.target === zonesEl) armLeave(); else cancelLeave(); });
  bLayer.addEventListener('click', function (e) { if (e.target === bLayer || e.target === bImg) { if (ZONES.length > 1) setHover(null); } });

  /* =============== unit UI =============== */
  function buildUnitUI(u, z) {
    var P = D.property;
    $('pEyebrow').textContent = [unitField(u, 'status'), P.type, P.mls && 'MLS #' + P.mls].filter(Boolean).join(' · ');
    var address = !P.auto && P.address;
    $('pTitle').textContent = (ZONES.length < 2 && address) ? [address, P.city, [P.state, P.zip].filter(Boolean).join(' ')].filter(Boolean).join(', ') : (u.name || z.label);
    var sp = $('pSpecs'); sp.innerHTML = '';
    [[unitField(u, 'beds'), 'Bedrooms'], [unitField(u, 'baths'), 'Baths'], [unitField(u, 'sqft'), 'Sq Ft']].forEach(function (s) {
      if (s[0] === undefined || s[0] === '') return;
      var d = el('div'); d.appendChild(el('strong', '', Number(s[0]).toLocaleString())); d.appendChild(el('span', '', s[1])); sp.appendChild(d);
    });
    var price = unitField(u, 'price');
    $('pPrice').parentNode.style.display = price ? '' : 'none';
    $('pPrice').textContent = price ? money(price) : '';
    panel.querySelector('[data-action="back"]').hidden = !D.building;
    $('pCopy').textContent = (u.copy || P.blurb || '') + (P.hoa ? ' HOA ' + money(P.hoa) + '/mo.' : '');
    var fe = $('pFeats'); fe.innerHTML = '';
    (P.built ? ['Built ' + P.built] : []).concat(P.features || []).forEach(function (f) { var li = document.createElement('li'); li.textContent = f; fe.appendChild(li); });
    $('pNote').textContent = (D.building ? 'Floor plan and photos are from the active listing. ' : '') + 'The 3D layout is built from the plan and is not a survey.';
    var link = $('pLink'); if (webUrl(P.url)) { link.href = P.url; link.hidden = false; } else link.hidden = true;

    var list = $('pRooms'); list.innerHTML = ''; dotsEl.innerHTML = ''; dotRefs = [];
    var W = uImg.naturalWidth, H = uImg.naturalHeight;
    u.rooms.forEach(function (r) {
      var b = el('button'); b.type = 'button';
      b.appendChild(el('span', '', r.name));
      b.appendChild(el('small', '', r.size || [r.plan ? '' : 'Outdoors', r.photos.length + ' photo' + (r.photos.length > 1 ? 's' : '')].filter(Boolean).join(' · ')));
      b.addEventListener('click', function () { stopPlay(); enterRoom(r); });
      list.appendChild(b);
      if (!r.plan) return;
      var d = el('div', 'dot'); d._room = r;
      if (g3(u)) dotRefs.push({ el: d, room: r }); else { d.style.left = r.plan.x / 100 * W + 'px'; d.style.top = r.plan.y / 100 * H + 'px'; }
      var db = el('button'); db.type = 'button'; db.setAttribute('aria-label', 'Go to ' + r.name);
      db.addEventListener('click', function () { stopPlay(); enterRoom(r); });
      d.appendChild(db); d.appendChild(el('span', 'dl', r.name));
      b.addEventListener('pointerenter', function () { d.classList.add('hot'); });
      b.addEventListener('pointerleave', function () { d.classList.remove('hot'); });
      dotsEl.appendChild(d);
    });
    placeDots();
  }
  function showDots(stagger) { [].forEach.call(dotsEl.children, function (d, i) { setTimeout(function () { d.classList.add('on'); }, stagger * i); }); }
  var hideDots = function () { [].forEach.call(dotsEl.children, function (d) { d.classList.remove('on'); }); };
  var panelOn = function (on) { panel.classList.toggle('on', on); panel.setAttribute('aria-hidden', on ? 'false' : 'true'); };
  var barOn = function (on) { roomBar.classList.toggle('on', on); roomBar.setAttribute('aria-hidden', on ? 'false' : 'true'); };

  async function prepareUnit(u) {
    await loadImg(uImg, u.plan.image);
    sizePlane(uPlane, uImg); clipCrop(uPlane, u.plan.crop);
    masksEl.innerHTML = '';
    (u.plan.mask || []).forEach(function (m) {
      var d = el('div'); d.style.left = m.x + '%'; d.style.top = m.y + '%'; d.style.width = m.w + '%'; d.style.height = m.h + '%'; masksEl.appendChild(d);
    });
    // 3D cutaway if the plan has a model and WebGL works; otherwise the flat plan above is used
    if (!u._3d && !u._3dFailed && u.plan.model && !FORCE_FLAT && window.Unit3D && Unit3D.supported()) {
      try { u._3d = Unit3D.create(uLayer, u.plan.model, { rooms: u.rooms }); u._3d.onFrame(placeDots); } catch (e) { u._3d = null; u._3dFailed = true; }
    }
    var on3 = !!(u._3d && !FORCE_FLAT);
    $('pReplay').hidden = !on3 || !D.building;        // the breakdown starts from the building
    uLayer.classList.toggle('d3', on3); app.classList.toggle('d3', on3);
    uImg.style.display = masksEl.style.display = on3 ? 'none' : '';
    if (on3) { uPlane.style.width = '100%'; uPlane.style.height = '100%'; uPlane.style.transform = 'none'; uPlane.style.clipPath = ''; }
  }

  /* =============== transitions =============== */
  /* the exploded view: captions per stage, tap anywhere to skip */
  var CAPS = { built: 'The building, as built', roof: 'The roof lifts off', layers: 'Floor, walls and roof, pulled apart', plan: '…and the floor plan reads' };
  var stageCap = $('stageCap'), stageCapText = $('stageCapText');
  async function runBreakdown(u, rebuild) {
    var v = u._3d, skip = function () { v.skipExplode(); };
    uLayer.addEventListener('pointerdown', skip);
    stageCap.classList.add('on');
    await v.explode({ rebuild: rebuild, onPhase: function (n) {
      stageCap.classList.remove('on');
      setTimeout(function () { stageCapText.textContent = CAPS[n] || ''; if (n !== 'plan') stageCap.classList.add('on'); }, 220);
    } });
    uLayer.removeEventListener('pointerdown', skip);
    stageCap.classList.remove('on');
  }
  async function replayBreakdown() {
    var u = state.unit; if (state.busy || state.view !== 'unit' || !u || !g3(u)) return;
    state.busy = true; stopPlay(); panelOn(false); hideDots(); u._3d.interactive = false; app.dataset.view = 'zoom';
    await runBreakdown(u, true);
    app.dataset.view = 'unit'; state.view = 'unit'; panelOn(true); showDots(100); u._3d.interactive = true; state.busy = false;
  }

  async function enterUnit(z) {
    if (state.busy) return;
    state.busy = true; state.zone = z; var u = UNITS[z.unit]; state.unit = u;
    setHover(null); tag.classList.remove('on');
    app.dataset.view = 'zoom';
    var ready = prepareUnit(u);
    u.rooms.forEach(function (r) { preload(r.photos[0].src); });
    warm((clipFor(u.id + '_enter') || {}).rev);
    u.rooms.forEach(function (r) { warm((clipFor(u.id + '_' + r.id) || {}).src); });

    // 1) camera pushes into the zone
    var t = zoomT(z); z.el.classList.add('on');
    setT(bPlane, t, reduce ? 0 : 1100); curB = t;
    await wait(reduce ? 0 : 1050);
    z.el.classList.remove('on');
    await ready; buildUnitUI(u, z);

    // 2) fly-through clip if the listing has one, else a soft dive into the plan
    var ec = clipFor(u.id + '_enter'), rest = unitRest(u);
    var played = await playClip(ec && ec.src, ec && ec.rate);
    if (g3(u)) {
      // the camera swoops down from overhead into a three-quarter view of the model
      var v = u._3d; fit3d(u); v.interactive = false;
      if (!u._exploded && !played) {
        // first visit: the photo dissolves into the assembled house, then the breakdown plays out into the floor plan
        u._exploded = true; v.setStage({ roof: 0, sep: 0, cut: 0 }); v.setRig('block');
        uLayer.style.transition = 'none'; uLayer.style.opacity = 0; show(uLayer); fade(uLayer, 1, 800);
        await wait(reduce ? 0 : 850); hide(bLayer);
        await runBreakdown(u, false);
        if (document.documentElement.classList.contains('embed-mode') && window.parent !== window) {
          try { window.parent.postMessage({ type: 'tour-breakdown-done' }, location.origin); } catch (e) {}
        }
      } else {
        v.setStage({ roof: 1, sep: 1, cut: 1 }); v.setRig('top');
        uLayer.style.transition = 'none'; uLayer.style.opacity = played ? 1 : 0; show(uLayer);
        if (played) { hide(bLayer); endClip(); } else fade(uLayer, 1, 800);
        await v.flyTo('rest', reduce ? 0 : 1600, v.ease.out);
        hide(bLayer);
      }
      v.interactive = true;
    } else if (played) {
      setT(uPlane, unitFrame(u)); uLayer.style.transition = 'none'; uLayer.style.opacity = 1; show(uLayer); hide(bLayer); endClip();
      uPlane.getBoundingClientRect(); setT(uPlane, rest, reduce ? 0 : 900);
    } else {
      setT(uPlane, scaleAbout(rest, 1.35));
      uLayer.style.transition = 'none'; uLayer.style.opacity = 0; show(uLayer);
      fade(uLayer, 1, 800);
      setT(uPlane, rest, reduce ? 0 : 1300, 'var(--ease-out)');
      await wait(reduce ? 0 : 900); hide(bLayer);
    }
    if (!g3(u)) syncDots(rest);
    app.dataset.view = 'unit'; state.view = 'unit';
    panelOn(true); showDots(120);
    state.busy = false;
  }

  async function enterRoom(r) {
    if (state.view === 'room') return crossTo(r, false);        // already in a room: travel there the way the walk does
    if (state.busy) return;
    state.busy = true; var u = state.unit; state.room = r; state.idx = 0;
    await showPhotoNow(r.photos[0].src);
    warm((clipFor(u.id + '_' + r.id) || {}).rev);
    panelOn(false); barOn(false); hideDots();
    var rc = clipFor(u.id + '_' + r.id), rf = roomFit();

    if (!r.plan) {
      // an area with no spot on the plan (patio, grounds): the photo dissolves in over the model, settling as it arrives
      setT(rPlane, scaleAbout(rf, 1.06)); rLayer.style.transition = 'none'; rLayer.style.opacity = 0; show(rLayer);
      fade(rLayer, 1, reduce ? 0 : 1000); setT(rPlane, rf, reduce ? 0 : 6000, DRIFT_EASE);
      await wait(reduce ? 0 : 1000); hide(uLayer);
    } else {
      var played = rc && rc.src && !reduce ? await playClip(rc.src, rc.rate) : false;
      if (played) {
        setT(rPlane, scaleAbout(rf, 1)); rLayer.style.transition = 'none'; rLayer.style.opacity = 1; show(rLayer); hide(uLayer); endClip();
      } else {
        await diveIntoRoom(u, r, rf);
      }
    }
    buildRoomUI(u, r); syncPhotoUI();
    barOn(true); app.dataset.view = 'room'; state.view = 'room';
    state.busy = false;
  }

  // The camera goes from the model into one room while that room's photo fades in. Used when a hotspot is tapped
  // and again whenever the walk-through arrives at the next area. Leaves the unit layer hidden.
  async function diveIntoRoom(u, r, rf) {
    if (g3(u)) {
      var vv = u._3d; vv.interactive = false;
      var fly = vv.flyTo(vv.presets.room(r.plan), reduce ? 0 : 1400, vv.ease.inOut);
      setT(rPlane, scaleAbout(rf, 1.08));
      await wait(reduce ? 0 : 550);
      rLayer.style.transition = 'none'; rLayer.style.opacity = 0; show(rLayer); fade(rLayer, 1, 950);
      setT(rPlane, rf, reduce ? 0 : 6000, DRIFT_EASE);
      await Promise.all([fly, wait(reduce ? 0 : 950)]);
      hide(uLayer);
    } else {
      // flat plan: dive toward the hotspot while the room photo settles in
      var base = unitRest(u), k = 2.6, W = uImg.naturalWidth, H = uImg.naturalHeight;
      var px = r.plan.x / 100 * W, py = r.plan.y / 100 * H;
      uT({ s: base.s * k, tx: innerWidth / 2 - px * base.s * k, ty: innerHeight / 2 - py * base.s * k }, reduce ? 0 : 1000);
      setT(rPlane, scaleAbout(rf, 1.12));
      await wait(reduce ? 0 : 450);
      rLayer.style.transition = 'none'; rLayer.style.opacity = 0; show(rLayer); fade(rLayer, 1, 950);
      setT(rPlane, rf, reduce ? 0 : 6000, DRIFT_EASE);
      await wait(reduce ? 0 : 950);
      hide(uLayer); uT(unitRest(u));
    }
  }

  /* ---- walking through the whole home with next / previous ---- */
  // The order the walk visits areas: units.*.tourOrder if given, else start at the entry and always go to the nearest
  // room next (so the camera never jumps across the plan), then the areas that have no spot on the plan.
  function tourOrder(u) {
    if (u._order) return u._order;
    var byId = {}; u.rooms.forEach(function (r) { byId[r.id] = r; });
    var order = [];
    if (Array.isArray(u.tourOrder)) u.tourOrder.forEach(function (id) { if (byId[id] && order.indexOf(byId[id]) < 0) order.push(byId[id]); });
    if (!order.length) {
      var left = u.rooms.filter(function (r) { return r.plan; });
      var cur = left.filter(function (r) { return /foyer|entry/i.test(r.id + ' ' + r.name); })[0] || left[0];
      while (cur) {
        var here = cur, nearest = null, best = Infinity;
        order.push(here); left.splice(left.indexOf(here), 1);
        left.forEach(function (c) { var d = Math.hypot(c.plan.x - here.plan.x, c.plan.y - here.plan.y); if (d < best) { best = d; nearest = c; } });
        cur = nearest;
      }
    }
    u.rooms.forEach(function (r) { if (order.indexOf(r) < 0) order.push(r); });
    return (u._order = order);
  }
  var dotOnlyFor = function (r) { [].forEach.call(dotsEl.children, function (d) { d.classList.toggle('on', d._room === r); }); };

  // One continuous move from the room we are in to the next: the camera lifts over the whole plan and comes down into the next
  // room without stopping, the photo we leave dissolves away early, and the next one dissolves in before the camera has landed.
  async function crossTo(r, toEnd) {
    if (state.busy) return;
    state.busy = true; pendingIdx = null;
    while (fading) await wait(40);                    // let a photo crossfade in progress finish first
    var u = state.unit, from = state.room, v = g3(u) ? u._3d : null;
    var T = reduce ? 0 : 3400, idx = toEnd ? r.photos.length - 1 : 0;
    barOn(false); preload(r.photos[idx].src);
    uLayer.style.transition = 'none'; uLayer.style.opacity = 1; show(uLayer);
    var arc = null;
    if (v) {
      fit3d(u); v.interactive = false; v.setRig(from.plan ? v.presets.room(from.plan) : 'rest');
      arc = r.plan ? v.flyTo(v.presets.room(r.plan), T, v.ease.inOut, v.presets.rest().dist * 1.02)
                   : v.flyTo('rest', T * 0.6, v.ease.inOut);
    } else setT(uPlane, unitRest(u));
    // 1) the photo we are leaving dissolves while the camera is already rising
    fade(rLayer, 0, T * 0.3); await wait(T * 0.3);
    // 2) behind the clear layer, bring in the next area; its hotspot lights as the camera passes over the plan
    state.room = r; state.idx = idx;
    if (r.plan) dotOnlyFor(r);
    await showPhotoNow(r.photos[idx].src);
    buildRoomUI(u, r); syncPhotoUI();
    settle(slots[act], 1.1, reduce ? 0 : 6500);
    await wait(T * 0.3);
    // 3) it dissolves in while the camera is still descending, so the arrival is one motion
    fade(rLayer, 1, T * 0.4);
    await Promise.all([arc, wait(T * 0.4)]);
    hide(uLayer); hideDots(); barOn(true);
    state.busy = false;
  }

  // next / previous: within a room's photos first, then on to the neighbouring area (looping at both ends)
  function stepPhoto(d) {
    if (state.busy || state.view !== 'room') return;
    var r = state.room, n = r.photos.length, i = state.idx + d;
    if (i >= 0 && i < n) return setPhoto(i);
    var order = tourOrder(state.unit), nxt = order[(order.indexOf(r) + d + order.length) % order.length];
    if (nxt === r) return setPhoto((i + n) % n);
    return crossTo(nxt, d < 0);
  }
  /* ---- autoplay: the same walk as next/previous, on a timer ---- */
  var play = { on: false, timer: 0, endRoom: null };
  var dwellMs = function () {                                   // ?dwell=NNN overrides it (used by the tests)
    var q = Number(new URLSearchParams(location.search).get('dwell'));
    return q > 0 ? q : ((D.viewer && D.viewer.autoplayMs) || 4500);
  };
  function updatePlayUI() {
    $('rbPlay').textContent = play.on ? 'Pause' : 'Play tour'; $('rbPlay').setAttribute('aria-pressed', String(play.on));
    var pr = $('prog'); pr.style.animation = 'none';
    if (play.on && state.view === 'room' && !state.busy) { pr.getBoundingClientRect(); pr.style.animation = 'prog ' + dwellMs() + 'ms linear forwards'; }
  }
  function stopPlay() { play.on = false; clearTimeout(play.timer); updatePlayUI(); }
  function schedulePlay() { clearTimeout(play.timer); if (!play.on) return; updatePlayUI(); play.timer = setTimeout(tickPlay, dwellMs()); }
  async function tickPlay() {
    if (!play.on) return;
    if (state.busy || state.view !== 'room' || document.hidden) { play.timer = setTimeout(tickPlay, 400); return; }   // wait for a quiet moment
    var r = state.room;
    if (r === play.endRoom && state.idx === r.photos.length - 1) { stopPlay(); await back(); return; }              // one full lap: finish on the plan
    var p = stepPhoto(1); if (p) await p;
    schedulePlay();
  }
  async function startPlay() {
    if (state.busy) return;
    var u = state.unit, order = tourOrder(u);
    play.on = true;
    if (state.view === 'unit') { play.endRoom = order[order.length - 1]; await enterRoom(order[0]); }
    else if (state.view === 'room') play.endRoom = order[(order.indexOf(state.room) - 1 + order.length) % order.length];
    else { play.on = false; return; }
    schedulePlay();
  }
  // a person pressing next/previous while it plays: carry on from the new photo, with a fresh countdown
  async function userStep(d) { clearTimeout(play.timer); var p = stepPhoto(d); if (p) await p; if (play.on) schedulePlay(); }

  function updateNav() {
    var u = state.unit, r = state.room, order = tourOrder(u), k = order.indexOf(r), n = r.photos.length, multi = order.length > 1;
    var nxt = order[(k + 1) % order.length], prv = order[(k - 1 + order.length) % order.length];
    var nb = $('next'), pb = $('prev');
    var nl = multi && state.idx === n - 1 ? 'Next: ' + nxt.name : '', pl = multi && state.idx === 0 ? 'Previous: ' + prv.name : '';
    nb.textContent = nl ? nl + ' ›' : '›'; nb.classList.toggle('wide', !!nl); nb.setAttribute('aria-label', nl || 'Next photo');
    pb.textContent = pl ? '‹ ' + pl : '‹'; pb.classList.toggle('wide', !!pl); pb.setAttribute('aria-label', pl || 'Previous photo');
  }

  function buildRoomUI(u, r) {
    var P = D.property || {};
    $('rbFloor').textContent = [!P.auto && P.address, u.name].filter(Boolean).join(' · ');
    $('rbRoom').textContent = r.name + (r.size ? ' · ' + r.size : '');
    var chips = $('rbChips'); chips.innerHTML = '';
    u.rooms.forEach(function (x) {
      var b = el('button', '', x.name); b.type = 'button';
      if (x === r) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', function () { stopPlay(); if (x !== state.room) crossTo(x, false); });
      chips.appendChild(b);
    });
    var th = $('thumbs'); th.innerHTML = '';
    r.photos.forEach(function (p, i) {
      var b = el('button'); b.type = 'button'; b.setAttribute('aria-label', 'Photo ' + (i + 1));
      var im = el('img'); im.src = p.src; im.alt = ''; im.loading = 'lazy'; b.appendChild(im);
      b.addEventListener('click', function () { setPhoto(i); });
      th.appendChild(b);
    });
    updatePlayUI();
    var anywhere = r.photos.length > 1 || tourOrder(u).length > 1; $('prev').hidden = $('next').hidden = !anywhere; th.hidden = r.photos.length < 2;
  }

  function syncPhotoUI() {                             // caption, thumbnails and the Next/Previous labels for state.room / state.idx
    var r = state.room, n = r.photos.length, p = r.photos[state.idx];
    updateNav();
    var cap = $('rbCaption'), text = (n > 1 ? (state.idx + 1) + ' / ' + n + ' · ' : '') + (p.caption || '');
    if (cap.textContent !== text) {                    // fade the words over, rather than snapping them
      cap.style.opacity = 0; clearTimeout(syncPhotoUI._t);
      syncPhotoUI._t = setTimeout(function () { cap.textContent = text; cap.style.opacity = 1; }, reduce ? 0 : 180);
    }
    [].forEach.call($('thumbs').children, function (b, k) {
      if (k === state.idx) { b.setAttribute('aria-current', 'true'); b.scrollIntoView({ block: 'nearest', inline: 'center' }); } else b.removeAttribute('aria-current');
    });
  }
  var fading = false, pendingIdx = null;
  async function setPhoto(i, instant) {
    var r = state.room, n = r.photos.length; state.idx = (i + n) % n;
    var p = r.photos[state.idx], alt = p.caption || r.name;
    syncPhotoUI();
    if (instant) { await showPhotoNow(p.src); rImg.alt = alt; return; }
    if (fading) { pendingIdx = state.idx; return; }  // quick presses: the latest one wins once this fade is done
    fading = true;
    try { await crossfadePhoto(p.src, alt, play.on ? 1100 : 700); } finally { fading = false; }
    if (pendingIdx !== null) { var k = pendingIdx; pendingIdx = null; return setPhoto(k); }
  }

  async function back() {
    var wasPlaying = play.on; stopPlay();
    // stopping a running tour mid-move should still end on the plan, so wait for the move to finish; otherwise a Back pressed
    // mid-transition is ignored (a double-clicked Back must not skip two levels)
    if (state.busy && wasPlaying) await new Promise(function (res) { (function chk() { if (!state.busy) res(); else setTimeout(chk, 100); })(); });
    if (state.busy) return;
    if (state.view === 'room') {
      state.busy = true; var u = state.unit, r = state.room;
      barOn(false);
      var rev = (clipFor(u.id + '_' + r.id) || {}).rev;
      var played = rev && !reduce ? await playClip(rev, 1.5) : false;
      var retreat = null;
      if (g3(u)) {                                                    // start inside the room, then pull back out to the model
        fit3d(u); if (r.plan) u._3d.setRig(u._3d.presets.room(r.plan));
        uLayer.style.transition = 'none'; uLayer.style.opacity = 1; show(uLayer);
        retreat = u._3d.flyTo('rest', reduce ? 0 : 1600, u._3d.ease.inOut);
      } else { setT(uPlane, unitRest(u)); uLayer.style.transition = 'none'; uLayer.style.opacity = 1; show(uLayer); }
      if (played) { hide(rLayer); endClip(); }
      else { fade(rLayer, 0, reduce ? 0 : 900); await wait(reduce ? 0 : 900); hide(rLayer); }
      if (retreat) { await retreat; u._3d.interactive = true; }
      app.dataset.view = 'unit'; state.view = 'unit';
      panelOn(true); showDots(100); state.busy = false;
    } else if (state.view === 'unit' && D.building) {
      state.busy = true; var z = state.zone, u2 = state.unit;
      panelOn(false); hideDots();
      var ec = clipFor(u2.id + '_enter'), rev2 = ec && ec.rev;
      curB = zoomT(z); setT(bPlane, curB); bLayer.style.opacity = ''; show(bLayer);
      var played2 = rev2 && !reduce ? await playClip(rev2, 1.5) : false;
      if (played2) { hide(uLayer); endClip(); }
      else { fade(uLayer, 0, reduce ? 0 : 700); await wait(reduce ? 0 : 700); hide(uLayer); }
      curB = buildingRest(); setT(bPlane, curB, reduce ? 0 : 1200);
      await wait(reduce ? 0 : 1200);
      app.dataset.view = 'building'; state.view = 'building';
      if (ZONES.length === 1) setHover(ZONES[0]);
      state.busy = false;
    }
  }

  /* =============== layout, intro, wiring =============== */
  function relayout() {
    if (!D) return;
    if (state.view === 'building') { if (D.building) { curB = buildingRest(); setT(bPlane, curB); } }
    else if (state.zone) { curB = zoomT(state.zone); setT(bPlane, curB); }
    if (g3(state.unit)) { if (state.view === 'unit') fit3d(state.unit); }
    else if (state.unit && uImg.naturalWidth) {
      var rest = unitRest(state.unit); if (state.view === 'unit') { setT(uPlane, rest); syncDots(rest); }
    }
    if (state.view === 'room' && rImg.naturalWidth) setT(rPlane, roomFit());
    if (state.hover) showTag(state.hover);
  }
  addEventListener('resize', relayout);

  document.addEventListener('click', function (e) { if (e.target.closest('[data-action="back"]')) back(); });
  $('prev').addEventListener('click', function () { userStep(-1); });
  $('next').addEventListener('click', function () { userStep(1); });
  $('pPlay').addEventListener('click', startPlay);
  $('pReplay').addEventListener('click', replayBreakdown);
  $('rbPlay').addEventListener('click', function () { if (play.on) stopPlay(); else startPlay(); });
  $('navEmbed').addEventListener('click', function () { $('embedFrame').src = D.tour.embedUrl; $('embed').hidden = false; });
  $('embedClose').addEventListener('click', function () { $('embed').hidden = true; $('embedFrame').src = 'about:blank'; });
  addEventListener('keydown', function (e) {
    if (!$('embed').hidden) { if (e.key === 'Escape') $('embedClose').click(); return; }
    if (state.view === 'room' && !state.busy) {
      if (e.key === 'ArrowLeft') userStep(-1); else if (e.key === 'ArrowRight') userStep(1);
    }
    if (e.key === 'Escape') back();
  });
  (function () { // swipe between photos
    var x0 = null;
    rLayer.addEventListener('pointerdown', function (e) { x0 = e.clientX; });
    rLayer.addEventListener('pointerup', function (e) {
      if (x0 === null || state.view !== 'room') return; var dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 50) userStep(dx < 0 ? 1 : -1);
    });
  })();

  async function intro() {
    if (reduce) { if (ZONES.length === 1) setHover(ZONES[0]); return; }
    var t = buildingRest();
    setT(bPlane, scaleAbout(t, 1.07)); bPlane.getBoundingClientRect();
    setT(bPlane, t, 2600, 'var(--ease-out)'); curB = t;
    await wait(1500);
    ZONES.forEach(function (z, i) { setTimeout(function () { if (!state.hover && state.view === 'building') { z.el.classList.add('scan'); setTimeout(function () { z.el.classList.remove('scan'); }, 420); } }, i * 120); });
    await wait(700);
    if (ZONES.length === 1 && state.view === 'building' && !state.busy) setHover(ZONES[0]);
    if (state.view === 'building') requestAnimationFrame(function () { if (state.hover) showTag(state.hover); });
  }

  // No building photo: go straight to the floor plan, the camera swooping down onto the 3D model.
  async function openPlan(u) {
    state.busy = true; state.unit = u; app.dataset.view = 'zoom';
    hide(bLayer);
    await prepareUnit(u); buildUnitUI(u, { label: u.name });
    u.rooms.forEach(function (r) { preload(r.photos[0].src); });
    uLayer.style.transition = 'none'; uLayer.style.opacity = 1; show(uLayer);
    if (g3(u)) {
      var v = u._3d; u._exploded = true; fit3d(u); v.interactive = false;
      v.setStage({ roof: 1, sep: 1, cut: 1 }); v.setRig('top');
      await v.flyTo('rest', reduce ? 0 : 1600, v.ease.out);
      v.interactive = true;
    } else { var rest = unitRest(u); setT(uPlane, rest); syncDots(rest); }
    app.dataset.view = 'unit'; state.view = 'unit';
    panelOn(true); showDots(120);
    state.busy = false;
  }

  async function start() {
    var P = D.property || (D.property = {}), A = D.agent || {}, V = D.viewer || {};
    if (D.theme && D.theme.accent) document.documentElement.style.setProperty('--accent', D.theme.accent);
    document.title = [!P.auto && P.address, !P.auto && P.city].filter(Boolean).join(', ') || 'Home';
    document.title += ' · Tour';
    $('brandName').textContent = A.name || ''; $('brandSub').textContent = [A.title, A.brokerage].filter(Boolean).join(' · ');
    $('hintText').textContent = coarse ? (V.hintTouch || 'Tap the home to explore') : (V.hint || 'Hover the home to explore');
    $('foot').textContent = [D.disclaimer || [A.name, A.brokerage].filter(Boolean).join(' · '), window.Furnish ? 'Furniture in the 3D view is illustrative.' : ''].filter(Boolean).join(' ');
    var T = D.tour || {};
    if (webUrl(T.walkthroughUrl)) { var w = $('navWalk'); w.href = T.walkthroughUrl; w.hidden = false; }
    if (webUrl(T.embedUrl)) $('navEmbed').hidden = false;

    Object.keys(D.units).forEach(function (k) { UNITS[k] = D.units[k]; UNITS[k].id = k; });
    ZONES = D.building ? D.building.zones.slice() : []; CLIPS = D.clips || {};
    if (!D.building) { $('hint').hidden = true; openPlan(UNITS[Object.keys(UNITS)[0]]); return; }
    bImg.alt = D.building.alt || ''; await loadImg(bImg, D.building.image);
    sizePlane(bPlane, bImg); clipCrop(bPlane, D.building.crop); buildZones();
    curB = buildingRest(); setT(bPlane, curB);
    // warm the first unit's clip while the intro plays
    ZONES.forEach(function (z) { warm((clipFor(z.unit + '_enter') || {}).src); preload(UNITS[z.unit].plan.image); });
    intro();
  }

  /* =============== boot =============== */
  function report(v, a) {
    var box = $('issues'), ok = $('valid');
    var lines = v.errors.map(function (m) { return '✗ ' + m; }).concat(v.warnings.map(function (m) { return '! ' + m; }))
      .concat(a ? a.missing.map(function (m) { return '✗ file failed to load: ' + m; }) : []);
    if (lines.length) {
      box.innerHTML = ''; box.appendChild(el('b', '', 'Template validation: ' + lines.length + ' issue(s)'));
      lines.forEach(function (l) { box.appendChild(el('div', '', l)); }); box.hidden = false;
    } else if (a) {
      ok.textContent = '✓ listing.json valid · ' + ZONES.length + ' zone · ' + Object.keys(UNITS).length + ' unit · ' + a.images + ' images' + (a.clips ? ' · ' + a.clips + ' clips' : '');
      ok.hidden = false;
    }
  }

  // Visitors never need this: ?check=1 fetches every image and clip to prove they exist, and shows the green "valid" pill.
  // The tests and the editor's validation ask for it; a normal page view skips it (it would download every photo up front).
  var CHECK = new URLSearchParams(location.search).get('check') === '1';

  fetch(DATA_URL).then(function (r) { if (!r.ok) throw new Error(DATA_URL + ' → HTTP ' + r.status); return r.json(); }).then(function (d) {
    D = d; var v = validate(d);
    if (v.errors.length) { report(v); return; }
    start().then(function () {
      if (!CHECK) { window.__templateReady = { errors: v.errors, warnings: v.warnings, missing: [], images: 0, clips: 0, checked: false }; return; }
      return checkAssets(d).then(function (a) { report(v, a); window.__templateReady = { errors: v.errors, warnings: v.warnings, missing: a.missing, images: a.images, clips: a.clips }; });
    });
  }).catch(function (err) {
    report({ errors: ['Could not load listing data: ' + err.message + '. Serve over http (python3 -m http.server), not file://'], warnings: [] });
  });

  window.__template = { begin: function () { if (state.view === 'building' && !state.busy && ZONES.length === 1) enterUnit(ZONES[0]); }, validate: validate, state: state, is3d: function () { return !!g3(state.unit); }, order: function () { return tourOrder(state.unit).map(function (r) { return r.id; }); }, playing: function () { return play.on; }, startTour: function () { if (state.view === 'unit' && !state.busy && !play.on) startPlay(); } };
})();
