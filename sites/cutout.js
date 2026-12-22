// A design's words come from the address in its link, so they are only read from this site, and only web links
// among them are followed. Anything else could run script here.
window.siteData = function (src, fallback) {
  try { if (src && new URL(src, location.href).origin === location.origin) return src; } catch (e) { /* not an address */ }
  return fallback;
};
window.webLink = function (to, base) {
  try { var u = new URL(to, base); if (u.protocol === 'https:' || u.protocol === 'http:') return u.href; } catch (e) { /* not an address */ }
  return '#';
};
// Cut a headshot out of a flat studio backdrop. Returns false (nothing changed) if the backdrop isn't flat.
window.cutBackdrop = function(ctx, w, h) {
  var img = ctx.getImageData(0, 0, w, h), d = img.data, n = w * h;
  var at = function (i) { return [d[i * 4], d[i * 4 + 1], d[i * 4 + 2], d[i * 4 + 3]]; };
  var a = at(0), b = at(w - 1);
  if (a[3] < 20 && b[3] < 20) return true;                                   // already a cut-out
  var bg = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  var dist = function (i) { var o = i * 4; return Math.max(Math.abs(d[o] - bg[0]), Math.abs(d[o + 1] - bg[1]), Math.abs(d[o + 2] - bg[2])); };
  var flat = 0; for (var x = 0; x < w; x++) if (dist(x) < 22) flat++;
  if (flat < w * .85) return false;
  var seen = new Uint8Array(n), queue = new Int32Array(n), head = 0, tail = 0;
  var push = function (i) { if (!seen[i] && dist(i) < 20) { seen[i] = 1; queue[tail++] = i; } };
  for (var t = 0; t < w; t++) push(t);
  for (var s = 0; s < h; s++) { push(s * w); push(s * w + w - 1); }
  while (head < tail) { var p = queue[head++], px = p % w; if (px) push(p - 1); if (px < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < n - w) push(p + w); }
  // soften the few pixels around the backdrop (hair) and take the backdrop's colour back out of them
  var edge = Uint8Array.from(seen);
  for (var ring = 1; ring <= 4; ring++) {
    var next = Uint8Array.from(edge);
    for (var i = 0; i < n; i++) if (!edge[i] && ((i % w && edge[i - 1]) || (i % w < w - 1 && edge[i + 1]) || (i >= w && edge[i - w]) || (i < n - w && edge[i + w]))) {
      next[i] = 1;
      var alpha = Math.max(0, Math.min(1, (dist(i) - 12) / 70));
      if (alpha < 1) { var o = i * 4; for (var c = 0; c < 3; c++) d[o + c] = alpha ? Math.max(0, Math.min(255, (d[o + c] - bg[c] * (1 - alpha)) / alpha)) : 0; d[o + 3] = Math.round(255 * alpha); }
    }
    edge = next;
  }
  for (var j = 0; j < n; j++) if (seen[j]) d[j * 4 + 3] = 0;
  ctx.putImageData(img, 0, 0);
  return true;
};

// "11490 SW Crown Dr #2" -> "Crown"
window.bigWord = function (address) {
  var words = String(address).replace(/#.*$|\b(unit|apt|suite)\b.*$/i, '').split(/\s+/).filter(function (w) {
    return w && !/^\d|^(n|s|e|w|ne|nw|se|sw|north|south|east|west)\.?$|^(st|street|dr|drive|ave|avenue|rd|road|ln|lane|ct|court|way|blvd|pl|place|cir|circle|ter|terrace|hwy|loop|pkwy)\.?$/i.test(w);
  });
  return words.sort(function (a, b) { return b.length - a.length; })[0] || 'Home';
};

// Key out a blue or white sky so the giant word sits behind the building and trees.
// Returns false (photo is then shown framed, untouched) when the sky can't be separated cleanly.
window.cutSky = function (ctx, w, h) {
  var img = ctx.getImageData(0, 0, w, h), d = img.data, n = w * h;
  var score = new Float32Array(n), seen = new Uint8Array(n), queue = new Int32Array(n), head = 0, tail = 0;
  for (var i = 0; i < n; i++) {
    var r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], max = Math.max(r, g, b), min = Math.min(r, g, b);
    var blue = b > 135 && b >= g - 4 && b > r + 12 ? Math.min(1, (b - r - 12) / 30) : 0;
    var cloud = max > 190 && max - min < 34 && b >= r - 6 ? Math.min(1, (max - 190) / 25) : 0;
    score[i] = Math.max(blue, cloud);
  }
  var push = function (i) { if (!seen[i] && score[i] > .15) { seen[i] = 1; queue[tail++] = i; } };
  for (var x = 0; x < w; x++) push(x);
  var top = tail / w;
  while (head < tail) {
    var p = queue[head++], px = p % w;
    if (px) push(p - 1); if (px < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < n - w && p < n * .7) push(p + w);
  }
  // sky showing through leaves: not connected to the top, but unmistakably blue and high in the frame
  for (var k = 0; k < n * .45; k++) { var o = k * 4; if (!seen[k] && score[k] > .6 && d[o + 2] > 165 && d[o + 2] > d[o] + 25) { seen[k] = 1; tail++; } }
  if (top < .4 || tail < n * .04 || tail > n * .6) return false;
  for (var j = 0; j < n; j++) if (seen[j]) d[j * 4 + 3] = Math.round(255 * (1 - score[j]));
  for (var e = 0; e < n; e++) {                    // take the blue halo off edges that border the keyed sky
    if (seen[e]) continue;
    var ex = e % w, near = 0;
    for (var s = 1; s <= 3 && !near; s++) near = (ex >= s && seen[e - s]) || (ex < w - s && seen[e + s]) || (e >= s * w && seen[e - s * w]) || (e < n - s * w && seen[e + s * w]);
    if (!near) continue;
    var c = e * 4, tint = Math.max(0, Math.min(1, (d[c + 2] - d[c] + 6) / 40));
    d[c + 2] = Math.min(d[c + 2], Math.round((d[c] + d[c + 1]) / 2)); d[c + 3] = Math.round(255 * (1 - .75 * tint));
  }
  for (var q = 0, fade = Math.round(h * .14); q < w * fade; q++) d[q * 4 + 3] *= Math.pow(Math.floor(q / w) / fade, 1.5);
  ctx.putImageData(img, 0, 0);
  return { w: w, h: h, d: d };
};
