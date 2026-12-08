/* Unit3D: a 3D cutaway of a unit, built from the wall and floor rectangles that ingest/geometry.py read off the floor plan.
   Needs the global THREE (vendor/three.min.js, r128). Falls back gracefully: Unit3D.supported() is false without WebGL.

   World units: 1 unit = 1% of the plan image's width; x runs left to right, z runs top to bottom of the plan, y is up.
   The camera is a "rig": a point to look at, a yaw, a pitch and a distance. Moving between views is just animating
   those four numbers, which is what makes the transitions look like one continuous camera move. */
(function () {
  var TAU = Math.PI * 2;
  var FULL_H = 21;        // full ceiling height at the same scale (about 8 ft): the shell and roof of the exploded view
  var WALL_H = 11.5;        // about 5 ft at typical plan scale: a dollhouse cutaway, low enough to see into every room
  var FOV = 30;           // narrow field of view reads as "isometric-ish" without the distortion of a wide lens

  function supported() {
    try {
      if (!window.THREE) return false;
      var c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (e) { return false; }
  }

  var ease = {
    inOut: function (t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    out: function (t) { return 1 - Math.pow(1 - t, 3); },
  };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  function angleLerp(a, b, t) { var d = ((b - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + d * t; }

  // wide walnut-oak planks with their own tone and grain; the same picture every time
  function woodTexture() {
    var S = 1024, ROWS = 14, c = document.createElement('canvas'); c.width = c.height = S;
    var g = c.getContext('2d'), seed = 7, rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (var y = 0; y < ROWS; y++) {
      var h = S / ROWS, x = -rnd() * 400;
      while (x < S) {
        var len = 300 + rnd() * 320, light = 29 + rnd() * 5;
        g.fillStyle = 'hsl(' + (24 + rnd() * 7) + ',' + (30 + rnd() * 10) + '%,' + light + '%)';
        g.fillRect(x, y * h, len, h);
        g.strokeStyle = 'rgba(52,30,14,.16)'; g.lineWidth = 1.2;
        for (var i = 0; i < 9; i++) { var yy = y * h + rnd() * h; g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + len * .3, yy + rnd() * 8 - 4, x + len * .7, yy + rnd() * 8 - 4, x + len, yy); g.stroke(); }
        g.fillStyle = 'rgba(30,16,8,.45)'; g.fillRect(x + len - 2, y * h, 2, h);
        x += len;
      }
      g.fillStyle = 'rgba(30,16,8,.35)'; g.fillRect(0, y * h, S, 1.5);
    }
    var tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 8; tex.encoding = THREE.sRGBEncoding;
    return tex;
  }

  // a small studio for materials to reflect: cool sky, warm side panels
  function studio(renderer) {
    var room = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer);
    room.add(new THREE.Mesh(new THREE.BoxGeometry(100, 100, 100), new THREE.MeshBasicMaterial({ color: 0x2a3050, side: THREE.BackSide })));
    [[0, 48, 0, 70, 2, 70, 0xdfe6f5], [-48, 8, 0, 2, 30, 50, 0xffd9ae], [48, 12, -10, 2, 24, 40, 0x9db4e8]].forEach(function (p) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(p[3], p[4], p[5]), new THREE.MeshBasicMaterial({ color: p[6] })); m.position.set(p[0], p[1], p[2]); room.add(m);
    });
    var target = pm.fromScene(room, 0.04); pm.dispose();
    return target.texture;
  }

  function create(container, model, opts) {
    opts = opts || {};
    var W = model.size[0], H = model.size[1], ratio = H / W;
    var X = function (xp) { return xp; };
    var Z = function (yp) { return yp * ratio; };

    var renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.86;
    var canvas = renderer.domElement;
    canvas.className = 'unit3d'; canvas.setAttribute('aria-hidden', 'true');
    container.insertBefore(canvas, container.firstChild);

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(FOV, 1, 1, 2000);

    // ---- bounds
    var minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    model.floor.concat(model.walls).forEach(function (r) {
      minX = Math.min(minX, X(r[0])); maxX = Math.max(maxX, X(r[0] + r[2]));
      minZ = Math.min(minZ, Z(r[1])); maxZ = Math.max(maxZ, Z(r[1] + r[3]));
    });
    var cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2, radius = Math.hypot(maxX - minX, maxZ - minZ) / 2;

    // ---- lights: a soft sky, a warm low sun that throws long shadows, a cool fill from the other side
    scene.environment = studio(renderer);
    scene.add(new THREE.HemisphereLight(0xcfdcff, 0x4a3a2c, 0.28));
    var sun = new THREE.DirectionalLight(0xffe2bd, 1.35);
    sun.position.set(cx - radius * .8, radius * 1.25, cz + radius * .55);
    sun.target.position.set(cx, 0, cz);
    var big = renderer.capabilities.maxTextureSize >= 4096 && Math.min(screen.width, screen.height) > 700;
    sun.castShadow = true; sun.shadow.mapSize.set(big ? 4096 : 2048, big ? 4096 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.12; sun.shadow.radius = 3;
    var sc = sun.shadow.camera; sc.left = -radius * 1.1; sc.right = radius * 1.1; sc.top = radius * 1.1; sc.bottom = -radius * 1.1; sc.near = 1; sc.far = radius * 5;
    scene.add(sun, sun.target);
    var fill = new THREE.DirectionalLight(0x9db6ff, 0.35); fill.position.set(cx + radius, radius * .7, cz - radius); fill.target.position.set(cx, 0, cz); scene.add(fill, fill.target);

    var api_staged = null;
    // ---- geometry
    var wood = woodTexture();
    var tint = function (hex, rough) { var m = new THREE.MeshStandardMaterial({ roughness: rough, metalness: 0 }); m.color.setHex(hex).convertSRGBToLinear(); return m; };
    var floorMat = new THREE.MeshStandardMaterial({ map: wood, roughness: .42, metalness: 0 });
    var slabMat = tint(0x8793ad, .7);
    var wallMat = tint(0xbcae9b, .94);
    var capMat = tint(0x98a3bc, .55);
    var wallMats = [wallMat, wallMat, capMat, wallMat, wallMat, wallMat];   // box faces: +x -x +y -y +z -z

    var floorGroup = new THREE.Group(), wallsGroup = new THREE.Group(), roofGroup = new THREE.Group();
    scene.add(floorGroup, wallsGroup, roofGroup);
    model.floor.forEach(function (r) {
      var x = X(r[0]), z = Z(r[1]), w = r[2], d = r[3] * ratio;
      var g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x + w / 2, 0.01, z + d / 2);
      var p = g.attributes.position, uv = g.attributes.uv;                    // planks run on world coordinates, so rects line up
      for (var i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 34, p.getZ(i) / 34);
      var m = new THREE.Mesh(g, floorMat); m.receiveShadow = true; floorGroup.add(m);
      var s = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), slabMat); s.position.set(x + w / 2, -1.2, z + d / 2); s.receiveShadow = true; floorGroup.add(s);
    });
    var onFloor = function (px, pz) { return model.floor.some(function (f) { return px >= f[0] && px <= f[0] + f[2] && pz >= Z(f[1]) && pz <= Z(f[1] + f[3]); }); };
    var nearWalls = [], SILL = 0.3;
    var lower = function (k) { nearWalls.forEach(function (m) { m.scale.y = k; m.position.y = WALL_H * k / 2; }); };
    model.walls.forEach(function (r) {
      var x = X(r[0]), z = Z(r[1]), w = r[2], d = r[3] * ratio;
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, d), wallMats);
      m.position.set(x + w / 2, WALL_H / 2, z + d / 2); m.castShadow = true; m.receiveShadow = true; wallsGroup.add(m);
      // outer walls on the viewer's side drop to a low sill once the plan is open, so nothing hides behind them
      var flat = w >= d, mx = x + w / 2, mz = z + d / 2;
      var behind = flat ? onFloor(mx, z - 2) : onFloor(x - 2, mz), ahead = flat ? onFloor(mx, z + d + 2) : onFloor(x + w + 2, mz);
      if (behind && !ahead) nearWalls.push(m);
    });
    // staging: furniture sits on the floor layer, glass and light lines move with the walls
    if (window.Furnish) {
      var pc = function (r) { return [X(r[0]), Z(r[1]), r[2], r[3] * ratio]; };
      var staged = api_staged = Furnish(THREE, { rooms: opts.rooms, walls: model.walls.map(pc), floor: model.floor.map(pc), X: X, Z: Z, wallH: WALL_H });
      floorGroup.add(staged.furniture); wallsGroup.add(staged.shell);
      staged.lights.forEach(function (p) { var l = new THREE.PointLight(0xffc98a, 0.42, 34, 2); l.position.set(p[0], WALL_H * .85, p[1]); floorGroup.add(l); });
    }
    // roof: a slab over the footprint (floor and wall rectangles, grown a little for an overhang), with a darker fascia edge
    var roofMat = new THREE.MeshStandardMaterial({ color: 0x1c1b24, roughness: .9, transparent: true });
    var OVER = 1.6, ROOF_T = 2.4;
    model.floor.concat(model.walls).forEach(function (r) {
      var x = X(r[0]) - OVER, z = Z(r[1]) - OVER, w = r[2] + OVER * 2, d = r[3] * ratio + OVER * 2;
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, ROOF_T, d), roofMat); m.position.set(x + w / 2, ROOF_T / 2, z + d / 2);
      roofGroup.add(m);
    });
    roofGroup.visible = false;

    // a soft pool of shadow under the model so it sits in the scene instead of floating
    var sh = document.createElement('canvas'); sh.width = sh.height = 256;
    var sg = sh.getContext('2d'), gr = sg.createRadialGradient(128, 128, 20, 128, 128, 128);
    gr.addColorStop(0, 'rgba(0,0,0,.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); sg.fillStyle = gr; sg.fillRect(0, 0, 256, 256);
    var pool = new THREE.Mesh(new THREE.PlaneGeometry(radius * 3.4, radius * 3.4), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sh), transparent: true, depthWrite: false }));
    pool.rotation.x = -Math.PI / 2; pool.position.set(cx, -2.6, cz); scene.add(pool);

    // ---- exploded view: three layers (roof / walls / floor) that can be pulled apart and put back.
    //   roof 0..1 lifts the roof off; sep 0..1 drops the floor away from the walls; cut 0..1 collapses to the low cutaway
    //   the rest of the tour uses (walls shrink to cutaway height, floor returns, roof leaves).
    var stage = { roof: 0, sep: 0, cut: 1 };
    var LIFT = 30, DROP = 14;
    function applyStage() {
      var h = lerp(FULL_H, WALL_H, stage.cut);
      wallsGroup.scale.y = h / WALL_H;
      lower(lerp(1, SILL, stage.cut));
      floorGroup.position.y = -stage.sep * DROP * (1 - stage.cut);
      roofGroup.position.y = h + stage.roof * LIFT + stage.cut * 60;
      roofMat.opacity = 1 - stage.cut; roofGroup.visible = stage.cut < 0.999;
      var tr = stage.cut > 0.001; if (roofMat.transparent !== tr) { roofMat.transparent = tr; roofMat.needsUpdate = true; }   // opaque while whole, so it doesn't show its seams
      dirty = true; if (!raf) raf = requestAnimationFrame(frame);
    }
    function setStage(o) { Object.assign(stage, o); applyStage(); }

    lower(SILL);

    // ---- camera rig
    var rig = { yaw: 0, pitch: 1.2, dist: 100, tx: cx, ty: 0, tz: cz };
    var inset = { right: 0, bottom: 0 };            // room taken by the info panel; the model is centred in what is left
    var size = { w: 1, h: 1 };
    var dirty = true, animating = 0, raf = 0, onFrame = null, sized = false;
    var idleOn = false, idleRamp = 0, idleOff = 0, idleT0 = 0, idleLast = 0;
    var reduced = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

    function fitDist() {
      var aspect = size.w / size.h, vt = Math.tan(FOV * Math.PI / 360), ht = vt * aspect;
      var availW = size.w - inset.right, availH = size.h - inset.bottom;
      var scale = Math.min(availW / size.w, availH / size.h);          // the part of the screen that is actually free
      return (radius * 0.68) / (Math.min(vt, ht) * scale);
    }
    var presets = {
      block: function () { return { yaw: -0.74, pitch: 0.5, dist: fitDist() * 1.75, tx: cx, ty: 14, tz: cz }; },   // low and wide, to see the layers
      rest: function () { return { yaw: -0.62, pitch: 0.92, dist: fitDist(), tx: cx, ty: 0, tz: cz }; },
      top: function () { return { yaw: 0, pitch: 1.5, dist: fitDist() * 1.25, tx: cx, ty: 0, tz: cz }; },
      room: function (pt) {                                                // a close, low look into one room
        return { yaw: -0.3, pitch: 0.9, dist: Math.max(40, fitDist() * 0.42), tx: X(pt.x), ty: 2, tz: Z(pt.y) };   // above the wall tops, looking down in
      },
    };

    function apply() {
      var r = rig, cp = Math.cos(r.pitch);
      var yaw = r.yaw + idleOff;
      camera.position.set(r.tx + r.dist * cp * Math.sin(yaw), r.ty + r.dist * Math.sin(r.pitch), r.tz + r.dist * cp * Math.cos(yaw));
      camera.lookAt(r.tx, r.ty, r.tz);
      camera.near = Math.max(0.5, r.dist * 0.04); camera.far = r.dist * 6; camera.updateProjectionMatrix();
      camera.setViewOffset(size.w, size.h, inset.right / 2, inset.bottom / 2, size.w, size.h);   // slides the model clear of the panel
      camera.updateMatrixWorld();
    }

    function frame() {
      raf = 0;
      if (idleOn || idleRamp > 0.001) {                               // ease the sway in and out so starting or stopping never jerks
        var now = performance.now(), dt = Math.min(100, now - (idleLast || now)); idleLast = now;
        idleRamp = idleOn ? Math.min(1, idleRamp + dt / 1500) : Math.max(0, idleRamp - dt / 500);
        idleOff = idleRamp * 0.07 * Math.sin((now - idleT0) / 1000 * TAU / 26);   // small and slow: hotspots must stay easy to tap
        dirty = true;
      } else idleOff = 0;
      if (dirty) { apply(); renderer.render(scene, camera); dirty = false; if (onFrame) onFrame(); }
      if (animating || dirty || idleOn || idleRamp > 0.001) raf = requestAnimationFrame(frame);
    }
    function wake() { dirty = true; if (!raf) raf = requestAnimationFrame(frame); }

    function resize() {
      var w = container.clientWidth || innerWidth, h = container.clientHeight || innerHeight;
      if (w === size.w && h === size.h && sized) { wake(); return; }       // nothing changed: setSize would only blank the canvas
      size.w = w; size.h = h; sized = true;
      renderer.setSize(w, h, false); canvas.style.width = '100%'; canvas.style.height = '100%';
      camera.aspect = w / h;
      // setSize clears the canvas, so draw again right now instead of waiting for the next animation frame
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      dirty = true; frame();
    }

    // arcPeak (optional): the camera lifts to about that distance half-way, so a move from one room to another rises over the
    // whole plan and comes back down into the next room as ONE continuous motion, with no stop on the overview.
    function flyTo(target, ms, easing, arcPeak) {
      var to = typeof target === 'string' ? presets[target]() : target, from = Object.assign({}, rig), e = easing || ease.inOut;
      var bump = arcPeak ? Math.max(0, arcPeak - (from.dist + to.dist) / 2) : 0;
      return new Promise(function (done) {
        if (!ms || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { Object.assign(rig, to); wake(); return done(); }
        var t0 = performance.now(); animating++;
        (function step(now) {
          var t = Math.min(1, ((now || performance.now()) - t0) / ms), k = e(t);
          var hump = 4 * k * (1 - k);                                    // 0 at both ends, 1 half-way
          rig.yaw = angleLerp(from.yaw, to.yaw, k); rig.pitch = lerp(from.pitch, to.pitch, k) + (bump ? 0.16 * hump : 0); rig.dist = lerp(from.dist, to.dist, k) + bump * hump;
          rig.tx = lerp(from.tx, to.tx, k); rig.ty = lerp(from.ty, to.ty, k); rig.tz = lerp(from.tz, to.tz, k);
          dirty = true; if (!raf) raf = requestAnimationFrame(frame);
          if (t < 1) requestAnimationFrame(step); else { animating--; done(); }
        })();
      });
    }

    // The breakdown: assembled house -> roof lifts -> floor drops away from the walls -> a beat to read it -> everything settles
    // into the cutaway as the camera swings to the usual three-quarter view. One promise; skipExplode() jumps to the end.
    //   opts.rebuild: start from the cutaway and build the house back up first (a replay) instead of starting assembled.
    //   opts.onPhase(name): 'built' | 'roof' | 'layers' | 'plan', for captions.
    var skipping = false;
    function explode(opts) {
      opts = opts || {}; var fast = !!opts.fast || reduced, rebuild = !!opts.rebuild && !fast;
      var T = fast ? { build: 0, hold: 0, lift: 0, sep: 0, rest: 0, settle: 0 }
                   : { build: rebuild ? 1100 : 0, hold: 800, lift: 1500, sep: 1300, rest: 1100, settle: 1900 };
      skipping = false;
      var insFull = { right: inset.right, bottom: inset.bottom };           // room kept for the info panel once the plan is showing
      var to = presets.rest();                                               // the resting view is framed beside the panel, so measure it now
      if (!rebuild) { inset.right = 0; inset.bottom = 0; }                   // the breakdown has no panel: centre the model
      var from = Object.assign({}, rig), blk = presets.block();
      if (rebuild) setStage({ roof: 0, sep: 0, cut: 1 }); else { setStage({ roof: 0, sep: 0, cut: 0 }); Object.assign(rig, blk); from = Object.assign({}, blk); }
      var a = T.build, b = a + T.hold, c = b + T.lift, d = c + T.sep, e = d + T.rest, total = e + T.settle, phase = '';
      function say(n) { if (n !== phase) { phase = n; if (opts.onPhase) opts.onPhase(n); } }
      return new Promise(function (done) {
        if (!total) { setStage({ roof: 0, sep: 0, cut: 1 }); Object.assign(rig, to); wake(); return done(); }
        var t0 = performance.now(); animating++;
        function finish() { inset.right = insFull.right; inset.bottom = insFull.bottom; setStage({ roof: 1, sep: 1, cut: 1 }); Object.assign(rig, to); animating--; say('plan'); wake(); done(); }
        (function step(now) {
          if (skipping) return finish();
          var t = (now || performance.now()) - t0;
          if (t >= total) return finish();
          var g = function (x, y, z) { return z ? ease.inOut(Math.max(0, Math.min(1, (x - y) / z))) : (x >= y ? 1 : 0); };
          var build = T.build ? g(t, 0, T.build) : 1;                  // 0..1 while the house is rebuilt around the plan
          stage.roof = g(t, b, T.lift); stage.sep = g(t, c, T.sep);
          stage.cut = t < a ? 1 - build : g(t, e, T.settle);
          say(t < b ? 'built' : t < c ? 'roof' : t < e ? 'layers' : 'plan');
          // camera: (rebuild) fly to the wide view, then drift slowly while the layers part, then swing to the resting view
          var k = ease.inOut(stage.cut), drift = ease.out(Math.max(0, Math.min(1, (t - a) / Math.max(1, e - a))));
          var base = { yaw: blk.yaw + 0.22 * drift, pitch: blk.pitch + 0.1 * drift, dist: blk.dist * (1 + 0.04 * drift), tx: blk.tx, ty: blk.ty, tz: blk.tz };
          var cam = t < a ? { yaw: angleLerp(from.yaw, blk.yaw, build), pitch: lerp(from.pitch, blk.pitch, build), dist: lerp(from.dist, blk.dist, build),
                              tx: lerp(from.tx, blk.tx, build), ty: lerp(from.ty, blk.ty, build), tz: lerp(from.tz, blk.tz, build) } : base;
          if (t >= e) { rig.yaw = angleLerp(cam.yaw, to.yaw, k); rig.pitch = lerp(cam.pitch, to.pitch, k); rig.dist = lerp(cam.dist, to.dist, k);
                        rig.tx = lerp(cam.tx, to.tx, k); rig.ty = lerp(cam.ty, to.ty, k); rig.tz = lerp(cam.tz, to.tz, k); } else Object.assign(rig, cam);
          var f = t < a ? (rebuild ? 1 - build : 0) : t < e ? 0 : k;      // share of the panel inset: 1 = beside the panel, 0 = centred
          inset.right = insFull.right * f; inset.bottom = insFull.bottom * f;
          applyStage();
          requestAnimationFrame(step);
        })();
      });
    }

    // screen position (CSS px inside the container) of a point on the plan, e.g. a room hotspot
    function project(xp, yp, h) {
      var v = new THREE.Vector3(X(xp), h == null ? 1.2 : h, Z(yp)).project(camera);
      return { x: (v.x * .5 + .5) * size.w, y: (-v.y * .5 + .5) * size.h, visible: v.z < 1 };
    }

    // drag to look around the model (kept to a sensible range so it can't flip over)
    var drag = null;
    canvas.addEventListener('pointerdown', function (e) { if (!api.interactive) return; drag = { x: e.clientX, y: e.clientY, yaw: rig.yaw, pitch: rig.pitch }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return;
      rig.yaw = drag.yaw - (e.clientX - drag.x) * 0.006;
      rig.pitch = Math.min(1.45, Math.max(0.45, drag.pitch + (e.clientY - drag.y) * 0.004));
      wake();
    });
    var end = function () { drag = null; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);

    var api = {
      canvas: canvas, presets: presets, ease: ease, renderer: renderer, scene: scene, camera: camera,
      rig: function () { return Object.assign({}, rig); },
      setRig: function (r) { Object.assign(rig, typeof r === 'string' ? presets[r]() : r); wake(); },
      flyTo: flyTo, explode: explode, skipExplode: function () { skipping = true; }, setStage: setStage, stage: function () { return Object.assign({}, stage); },
      resize: resize, project: project, wake: wake,
      setInset: function (right, bottom) { inset.right = right || 0; inset.bottom = bottom || 0; wake(); },
      onFrame: function (fn) { onFrame = fn; },
      stats: function () { return { skipped: api_staged ? api_staged.skipped : [], walls: model.walls.length, floor: model.floor.length, radius: radius }; },
      dispose: function () { cancelAnimationFrame(raf); renderer.dispose(); canvas.remove(); },
    };
    var interactive = false;
    Object.defineProperty(api, 'interactive', { get: function () { return interactive; },
      set: function (v) { interactive = !!v; if (interactive && !idleOn && !reduced) { idleT0 = performance.now(); idleLast = 0; } idleOn = interactive && !reduced; wake(); } });
    resize();
    return api;
  }

  window.Unit3D = { supported: supported, create: create };
})();
