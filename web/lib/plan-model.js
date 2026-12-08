/* Floor plan pixels -> wall and floor boxes for the 3D view. A browser port of ingest/geometry.py:
   thick dark bars are walls, gaps along a wall (doors, windows) are bridged, and whatever the outside cannot reach is floor.
   Works on a greyscale array so it can be tested without a browser. Returns null when the result is not believable. */
(function (root) {
  // keep a pixel when at least `need` of the pixels in [i - before, i + after] along one axis are set
  function pass(m, W, H, horiz, before, after, all) {
    var out = new Uint8Array(m.length), n = horiz ? W : H, lines = horiz ? H : W, step = horiz ? 1 : W;
    var sum = new Int32Array(n + 1);
    for (var l = 0; l < lines; l++) {
      var base = horiz ? l * W : l;
      for (var i = 0; i < n; i++) sum[i + 1] = sum[i] + m[base + i * step];
      for (var j = 0; j < n; j++) {
        var a = Math.max(0, j - before), b = Math.min(n, j + after + 1), c = sum[b] - sum[a];
        out[base + j * step] = (all ? c === before + after + 1 : c > 0) ? 1 : 0;   // beyond the edge counts as empty
      }
    }
    return out;
  }
  var erode = function (m, W, H, w, h) { return pass(pass(m, W, H, true, w >> 1, (w - 1) >> 1, true), W, H, false, h >> 1, (h - 1) >> 1, true); };
  var dilate = function (m, W, H, w, h) { return pass(pass(m, W, H, true, (w - 1) >> 1, w >> 1, false), W, H, false, (h - 1) >> 1, h >> 1, false); };
  var open = function (m, W, H, w, h) { return dilate(erode(m, W, H, w, h), W, H, w, h); };
  var close = function (m, W, H, w, h) { return erode(dilate(m, W, H, w, h), W, H, w, h); };

  // visit each connected group of set pixels
  function components(m, W, H, fn) {
    var seen = new Uint8Array(m.length), stack = new Int32Array(m.length);
    for (var s = 0; s < m.length; s++) {
      if (!m[s] || seen[s]) continue;
      var top = 0, group = [], edge = false; stack[top++] = s; seen[s] = 1;
      while (top) {
        var p = stack[--top], x = p % W, y = (p - x) / W; group.push(p);
        if (!x || !y || x === W - 1 || y === H - 1) edge = true;
        if (x > 0 && m[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[top++] = p - 1; }
        if (x < W - 1 && m[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[top++] = p + 1; }
        if (y > 0 && m[p - W] && !seen[p - W]) { seen[p - W] = 1; stack[top++] = p - W; }
        if (y < H - 1 && m[p + W] && !seen[p + W]) { seen[p + W] = 1; stack[top++] = p + W; }
      }
      fn(group, edge);
    }
  }

  // boolean mask -> rectangles in percent: runs along x, identical runs stacked along y, at 1/step resolution
  function rects(m, W, H, step) {
    var w = Math.floor(W / step), h = Math.floor(H / step), out = [], open_ = new Map();
    var pc = function (v, of) { return Math.round(v * step / of * 10000) / 100; };
    for (var y = 0; y <= h; y++) {
      var runs = new Set(), start = -1;
      for (var x = 0; x <= w && y < h; x++) {
        var on = false;
        if (x < w) {
          var c = 0;
          for (var dy = 0; dy < step; dy++) for (var dx = 0; dx < step; dx++) c += m[(y * step + dy) * W + x * step + dx];
          on = c * 2 >= step * step;
        }
        if (on && start < 0) start = x;
        if (!on && start >= 0) { runs.add(start + ':' + x); start = -1; }
      }
      open_.forEach(function (y0, k) {
        if (runs.has(k)) return;
        var p = k.split(':').map(Number);
        out.push([pc(p[0], W), pc(y0, H), pc(p[1] - p[0], W), pc(y - y0, H)]); open_.delete(k);
      });
      runs.forEach(function (k) { if (!open_.has(k)) open_.set(k, y); });
    }
    return out;
  }

  function planModel(grey, W, H) {
    var dark = new Uint8Array(W * H), i;
    for (i = 0; i < dark.length; i++) dark[i] = grey[i] < 100 ? 1 : 0;
    var walls = open(dark, W, H, 7, 7);
    components(walls, W, H, function (g) { if (g.length < 400) g.forEach(function (p) { walls[p] = 0; }); });

    var v = close(walls, W, H, 1, 260), hz = close(walls, W, H, 260, 1), closed = new Uint8Array(W * H);
    for (i = 0; i < closed.length; i++) closed[i] = v[i] | hz[i] | walls[i];
    closed = close(closed, W, H, 9, 9);
    var sealed = dilate(closed, W, H, 29, 29), free = new Uint8Array(W * H), outside = new Uint8Array(W * H);
    for (i = 0; i < free.length; i++) free[i] = sealed[i] ? 0 : 1;
    components(free, W, H, function (g, edge) { if (edge) g.forEach(function (p) { outside[p] = 1; }); });
    outside = dilate(outside, W, H, 29, 29);
    var floor = new Uint8Array(W * H);
    for (i = 0; i < floor.length; i++) floor[i] = !outside[i] && !walls[i] ? 1 : 0;
    floor = open(floor, W, H, 5, 5);

    var area = 0; for (i = 0; i < floor.length; i++) area += floor[i];
    var model = { size: [W, H], walls: rects(walls, W, H, 3), floor: rects(floor, W, H, 3) };
    // same plausibility test as ingest: with too little floor or too few walls the flat plan is the better tour
    if (area < 0.25 * W * H || model.walls.length < 4) return null;
    return model;
  }

  root.planModel = planModel;
})(typeof window !== 'undefined' ? window : globalThis);
