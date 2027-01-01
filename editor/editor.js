/* Agent-facing tour editor.
   Loads the listing.json + report.json that ingest/ produced, turns every "please check" item into a task the agent can
   fix by dragging or clicking, previews the real template, and exports a listing.json that validates.
   No build step, no backend yet: edits autosave in this browser; "Download listing.json" is the hand-off. */
(function () {
  var params = new URLSearchParams(location.search);
  var LISTING_URL = params.get('data') || '../ingest/out/listing.auto.json';
  var REPORT_URL = params.get('report') || '../ingest/out/report.json';
  var STORE_KEY = 'tour-editor:' + LISTING_URL;
  var TOUR = params.get('tour');      // set = a saved tour from the app; unset = the local ingest output
  var UNUSED = '__unused__';

  var S = null; // state
  var $ = function (s, r) { return (r || document).querySelector(s); };

  function h(tag, attrs) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'class') n.className = v;
      else if (k === 'style') n.style.cssText = v;
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'text') n.textContent = v;
      else n.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c === null || c === undefined || c === false) continue;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) n.appendChild(x); });
      else n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return n;
  }
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var r1 = function (v) { return Math.round(v * 10) / 10; };

  /* ---------------- state helpers ---------------- */
  var uid = function () { return Object.keys(S.listing.units)[0]; };
  var U = function () { return S.listing.units[uid()]; };
  var Z = function () { return S.listing.building ? S.listing.building.zones[0] : null; };
  var photoNames = {}, refOf = {};   // photos on this device are shown through temporary blob: addresses
  var base = function (p) { return photoNames[p] || String(p).split('/').pop(); };

  function getPath(o, p) { return p.split('.').reduce(function (a, k) { return a == null ? a : a[k === '$' ? uid() : k]; }, o); }
  function setPath(o, p, v) {
    var ks = p.split('.').map(function (k) { return k === '$' ? uid() : k; });
    var last = ks.pop();
    var t = ks.reduce(function (a, k) { return (a[k] = a[k] || {}); }, o);
    t[last] = v;
  }

  var saveTimer = null;
  function keepLocal() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ listing: S.listing, unassigned: S.unassigned, resolved: Array.from(S.resolved), items: S.items })); } catch (e) { /* private mode: edits just won't survive a reload */ }
  }
  // the chat leaves the page for some actions: what is still waiting on the timer is written first
  window.GLLeaving = function () {
    if (!S) return Promise.resolve();
    if (TOUR) return saveDraft();
    clearTimeout(saveTimer); keepLocal();
    return Promise.resolve();
  };
  function save() {
    clearTimeout(saveTimer);
    if (TOUR) rec.dirty = true;
    saveTimer = setTimeout(function () {
      if (TOUR) { saveDraft().catch(function (e) { toast('Not saved: ' + e.message); }); return; }
      keepLocal();
    }, 250);
    refreshChrome();
  }
  var draft = function () { return { listing: S.listing, unassigned: S.unassigned, resolved: Array.from(S.resolved), items: S.items }; };
  var rec = null;                   // a saved tour's record on this device (see web/lib/local.js)
  var toStored = function (v) { return GLLocal.map(v, function (s) { return refOf[s] || s; }); };
  var tourRow = function (id, cols) { return GL.rest('tours?id=eq.' + encodeURIComponent(id) + '&select=' + cols); };
  var saving = Promise.resolve();   // one write at a time, so an older copy never lands after a newer one
  function saveDraft() {
    clearTimeout(saveTimer);
    return (saving = saving.catch(function () {}).then(function () {
      rec.draft = toStored(draft()); if (!S.listing.property.auto) rec.title = S.listing.property.address;
      return GLLocal.put(rec);
    }));
  }
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); }, 2400);
  }

  /* ---------------- review items ---------------- */
  function roomsOf() { return U().rooms; }
  function isResolved(it) {
    if (S.resolved.has(it.id)) return true;
    if (it.type === 'room-empty') { var r = roomsOf().filter(function (x) { return x.id === it.room; })[0]; return !r || r.photos.length > 0; }
    if (it.type === 'size-missing') { var q = roomsOf().filter(function (x) { return x.id === it.room; })[0]; return !q || !!q.size; }
    if (it.type === 'plan-unreadable') return roomsOf().some(function (x) { return x.plan; });
    return false;
  }
  var openItems = function (step) { return S.items.filter(function (it) { return (!step || it.step === step) && !isResolved(it); }); };
  var resolve = function (id) { S.resolved.add(id); save(); };
  function resolveBy(type, key) { S.items.forEach(function (it) { if (it.type === type && (key === undefined || it.room === key || it.file === key)) S.resolved.add(it.id); }); }

  /* ---------------- load ---------------- */
  function dims(src) {
    S.dims = S.dims || {};
    if (S.dims[src]) return Promise.resolve(S.dims[src]);
    return new Promise(function (res) {
      var im = new Image();
      im.onload = function () { S.dims[src] = { w: im.naturalWidth, h: im.naturalHeight }; res(S.dims[src]); };
      im.onerror = function () { S.dims[src] = { w: 3, h: 2 }; res(S.dims[src]); };
      im.src = src;
    });
  }

  function init(listing, report) {
    var u = listing.units[Object.keys(listing.units)[0]];
    var prefix = u.plan.image.replace(/[^/]*$/, '');
    var names = Object.keys(report.assign || {});
    var used = {};
    u.rooms.forEach(function (r) { r.photos.forEach(function (p) { used[p.src] = 1; }); });
    used[listing.building.image] = 1; used[u.plan.image] = 1;
    var unassigned = names.map(function (n) { return { src: prefix + n }; }).filter(function (p) { return !used[p.src]; });
    S = { listing: listing, prefix: prefix, unassigned: unassigned, items: (report.items || []).slice(), resolved: new Set(), step: 'details', selRoom: null, validation: null };
    try {
      var saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (saved && saved.listing) {
        S.listing = saved.listing; S.unassigned = saved.unassigned || []; S.resolved = new Set(saved.resolved || []); S.items = saved.items || S.items;
        S.restored = true;
      }
    } catch (e) { /* ignore */ }
    if (S.listing.theme && S.listing.theme.accent) document.documentElement.style.setProperty('--accent', S.listing.theme.accent);
  }

  /* ---------------- chrome ---------------- */
  var STEPS = [['details', 'Details'], ['building', 'Building'], ['plan', 'Floor plan'], ['photos', 'Photos'], ['review', 'Review & export']];
  // A tour made in the app starts from the floor plan and photos, so nothing on the Details or Front steps is required.
  var steps = function () { return STEPS; };
  function refreshChrome() {
    var P = S.listing.property;
    $('#hdTitle').textContent = P.auto ? 'Tour' : P.address + (P.city ? ', ' + P.city : '');
    $('#hdSub').textContent = [P.status, P.type, P.mls && 'MLS #' + P.mls].filter(Boolean).join(' · ');
    var n = openItems().length, st = $('#hdStatus');
    st.textContent = n ? n + ' to check' : 'Nothing left to check';
    st.className = 'status ' + (n ? 'pending' : 'done');
    var nav = $('#steps'); nav.innerHTML = '';
    steps().forEach(function (s) {
      var c = s[0] === 'review' ? 0 : openItems(s[0]).length + (s[0] === 'details' ? missing().length : 0);
      nav.appendChild(h('button', { class: 'step', type: 'button', 'aria-current': S.step === s[0] ? 'step' : false, onclick: function () { go(s[0]); } },
        h('span', { text: TOUR && s[0] === 'review' ? 'Publish' : TOUR && s[0] === 'building' ? 'Front photo' : s[1] }), c ? h('small', { text: String(c) }) : (s[0] !== 'review' && (s[0] !== 'building' || S.listing.building) ? h('small', { class: 'ok', text: '✓', 'aria-label': 'all checked' }) : null)));
    });
  }
  // one clear way forward at the foot of every step
  function onward(m) {
    var all = steps(), i = all.map(function (s) { return s[0]; }).indexOf(S.step), next = all[i + 1];
    if (!TOUR || !next) return;
    var names = { building: 'Front photo', review: 'Publish' };
    m.appendChild(h('p', { class: 'onward' }, i ? h('button', { class: 'btn ghost', type: 'button', onclick: function () { go(all[i - 1][0]); } }, 'Back') : null,
      h('button', { class: 'btn solid', type: 'button', onclick: function () { S.items.forEach(function (it) { if (it.step === S.step) S.resolved.add(it.id); }); save(); go(next[0]); } }, (S.step === 'building' && !S.listing.building || S.step === 'photos' && S.unassigned.length ? 'Next: ' : 'Looks good. Next: ') + (names[next[0]] || next[1]))));
  }
  function go(step) { S.step = step; refreshChrome(); render(); $('#main').scrollTop = 0; }

  function refreshTodos(step) { // update the checklist in place (a full render would drop focus from the field being edited)
    var cur = $('.todo-list'), nu = todos(step);
    if (cur && nu) cur.replaceWith(nu);
    refreshChrome();
  }
  function todos(step) {
    var all = S.items.filter(function (it) { return it.step === step; });
    if (!all.length) return null;
    return h('div', { class: 'todo-list' }, all.map(function (it) {
      var done = isResolved(it);
      return h('div', { class: 'todo' + (done ? ' done' : '') },
        h('span', { text: (done ? '✓ ' : '! ') + it.text }),
        done ? null : h('button', { class: 'btn small ghost', type: 'button', onclick: function () { resolve(it.id); render(); } }, 'Looks right'));
    }));
  }

  /* ---------------- overlay image views ---------------- */
  // An image cropped to `crop` (percent of the image), with children positioned in percent of the FULL image.
  function cropView(src, crop, cls) {
    crop = crop || { x: 0, y: 0, w: 100, h: 100 };
    var img = h('img', { src: src, alt: '', draggable: 'false' });
    var inner = h('div', { class: 'inner' }, img);
    var view = h('div', { class: 'crop-view ' + (cls || '') }, inner);
    function fit() {
      var d = S.dims && S.dims[src]; if (!d || !view.clientWidth) return;
      var iw = view.clientWidth / (crop.w / 100), ih = iw * d.h / d.w;
      inner.style.width = iw + 'px'; inner.style.left = (-crop.x / 100 * iw) + 'px'; inner.style.top = (-crop.y / 100 * ih) + 'px';
      view.style.height = (ih * crop.h / 100) + 'px';
    }
    dims(src).then(fit);
    if (window.ResizeObserver) new ResizeObserver(fit).observe(view);
    return { view: view, inner: inner };
  }
  function pctPos(inner, e) {
    var b = inner.getBoundingClientRect();
    return { x: (e.clientX - b.left) / b.width * 100, y: (e.clientY - b.top) / b.height * 100 };
  }
  function drag(node, onMove, onEnd) {
    node.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button > 0) return;
      e.preventDefault(); e.stopPropagation();
      node.setPointerCapture(e.pointerId);
      var start = e;
      function mv(ev) { onMove(ev, start); }
      function up(ev) { node.removeEventListener('pointermove', mv); node.removeEventListener('pointerup', up); node.removeEventListener('pointercancel', up); if (onEnd) onEnd(ev); }
      node.addEventListener('pointermove', mv); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
    });
  }

  /* ---------------- step: details ---------------- */
  var F_AGENT = [['agent.name', 'Agent name'], ['agent.title', 'Title'], ['agent.brokerage', 'Brokerage'], ['agent.phone', 'Phone'], ['agent.url', 'Agent website']];
  var F_PROP = [['property.address', 'Street address'], ['property.city', 'City'], ['property.state', 'State'], ['property.zip', 'ZIP'], ['property.mls', 'MLS #'],
    ['property.status', 'Status', 'select', ['Active', 'Coming soon', 'Pending', 'Sold']], ['property.type', 'Property type'],
    ['property.price', 'List price ($)', 'number'], ['property.beds', 'Bedrooms', 'number'], ['property.baths', 'Baths', 'number'],
    ['property.sqft', 'Square feet', 'number'], ['property.built', 'Year built', 'number'], ['property.hoa', 'HOA per month ($)', 'number'], ['property.url', 'Full-listing link']];
  var REQUIRED = ['agent.name', 'property.address', 'property.city', 'property.state', 'property.price', 'property.beds', 'property.baths', 'property.sqft'];

  function field(spec, wide) {
    var path = spec[0], type = spec[2] || 'text', val = getPath(S.listing, path), P = S.listing.property;
    if (path === 'property.address' && P.auto) val = '';                       // a made-up address is never shown
    var inp;
    if (type === 'select') {
      inp = h('select', { id: 'f-' + path }, (TOUR ? [''] : []).concat(spec[3], val && spec[3].indexOf(val) < 0 ? [val] : []).map(function (o) { return h('option', { value: o, selected: o === val }, o); }));
    } else inp = h('input', { id: 'f-' + path, type: type === 'number' ? 'number' : 'text', value: val === undefined ? '' : val, step: 'any' });
    inp.addEventListener('input', function () {
      var v = inp.value;
      if (type === 'number') v = v === '' ? undefined : Number(v);
      if (TOUR && path === 'property.address') {         // the database wants an address for every tour
        if (v.trim()) delete P.auto; else { v = 'Tour ' + crypto.randomUUID().slice(0, 8); P.auto = true; }
      }
      if (v === '') v = undefined;
      setPath(S.listing, path, v); save();
    });
    return h('label', { class: 'f' + (wide ? ' wide' : '') }, spec[1] + (!TOUR && REQUIRED.indexOf(path) >= 0 ? ' *' : ''), inp);
  }

  function renderDetails(m) {
    var P = S.listing.property;
    var feats = h('textarea', { id: 'f-features' }); feats.value = (P.features || []).join('\n');
    feats.addEventListener('input', function () { P.features = feats.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); save(); });
    var blurb = h('textarea', { id: 'f-blurb' }); blurb.value = P.blurb || '';
    blurb.addEventListener('input', function () { P.blurb = blurb.value; save(); });
    var color = h('input', { id: 'f-accent', type: 'color', value: (S.listing.theme && S.listing.theme.accent) || '#c9922e' });
    color.addEventListener('input', function () { S.listing.theme = S.listing.theme || {}; S.listing.theme.accent = color.value; document.documentElement.style.setProperty('--accent', color.value); save(); });
    m.appendChild(h('h2', { text: 'Listing details' }));
    m.appendChild(h('p', { class: 'lede', text: TOUR ? 'Shown on your tour. Leave blank what you do not want to show.' : 'These come from you, not from the photos. Fields marked * are required. The unit name and the label on the building appear on the tour.' }));
    m.appendChild(h('fieldset', {}, h('legend', { text: 'Property' }), h('div', { class: 'form' }, F_PROP.map(function (s) { return field(s); }),
      h('label', { class: 'f wide' }, 'Description', blurb), h('label', { class: 'f wide' }, 'Highlights (one per line)', feats))));
    m.appendChild(h('fieldset', {}, h('legend', { text: 'Unit on the tour' }), h('div', { class: 'form' },
      field(['units.$.name', 'Unit name (shown on the tour)']),
      Z() && h('label', { class: 'f' }, 'Label on the building', (function () {
        var i = h('input', { id: 'f-zone-label', value: Z().label || '' }); i.addEventListener('input', function () { Z().label = i.value; save(); }); return i; })()),
    )));
    m.appendChild(h('fieldset', {}, h('legend', { text: 'Agent' }), h('div', { class: 'form' }, F_AGENT.map(function (s) { return field(s); }),
      h('label', { class: 'f' }, 'Accent colour', color), field(['tour.walkthroughUrl', '3D walkthrough link (optional)']))));
  }

  /* ---------------- step: building ---------------- */
  function renderBuilding(m) {
    if (!S.listing.building) {
      m.appendChild(h('h2', { text: 'Front photo' }));
      m.appendChild(h('p', { class: 'lede', text: 'Visitors start at the front door. Without this, the tour opens on the floor plan.' }));
      m.appendChild(h('button', { class: 'btn solid', type: 'button', onclick: function () { pickPhoto('Choose the front photo', setBuilding); } }, 'Choose front photo'));
      return;
    }
    var B = S.listing.building, z = Z(), rect = z.rect;
    m.appendChild(h('h2', { text: TOUR ? 'Front photo' : 'Building' }));
    m.appendChild(h('p', { class: 'lede', text: TOUR ? 'Drag the purple box over the front door. Visitors tap it to step inside.' : 'Drag the purple box so it sits on this unit\'s entrance. Visitors will hover and tap this box to step inside. Drag the corners to resize.' }));
    var t = todos('building'); if (t) m.appendChild(t);
    var cv = cropView(B.image, B.crop, 'bld');
    var box = h('div', { class: 'zone-box', role: 'group', 'aria-label': 'Unit zone' },
      ['nw', 'ne', 'sw', 'se'].map(function (c) { return h('div', { class: 'hd ' + c, 'data-c': c }); }));
    function place() { box.style.left = rect.x + '%'; box.style.top = rect.y + '%'; box.style.width = rect.w + '%'; box.style.height = rect.h + '%'; }
    place();
    drag(box, function (e, s0) {
      if (!box._o) box._o = { p: pctPos(cv.inner, s0), r: { x: rect.x, y: rect.y } };
      var p = pctPos(cv.inner, e);
      rect.x = r1(clamp(box._o.r.x + p.x - box._o.p.x, 0, 100 - rect.w)); rect.y = r1(clamp(box._o.r.y + p.y - box._o.p.y, 0, 100 - rect.h)); place();
    }, function () { box._o = null; resolveBy('zone-guess'); save(); refreshTodos('building'); });
    [].forEach.call(box.querySelectorAll('.hd'), function (hd) {
      var c = hd.dataset.c;
      drag(hd, function (e) {
        var p = pctPos(cv.inner, e), x1 = rect.x + rect.w, y1 = rect.y + rect.h;
        if (c.indexOf('w') >= 0) { rect.x = r1(clamp(p.x, 0, x1 - 8)); rect.w = r1(x1 - rect.x); } else rect.w = r1(clamp(p.x - rect.x, 8, 100 - rect.x));
        if (c.indexOf('n') >= 0) { rect.y = r1(clamp(p.y, 0, y1 - 8)); rect.h = r1(y1 - rect.y); } else rect.h = r1(clamp(p.y - rect.y, 8, 100 - rect.y));
        place();
      }, function () { resolveBy('zone-guess'); save(); refreshTodos('building'); });
    });
    cv.inner.appendChild(box);
    var side = h('div', { class: 'side' },
      h('div', { class: 'card' }, h('h3', { text: TOUR ? 'Wrong photo?' : 'Building photo' }), h('p', { class: 'hint', text: 'Pick the photo that shows the front of the home most clearly, ideally with the street number.' }),
        h('button', { class: 'btn ghost small', type: 'button', onclick: function () { pickPhoto(TOUR ? 'Choose the front photo' : 'Choose the building photo', function (src) { setBuilding(src); }); } }, TOUR ? 'Change front photo' : 'Change building photo')),
      h('div', { class: 'card' }, h('h3', { text: 'Tips' }), h('p', { class: 'hint', text: 'Cover the door and the area around it. A box that is too small is hard to tap on a phone.' })));
    m.appendChild(h('div', { class: 'cols' }, h('div', { class: 'stage-card' }, cv.view), side));
  }

  function setBuilding(src) {
    var B = S.listing.building || (S.listing.building = { zones: [{ unit: uid(), label: U().name || 'Home', rect: { x: 32, y: 30, w: 36, h: 44 } }] }), old = B.image;
    if (src === old) return;
    removePhoto(src);
    if (old) S.unassigned.push({ src: old });
    B.image = src; B.alt = 'Front of ' + (S.listing.property.auto ? 'the home' : S.listing.property.address);
    var it = S.items.filter(function (x) { return x.id === 'zone-guess:'; })[0];
    if (!it) S.items.push({ id: 'zone-guess:', type: 'zone-guess', step: 'building', text: 'Check the box sits on the front door.' });
    S.resolved.delete('zone-guess:'); save(); render();
  }

  /* ---------------- step: floor plan ---------------- */
  function roomById(id) { return roomsOf().filter(function (r) { return r.id === id; })[0]; }
  function newRoomId() { var n = 1; while (roomById('room-' + n)) n++; return 'room-' + n; }

  function renderPlan(m) {
    var u = U(), plan = u.plan;
    m.appendChild(h('h2', { text: 'Floor plan' }));
    m.appendChild(h('p', { class: 'lede', text: TOUR ? 'Drag each purple dot onto its room. Rename or add rooms as needed.' : 'Each purple dot is where a visitor taps to enter that room. Drag a dot to move it. Names and sizes were read from the plan; fix any that are wrong.' }));
    var t = todos('plan'); if (t) m.appendChild(t);
    var cv = cropView(plan.image, plan.crop, 'plan');
    (plan.mask || []).forEach(function (k) { cv.inner.appendChild(h('div', { class: 'mask', style: 'left:' + k.x + '%;top:' + k.y + '%;width:' + k.w + '%;height:' + k.h + '%' })); });
    var dotEls = {};
    function putDot(r) {
      if (dotEls[r.id]) { dotEls[r.id].remove(); delete dotEls[r.id]; }
      if (!r.plan) return;
      var d = h('button', { class: 'dot' + (S.selRoom === r.id ? ' sel' : ''), type: 'button', 'aria-label': r.name + ' hotspot', style: 'left:' + r.plan.x + '%;top:' + r.plan.y + '%' }, h('span', { class: 'tip', text: r.name }));
      drag(d, function (e) {
        var p = pctPos(cv.inner, e); r.plan.x = r1(clamp(p.x, 0, 100)); r.plan.y = r1(clamp(p.y, 0, 100));
        d.style.left = r.plan.x + '%'; d.style.top = r.plan.y + '%';
      }, function () { S.selRoom = r.id; save(); render(); });
      d.addEventListener('click', function () { S.selRoom = r.id; });
      dotEls[r.id] = d; cv.inner.appendChild(d);
    }
    u.rooms.forEach(putDot);

    var list = h('div', { class: 'rooms' });
    u.rooms.forEach(function (r) {
      var name = h('input', { value: r.name, 'aria-label': 'Room name' }), size = h('input', { value: r.size || '', placeholder: "e.g. 12'4\" x 9'0\"", 'aria-label': 'Room size' });
      name.addEventListener('input', function () { r.name = name.value; if (dotEls[r.id]) $('.tip', dotEls[r.id]).textContent = r.name; save(); });
      size.addEventListener('input', function () { r.size = size.value; resolveBy('size-repaired', r.id); save(); refreshTodos('plan'); });
      list.appendChild(h('div', { class: 'room' + (S.selRoom === r.id ? ' sel' : ''), onclick: function () { S.selRoom = r.id; } }, name, size,
        h('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'Remove ' + r.name, onclick: function () { removeRoom(r.id); } }, '✕'),
        h('div', { class: 'meta' }, h('span', { text: r.photos.length + ' photo' + (r.photos.length === 1 ? '' : 's') }),
          h('button', { class: 'btn small ghost', type: 'button', onclick: function () {
            if (r.plan) r.plan = null; else r.plan = { x: 50, y: 50 };
            save(); render();
          } }, r.plan ? 'Remove from plan' : 'Show on plan'))));
    });
    var side = h('div', { class: 'side' }, h('div', { class: 'card' }, h('h3', { text: 'Rooms' }),
      h('p', { class: 'hint', text: 'Rooms without a spot on the plan (patio, grounds) are still listed for visitors.' }), list,
      h('p', {}, h('button', { class: 'btn small ghost', type: 'button', onclick: function () {
        var id = newRoomId(); u.rooms.push({ id: id, name: 'New room', size: '', plan: null, photos: [] }); S.selRoom = id; save(); render();
      } }, 'Add a room'))));
    m.appendChild(h('div', { class: 'cols' }, h('div', { class: 'stage-card' }, cv.view, plan.note ? h('p', { class: 'hint', text: plan.note }) : null), side));
  }

  function removeRoom(id) {
    var r = roomById(id); if (!r) return;
    r.photos.forEach(function (p) { S.unassigned.push(p); });
    U().rooms = roomsOf().filter(function (x) { return x.id !== id; });
    save(); render(); toast(r.name + ' removed. Its photos are in "Not used".');
  }

  /* ---------------- step: photos ---------------- */
  function findPhoto(src) {
    var rs = roomsOf();
    for (var i = 0; i < rs.length; i++) { var k = rs[i].photos.map(function (p) { return p.src; }).indexOf(src); if (k >= 0) return { list: rs[i].photos, i: k, room: rs[i] }; }
    var j = S.unassigned.map(function (p) { return p.src; }).indexOf(src);
    return j >= 0 ? { list: S.unassigned, i: j, room: null } : null;
  }
  function removePhoto(src) { var f = findPhoto(src); if (!f) return null; return f.list.splice(f.i, 1)[0]; }
  function movePhoto(src, toId) {
    var p = removePhoto(src); if (!p) return;
    var dest = toId === UNUSED ? S.unassigned : roomById(toId).photos;
    dest.push(p);
    resolveBy('photo-unsure', base(src)); save(); render();
  }
  function shift(src, dir) {
    var f = findPhoto(src); if (!f) return; var j = f.i + dir;
    if (j < 0 || j >= f.list.length) return;
    var t = f.list[f.i]; f.list[f.i] = f.list[j]; f.list[j] = t; save(); render();
  }

  // tap several photos, then tap their room
  var picked = new Set();
  function pickBar() {
    var bar = $('#pickbar'); if (bar) bar.remove();
    if (!TOUR || !picked.size || S.step !== 'photos') return;
    var to = function (id) { return function () {
      var srcs = Array.from(picked); picked.clear();
      srcs.forEach(function (src) {
        var p = removePhoto(src); if (!p) return;
        (id === UNUSED ? S.unassigned : roomById(id).photos).push(p); resolveBy('photo-unsure', base(src));
      });
      save(); render(); toast(srcs.length + ' photo' + (srcs.length === 1 ? '' : 's') + ' moved to ' + (id === UNUSED ? 'Not used' : roomById(id).name));
    }; };
    document.body.appendChild(h('div', { id: 'pickbar', role: 'group', 'aria-label': 'Move chosen photos' },
      h('b', {}, picked.size + ' chosen. Move to:'),
      h('div', {}, roomsOf().map(function (r) { return h('button', { class: 'btn small solid', type: 'button', onclick: to(r.id) }, r.name); }),
        h('button', { class: 'btn small ghost', type: 'button', onclick: to(UNUSED) }, 'Not used'))));
  }

  function photoCard(p) {
    var it = S.items.filter(function (x) { return x.type === 'photo-unsure' && x.file === base(p.src) && !isResolved(x); })[0];
    var f = findPhoto(p.src);
    var sel = h('select', { 'aria-label': 'Move photo to' }, h('option', { value: '' }, 'Move to…'),
      roomsOf().filter(function (r) { return !f || r !== f.room; }).map(function (r) { return h('option', { value: r.id }, r.name); }),
      f && f.room ? h('option', { value: UNUSED }, 'Not used') : null);
    sel.addEventListener('change', function () { if (sel.value) movePhoto(p.src, sel.value); });
    var cap = h('input', { value: p.caption || '', placeholder: 'Caption (optional)', 'aria-label': 'Caption' });
    cap.addEventListener('input', function () { if (cap.value) p.caption = cap.value; else delete p.caption; save(); });
    var im = h('div', TOUR ? { class: 'im', role: 'button', tabindex: '0', 'aria-label': 'Choose this photo', 'aria-pressed': String(picked.has(p.src)) } : { class: 'im' });
    im.appendChild(h('img', { src: p.src, alt: p.caption || base(p.src), draggable: 'false' }));
    if (it) im.appendChild(h('span', { class: 'flagtag', text: 'Check room' }));
    var card = h('div', { class: 'ph' + (it ? ' flag' : ''), draggable: 'true' },
      im,
      h('div', { class: 'ctl' }, cap, sel,
        h('div', { class: 'row' },
          h('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'Move earlier', onclick: function () { shift(p.src, -1); } }, '‹'),
          h('button', { class: 'btn small ghost', type: 'button', 'aria-label': 'Move later', onclick: function () { shift(p.src, 1); } }, '›'),
          S.listing.building ? h('button', { class: 'btn small ghost', type: 'button', title: 'Use as the front photo', onclick: function () { setBuilding(p.src); } }, TOUR ? 'Front' : 'Building') : null),
        it ? h('button', { class: 'btn small solid', type: 'button', onclick: function () { resolve(it.id); render(); } }, 'Room is right') : null));
    if (TOUR) {
      var toggle = function () { if (picked.has(p.src)) picked.delete(p.src); else picked.add(p.src); im.setAttribute('aria-pressed', String(picked.has(p.src))); pickBar(); };
      im.addEventListener('click', toggle);
      im.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
    }
    card.addEventListener('dragstart', function (e) { e.dataTransfer.setData('text/plain', p.src); e.dataTransfer.effectAllowed = 'move'; });
    return card;
  }

  function strip(photos, id) {
    var s = h('div', { class: 'strip', 'data-room': id }, photos.length ? photos.map(photoCard) : h('span', { class: 'empty', text: TOUR ? 'No photos yet.' : 'No photos. Drag one here or use "Move to…" on a photo.' }));
    s.addEventListener('dragover', function (e) { e.preventDefault(); s.classList.add('over'); });
    s.addEventListener('dragleave', function () { s.classList.remove('over'); });
    s.addEventListener('drop', function (e) { e.preventDefault(); s.classList.remove('over'); var src = e.dataTransfer.getData('text/plain'); if (src) movePhoto(src, id); });
    return s;
  }

  function renderPhotos(m) {
    m.appendChild(h('h2', { text: 'Photos' }));
    m.appendChild(h('p', { class: 'lede', text: TOUR ? 'Tap the photos of one room, then tap the room\'s name. The first photo in a room shows first.' : 'Photos were sorted into rooms automatically. Photos marked "Check room" were close calls. Drag a photo to another room, or use "Move to…" on a phone. The first photo in a room is the one visitors see first.' }));
    // new tours start with every photo unplaced, so show those first
    var unused = h('div', { class: 'sec' }, h('h3', {}, 'Not used', h('small', { text: 'photos here are left out of the tour' })), strip(S.unassigned, UNUSED));
    if (TOUR && S.unassigned.length) m.appendChild(unused);
    var t = todos('photos'); if (t) m.appendChild(t);
    roomsOf().forEach(function (r) {
      m.appendChild(h('div', { class: 'sec' }, h('h3', {}, r.name, h('small', { text: r.photos.length + ' photo' + (r.photos.length === 1 ? '' : 's') })), strip(r.photos, r.id)));
    });
    if (!unused.parentNode) m.appendChild(unused);
  }

  /* photo picker overlay */
  function pickPhoto(title, cb) {
    var all = [];
    roomsOf().forEach(function (r) { r.photos.forEach(function (p) { all.push(p.src); }); });
    S.unassigned.forEach(function (p) { all.push(p.src); });
    if (S.listing.building) all.push(S.listing.building.image);
    var g = $('#pkGrid'); g.innerHTML = ''; $('#pkTitle').textContent = title;
    all.filter(function (s, i, a) { return a.indexOf(s) === i; }).forEach(function (src) {
      g.appendChild(h('button', { type: 'button', onclick: function () { $('#picker').hidden = true; cb(src); } }, h('img', { src: src, alt: base(src) }), h('span', { text: base(src) })));
    });
    $('#picker').hidden = false;
  }

  /* ---------------- step: review ---------------- */
  function exportListing() {
    var d = JSON.parse(JSON.stringify(S.listing));
    Object.keys(d.units).forEach(function (k) { d.units[k].rooms = d.units[k].rooms.filter(function (r) { return r.photos.length > 0; }); });
    return d;
  }
  var missing = function () { return TOUR ? [] : REQUIRED.filter(function (p) { var v = getPath(S.listing, p); return v === undefined || v === '' || v === null; }); };
  function checks() {
    var out = [], P = S.listing.property;
    var miss = missing();
    if (!TOUR) out.push(miss.length ? { c: 'bad', t: 'Missing details: ' + miss.map(function (p) { return p.split('.').pop(); }).join(', ') } : { c: 'ok', t: 'All required details are filled in.' });
    if (TOUR) {
      var gaps = REQUIRED.filter(function (p) { return p !== 'property.address' && !getPath(S.listing, p); }).map(function (p) { return p === 'agent.name' ? 'your name' : p === 'property.sqft' ? 'square feet' : p.split('.').pop(); });
      if (P.auto) gaps.unshift('address');
      if (!S.listing.building) gaps.push('front photo');
      if (gaps.length) out.push({ c: 'warn', t: 'Not on your tour yet: ' + gaps.join(', ') + '.' });
    }
    if (TOUR && !roomsOf().some(function (r) { return r.photos.length; })) out.push({ c: 'bad', t: 'Put at least one photo in a room first.' });
    if (!TOUR && (!U().name || U().name === 'Unit')) out.push({ c: 'warn', t: 'The unit is still called "Unit". Give it a name on the Details step (for example "Condo #2").' });
    var empty = roomsOf().filter(function (r) { return !r.photos.length; });
    out.push(empty.length ? { c: 'warn', t: 'No photos in: ' + empty.map(function (r) { return r.name; }).join(', ') + '. These rooms will be left out of the tour.' } : { c: 'ok', t: 'Every room has at least one photo.' });
    var open = openItems();
    out.push(open.length ? { c: 'warn', t: open.length + ' item' + (open.length === 1 ? '' : 's') + ' still marked "to check". You can still ' + (TOUR ? 'publish.' : 'export.') } : { c: 'ok', t: 'Everything the software was unsure about has been checked.' });
    if (!roomsOf().some(function (r) { return r.plan; })) out.push({ c: 'bad', t: 'No room has a spot on the floor plan, so visitors would have nothing to tap.' });
    return out;
  }

  // Each caller gets its own copy and frees it itself: a check and a preview can run at the same time.
  var dataBlob = function () { return URL.createObjectURL(new Blob([JSON.stringify(exportListing())], { type: 'application/json' })); };
  var tourUrl = function (blob, check) { return '../template/index.html?data=' + encodeURIComponent(blob) + (check ? '&check=1' : ''); };
  // The real template validates the file; ask it, in a hidden frame, rather than keeping a second copy of the rules.
  function validateInTemplate() {
    return new Promise(function (resolve) {
      var blob = dataBlob();
      var f = h('iframe', { style: 'position:fixed;left:-9999px;top:0;width:900px;height:600px;border:0', 'aria-hidden': 'true', src: tourUrl(blob, true) });
      document.body.appendChild(f);
      var t0 = Date.now();
      (function poll() {
        var w = f.contentWindow, doc = f.contentDocument, res = null;
        try {
          if (w && w.__templateReady) res = { ok: true, errors: w.__templateReady.errors, warnings: w.__templateReady.warnings, missing: w.__templateReady.missing };
          else if (doc && doc.getElementById('issues') && !doc.getElementById('issues').hidden) res = { ok: false, errors: [].map.call(doc.querySelectorAll('#issues div'), function (d) { return d.textContent; }), warnings: [], missing: [] };
        } catch (e) { /* not loaded yet */ }
        if (res) { f.remove(); URL.revokeObjectURL(blob); resolve(res); } else if (Date.now() - t0 > 20000) { f.remove(); URL.revokeObjectURL(blob); resolve({ ok: false, errors: ['The preview did not finish loading.'], warnings: [], missing: [] }); } else setTimeout(poll, 150);
      })();
    });
  }

  function renderReview(m) {
    m.appendChild(h('h2', { text: TOUR ? 'Check and publish' : 'Review & export' }));
    m.appendChild(h('p', { class: 'lede', text: 'A last look before the tour goes out. Preview shows exactly what visitors will see.' }));
    var list = h('div', { class: 'checks', id: 'checks' });
    checks().forEach(function (c) { list.appendChild(h('div', { class: 'chk ' + c.c }, h('span', { class: 'ic', text: c.c === 'ok' ? '✓' : c.c === 'warn' ? '!' : '✗' }), h('span', { text: c.t }))); });
    var vbox = h('div', { class: 'chk warn', id: 'vcheck' }, h('span', { class: 'ic', text: '…' }), h('span', { text: 'Checking the tour file…' }));
    list.appendChild(vbox); m.appendChild(list);
    m.appendChild(h('p', {}, h('button', { class: 'btn ghost', type: 'button', onclick: openPreview }, 'Preview tour'), ' ',
      h('button', { class: 'btn solid', type: 'button', onclick: TOUR ? publish : doExport }, TOUR ? 'Publish tour' : 'Download listing.json')));
    m.appendChild(h('div', { id: 'published' }));
    m.appendChild(h('p', { class: 'hint', text: TOUR ? 'Your edits are saved on this device only. Visitors see changes after you publish.' : 'Your edits are saved in this browser as you go.' }));
    if (TOUR) m.appendChild(h('p', {}, h('button', { class: 'btn small ghost', type: 'button', onclick: saveBackup }, 'Save a backup'),
      h('span', { class: 'hint', text: ' A file you can keep, or restore on another device from My tours.' })));
    if (!TOUR) m.appendChild(h('p', {}, h('button', { class: 'btn small ghost', type: 'button', onclick: function () {
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
      location.reload();
    } }, 'Discard my edits and start over')));
    validateInTemplate().then(function (r) {
      var box = $('#vcheck'); if (!box) return;
      var bad = r.errors.length || r.missing.length;
      // with no photos placed yet, the plain message above already says it
      if (TOUR && bad && !roomsOf().some(function (x) { return x.photos.length; })) return box.remove();
      box.className = 'chk ' + (bad ? 'bad' : 'ok');
      box.innerHTML = '';
      box.appendChild(h('span', { class: 'ic', text: bad ? '✗' : '✓' }));
      box.appendChild(h('span', { text: bad ? 'The tour file has problems: ' + r.errors.concat(r.missing.map(function (x) { return 'missing file ' + x; })).join('; ') : TOUR ? 'Your tour works and every photo loads.' : 'The tour file passes the template\'s checks and every photo loads.' }));
      S.validation = r;
    });
  }

  function doExport() {
    var blob = new Blob([JSON.stringify(exportListing(), null, 2)], { type: 'application/json' });
    var a = h('a', { href: URL.createObjectURL(blob), download: 'listing.json' });
    document.body.appendChild(a); a.click(); a.remove();
    toast('listing.json downloaded');
  }

  function saveBackup() {
    saveDraft().then(function () { return GLLocal.backup(rec); }).then(function (blob) {
      var a = h('a', { href: URL.createObjectURL(blob), download: (rec.title || 'tour').replace(/[^a-z0-9]+/gi, '-') + '.genielist.json' });
      document.body.appendChild(a); a.click(); a.remove();
      toast('Backup downloaded');
    }).catch(function (e) { toast(e.message); });
  }

  /* ---------------- publish (saved tours) ---------------- */
  // Uploads the photos this tour uses (and only those), remembering each so a retry carries on where it stopped.
  function uploadUsed(listing, progress) {
    var need = GLLocal.refs(listing), done = 0;
    return need.reduce(function (p, ref) {
      return p.then(function () {
        if (rec.uploaded[ref]) return;
        progress('Uploading photos… ' + (done + 1) + ' of ' + need.length);
        var path = rec.owner + '/' + rec.id + '/' + ref.slice(6) + '.jpg';
        return GLLocal.photo(ref).then(function (ph) {
          if (!ph) throw new Error('A photo is missing from this device. Restore a backup or add the tour again.');
          return GL.upload(path, ph.blob).catch(function (e) {
            if (!/exist|duplicate/i.test(e.message)) throw e;   // it arrived on an earlier try
            return GL.publicUrl(path);
          });
        }).then(function (url) { rec.uploaded[ref] = url; return GLLocal.put(rec); });
      }).then(function () { done++; });
    }, Promise.resolve()).then(function () { return GLLocal.map(listing, function (s) { return rec.uploaded[s] || s; }); });
  }
  // Ask before uploading anything; the database still has the last word in consume_publish.
  function mayPublish() {
    if (rec.published) return Promise.resolve(true);
    return GL.rpc('entitlement_status').then(function (s) { return !!(s.free_use_available || s.credits > 0 || s.subscription); });
  }
  function sendTour(listing) {
    var body = { title: rec.title, listing: listing };
    if (rec.remoteId) return GL.rest('tours?id=eq.' + encodeURIComponent(rec.remoteId), { method: 'PATCH', body: body });
    body.owner_id = rec.owner;
    return GL.rest('tours?select=id', { method: 'POST', headers: { prefer: 'return=representation' }, body: body })
      .then(function (rows) { rec.remoteId = rows[0].id; return GLLocal.put(rec); });
  }
  var REFUSED = { payment_required: 'You have used your free tour this month.', limit_reached: 'You have used the tours in your plan for now.', free_use_listing_taken: 'This address already has a free tour on another account.' };
  var publishing = false;
  function publish() {
    if (publishing) return;
    publishing = true;
    if (S.step !== 'review') go('review');
    $('#published').textContent = 'Publishing…';
    var say = function (text, bad) { var o = $('#published'); if (o) { o.textContent = ''; o.appendChild(h('div', { class: 'chk ' + (bad ? 'bad' : 'ok') }, h('span', { text: text }))); } };
    var refuse = function (reason) {
      say(REFUSED[reason] || 'This tour cannot be published yet.', true);
      if ((reason === 'payment_required' || reason === 'limit_reached') && window.GLBilling) { var box = h('div'); $('#published').appendChild(box); GLBilling(box); }
    };
    validateInTemplate().then(function (r) {
      if (r.errors.length || r.missing.length) return say('Fix the problems listed above first.', true);
      var listing = toStored(exportListing());
      return saveDraft().then(mayPublish).then(function (ok) {
        if (!ok) return refuse('payment_required');
        return uploadUsed(listing, say)
          .then(sendTour)
          .then(function () { return GL.rpc('consume_publish', { p_tour_id: rec.remoteId }); })
          .then(function (res) {
            if (!res.allowed) return refuse(res.reason);
            return tourRow(rec.remoteId, 'updated_at').then(function (rows) {
              rec.published = true; rec.dirty = false; rec.syncedAt = rows[0] && rows[0].updated_at;
              return GLLocal.put(rec);
            }).then(function () {
              var url = location.origin + '/t/' + res.slug;
              say('Your tour is live.');
              $('#published').appendChild(h('p', {}, h('a', { href: url, target: '_blank' }, url)));
              $('#published').appendChild(h('p', {}, h('button', { class: 'btn solid', type: 'button', onclick: function () {
                navigator.clipboard.writeText(url).then(function () { toast('Link copied. Paste it in a text, email or post.'); }, function () { toast('Copy the link above.'); });
              } }, 'Copy link'), ' ', h('a', { class: 'btn ghost', href: '/' }, 'Back to home')));
            });
          });
      });
    }).catch(function (e) { say(e.message, true); }).finally(function () { publishing = false; });
  }

  /* ---------------- preview overlay ---------------- */
  var previewBlob = null;
  function openPreview() {
    previewBlob = dataBlob();
    $('#pvFrame').src = tourUrl(previewBlob); $('#preview').hidden = false; $('#pvClose').focus();
  }
  function closePreview() { $('#preview').hidden = true; $('#pvFrame').src = 'about:blank'; URL.revokeObjectURL(previewBlob); }

  /* ---------------- render ---------------- */
  function render() {
    var m = $('#main'); m.innerHTML = '';
    if (S.restored && !S.restoredShown) { S.restoredShown = true; toast('Restored your earlier edits'); }
    ({ details: renderDetails, building: renderBuilding, plan: renderPlan, photos: renderPhotos, review: renderReview })[S.step](m);
    onward(m); pickBar();
    refreshChrome();
  }

  function wire() {
    $('#btnPreview').addEventListener('click', openPreview);
    $('#btnExport').addEventListener('click', TOUR ? publish : doExport);
    if (TOUR) {
      $('#btnExport').textContent = 'Publish';
      $('.bar-actions').prepend(h('a', { class: 'btn ghost', href: '/', onclick: function (e) {
        e.preventDefault(); saveDraft().then(function () { location.href = '/'; }, function (err) { toast('Not saved: ' + err.message); });
      } }, 'Home'));
    }
    $('#pvClose').addEventListener('click', closePreview);
    $('#pkClose').addEventListener('click', function () { $('#picker').hidden = true; });
    [].forEach.call(document.querySelectorAll('.seg button'), function (b) {
      b.addEventListener('click', function () {
        [].forEach.call(document.querySelectorAll('.seg button'), function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        $('.ov-stage').classList.toggle('phone', b.dataset.size === 'phone');
      });
    });
    addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (!$('#preview').hidden) closePreview(); else if (!$('#picker').hidden) $('#picker').hidden = true; } });
  }

  var getJson = function (u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u + ' → ' + r.status); return r.json(); }); };
  function loadLocal() {
    return Promise.all([getJson(LISTING_URL), getJson(REPORT_URL).catch(function () { return { items: [], assign: {} }; })])
      .then(function (v) { init(v[0], v[1]); });
  }
  var notice = '';
  // The copy on this device wins, unless it has no changes of its own and the tour was published from somewhere else.
  function findRecord() {
    var me = GL.user();
    if (!me) return Promise.reject(new Error('Please sign in first'));
    var cols = 'id,title,status,listing,draft,updated_at';
    var fromRow = function (row, id) {
      return { id: id || row.id, owner: me.id, title: row.title, draft: row.draft && row.status === 'draft' ? row.draft : { listing: row.listing },
        remoteId: row.id, published: row.status !== 'draft', dirty: false, syncedAt: row.updated_at, uploaded: {} };
    };
    return GLLocal.all(me.id).then(function (mine) {
      var found = mine.filter(function (r) { return r.id === TOUR || r.remoteId === TOUR; })[0];
      if (!found) return tourRow(TOUR, cols).then(function (rows) {
        if (!rows.length) throw new Error('That tour is not on this device or in your account');
        return GLLocal.put(fromRow(rows[0]));
      });
      if (!found.remoteId || !found.published) return found;
      return tourRow(found.remoteId, cols).then(function (rows) {
        var row = rows[0];
        if (!row || row.updated_at === found.syncedAt) return found;
        if (found.dirty) { notice = 'This tour was published from another device. Publishing here will replace that version.'; return found; }
        return GLLocal.put(fromRow(row, found.id));
      }, function () { return found; });   // server unreachable: keep working
    });
  }
  function loadTour() {
    return findRecord().then(function (r) {
      rec = r;
      var urls = {};
      return Promise.all(GLLocal.refs(r.draft).map(function (ref) {
        return GLLocal.photo(ref).then(function (ph) {
          if (!ph) return;
          var u = URL.createObjectURL(ph.blob);
          urls[ref] = u; refOf[u] = ref; photoNames[u] = ph.name;
        });
      })).then(function () {
        var d = GLLocal.map(r.draft, function (s) { return urls[s] || s; });
        S = { listing: d.listing, unassigned: d.unassigned || [], items: d.items || [], resolved: new Set(d.resolved || []), step: 'building', selRoom: null, validation: null };
        // straight to the first thing that still needs a look
        if (!openItems().length) S.step = 'review';
      });
    });
  }

  (TOUR ? loadTour() : loadLocal())
    .then(function () {
      wire();
      $('#boot').remove(); $('#app').hidden = false;
      render();
      if (notice) toast(notice);
      window.__editor = { state: function () { return S; }, exportListing: exportListing, validate: validateInTemplate };
    })
    .catch(function (err) {
      $('#boot').textContent = 'Could not load the listing: ' + err.message + '. ';
      if (TOUR) $('#boot').appendChild(h('a', { href: '/' }, 'Back to my tours'));
    });
})();
