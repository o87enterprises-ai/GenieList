/* Unit3D: a 3D cutaway of a unit, built from the wall and floor rectangles that ingest/geometry.py read off the floor plan.
   Needs the global THREE (vendor/three.min.js, r128). Falls back gracefully: Unit3D.supported() is false without WebGL.

   World units: 1 unit = 1% of the plan image's width; x runs left to right, z runs top to bottom of the plan, y is up.
   The camera is a "rig": a point to look at, a yaw, a pitch and a distance. Moving between views is just animating
   those four numbers, which is what makes the transitions look like one continuous camera move. */
(function () {
  var TAU = Math.PI * 2;
  var FULL_H = 21;        // full ceiling height at the same scale (about 8 ft): the shell and roof of the exploded view
  var WALL_H = 13;        // about 5 ft at typical plan scale: a dollhouse cutaway, low enough to see into every room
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

  function woodTexture() {
    var c = document.createElement('canvas'); c.width = c.height = 256;
    var g = c.getContext('2d');
    g.fillStyle = '#7d5738'; g.fillRect(0, 0, 256, 256);
    for (var y = 0; y < 8; y++) for (var x = 0; x < 2; x++) {
      var t = (y * 37 + x * 71) % 19;
      g.fillStyle = 'hsl(' + (26 + t % 6) + ',' + (32 + t % 8) + '%,' + (30 + t % 8) + '%)';
      g.fillRect(x * 128 + (y % 2 ? 40 : 0) - 40, y * 32 + 1, 126, 30);
      g.fillRect(x * 128 + (y % 2 ? 40 : 0) + 88, y * 32 + 1, 126, 30);
    }
    g.globalAlpha = .12; g.strokeStyle = '#3b2412';
    for (var i = 0; i < 30; i++) { var yy = (i * 53) % 256; g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(80, yy + 3, 170, yy - 4, 256, yy + 1); g.stroke(); }
    var tex = new THREE.CanvasTexture(c); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
    return tex;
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

    // ---- lights: a soft sky, one warm key light that casts shadows from the walls onto the floor
    scene.add(new THREE.HemisphereLight(0xdfe6ff, 0x3a3550, 0.55));
    var sun = new THREE.DirectionalLight(0xffecd2, 0.8);
    sun.position.set(cx - radius * .7, radius * 1.6, cz + radius * .5);
    sun.target.position.set(cx, 0, cz);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006;
    var sc = sun.shadow.camera; sc.left = -radius * 1.1; sc.right = radius * 1.1; sc.top = radius * 1.1; sc.bottom = -radius * 1.1; sc.near = 1; sc.far = radius * 5;
    scene.add(sun, sun.target);

    // ---- geometry
    var wood = woodTexture();
    var floorMat = new THREE.MeshStandardMaterial({ map: wood, roughness: .78, metalness: 0 });
    var slabMat = new THREE.MeshStandardMaterial({ color: 0xaab4cc, roughness: .9 });
    var wallMat = new THREE.MeshStandardMaterial({ color: 0xc4c9d8, roughness: .92 });
    var capMat = new THREE.MeshStandardMaterial({ color: 0xeef0f7, roughness: .8 });
    var edgeMat = new THREE.LineBasicMaterial({ color: 0x8f98b0, transparent: true, opacity: .45 });
    var wallMats = [wallMat, wallMat, capMat, wallMat, wallMat, wallMat];   // box faces: +x -x +y -y +z -z

    var floorGroup = new THREE.Group(), wallsGroup = new THREE.Group(), roofGroup = new THREE.Group();
    scene.add(floorGroup, wallsGroup, roofGroup);
    model.floor.forEach(function (r) {
      var x = X(r[0]), z = Z(r[1]), w = r[2], d = r[3] * ratio;
      var g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x + w / 2, 0.01, z + d / 2);
      var p = g.attributes.position, uv = g.attributes.uv;                    // planks run on world coordinates, so rects line up
      for (var i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 22, p.getZ(i) / 22);
      var m = new THREE.Mesh(g, floorMat); m.receiveShadow = true; floorGroup.add(m);
      var s = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), slabMat); s.position.set(x + w / 2, -1.2, z + d / 2); s.receiveShadow = true; floorGroup.add(s);
    });
    model.walls.forEach(function (r) {
      var x = X(r[0]), z = Z(r[1]), w = r[2], d = r[3] * ratio;
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, WALL_H, d), wallMats);
      m.position.set(x + w / 2, WALL_H / 2, z + d / 2); m.castShadow = true; m.receiveShadow = true; wallsGroup.add(m);
      var edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), edgeMat); edges.position.copy(m.position); wallsGroup.add(edges);
    });
    // roof: a slab over the footprint (floor and wall rectangles, grown a little for an overhang), with a darker fascia edge
    var roofMat = new THREE.MeshStandardMaterial({ color: 0x5d5a66, roughness: .85, transparent: true });
    var roofEdge = new THREE.LineBasicMaterial({ color: 0x2c2a33, transparent: true, opacity: .6 });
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
      floorGroup.position.y = -stage.sep * DROP * (1 - stage.cut);
      roofGroup.position.y = h + stage.roof * LIFT + stage.cut * 60;
      roofMat.opacity = 1 - stage.cut; roofGroup.visible = stage.cut < 0.999;
      var tr = stage.cut > 0.001; if (roofMat.transparent !== tr) { roofMat.transparent = tr; roofMat.needsUpdate = true; }   // opaque while whole, so it doesn't show its seams
      roofEdge.opacity = roofMat.opacity * .6;
      dirty = true; if (!raf) raf = requestAnimationFrame(frame);
    }
    function setStage(o) { Object.assign(stage, o); applyStage(); }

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
      stats: function () { return { walls: model.walls.length, floor: model.floor.length, radius: radius }; },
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
