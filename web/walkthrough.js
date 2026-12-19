/* GenieList High-End Product Walkthrough
   Replicates: Pick a look, Editorial CROWN site, 02 The plan (furnished 3D),
   Living Room editorial spread, 3D Tour with gold hotspots + MLS panel. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---------- Curated photographic assets (with graceful canvas/SVG fallback) ---------- */
  var PHOTOS = {
    exterior: 'https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1600&q=85',
    livingMain: 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=85',
    livingSide: 'https://images.unsplash.com/photo-1600566753190-17f0baa2a6c3?auto=format&fit=crop&w=1200&q=85',
    dining: 'https://images.unsplash.com/photo-1617806118233-18e1de247200?auto=format&fit=crop&w=1600&q=85',
    diningSide: 'https://images.unsplash.com/photo-1615873968403-89e068629265?auto=format&fit=crop&w=1200&q=85',
    kitchen: 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&w=1600&q=85',
    kitchenSide: 'https://images.unsplash.com/photo-1556909212-d5b604d0c90d?auto=format&fit=crop&w=1200&q=85',
    bedroom: 'https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=1600&q=85',
    bedroomSide: 'https://images.unsplash.com/photo-1615529182904-14819c35db37?auto=format&fit=crop&w=1200&q=85',
    bath: 'https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=1600&q=85',
    bathSide: 'https://images.unsplash.com/photo-1620626011761-996317b8d101?auto=format&fit=crop&w=1200&q=85'
  };

  function fallbackSvg(label, hue) {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0%" stop-color="hsl(' + hue + ',22%,24%)"/>' +
      '<stop offset="100%" stop-color="hsl(' + hue + ',28%,10%)"/></linearGradient></defs>' +
      '<rect width="1200" height="800" fill="url(#g)"/>' +
      '<text x="60" y="720" fill="rgba(255,255,255,0.45)" font-family="Georgia,serif" font-size="44">' + label + '</text></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  function setImg(el, url, label, hue) {
    if (!el) return;
    el.onerror = function () { el.onerror = null; el.src = fallbackSvg(label || 'GenieList', hue || 220); };
    el.src = url;
  }

  /* ---------- Walkthrough navigation ---------- */
  var ORDER = ['looks', 'hero', 'plan', 'room', 'tour'];
  var cur = 0;
  var autoTimer = null;

  function go(id) {
    var idx = ORDER.indexOf(id);
    if (idx < 0) idx = 0;
    cur = idx;
    $$('.wt-section').forEach(function (s) { s.classList.toggle('active', s.id === 'sec-' + id); });
    $$('.wt-steps button').forEach(function (b) { b.classList.toggle('on', b.dataset.go === id); });
    if (id === 'plan' || id === 'tour') {
      requestAnimationFrame(function () { resizeCanvases(); });
    }
  }

  $$('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () { go(b.dataset.go); });
  });

  $('#wtPrev').onclick = function () { go(ORDER[(cur - 1 + ORDER.length) % ORDER.length]); };
  $('#wtNext').onclick = function () { go(ORDER[(cur + 1) % ORDER.length]); };

  $('#wtPlay').onclick = function () {
    if (autoTimer) { clearInterval(autoTimer); autoTimer = null; this.textContent = 'Auto Tour'; return; }
    this.textContent = 'Pause Tour';
    autoTimer = setInterval(function () { go(ORDER[(cur + 1) % ORDER.length]); }, 6500);
  };

  var isMobile = false;
  $('#wtDevice').onclick = function () {
    isMobile = !isMobile;
    document.body.dataset.viewport = isMobile ? 'mobile' : 'desktop';
    this.textContent = isMobile ? 'Mobile' : 'Desktop';
    resizeCanvases();
  };

  /* ---------- 1. Pick a look ---------- */
  $$('[data-look-pick]').forEach(function (card) {
    function choose() {
      var look = card.dataset.lookPick;
      document.body.dataset.look = look;
      $$('[data-look-pick]').forEach(function (c) { c.classList.toggle('sel', c === card); });
      go('hero');
    }
    card.addEventListener('click', choose);
    card.addEventListener('keydown', function (e) { if (e.key === 'Enter') choose(); });
  });
  $('#startWithEditorial').onclick = function () {
    document.body.dataset.look = 'editorial';
    go('hero');
  };

  /* ---------- 2. Hero images ---------- */
  setImg($('#crownHeroImg'), PHOTOS.exterior, '11490 SW Crown Dr #2', 145);

  /* ---------- 4. Room spreads ---------- */
  var ROOMS = {
    living:  { title: 'Living Room',      dim: '18\' 9" X 12\' 4"', main: PHOTOS.livingMain,  side: PHOTOS.livingSide, hue: 30 },
    dining:  { title: 'Dining Area',      dim: '7\' 10" X 8\' 0"',  main: PHOTOS.dining,      side: PHOTOS.diningSide, hue: 35 },
    kitchen: { title: 'Kitchen',          dim: '10\' 7" X 7\' 9"',  main: PHOTOS.kitchen,     side: PHOTOS.kitchenSide, hue: 25 },
    bedroom: { title: 'Primary Bedroom',  dim: '11\' 8" X 10\' 6"', main: PHOTOS.bedroom,     side: PHOTOS.bedroomSide, hue: 215 },
    bath:    { title: 'Bathroom',         dim: '7\' 4" X 5\' 2"',   main: PHOTOS.bath,        side: PHOTOS.bathSide, hue: 200 }
  };
  function showRoom(key) {
    var r = ROOMS[key] || ROOMS.living;
    $('#roomTitle').textContent = r.title;
    $('#roomDim').textContent = r.dim;
    setImg($('#roomMainImg'), r.main, r.title, r.hue);
    setImg($('#roomSideImg'), r.side, r.title + ' detail', r.hue + 10);
    $$('.rm-btn').forEach(function (b) { b.classList.toggle('on', b.dataset.room === key); });
  }
  $$('.rm-btn').forEach(function (b) { b.onclick = function () { showRoom(b.dataset.room); }; });
  showRoom('living');

  /* ---------- Arrange a Showing modal ---------- */
  var modal = $('#showingModal');
  $$('[data-open-showing]').forEach(function (b) { b.onclick = function () { modal.hidden = false; }; });
  $('#closeShowing').onclick = function () { modal.hidden = true; };
  $('#doneShowing').onclick = function () { modal.hidden = true; };
  modal.addEventListener('click', function (e) { if (e.target === modal) modal.hidden = true; });
  $('#showingForm').onsubmit = function (e) {
    e.preventDefault();
    e.target.hidden = true;
    $('#showingDone').hidden = false;
  };

  /* ========================================================================
     SHARED 3D CUTAWAY ENGINE (Pure Canvas 2D orthographic/isometric 3D)
     World units: feet. X right, Z back, Y up.
     ======================================================================== */
  var UNIT = { w: 34, d: 26 }; // 771 sq ft condo proportions

  // Room definitions (used by both The Plan & the Hotspot Tour)
  var ROOM_ZONES = [
    { id: 'living',  name: 'Living Room',     dim: '18\'9" x 12\'4"', x: 9.2,  z: 17.2, y: 2.2, focus: [8.5, 0, 16.5] },
    { id: 'dining',  name: 'Dining Area',     dim: '7\'10" x 8\'0"',  x: 12.4, z: 9.2,  y: 2.2, focus: [12, 0, 9.5] },
    { id: 'kitchen', name: 'Kitchen',         dim: '10\'7" x 7\'9"',  x: 17.4, z: 5.4,  y: 2.2, focus: [17, 0, 6] },
    { id: 'bedroom', name: 'Primary Bedroom', dim: '11\'8" x 10\'6"', x: 27.5, z: 8.5,  y: 2.2, focus: [27, 0, 9.5] },
    { id: 'bath',    name: 'Bathroom',        dim: '7\'4" x 5\'2"',   x: 27.0, z: 20.2, y: 2.2, focus: [26.5, 0, 19.5] }
  ];

  // Wall segments: [x1, z1, x2, z2]
  var WALLS = [
    // Outer perimeter (cutaway at 2.4 ft)
    [0, 0, 34, 0],
    [34, 0, 34, 26],
    [34, 26, 0, 26],
    [0, 26, 0, 0],
    // Interior partitions
    [14.8, 0, 14.8, 7.2],       // Kitchen / Bedroom divider
    [21.8, 7.2, 21.8, 16.2],    // Bedroom left wall
    [21.8, 16.2, 34, 16.2],     // Bedroom / Bath divider
    [22.4, 16.2, 22.4, 22.8],   // Bath left wall
    [22.4, 22.8, 34, 22.8],     // Closet / Hall divider
    [0, 13.8, 8.6, 13.8],       // Entry foyer wall
    [8.6, 13.8, 8.6, 19.4],     // Foyer closet return
    [14.8, 7.2, 20.4, 7.2]      // Kitchen bottom wall
  ];

  // Furnishings: extruded 3D boxes + soft rugs
  var FURNITURE = [
    // Living room rug + sofa + coffee table + media console + plant
    { type: 'rug',  x: 6.2,  z: 18.4, w: 9.6,  d: 6.8,  color: '#ddd5c7' },
    { type: 'box',  x: 4.6,  z: 21.8, w: 6.2,  d: 2.2,  h: 1.5,  color: '#ece8df', top: '#f7f4ee' }, // sofa
    { type: 'box',  x: 4.6,  z: 21.8, w: 6.2,  d: 0.45, h: 2.5,  color: '#dfdbd1', top: '#f2eee6' }, // sofa back
    { type: 'box',  x: 6.2,  z: 18.4, w: 2.6,  d: 1.5,  h: 1.05, color: '#a67449', top: '#c69263' }, // coffee table
    { type: 'box',  x: 1.2,  z: 18.8, w: 0.85, d: 4.4,  h: 1.35, color: '#b7895e', top: '#d4a778' }, // media console
    { type: 'plant',x: 1.6,  z: 24.4, r: 0.9, h: 2.8 },
    // Dining table + chairs
    { type: 'box',  x: 11.4, z: 9.8,  w: 4.6,  d: 2.3,  h: 1.45, color: '#8d5c38', top: '#b37b4f' }, // dining table
    { type: 'box',  x: 11.4, z: 9.8,  w: 2.2,  d: 0.75, h: 1.52, color: '#4d8b58', top: '#67a672' }, // green runner/centerpiece
    // Kitchen: L-counters + dark island + fridge
    { type: 'box',  x: 17.6, z: 2.2,  w: 9.2,  d: 2.0,  h: 2.4,  color: '#8b6849', top: '#232730' }, // back cabinets + dark counter
    { type: 'box',  x: 13.4, z: 4.7,  w: 2.1,  d: 4.2,  h: 2.4,  color: '#8b6849', top: '#232730' }, // left cabinets
    { type: 'box',  x: 16.3, z: 5.1,  w: 3.4,  d: 1.65, h: 2.55, color: '#efede8', top: '#22262e' }, // island
    { type: 'box',  x: 19.6, z: 1.8,  w: 1.5,  d: 2.2,  h: 4.2,  color: '#d9dde4', top: '#eef0f4' }, // fridge
    // Bedroom: rug, bed, pillows, duvet, nightstands + lamps, dresser, plant
    { type: 'rug',  x: 27.4, z: 8.6,  w: 8.8,  d: 7.6,  color: '#cfc9be' },
    { type: 'box',  x: 27.4, z: 8.9,  w: 5.4,  d: 6.2,  h: 1.15, color: '#c8b59c', top: '#ede7dc' }, // bed frame
    { type: 'box',  x: 27.4, z: 7.4,  w: 4.9,  d: 2.2,  h: 1.38, color: '#f5f3ee', top: '#ffffff' }, // duvet
    { type: 'box',  x: 26.2, z: 5.9,  w: 1.7,  d: 1.1,  h: 1.62, color: '#faf9f6', top: '#ffffff' }, // pillow L
    { type: 'box',  x: 28.6, z: 5.9,  w: 1.7,  d: 1.1,  h: 1.62, color: '#faf9f6', top: '#ffffff' }, // pillow R
    { type: 'box',  x: 24.0, z: 5.7,  w: 1.3,  d: 1.3,  h: 1.6,  color: '#8f623f', top: '#b17f55' }, // nightstand L
    { type: 'box',  x: 30.8, z: 5.7,  w: 1.3,  d: 1.3,  h: 1.6,  color: '#8f623f', top: '#b17f55' }, // nightstand R
    { type: 'lamp', x: 24.0, z: 5.7,  h: 2.1 },
    { type: 'lamp', x: 30.8, z: 5.7,  h: 2.1 },
    { type: 'box',  x: 23.0, z: 11.6, w: 0.9,  d: 3.4,  h: 2.0,  color: '#966b47', top: '#b98a60' }, // dresser
    { type: 'plant',x: 31.8, z: 5.2,  r: 0.75, h: 2.5 },
    // Bathroom: tub, vanity
    { type: 'box',  x: 30.6, z: 19.6, w: 4.6,  d: 4.6,  h: 1.55, color: '#f1f2f4', top: '#ffffff' },
    { type: 'box',  x: 25.0, z: 19.2, w: 1.6,  d: 3.4,  h: 2.2,  color: '#9d7c5b', top: '#e9ecef' }
  ];

  // Chairs around dining table (small boxes)
  [
    [11.4, 12.1], [13.5, 12.1], [9.3, 12.1],
    [11.4, 7.5],  [13.5, 7.5],  [9.3, 7.5]
  ].forEach(function (c) {
    FURNITURE.push({ type: 'box', x: c[0], z: c[1], w: 1.1, d: 1.1, h: 1.35, color: '#eceae4', top: '#ffffff' });
  });

  function createCutawayEngine(canvas, opts) {
    opts = opts || {};
    var ctx = canvas.getContext('2d');
    var state = {
      yaw: -0.62,
      pitch: 0.62,
      zoom: 1,
      targetX: 17,
      targetZ: 13,
      drag: false,
      lastX: 0,
      lastY: 0,
      activeRoom: opts.initialRoom || 'living',
      showHotspots: !!opts.hotspots,
      furnished: opts.furnished !== false,
      t: 0
    };

    function resize() {
      var rect = canvas.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(300, Math.round(rect.width * dpr));
      canvas.height = Math.max(260, Math.round(rect.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function project(x, y, z) {
      var dx = x - state.targetX;
      var dz = z - state.targetZ;
      var cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
      var cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
      var rx = dx * cy - dz * sy;
      var rz = dx * sy + dz * cy;
      var ry = y * cp - rz * sp;
      var depth = rz * cp + y * sp;
      var rect = canvas.getBoundingClientRect();
      var scale = Math.min(rect.width / 44, rect.height / 34) * 1.08 * state.zoom;
      return {
        x: rect.width * 0.5 + rx * scale,
        y: rect.height * 0.52 - ry * scale,
        depth: depth,
        scale: scale
      };
    }

    function quad(pts, fill, stroke) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
    }

    function drawBox(x, z, w, d, h, color, topColor) {
      var x1 = x - w / 2, x2 = x + w / 2;
      var z1 = z - d / 2, z2 = z + d / 2;
      var p = [
        project(x1, 0, z1), project(x2, 0, z1), project(x2, 0, z2), project(x1, 0, z2),
        project(x1, h, z1), project(x2, h, z1), project(x2, h, z2), project(x1, h, z2)
      ];
      var mid = (p[0].depth + p[2].depth) / 2;
      var faces = [
        { pts: [p[4], p[5], p[6], p[7]], fill: topColor || color, d: mid - 0.01 },
        { pts: [p[0], p[1], p[5], p[4]], fill: shade(color, -18), d: mid - 1 },
        { pts: [p[1], p[2], p[6], p[5]], fill: shade(color, -28), d: mid - 2 },
        { pts: [p[2], p[3], p[7], p[6]], fill: shade(color, -12), d: mid - 3 },
        { pts: [p[3], p[0], p[4], p[7]], fill: shade(color, -22), d: mid - 4 }
      ];
      faces.sort(function (a, b) { return b.d - a.d; });
      faces.forEach(function (f) { quad(f.pts, f.fill); });
    }

    function shade(hex, amt) {
      if (!hex || hex[0] !== '#') return hex;
      var n = parseInt(hex.slice(1), 16);
      var r = Math.max(0, Math.min(255, (n >> 16) + amt));
      var g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt));
      var b = Math.max(0, Math.min(255, (n & 255) + amt));
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    }

    function drawFloorAndRugs() {
      // Base floor
      var f = [
        project(0, 0, 0), project(UNIT.w, 0, 0),
        project(UNIT.w, 0, UNIT.d), project(0, 0, UNIT.d)
      ];
      quad(f, '#9a6c44', 'rgba(255,255,255,0.08)');

      // Wood plank bands
      var step = 2.1;
      ctx.save();
      ctx.globalAlpha = 0.22;
      for (var z = 0; z < UNIT.d; z += step) {
        var a = project(0, 0.01, z), b = project(UNIT.w, 0.01, z);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = (Math.floor(z / step) % 2) ? '#5f3e22' : '#c69568';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      ctx.restore();

      // Rugs
      if (state.furnished) {
        FURNITURE.filter(function (it) { return it.type === 'rug'; }).forEach(function (r) {
          var q = [
            project(r.x - r.w / 2, 0.02, r.z - r.d / 2),
            project(r.x + r.w / 2, 0.02, r.z - r.d / 2),
            project(r.x + r.w / 2, 0.02, r.z + r.d / 2),
            project(r.x - r.w / 2, 0.02, r.z + r.d / 2)
          ];
          quad(q, r.color);
        });
      }

      // Room highlight ring when active
      var active = ROOM_ZONES.filter(function (r) { return r.id === state.activeRoom; })[0];
      if (active) {
        var pulse = 0.5 + 0.5 * Math.sin(state.t * 3);
        var p = project(active.x, 0.08, active.z);
        var rad = Math.max(24, 3.2 * p.scale);
        var g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, rad);
        g.addColorStop(0, 'rgba(224,164,58,' + (0.35 + 0.2 * pulse) + ')');
        g.addColorStop(1, 'rgba(224,164,58,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, rad, 0, Math.PI * 2); ctx.fill();
      }
    }

    function drawWall(seg) {
      var x1 = seg[0], z1 = seg[1], x2 = seg[2], z2 = seg[3];
      var h = 2.5;
      var p = [
        project(x1, 0, z1), project(x2, 0, z2),
        project(x2, h, z2), project(x1, h, z1)
      ];
      var thick = 0.55;
      var dx = x2 - x1, dz = z2 - z1;
      var len = Math.hypot(dx, dz) || 1;
      var nx = -dz / len * thick / 2, nz = dx / len * thick / 2;

      var pA = [project(x1 + nx, 0, z1 + nz), project(x2 + nx, 0, z2 + nz), project(x2 + nx, h, z2 + nz), project(x1 + nx, h, z1 + nz)];
      var pB = [project(x1 - nx, 0, z1 - nz), project(x2 - nx, 0, z2 - nz), project(x2 - nx, h, z2 - nz), project(x1 - nx, h, z1 - nz)];
      var pTop = [project(x1 - nx, h, z1 - nz), project(x2 - nx, h, z2 - nz), project(x2 + nx, h, z2 + nz), project(x1 + nx, h, z1 + nz)];

      quad(pA, '#cfd3dc');
      quad(pB, '#b8bdc9');
      quad(pTop, '#f4f5f8', 'rgba(0,0,0,0.08)');
    }

    function drawPlant(it) {
      var base = project(it.x, 0, it.z);
      var top = project(it.x, it.h * 0.8, it.z);
      ctx.strokeStyle = '#6b4e35';
      ctx.lineWidth = Math.max(2, 0.25 * base.scale);
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      ctx.fillStyle = '#3f7a47';
      ctx.beginPath(); ctx.arc(top.x, top.y, Math.max(8, it.r * base.scale * 0.75), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(120,190,130,0.45)';
      ctx.beginPath(); ctx.arc(top.x - 3, top.y - 3, Math.max(4, it.r * base.scale * 0.4), 0, Math.PI * 2); ctx.fill();
    }

    function drawLamp(it) {
      var base = project(it.x, 1.6, it.z);
      var top = project(it.x, it.h, it.z);
      ctx.strokeStyle = '#6f563c'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
      var rad = Math.max(10, 0.75 * base.scale);
      var g = ctx.createRadialGradient(top.x, top.y, 1, top.x, top.y, rad * 2.4);
      g.addColorStop(0, 'rgba(255,220,145,0.9)');
      g.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(top.x, top.y, rad * 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff1cf';
      ctx.beginPath(); ctx.arc(top.x, top.y, rad * 0.55, 0, Math.PI * 2); ctx.fill();
    }

    function drawHotspots() {
      if (!state.showHotspots) return;
      ROOM_ZONES.forEach(function (rm) {
        var p = project(rm.x, rm.y, rm.z);
        var isOn = rm.id === state.activeRoom;
        var pulse = 0.5 + 0.5 * Math.sin(state.t * 4 + rm.x);
        var r = isOn ? 12 : 10;

        // Outer amber glow
        var g = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, r * 2.5);
        g.addColorStop(0, 'rgba(224,164,58,0.65)');
        g.addColorStop(1, 'rgba(224,164,58,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * (2.1 + pulse * 0.4), 0, Math.PI * 2); ctx.fill();

        // Gold disc
        ctx.fillStyle = '#e2a43b';
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();

        // White core
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(p.x, p.y, r * 0.36, 0, Math.PI * 2); ctx.fill();

        rm._screen = p;
      });
    }

    function render() {
      var rect = canvas.getBoundingClientRect();
      ctx.clearRect(0, 0, rect.width, rect.height);

      // Subtle vignette
      var bg = ctx.createRadialGradient(rect.width / 2, rect.height / 2, 20, rect.width / 2, rect.height / 2, Math.max(rect.width, rect.height) * 0.75);
      bg.addColorStop(0, 'rgba(26,35,68,0.35)');
      bg.addColorStop(1, 'rgba(4,7,16,0.85)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, rect.width, rect.height);

      drawFloorAndRugs();

      // Collect drawables with average depth for painter's algorithm
      var drawables = [];
      WALLS.forEach(function (w) {
        var mx = (w[0] + w[2]) / 2, mz = (w[1] + w[3]) / 2;
        drawables.push({ depth: project(mx, 1, mz).depth, fn: function () { drawWall(w); } });
      });

      if (state.furnished) {
        FURNITURE.forEach(function (it) {
          if (it.type === 'rug') return;
          var p = project(it.x, it.h ? it.h / 2 : 1, it.z);
          drawables.push({
            depth: p.depth,
            fn: function () {
              if (it.type === 'box') drawBox(it.x, it.z, it.w, it.d, it.h, it.color, it.top);
              else if (it.type === 'plant') drawPlant(it);
              else if (it.type === 'lamp') drawLamp(it);
            }
          });
        });
      }

      drawables.sort(function (a, b) { return b.depth - a.depth; });
      drawables.forEach(function (d) { d.fn(); });

      drawHotspots();
    }

    function loop() {
      state.t += 0.016;
      render();
      requestAnimationFrame(loop);
    }

    // Pointer orbit + zoom
    canvas.addEventListener('pointerdown', function (e) {
      state.drag = true; state.lastX = e.clientX; state.lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!state.drag) return;
      state.yaw += (e.clientX - state.lastX) * 0.008;
      state.pitch = Math.max(0.28, Math.min(1.15, state.pitch + (e.clientY - state.lastY) * 0.006));
      state.lastX = e.clientX; state.lastY = e.clientY;
    });
    canvas.addEventListener('pointerup', function () { state.drag = false; });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      state.zoom = Math.max(0.68, Math.min(1.65, state.zoom - e.deltaY * 0.0012));
    }, { passive: false });

    canvas.addEventListener('click', function (e) {
      if (!opts.onHotspotClick) return;
      var rect = canvas.getBoundingClientRect();
      var mx = e.clientX - rect.left, my = e.clientY - rect.top;
      var hit = ROOM_ZONES.filter(function (rm) {
        return rm._screen && Math.hypot(rm._screen.x - mx, rm._screen.y - my) < 24;
      })[0];
      if (hit) opts.onHotspotClick(hit.id);
    });

    resize();
    loop();

    return {
      resize: resize,
      setHotspots: function (on) { state.showHotspots = on; },
      setFurnished: function (on) { state.furnished = on; },
      focusRoom: function (id) {
        var rm = ROOM_ZONES.filter(function (r) { return r.id === id; })[0];
        if (!rm) return;
        state.activeRoom = id;
        state.targetX = rm.focus[0];
        state.targetZ = rm.focus[2];
      },
      reset: function () {
        state.yaw = -0.62; state.pitch = 0.62; state.zoom = 1;
        state.targetX = 17; state.targetZ = 13;
      }
    };
  }

  /* ---------- Instantiate 3. The Plan canvas ---------- */
  var planEngine = createCutawayEngine($('#planCanvas'), {
    hotspots: false,
    furnished: true,
    initialRoom: 'living'
  });

  $('#planModeBtn').onclick = function () {
    planEngine.setHotspots(true);
    planEngine.setFurnished(false);
    this.textContent = 'Back to Furnished Plan';
    if (!this._swapped) {
      this._swapped = true;
      this.onclick = function () {
        planEngine.setHotspots(false);
        planEngine.setFurnished(true);
        this.textContent = 'Switch to Hotspots View';
        this._swapped = false;
        $('#planModeBtn').onclick = arguments.callee;
      };
    }
  };
  $('#planResetBtn').onclick = function () { planEngine.reset(); };

  /* ---------- Instantiate 5. 3D Tour with Hotspots + Right Panel ---------- */
  var tourList = $('#tourRoomList');
  function renderTourRoomList() {
    tourList.textContent = '';
    ROOM_ZONES.forEach(function (rm) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tp-room-row' + (rm.id === tourEngine && tourEngine._active === rm.id ? ' on' : '');
      b.innerHTML = '<strong>' + rm.name + '</strong><span>' + rm.dim + '</span>';
      b.onclick = function () { selectTourRoom(rm.id); };
      tourList.appendChild(b);
    });
  }

  var tourEngine = createCutawayEngine($('#tourCanvas'), {
    hotspots: true,
    furnished: false,
    initialRoom: 'living',
    onHotspotClick: function (id) { selectTourRoom(id); }
  });
  tourEngine._active = 'living';

  function selectTourRoom(id) {
    tourEngine._active = id;
    tourEngine.focusRoom(id);
    if (ROOMS[id]) showRoom(id);
    renderTourRoomList();
  }
  renderTourRoomList();

  /* ---------- Resize handling ---------- */
  function resizeCanvases() {
    planEngine.resize();
    tourEngine.resize();
  }
  window.addEventListener('resize', resizeCanvases);
  setTimeout(resizeCanvases, 60);
})();