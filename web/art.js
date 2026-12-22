/* The ad designs, drawn on a canvas so they download as finished pictures. One set per site look:
   Director and Editorial are about the agent, Showcase is about one home. Layout and type are locked. */
window.GLArt = (function () {
  var FORMATS = [['square', 'Square post', 1080, 1080], ['tall', 'Tall post', 1080, 1350], ['story', 'Story', 1080, 1920], ['flyer', 'Print flyer', 2550, 3300]];
  var SANS = '"Inter Tight",system-ui,sans-serif', SERIF = '"Instrument Serif",Georgia,serif';
  var HEAVY = '"Archivo",system-ui,sans-serif', DIDONE = '"Bodoni Moda",Didot,Georgia,serif';

  var canvas = function (w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  var ink = function (g, text, x, y, font, color, align) { g.font = font; g.fillStyle = color; g.textAlign = align || 'left'; g.textBaseline = 'alphabetic'; g.fillText(text, x, y); };

  // the biggest size at which `text` fits `width`, never above `max`
  function size(g, text, make, width, max) { g.font = make(100); return Math.min(max, 100 * width / Math.max(1, g.measureText(text).width)); }

  // small spaced capitals; drawn letter by letter so every browser spaces them
  function tracked(g, text, x, y, px, color, align, font, space, maxW) {
    var t = String(text).toUpperCase(), gap, width, make = function () {
      g.font = font.replace('#', px.toFixed(1)); gap = px * space;
      width = t.split('').reduce(function (w, ch) { return w + g.measureText(ch).width + gap; }, -gap);
    };
    make();
    if (maxW && width > maxW) { px *= maxW / width; make(); }
    g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    var at = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
    for (var i = 0; i < t.length; i++) { g.fillText(t[i], at, y); at += g.measureText(t[i]).width + gap; }
  }

  function wrap(g, text, width, lines) {
    var words = String(text).split(/\s+/), out = [''];
    words.forEach(function (w) {
      var next = out[out.length - 1] ? out[out.length - 1] + ' ' + w : w;
      if (g.measureText(next).width > width && out[out.length - 1]) out.push(w); else out[out.length - 1] = next;
    });
    if (out.length > lines) { out = out.slice(0, lines); out[lines - 1] = out[lines - 1].replace(/[\s,.;:]*\S*$/, '') + '…'; }
    return out;
  }

  var grainTile = null;
  function grain(g, W, H, alpha) {
    if (!grainTile) {
      grainTile = canvas(220, 220);
      var t = grainTile.getContext('2d'), img = t.createImageData(220, 220);
      for (var i = 0; i < img.data.length; i += 4) { var v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
      t.putImageData(img, 0, 0);
    }
    g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(grainTile, 'repeat'); g.fillRect(0, 0, W, H); g.restore();
  }

  function fade(g, x, y, w, h, stops) {
    var l = g.createLinearGradient(0, y, 0, y + h);
    stops.forEach(function (s) { l.addColorStop(s[0], s[1]); });
    g.fillStyle = l; g.fillRect(x, y, w, h);
  }

  /* ---------------- photos ---------------- */
  // A headshot ready to stand in an ad: cut out of its backdrop, or feathered if the backdrop is busy.
  function portrait(source) {
    var c = canvas(source.width, source.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(source, 0, 0);
    var cut = false;
    try { cut = window.cutBackdrop(g, c.width, c.height); } catch (e) { cut = false; }
    if (!cut) {
      g.save(); g.globalCompositeOperation = 'destination-in';
      g.translate(c.width / 2, c.height * .52); g.scale(c.width * .56, c.height * .66);
      var m = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      m.addColorStop(.62, '#000'); m.addColorStop(.95, '#0000');
      g.fillStyle = m; g.fillRect(-3, -3, 6, 6); g.restore();
    }
    // trim to the figure, so its size in the ad does not depend on the empty space around it
    var d = g.getImageData(0, 0, c.width, c.height).data, x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (var y = 0; y < c.height; y += 2) for (var x = 0; x < c.width; x += 2) {
      if (d[(y * c.width + x) * 4 + 3] < 40) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    var out = canvas(Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    out.getContext('2d').drawImage(c, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    return out;
  }

  function mono(source) {
    var c = canvas(source.width, source.height), g = c.getContext('2d');
    g.drawImage(source, 0, 0);
    var img = g.getImageData(0, 0, c.width, c.height), d = img.data;
    for (var i = 0; i < d.length; i += 4) { var v = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11 - 128) * 1.16 + 131; d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(img, 0, 0);
    return c;
  }

  // the home's front with the sky keyed out, when that can be done cleanly
  function house(source) {
    var c = canvas(source.width, source.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(source, 0, 0);
    var mask = false;
    try { mask = window.cutSky(g, c.width, c.height); } catch (e) { mask = false; }
    return { image: mask ? c : source, mask: mask };
  }

  // stand the figure on `floor`, head at `head`, never wider than `maxW`
  function stand(g, img, cx, head, floor, maxW, shadow) {
    var h = floor - head, w = h * img.width / img.height;
    if (w > maxW) { w = maxW; h = w * img.height / img.width; }
    g.save();
    if (shadow) { g.shadowColor = shadow[0]; g.shadowBlur = shadow[1]; }
    g.drawImage(img, cx - w / 2, floor - h, w, h);
    g.restore();
  }

  function cover(g, img, x, y, w, h) {
    var k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
    g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
  }

  /* ---------------- Director: warm light, first name behind, one line in front ---------------- */
  function director(g, W, H, d, kind) {
    var u = W / 1080, pad = 70 * u, tall = H / W, first = d.name.split(/\s+/)[0];
    g.fillStyle = '#0d0807'; g.fillRect(0, 0, W, H);
    var low = g.createRadialGradient(W / 2, H * 1.06, 0, W / 2, H * 1.06, H * .8);
    low.addColorStop(0, '#7d2106'); low.addColorStop(.55, '#2c0d06'); low.addColorStop(1, '#0d080700');
    g.fillStyle = low; g.fillRect(0, 0, W, H);
    var cy = H * (tall > 1.5 ? .45 : .48), r = W * .64, sun = g.createRadialGradient(W / 2, cy, 0, W / 2, cy, r);
    [[0, '#ffd2a1'], [.2, '#ff9a45'], [.44, '#ff5a1f'], [.66, '#ff5a1f55'], [1, '#ff5a1f00']].forEach(function (s) { sun.addColorStop(s[0], s[1]); });
    g.fillStyle = sun; g.fillRect(0, 0, W, H);

    g.fillStyle = '#ff5a1f'; g.shadowColor = '#ff5a1f'; g.shadowBlur = 18 * u;
    g.beginPath(); g.arc(pad + 7 * u, 66 * u, 7 * u, 0, 7); g.fill(); g.shadowBlur = 0;
    ink(g, d.name, pad + 28 * u, 75 * u, '600 ' + 27 * u + 'px ' + SANS, '#f5ede5');
    ink(g, d.brokerage, W - pad, 75 * u, '400 ' + 27 * u + 'px ' + SANS, '#f5ede5b3', 'right');

    var make = function (px) { return '600 ' + px + 'px ' + SANS; };
    var px = size(g, first, make, W * .9, H * .3);
    g.font = make(px);
    var cap = g.measureText(first).actualBoundingBoxAscent;
    var high = Math.min(H * (tall > 1.5 ? .54 : tall > 1.1 ? .58 : .6), W * .88 * d.portrait.height / d.portrait.width);
    var top = Math.max(H * .12, H - high - cap * .68);
    ink(g, first, W / 2, top + cap, make(px), '#f5ede5', 'center');
    stand(g, d.portrait, W / 2, H - high, H, W * .88, ['#ff6a2666', 60 * u]);

    fade(g, 0, H * .6, W, H * .4, [[0, '#0d080700'], [.55, '#0d0807d9'], [1, '#0d0807']]);
    var flyer = kind === 'flyer' && d.about;
    var line = function (p) { return 'italic 400 ' + p + 'px ' + SERIF; };
    var lp = 108 * u, rows;
    var one = size(g, d.line, line, W - pad * 1.6, lp);
    if (one >= 76 * u) { lp = one; rows = [d.line]; }
    else {
      var wide = W - pad * 2;
      g.font = line(lp); rows = wrap(g, d.line, wide, 3);
      while (rows.length > 2 && lp > 60 * u) { lp -= 6 * u; g.font = line(lp); rows = wrap(g, d.line, wide, 3); }
      while (rows.length === 2 && wrap(g, d.line, wide * .94, 3).length === 2) { wide *= .94; rows = wrap(g, d.line, wide, 3); }
    }
    var foot = H - 130 * u, y = foot - 100 * u - (flyer ? 120 * u : 0) - (rows.length - 1) * lp * .96;
    g.save(); g.shadowColor = '#0d0807'; g.shadowBlur = 40 * u;
    rows.forEach(function (row, i) { ink(g, row, W / 2, y + i * lp * .96, line(lp), '#f5ede5', 'center'); });
    g.restore();
    if (flyer) {
      g.font = '400 ' + 24 * u + 'px ' + SANS;
      wrap(g, d.about, W * .72, 3).forEach(function (row, i) { ink(g, row, W / 2, foot - 140 * u + i * 36 * u, '400 ' + 24 * u + 'px ' + SANS, '#f5ede5cc', 'center'); });
    }

    g.fillStyle = '#f5ede533'; g.fillRect(pad, foot - 46 * u, W - pad * 2, Math.max(1, u));
    var phoneFont = '500 ' + 30 * u + 'px ' + SANS;
    g.font = phoneFont;
    var pw = g.measureText(d.phone).width + 64 * u, left = W - pad * 3 - pw;
    g.fillStyle = '#f5ede5'; g.beginPath(); g.roundRect(W - pad - pw, foot - 14 * u, pw, 68 * u, 34 * u); g.fill();
    ink(g, d.phone, W - pad - pw / 2, foot + 30 * u, phoneFont, '#0d0807', 'center');
    ink(g, 'REALTOR® · ' + d.brokerage, pad, foot + 12 * u, make(size(g, 'REALTOR® · ' + d.brokerage, make, left, 27 * u)), '#f5ede5');
    var towns = d.towns.slice(0, 4).join(' · ');
    if (towns) { var tf = function (p) { return 'italic 400 ' + p + 'px ' + SERIF; }; ink(g, towns, pad, foot + 52 * u, tf(size(g, towns, tf, left, 28 * u)), '#ff9a45'); }
    ink(g, 'Equal Housing Opportunity', W / 2, H - 22 * u, '400 ' + 17 * u + 'px ' + SANS, '#f5ede566', 'center');
    grain(g, W, H, .12);
  }

  /* ---------------- Editorial: monochrome, surname cut by the agent, hard bands ---------------- */
  function editorial(g, W, H, d, kind) {
    var u = W / 1080, pad = 64 * u, tall = H / W, words = d.name.split(/\s+/), last = words[words.length - 1].toUpperCase();
    var caps = '600 #px ' + HEAVY;
    g.fillStyle = '#eeece8'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#0e0e0e'; g.fillRect(0, 0, W, 66 * u);
    tracked(g, d.towns.slice(0, 3).join(' · ') || d.brokerage, pad, 42 * u, 19 * u, '#eeece8', 'left', caps, .2, W * .62);
    tracked(g, d.phone, W - pad, 42 * u, 19 * u, '#eeece8', 'right', caps, .2);
    tracked(g, d.name, W / 2, 128 * u, 30 * u, '#0e0e0e', 'center', '800 #px ' + HEAVY, .22, W - pad * 2);
    tracked(g, 'REALTOR® · ' + d.brokerage, W / 2, 168 * u, 17 * u, '#0e0e0e', 'center', caps, .34, W - pad * 2);

    var band = (kind === 'flyer' ? 330 : tall > 1.5 ? 320 : 210) * u, floor = H - band;
    // the surname is stretched to fill the width whatever its length
    var tallness = H * (tall > 1.5 ? .24 : tall > 1.1 ? .21 : .22), font = '900 200px ' + HEAVY;
    g.font = font;
    var m = g.measureText(last), ky = tallness / m.actualBoundingBoxAscent, kx = (W - pad) / m.width;
    var squeeze = Math.min(kx, ky * 1.35);
    ky = Math.min(ky, squeeze / .42);
    var top = H * (tall > 1.5 ? .2 : .22), cap = m.actualBoundingBoxAscent * ky;
    g.save(); g.translate(W / 2, top + cap); g.scale(squeeze, ky);
    ink(g, last, 0, 0, font, '#0e0e0e', 'center');
    g.restore();

    stand(g, d.grey, W / 2, top + cap * .52, floor, W * (tall > 1.5 ? .92 : .76), ['#00000040', 50 * u]);

    g.fillStyle = '#0e0e0e'; g.fillRect(0, floor, W, band);
    var big = '800 #px ' + HEAVY, y = floor + 84 * u;
    tracked(g, 'Buying. Selling.', pad, y, 38 * u, '#eeece8', 'left', big, .02);
    tracked(g, 'Exploring.', pad, y + 48 * u, 38 * u, '#bdbbb7', 'left', big, .02);
    var phoneFont = '800 ' + 38 * u + 'px ' + HEAVY;
    g.font = phoneFont;
    var pw = g.measureText(d.phone).width + 56 * u;
    g.fillStyle = '#eeece8'; g.fillRect(W - pad - pw, floor + 50 * u, pw, 88 * u);
    ink(g, d.phone, W - pad - pw / 2, floor + 108 * u, phoneFont, '#0e0e0e', 'center');
    if (band > 300 * u && d.about) {
      g.font = '400 ' + 24 * u + 'px ' + HEAVY;
      wrap(g, d.about, W - pad * 2, 3).forEach(function (row, i) { ink(g, row, pad, floor + 194 * u + i * 36 * u, '400 ' + 24 * u + 'px ' + HEAVY, '#bdbbb7'); });
    }
    tracked(g, 'Equal Housing Opportunity', W - pad, H - 22 * u, 13 * u, '#eeece877', 'right', caps, .2);
    grain(g, W, H, .16);
  }

  /* ---------------- Showcase: pale and airy, the street name behind the home ---------------- */
  function showcase(g, W, H, d, kind) {
    var u = W / 1080, pad = 70 * u, tall = H / W, p = d.home, img = d.house.image, mask = d.house.mask;
    var caps = '600 #px "Manrope",system-ui,sans-serif';
    fade(g, 0, 0, W, H, [[0, '#f4f5f6'], [.7, '#eceef0'], [1, '#eceef0']]);
    tracked(g, p.brokerage, W / 2, (kind === 'card' ? 62 : 74) * u, 22 * u, '#14161c', 'center', '400 #px ' + DIDONE, .32, W - pad * 2);
    var kickerY = kind === 'card' ? 106 * u : H * (tall > 1.5 ? .12 : .13);
    tracked(g, 'Just listed · ' + p.city + ', ' + p.state, W / 2, kickerY, 20 * u, '#6b707b', 'center', caps, .45, W - pad * 2);

    var word = p.word.toUpperCase(), make = function (px) { return '600 ' + px + 'px ' + DIDONE; };
    var px = size(g, word, make, W * .92, H * .25);
    g.font = make(px);
    var cap = g.measureText(word).actualBoundingBoxAscent, wordW = g.measureText(word).width, top = kickerY + 34 * u;
    ink(g, word, W / 2, top + cap, make(px), '#14161c', 'center');

    var foot = (kind === 'flyer' ? 440 : kind === 'card' ? 150 : 300) * u;
    if (mask) {
      var hw = kind === 'card' ? W : Math.max(W * (tall > 1.5 ? 1.9 : tall > 1.1 ? 1.4 : 1.12), H * .72 * img.width / img.height), hh = hw * img.height / img.width, left = (W - hw) / 2;
      // lower the home until no more than a quarter of the street name is hidden
      var covered = function (y) {
        var hit = 0, all = 0;
        for (var a = top + cap * .1; a < top + cap; a += cap / 24) for (var b = (W - wordW) / 2; b < (W + wordW) / 2; b += wordW / 80) {
          var mx = Math.floor((b - left) / hw * mask.w), my = Math.floor((a - y) / hh * mask.h);
          all++; if (my >= 0 && my < mask.h && mx >= 0 && mx < mask.w && mask.d[(my * mask.w + mx) * 4 + 3] > 128) hit++;
        }
        return hit / all;
      };
      var y = H - hh - (kind === 'card' ? H * .14 : 0);
      while (y < H * .5 && covered(y) > .25) y += 8 * u;
      g.drawImage(img, left, y, hw, hh);
    } else {
      var y0 = top + cap + 54 * u;
      g.save(); g.shadowColor = '#14161c55'; g.shadowBlur = 60 * u; g.shadowOffsetY = 24 * u; g.fillStyle = '#d9dce0'; g.fillRect(pad * .6, y0, W - pad * 1.2, H - y0); g.restore();
      cover(g, img, pad * .6, y0, W - pad * 1.2, H - y0);
    }

    var rise = (kind === 'card' ? 90 : 170) * u;
    fade(g, 0, H - foot - rise, W, foot + rise, [[0, '#0b0e1c00'], [kind === 'card' ? .4 : .45, '#0b0e1cd0'], [1, '#0b0e1cfa']]);
    var base = H - foot + (kind === 'card' ? 52 : 70) * u;
    var serif = function (s) { return '400 ' + s + 'px ' + DIDONE; };
    var price = '$' + Number(p.price).toLocaleString('en-US');
    g.font = serif(58 * u);
    var priceW = g.measureText(price).width;
    ink(g, price, W - pad, base, serif(58 * u), '#fff', 'right');
    ink(g, p.address, pad, base, serif(size(g, p.address, serif, W - pad * 2 - priceW - 40 * u, 52 * u)), '#fff');
    if (kind !== 'card') tracked(g, p.city + ', ' + p.state + ' ' + (p.zip || ''), pad, base + 46 * u, 17 * u, '#ffffffcc', 'left', caps, .24, W * .45);
    if (kind !== 'card') tracked(g, p.beds + ' bed · ' + p.baths + ' bath · ' + Number(p.sqft).toLocaleString('en-US') + ' sq ft', W - pad, base + 46 * u, 17 * u, '#ffffffcc', 'right', caps, .2, W * .45);
    if (kind === 'card') {
      var small = function (text, x, align) { tracked(g, text, x, H - 36 * u, 15 * u, '#ffffffd9', align, caps, .18, W * .46); };
      small(p.city + ' · ' + p.beds + ' bed · ' + p.baths + ' bath · ' + Number(p.sqft).toLocaleString('en-US') + ' sq ft', pad, 'left');
      small(p.name + ' · ' + p.phone, W - pad, 'right');
      return;
    }
    if (kind === 'flyer' && p.blurb) {
      var bf = '400 ' + 30 * u + 'px ' + DIDONE;
      g.font = bf;
      wrap(g, p.blurb, W - pad * 2, 3).forEach(function (row, i) { ink(g, row, pad, base + 120 * u + i * 44 * u, bf, '#ffffffe6'); });
    }
    g.fillStyle = '#ffffff33'; g.fillRect(pad, H - 118 * u, W - pad * 2, Math.max(1, u));
    var who = [p.name, p.brokerage].filter(Boolean).join(' · ');
    g.font = serif(32 * u);
    var phoneW = g.measureText(p.phone).width;
    ink(g, p.phone, W - pad, H - 68 * u, serif(32 * u), '#fff', 'right');
    ink(g, who, pad, H - 68 * u, serif(size(g, who, serif, W - pad * 2 - phoneW - 40 * u, 32 * u)), '#fff');
    ink(g, 'Equal Housing Opportunity', pad, H - 28 * u, '400 ' + 16 * u + 'px "Manrope",system-ui,sans-serif', '#ffffff80');
  }

  /* ---------------- postcards: 6 x 4 inches with bleed, 300 dots to the inch ---------------- */
  function directorCard(g, W, H, d) {
    var u = W / 1875, pad = 110 * u, first = d.name.split(/\s+/)[0];
    g.fillStyle = '#0d0807'; g.fillRect(0, 0, W, H);
    var sun = g.createRadialGradient(W * .73, H * .55, 0, W * .73, H * .55, W * .5);
    [[0, '#ffd2a1'], [.2, '#ff9a45'], [.44, '#ff5a1f'], [.68, '#ff5a1f44'], [1, '#ff5a1f00']].forEach(function (s) { sun.addColorStop(s[0], s[1]); });
    g.fillStyle = sun; g.fillRect(0, 0, W, H);
    var make = function (px) { return '600 ' + px + 'px ' + SANS; };
    ink(g, first, pad, H * .38, make(size(g, first, make, W * .56, H * .3)), '#f5ede5');
    stand(g, d.portrait, W * .74, H * .2, H, W * .46, ['#ff6a2666', 60 * u]);
    var line = function (px) { return 'italic 400 ' + px + 'px ' + SERIF; }, lp = 118 * u, rows;
    var wide = W * .46;
    g.font = line(lp); rows = wrap(g, d.line, wide, 3);
    while (rows.length === 2 && wrap(g, d.line, wide * .94, 3).length === 2) { wide *= .94; rows = wrap(g, d.line, wide, 3); }
    rows.forEach(function (row, i) { ink(g, row, pad, H * .52 + i * lp * .98, line(lp), '#f5ede5'); });
    ink(g, d.name + ' · ' + d.brokerage, pad, H - 220 * u, '500 ' + 40 * u + 'px ' + SANS, '#f5ede5cc');
    var pf = '500 ' + 48 * u + 'px ' + SANS; g.font = pf;
    var pw = g.measureText(d.phone).width + 100 * u;
    g.fillStyle = '#f5ede5'; g.beginPath(); g.roundRect(pad, H - 180 * u, pw, 104 * u, 52 * u); g.fill();
    ink(g, d.phone, pad + pw / 2, H - 111 * u, pf, '#0d0807', 'center');
    grain(g, W, H, .12);
  }

  function editorialCard(g, W, H, d) {
    var u = W / 1875, pad = 110 * u, words = d.name.split(/\s+/), last = words[words.length - 1].toUpperCase();
    g.fillStyle = '#eeece8'; g.fillRect(0, 0, W, H);
    var font = '900 200px ' + HEAVY; g.font = font;
    var m = g.measureText(last), cap = H * .34, ky = cap / m.actualBoundingBoxAscent, kx = Math.min((W - pad * 1.4) / m.width, ky * 1.35);
    ky = Math.min(ky, kx / .42);
    g.save(); g.translate(W / 2, H * .14 + cap); g.scale(kx, ky); ink(g, last, 0, 0, font, '#0e0e0e', 'center'); g.restore();
    var band = 240 * u;
    stand(g, d.grey, W / 2, H * .26, H - band, W * .56, ['#00000040', 50 * u]);
    g.fillStyle = '#0e0e0e'; g.fillRect(0, H - band, W, band);
    var caps = '800 #px ' + HEAVY;
    tracked(g, d.name, pad, H - band + 112 * u, 46 * u, '#eeece8', 'left', caps, .12, W * .55);
    tracked(g, 'Buying. Selling. Exploring.', pad, H - band + 176 * u, 30 * u, '#bdbbb7', 'left', '600 #px ' + HEAVY, .2, W * .55);
    var pf = '800 ' + 54 * u + 'px ' + HEAVY; g.font = pf;
    var pw = g.measureText(d.phone).width + 80 * u;
    g.fillStyle = '#eeece8'; g.fillRect(W - pad - pw, H - band + 66 * u, pw, 124 * u);
    ink(g, d.phone, W - pad - pw / 2, H - band + 148 * u, pf, '#0e0e0e', 'center');
    grain(g, W, H, .16);
  }

  // a drawing context that swaps the design's colours for the chosen colourway as it paints
  function tinted(c, look, palette) {
    var g = c.getContext('2d'), P = window.GLPalettes, m = P.map(look, palette || P.chosen(look));
    if (!m) return g;
    var swap = function (v) { return typeof v === 'string' ? P.colour(m, v) : v; };
    ['fillStyle', 'strokeStyle', 'shadowColor'].forEach(function (key) {
      var own = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, key);
      Object.defineProperty(g, key, { configurable: true, get: function () { return own.get.call(g); }, set: function (v) { own.set.call(g, swap(v)); } });
    });
    ['createLinearGradient', 'createRadialGradient'].forEach(function (key) {
      g[key] = function () {
        var grad = CanvasRenderingContext2D.prototype[key].apply(g, arguments), add = grad.addColorStop.bind(grad);
        grad.addColorStop = function (at, v) { add(at, swap(v)); };
        return grad;
      };
    });
    return g;
  }

  var CARDS = { director: directorCard, editorial: editorialCard, showcase: function (g, W, H, d) { showcase(g, W, H, d, 'card'); } };
  function card(look, data) {
    var c = canvas(1875, 1275);
    CARDS[look](tinted(c, look), c.width, c.height, data);
    return c;
  }

  // message on the left, address on the right, room for a stamp
  function cardBack(data, note, to) {
    var c = canvas(1875, 1275), g = c.getContext('2d'), pad = 120, h = data.home;
    var who = h ? h : data;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    var serif = function (px) { return 'italic 400 ' + px + 'px ' + SERIF; }, sans = function (px, w) { return (w || 400) + ' ' + px + 'px ' + SANS; };
    var message = note || (h ? 'Just listed near you: ' + h.address + '. Come and see it.' : 'Thinking about your next move? I’d be glad to talk it through.');
    g.font = serif(74);
    wrap(g, message, 860, 6).forEach(function (row, i) { ink(g, row, pad, 220 + i * 84, serif(74), '#14101c'); });
    ink(g, who.name, pad, 920, sans(48, 600), '#14101c');
    ink(g, 'REALTOR® · ' + who.brokerage, pad, 980, sans(36), '#4a4458');
    ink(g, who.phone, pad, 1046, sans(48, 500), '#14101c');
    ink(g, 'Equal Housing Opportunity. Not intended to solicit homes already listed.', pad, 1165, sans(24), '#6c667a');
    g.fillStyle = '#14101c22'; g.fillRect(1080, 120, 3, 1035);
    g.strokeStyle = '#14101c55'; g.lineWidth = 2; g.setLineDash([10, 8]); g.strokeRect(1535, 120, 220, 260); g.setLineDash([]);
    ink(g, 'Stamp', 1645, 262, sans(30), '#6c667a', 'center');
    [to.name, to.street, [to.city, to.state].filter(Boolean).join(', ') + ' ' + (to.zip || '')].forEach(function (row, i) {
      var f = function (px) { return sans(px, 500); };
      ink(g, row, 1150, 700 + i * 66, f(size(g, row, f, 620, 46)), '#000');
    });
    return c;
  }

  var LOOKS = { director: director, editorial: editorial, showcase: showcase };

  // the type each look needs, loaded before anything is drawn
  var fonts = null;
  function ready() {
    return fonts || (fonts = new Promise(function (res, rej) {
      var link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Archivo:wght@400;600;800;900&family=Bodoni+Moda:opsz,wght@14,600;24,400&family=Manrope:wght@400;600&display=swap';
      link.onload = res; link.onerror = rej;
      document.head.appendChild(link);
    }).then(function () {
      return Promise.all(['600 40px "Inter Tight"', '500 40px "Inter Tight"', '400 40px "Inter Tight"', 'italic 400 40px "Instrument Serif"', '400 40px "Archivo"', '600 40px "Archivo"', '800 40px "Archivo"',
        '900 40px "Archivo"', '400 40px "Bodoni Moda"', '600 40px "Bodoni Moda"', '400 40px "Manrope"', '600 40px "Manrope"'].map(function (f) { return document.fonts.load(f); }));
    }).catch(function () { fonts = null; throw new Error('The lettering for the designs could not load. Check your connection and try again.'); }));
  }

  function draw(look, format, data, palette) {
    var c = canvas(format[2], format[3]);
    LOOKS[look](tinted(c, look, palette), c.width, c.height, data, format[0]);
    return c;
  }

  return { formats: FORMATS, ready: ready, draw: draw, card: card, cardBack: cardBack, portrait: portrait, mono: mono, house: house };
})();
