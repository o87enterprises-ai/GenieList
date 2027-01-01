/* Furnish: dresses the 3D cutaway so it reads like a staged model home instead of empty boxes.
   Everything is built from code (no model files): soft-edged furniture chosen by room name, glass where the footprint has
   no wall, a warm light line along the outer walls, and baked contact shadows. The furniture is illustrative, not the
   seller's, and the tour page says so. Sizes are in feet; 1 ft is about 2.6 world units (see unit3d.js). */
(function () {
  var FT = 2.6, CELL = 0.5, PI = Math.PI;

  window.Furnish = function (THREE, ctx) {
    var walls = ctx.walls, floor = ctx.floor, rooms = (ctx.rooms || []).filter(function (r) { return r.plan; });
    var shadows = [];                                        // world footprints [x, z, w, d, strength] for the baked shadows

    function mat(hex, rough, extra) {
      var m = new THREE.MeshStandardMaterial(Object.assign({ roughness: rough == null ? .8 : rough, metalness: 0 }, extra || {}));
      m.color.setHex(hex).convertSRGBToLinear();
      return m;
    }
    var M = {
      linen: mat(0xcdbfa8, .95), cream: mat(0xded5c5, .9), taupe: mat(0x9d8b76, .95), charcoal: mat(0x2b2a2e, .7),
      walnut: mat(0x5a3b27, .55), oak: mat(0xa97e55, .6), marble: mat(0x1d1c21, .18, { metalness: .15 }), stone: mat(0xe8e6e1, .3),
      porcelain: mat(0xf7f6f3, .12), brass: mat(0xc09a5b, .3, { metalness: .8 }), steel: mat(0x9aa0a8, .3, { metalness: .85 }),
      leaf: mat(0x55703f, .9), leaf2: mat(0x6f8650, .9), pot: mat(0x7d756a, .85), rug: mat(0x9d9384, 1), tile: mat(0xd8d4cd, .35),
      glow: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
      glass: mat(0x9fc0dd, .05, { metalness: .4, transparent: true, opacity: .2, depthWrite: false }),
      water: mat(0x7fb4c4, .08, { metalness: .1 }),
      frame: mat(0x25262b, .45, { metalness: .5 }),
    };

    /* ---------- shapes ---------- */
    function add(g, mesh, x, y, z) { mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; g.add(mesh); return mesh; }
    // a box with rounded edges, sitting with its base at y
    function box(g, w, h, d, m, x, y, z, r) {
      r = Math.min(r == null ? .18 : r, w / 2.2, d / 2.2, h / 2.2);
      var s = new THREE.Shape(), a = -w / 2 + r, b = w / 2 - r, c = -d / 2 + r, e = d / 2 - r;
      s.absarc(b, e, r, 0, PI / 2); s.absarc(a, e, r, PI / 2, PI); s.absarc(a, c, r, PI, PI * 1.5); s.absarc(b, c, r, PI * 1.5, PI * 2);
      var geo = new THREE.ExtrudeGeometry(s, { depth: h - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r * .6, bevelOffset: -r * .6, bevelSegments: 3, curveSegments: 4 });
      geo.rotateX(-PI / 2); geo.translate(0, r, 0); geo.computeVertexNormals();
      return add(g, new THREE.Mesh(geo, m), x, y, z);
    }
    function cyl(g, rt, rb, h, m, x, y, z) { return add(g, new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 20), m), x, y + h / 2, z); }
    function plant(g, x, z, s) {
      cyl(g, .55 * s, .4 * s, 1.1 * s, M.pot, x, 0, z);
      cyl(g, .07 * s, .09 * s, 1.6 * s, M.walnut, x, 1 * s, z);
      var geo = new THREE.IcosahedronGeometry(.2 * s, 0);
      for (var i = 0; i < 90; i++) {                                  // many small leaves, placed the same way every time
        var a = i * 2.399, t = (i + .5) / 90, rr = Math.sin(t * PI) * .95 * s + .15 * s;
        var leaf = add(g, new THREE.Mesh(geo, i % 3 ? M.leaf : M.leaf2), x + Math.cos(a) * rr * (.4 + (i % 7) / 10), 2.2 * s + t * 1.9 * s, z + Math.sin(a) * rr * (.4 + (i % 5) / 8));
        leaf.scale.set(1, .55, 1); leaf.rotation.set(a, a * .7, 0);
      }
    }
    function lamp(g, x, y, z) {
      cyl(g, .22, .28, .08, M.brass, x, y, z); cyl(g, .05, .05, .9, M.brass, x, y, z);
      cyl(g, .32, .42, .55, M.glow, x, y + .85, z).castShadow = false;
    }
    function chair(g, x, z, turn, seat) {
      var c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = turn; g.add(c);
      box(c, 1.5, .35, 1.5, seat || M.linen, 0, 1.3, 0);
      box(c, 1.5, 1.5, .28, seat || M.linen, 0, 1.55, -.66, .12);
      [[-.6, -.6], [.6, -.6], [-.6, .6], [.6, .6]].forEach(function (p) { cyl(c, .07, .05, 1.35, M.walnut, p[0], 0, p[1]); });
    }

    // an open oval tub: a hollow porcelain shell with a rolled rim, water sitting below it, and a tall filler tap
    function tub(g, x, z) {
      var t = new THREE.Group(); t.position.set(x, 0, z); g.add(t);
      function oval(w, d) { var s = new THREE.Shape(); s.absellipse(0, 0, w / 2, d / 2, 0, PI * 2); return s; }
      function slab(s, h, m, y, bevel) {
        var geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: !!bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 32 });
        geo.rotateX(-PI / 2); return add(t, new THREE.Mesh(geo, m), 0, y, 0);
      }
      var wall = oval(4.7, 2.1); wall.holes.push(oval(4.1, 1.5));
      slab(wall, 1.75, M.porcelain, .05);
      var rim = oval(4.85, 2.25); rim.holes.push(oval(4.05, 1.45));
      slab(rim, .08, M.porcelain, 1.8, .06);
      slab(oval(4.1, 1.5), .1, M.water, 1.2).castShadow = false;
      cyl(t, .07, .07, 2.7, M.brass, 0, 0, -1.2);
      var spout = new THREE.Mesh(new THREE.TorusGeometry(.32, .07, 8, 16, PI), M.brass); spout.rotation.y = PI / 2;
      add(t, spout, 0, 2.7, -.88);
      cyl(t, .07, .07, .25, M.brass, 0, 2.45, -.56);
    }
    /* ---------- room sets, drawn in feet inside a W x D box whose back wall is at -D/2 ---------- */
    var SETS = {
      living: { w: 12, d: 11, build: function (g, W, D) {
        var back = -D / 2;
        box(g, 10, .08, 7.5, M.rug, 0, 0, back + 4.9, .04);
        box(g, 8.4, .9, 3, M.linen, 0, .25, back + 1.8, .3);                       // sofa base
        box(g, 8.4, 1.6, .8, M.linen, 0, .8, back + .75, .3);                      // back
        [-3.95, 3.95].forEach(function (x) { box(g, .7, 1.35, 3, M.linen, x, .5, back + 1.8, .3); });
        [-2.4, 0, 2.4].forEach(function (x) { box(g, 2.3, .45, 2.2, M.cream, x, 1.1, back + 2.15, .2); box(g, 1.5, 1, .45, x ? M.taupe : M.cream, x * 1.1, 1.5, back + 1.35, .2); });
        box(g, 2.6, .9, 4, M.linen, 3, .25, back + 4.6, .3);                       // chaise
        box(g, 3.8, .22, 2.2, M.walnut, -.8, 1, back + 5.4, .08); box(g, 3, 1, 1.5, M.charcoal, -.8, 0, back + 5.4, .08);
        cyl(g, .45, .3, .35, M.brass, -.2, 1.22, back + 5.4);
        chair(g, -3.6, back + 7.6, PI * .75, M.taupe);
        plant(g, -W / 2 + 1.1, back + 1.1, 1);
      } },
      kitchen: { w: 9, d: 9, build: function (g, W, D) {
        var back = -D / 2, run = Math.min(W - .4, 12);
        box(g, run, 2.8, 2, M.walnut, 0, 0, back + 1.05, .08); box(g, run + .15, .18, 2.15, M.marble, 0, 2.8, back + 1.1, .05);
        box(g, run, 2.2, 1, M.walnut, 0, 4.3, back + .55, .08);                     // upper cabinets
        box(g, run - .4, .06, .08, M.glow, 0, 4.22, back + 1.0, .02).castShadow = false;
        box(g, 2.5, .08, 1.5, M.charcoal, -run * .22, 2.99, back + 1.1, .03);       // cooktop
        box(g, 1.6, .08, 1.1, M.steel, run * .24, 2.99, back + 1.15, .03);          // sink
        box(g, 2.9, 6.4, 2.1, M.steel, run / 2 - 1.5, 0, back + 1.1, .1);           // fridge
        var iz = back + Math.min(5.6, D - 2.4), iw = Math.min(6.5, W - 2.5);
        box(g, iw, 2.8, 2.6, M.walnut, 0, 0, iz, .08); box(g, iw + .5, .22, 3.4, M.marble, 0, 2.8, iz + .3, .06);
        cyl(g, .55, .35, .3, M.brass, -iw * .25, 3.02, iz);
        for (var i = 0; i < 3; i++) { var x = (i - 1) * iw / 3; cyl(g, .55, .55, .25, M.taupe, x, 2, iz + 2.35); cyl(g, .08, .22, 2, M.brass, x, 0, iz + 2.35); }
      } },
      dining: { w: 10, d: 9, build: function (g) {
        box(g, 8.5, .08, 6.5, M.rug, 0, 0, 0, .04);
        box(g, 6.4, .22, 3.2, M.walnut, 0, 2.3, 0, .1);
        [-2.4, 2.4].forEach(function (x) { box(g, .35, 2.3, 2, M.walnut, x, 0, 0, .08); });
        [-2, 0, 2].forEach(function (x) { chair(g, x, -2.2, 0); chair(g, x, 2.2, PI); });
        chair(g, -3.9, 0, PI / 2); chair(g, 3.9, 0, -PI / 2);
        box(g, 2.6, .25, .6, M.leaf, 0, 2.52, 0, .12);
      } },
      bedroom: { w: 10.5, d: 10, build: function (g, W, D) {
        var back = -D / 2;
        box(g, 9, .08, 7, M.rug, 0, 0, back + 5, .04);
        box(g, 6.2, 3.4, .5, M.taupe, 0, 0, back + .35, .2);                        // headboard
        box(g, 5.8, .8, 7, M.walnut, 0, .15, back + 4.1, .12);
        box(g, 5.6, .75, 6.7, M.cream, 0, .9, back + 4.15, .3);
        box(g, 5.75, .3, 4.3, M.linen, 0, 1.52, back + 5.3, .14);                    // duvet
        box(g, 5.85, .14, 1.4, M.taupe, 0, 1.78, back + 6.3, .06);                   // throw
        [-1.4, 1.4].forEach(function (x) { box(g, 2.2, .5, 1.3, M.cream, x, 1.6, back + 1.6, .22); box(g, 1.5, .45, .8, M.linen, x, 1.85, back + 2.3, .2); });
        [-4.1, 4.1].forEach(function (x) { if (Math.abs(x) + 1 < W / 2) { box(g, 1.6, 1.7, 1.5, M.walnut, x, 0, back + 1, .08); lamp(g, x, 1.7, back + 1); } });
        box(g, 4, .35, 1.2, M.linen, 0, 1, back + 8.4, .15); [-1.8, 1.8].forEach(function (x) { cyl(g, .07, .07, 1, M.brass, x, 0, back + 8.4); });
        plant(g, W / 2 - 1, D / 2 - 1, .8);
      } },
      bath: { w: 5.6, d: 5, build: function (g, W, D) {
        var back = -D / 2;
        box(g, W - .2, .06, D - .2, M.tile, 0, 0, 0, .02);
        tub(g, -W / 2 + 2.7, back + 1.3);
        box(g, 3.4, 2.7, 1.6, M.walnut, W / 2 - 2.2, 0, D / 2 - .95, .08); box(g, 3.55, .16, 1.75, M.stone, W / 2 - 2.2, 2.7, D / 2 - .95, .05);
        [-1, 1].forEach(function (i) { cyl(g, .5, .35, .25, M.porcelain, W / 2 - 2.2 + i, 2.86, D / 2 - .95); });
        box(g, 3.8, 2.6, .12, M.steel, W / 2 - 2.2, 3.4, D / 2 - .2, .04);
      } },
      office: { w: 7, d: 6, build: function (g, W, D) {
        var back = -D / 2;
        box(g, 5, .2, 2.2, M.walnut, 0, 2.3, back + 1.2, .06); [-2.3, 2.3].forEach(function (x) { box(g, .2, 2.3, 2, M.walnut, x, 0, back + 1.2, .05); });
        box(g, 2, 1.2, .12, M.charcoal, 0, 2.75, back + .8, .04); lamp(g, 1.9, 2.5, back + 1); chair(g, 0, back + 3.3, PI, M.taupe);
        plant(g, W / 2 - 1, D / 2 - 1, .8);
      } },
      outdoor: { w: 8, d: 7, build: function (g, W) {
        [-1.8, 1.8].forEach(function (x) { box(g, 2.4, .7, 5, M.linen, x, .5, 0, .2); box(g, 2.4, 1.5, .5, M.linen, x, .9, -2.2, .2).rotation.x = -.35; box(g, 2.6, .5, 5.2, M.walnut, x, 0, 0, .08); });
        cyl(g, .7, .5, 1.3, M.walnut, 0, 0, -1); plant(g, -W / 2 + 1, -2.4, 1.2); plant(g, W / 2 - 1, 2.4, 1.2);
      } },
      entry: { w: 5, d: 4, build: function (g, W, D) {
        var back = -D / 2;
        box(g, 3, 2.4, .8, M.walnut, 0, 0, back + .5, .08); lamp(g, -1, 2.4, back + .5); cyl(g, .22, .16, .55, M.stone, .8, 2.4, back + .5);
        box(g, 2.4, .07, 3.4, M.rug, 0, 0, .5, .03);
      } },
    };
    function kind(name) {
      var n = String(name || '').toLowerCase();
      if (/bath|powder|ensuite/.test(n)) return 'bath';
      if (/bed|suite|primary|nursery|guest/.test(n)) return 'bedroom';
      if (/kitchen/.test(n)) return 'kitchen';
      if (/dining|nook|breakfast/.test(n)) return 'dining';
      if (/living|great|family|lounge|den/.test(n)) return 'living';
      if (/office|study|desk/.test(n)) return 'office';
      if (/patio|deck|balcony|terrace|porch/.test(n)) return 'outdoor';
      if (/foyer|entry|mud/.test(n)) return 'entry';
      return null;
    }

    /* ---------- a grid of the plan: 0 outside, 1 floor, 2 wall ---------- */
    var maxX = 0, maxZ = 0;
    floor.concat(walls).forEach(function (r) { maxX = Math.max(maxX, r[0] + r[2]); maxZ = Math.max(maxZ, r[1] + r[3]); });
    var GW = Math.ceil(maxX / CELL) + 2, GH = Math.ceil(maxZ / CELL) + 2, grid = new Uint8Array(GW * GH);
    function paint(list, v) {
      list.forEach(function (r) {
        for (var y = Math.round(r[1] / CELL); y < Math.round((r[1] + r[3]) / CELL); y++)
          for (var x = Math.round(r[0] / CELL); x < Math.round((r[0] + r[2]) / CELL); x++) grid[y * GW + x] = v;
      });
    }
    paint(floor, 1); paint(walls, 2);
    var at = function (x, y) { return x < 0 || y < 0 || x >= GW || y >= GH ? 0 : grid[y * GW + x]; };

    // share of a row or column of cells that is clear floor
    function clear(x0, y0, x1, y1) {
      var n = 0, ok = 0;
      for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { n++; if (at(x, y) === 1) ok++; }
      return ok / n;
    }
    // grow a rectangle of open floor around a room's dot, stopping at walls and half-way to its neighbours
    function area(room) {
      var cx = Math.round(ctx.X(room.plan.x) / CELL), cy = Math.round(ctx.Z(room.plan.y) / CELL);
      var lim = [0, 0, GW - 1, GH - 1];
      rooms.forEach(function (o) {
        if (o === room || !kind(o.name)) return;
        var ox = Math.round(ctx.X(o.plan.x) / CELL), oy = Math.round(ctx.Z(o.plan.y) / CELL), dx = ox - cx, dy = oy - cy;
        if (Math.abs(dx) >= Math.abs(dy)) { var mx = Math.round((cx + ox) / 2); if (dx > 0) lim[2] = Math.min(lim[2], mx); else lim[0] = Math.max(lim[0], mx); }
        else { var my = Math.round((cy + oy) / 2); if (dy > 0) lim[3] = Math.min(lim[3], my); else lim[1] = Math.max(lim[1], my); }
      });
      var r = [cx - 1, cy - 1, cx + 1, cy + 1], max = 44 / CELL, grew = true;
      while (grew) {
        grew = false;
        if (r[0] > lim[0] && r[2] - r[0] < max && clear(r[0] - 1, r[1], r[0] - 1, r[3]) > .93) { r[0]--; grew = true; }
        if (r[2] < lim[2] && r[2] - r[0] < max && clear(r[2] + 1, r[1], r[2] + 1, r[3]) > .93) { r[2]++; grew = true; }
        if (r[1] > lim[1] && r[3] - r[1] < max && clear(r[0], r[1] - 1, r[2], r[1] - 1) > .93) { r[1]--; grew = true; }
        if (r[3] < lim[3] && r[3] - r[1] < max && clear(r[0], r[3] + 1, r[2], r[3] + 1) > .93) { r[3]++; grew = true; }
      }
      // how much wall stands behind each side: the furniture's back goes to the most solid one
      var solid = function (x0, y0, x1, y1) { var n = 0, ok = 0; for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) { n++; if (at(x, y) === 2) ok++; } return ok / n; };
      var sides = { n: solid(r[0], r[1] - 3, r[2], r[1] - 1), s: solid(r[0], r[3] + 1, r[2], r[3] + 3), w: solid(r[0] - 3, r[1], r[0] - 1, r[3]), e: solid(r[2] + 1, r[1], r[2] + 3, r[3]) };
      return { x: r[0] * CELL, z: r[1] * CELL, w: (r[2] - r[0] + 1) * CELL, d: (r[3] - r[1] + 1) * CELL, sides: sides };
    }

    var group = new THREE.Group(), lights = [], skipped = [];
    rooms.forEach(function (room) {
      var k = kind(room.name); if (!k) return;
      var a = area(room), set = SETS[k], order = ['n', 'w', 'e', 's'];
      // the near walls (s, e) hide whatever leans on them, so they only win when the far ones are mostly open
      var seen = function (s) { return a.sides[s] - (s === 's' || s === 'e' ? .15 : 0); };
      var side = order.reduce(function (best, s) { return seen(s) > seen(best) + .05 ? s : best; }, 'n');
      var turned = side === 'w' || side === 'e', W = (turned ? a.d : a.w) / FT, D = (turned ? a.w : a.d) / FT;
      var fit = Math.min(1.12, W / set.w, D / set.d);
      if (fit < (k === 'bath' ? .3 : .42)) { skipped.push(room.name + ' ' + W.toFixed(1) + 'x' + D.toFixed(1)); return; }                                        // too tight to furnish honestly
      var g = new THREE.Group(); g.scale.setScalar(FT * fit);
      g.rotation.y = { n: 0, s: PI, w: PI / 2, e: -PI / 2 }[side];
      g.position.set(a.x + a.w / 2, .05, a.z + a.d / 2);
      set.build(g, W / fit, D / fit);
      group.add(g);
      lights.push([a.x + a.w / 2, a.z + a.d / 2]);
      g.updateMatrixWorld(true);
      g.children.forEach(function (o) {                             // a soft contact shadow under each larger piece
        var b = new THREE.Box3().setFromObject(o), w = b.max.x - b.min.x, d = b.max.z - b.min.z;
        if (b.min.y < 2.5 && b.max.y > .6 && w * d > 4) shadows.push([b.min.x, b.min.z, w, d, .42]);
      });
    });

    /* ---------- glass where the footprint has floor but no wall ---------- */
    var shell = new THREE.Group(), H = ctx.wallH;
    function pane(x0, z0, x1, z1, H) {
      var len = Math.hypot(x1 - x0, z1 - z0); if (len < 5 || len > 60) return;
      var along = Math.abs(x1 - x0) > Math.abs(z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      var bar = function (l, h, y, m, t) { return add(shell, new THREE.Mesh(new THREE.BoxGeometry(along ? l : t, h, along ? t : l), m), cx, y, cz); };
      bar(len, H - 1, H / 2, M.glass, .15).castShadow = false;
      bar(len, .45, H - .3, M.frame, .6); bar(len, .45, .25, M.frame, .6);
      var n = Math.max(1, Math.round(len / 8));
      for (var i = 0; i <= n; i++) {
        var t = i / n, p = add(shell, new THREE.Mesh(new THREE.BoxGeometry(.4, H, .4), M.frame), x0 + (x1 - x0) * t, H / 2, z0 + (z1 - z0) * t);
        p.castShadow = true;
      }
    }
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (dir) {
      var flat = dir[1] !== 0, outer = flat ? GH : GW, inner = flat ? GW : GH;
      for (var o = 0; o < outer; o++) {
        var start = -1;
        for (var i = 0; i <= inner; i++) {
          var x = flat ? i : o, y = flat ? o : i;
          var open = i < inner && at(x, y) === 1 && at(x + dir[0], y + dir[1]) === 0 && at(x + dir[0] * 3, y + dir[1] * 3) === 0;
          if (open && start < 0) start = i;
          if (!open && start >= 0) {
            var edge = (o + (dir[0] + dir[1] > 0 ? 1 : 0)) * CELL;
            var tall = dir[0] + dir[1] > 0 ? ctx.wallH * .3 : ctx.wallH;    // low on the viewer's side
            if (flat) pane(start * CELL, edge, i * CELL, edge, tall); else pane(edge, start * CELL, edge, i * CELL, tall);
            start = -1;
          }
        }
      }
    });

    /* ---------- a warm light line along the inside of the outer walls ---------- */
    walls.forEach(function (r) {
      var flat = r[2] >= r[3], len = flat ? r[2] : r[3]; if (len < 7) return;
      var mid = flat ? [Math.round((r[0] + r[2] / 2) / CELL), Math.round((r[1] + r[3] / 2) / CELL)] : [Math.round((r[0] + r[2] / 2) / CELL), Math.round((r[1] + r[3] / 2) / CELL)];
      var reach = Math.ceil((flat ? r[3] : r[2]) / CELL / 2) + 2;
      var a = at(mid[0] - (flat ? 0 : reach), mid[1] - (flat ? reach : 0)), b = at(mid[0] + (flat ? 0 : reach), mid[1] + (flat ? reach : 0));
      var inward = a === 0 && b === 1 ? 1 : 0; if (!inward) return;       // far walls only: the near ones are cut low
      var strip = new THREE.Mesh(new THREE.BoxGeometry(flat ? len : .35, .28, flat ? .35 : len), M.glow);
      strip.position.set(r[0] + r[2] / 2 + (flat ? 0 : inward * (r[2] / 2 + .1)), H - .35, r[1] + r[3] / 2 + (flat ? inward * (r[3] / 2 + .1) : 0));
      shell.add(strip);
    });

    /* ---------- baked soft shadows: along every wall foot and under the furniture ---------- */
    function bake() {
      var S = 2048 / Math.max(maxX, maxZ), c = document.createElement('canvas');
      c.width = Math.ceil(maxX * S); c.height = Math.ceil(maxZ * S);
      var g = c.getContext('2d'), FAR = 10000;
      var soft = function (x, z, w, d, blur, alpha) {                 // draw far off the canvas, keep only the blurred shadow
        g.shadowColor = 'rgba(12,8,6,' + alpha + ')'; g.shadowBlur = blur * S; g.shadowOffsetX = FAR; g.shadowOffsetY = 0;
        g.fillStyle = '#000'; g.fillRect(x * S - FAR, z * S, w * S, d * S);
      };
      walls.forEach(function (r) { soft(r[0], r[1], r[2], r[3], 3.2, .34); });
      shadows.forEach(function (s) { soft(s[0], s[1], s[2], s[3], 1.6, s[4]); });
      g.globalCompositeOperation = 'destination-in'; g.shadowColor = 'transparent';    // keep shadows on the floor only
      g.beginPath(); floor.concat(walls).forEach(function (r) { g.rect(r[0] * S - 1, r[1] * S - 1, r[2] * S + 2, r[3] * S + 2); }); g.fill();
      var tex = new THREE.CanvasTexture(c);
      var geo = new THREE.PlaneGeometry(maxX, maxZ); geo.rotateX(-PI / 2); geo.translate(maxX / 2, .06, maxZ / 2);
      var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
      m.renderOrder = 1; return m;
    }
    group.add(bake());

    return { skipped: skipped, furniture: group, shell: shell, lights: lights.slice(0, 8) };
  };
})();
