/* Showcase: fills the locked layout from one listing.json (the same file the tour plays). */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var source = window.siteData(window.SITE_DATA || new URLSearchParams(location.search).get('data'), '../../template/listing.json');
  var base = new URL(source, location.href);
  // listing paths are written relative to the tour page, so resolve them the way the tour does
  var assets = new URL(window.SITE_ASSETS || '../../template/', location.href);
  var url = function (p) { return new URL(p, assets).href; };

  var mask = null;                                    // the cut-out's pixels, used to place it against the word

  function hero(L) {
    var canvas = $('.house canvas'), img = new Image();
    return new Promise(function (done) {
      img.onload = function () {
        var c = L.building.crop || { x: 0, y: 0, w: 100, h: 100 };
        var sx = img.naturalWidth * c.x / 100, sy = img.naturalHeight * c.y / 100, sw = img.naturalWidth * c.w / 100, sh = img.naturalHeight * c.h / 100;
        canvas.width = Math.round(sw); canvas.height = Math.round(sh);
        var ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
        var line = false;
        try { line = cutSky(ctx, canvas.width, canvas.height); } catch (e) { line = false; }
        if (line === false) $('.house').classList.add('framed'); else mask = line;
        done();
      };
      img.onerror = done;
      img.crossOrigin = 'anonymous';
      img.src = url(L.building.image);
    });
  }

  function photo(src, alt, cls) {
    var f = el('div', 'frame wipe' + (cls ? ' ' + cls : '')), i = el('img');
    i.src = url(src); i.alt = alt; i.loading = 'lazy';
    f.appendChild(i); return f;
  }

  function fill(L) {
    var P = L.property, A = L.agent, unit = L.units[Object.keys(L.units)[0]];
    var money = '$' + Number(P.price).toLocaleString('en-US');
    var text = {
      brokerage: A.brokerage, kicker: P.type + ' · ' + P.city + ', ' + P.state, address: P.address, cityline: P.city + ', ' + P.state + ' ' + P.zip,
      price: money, specline: P.beds + ' bed · ' + P.baths + ' bath · ' + Number(P.sqft).toLocaleString('en-US') + ' sq ft',
      agent: A.name, agentline: A.title + ' · ' + A.brokerage, legal: (P.mls ? 'MLS ' + P.mls + ' · ' : '') + 'Equal Housing Opportunity'
    };
    document.querySelectorAll('[data-t]').forEach(function (n) { n.textContent = text[n.dataset.t] || ''; });
    document.title = P.address + ' · ' + A.brokerage;
    var phone = $('[data-phone]'); phone.textContent = A.phone; phone.href = 'tel:' + A.phone.replace(/[^\d+]/g, '');

    var word = $('.word'), w = (L.site && L.site.word) || bigWord(P.address);
    word.setAttribute('aria-label', w);
    w.split('').forEach(function (ch, i) { var s = el('span', '', ch); s.style.setProperty('--i', i); s.setAttribute('aria-hidden', 'true'); word.appendChild(s); });

    var say = $('.say'), words = String(P.blurb || '').split(/\s+/);
    say.textContent = '';
    words.forEach(function (t) { say.appendChild(el('span', '', t)); say.appendChild(document.createTextNode(' ')); });

    [['Square feet', Number(P.sqft).toLocaleString('en-US')], ['Bedrooms', P.beds], ['Baths', P.baths], ['Built', P.built]].forEach(function (f) {
      if (f[1] == null) return;
      var d = el('div', 'rise'); d.appendChild(el('dd', '', f[1])); d.appendChild(el('dt', '', f[0])); $('.figures').appendChild(d);
    });

    var inside = unit.rooms.filter(function (r) { return r.plan && r.photos.length; });
    var rank = function (r) { var i = [/living|great/i, /kitchen/i, /bed|primary/i, /dining/i].findIndex(function (re) { return re.test(r.name); }); return i < 0 ? 9 : i; };
    inside.slice().sort(function (a, b) { return rank(a) - rank(b); }).slice(0, 3).forEach(function (r) {
      var fig = el('figure', 'room');
      fig.appendChild(photo(r.photos[0].src, r.name, 'main'));
      var cap = el('figcaption', 'rise'); cap.appendChild(el('div', 'name', r.name)); if (r.size) cap.appendChild(el('span', 'size', r.size));
      fig.appendChild(cap);
      var other = r.photos[2] || r.photos[1];
      if (other) fig.appendChild(photo(other.src, r.name + ', second view', 'side'));
      $('.room-list').appendChild(fig);
    });

    inside.filter(function (r) { return r.size; }).forEach(function (r) { var li = el('li', '', r.name); li.appendChild(el('small', '', r.size)); $('.sizes').appendChild(li); });
    $('[data-tour]').target = '_top';
    $('[data-tour]').href = L.tourUrl ? window.webLink(L.tourUrl, base) : '../../template/index.html?data=' + encodeURIComponent(base.href);

    var outside = [];
    unit.rooms.filter(function (r) { return !r.plan; }).forEach(function (r) { r.photos.forEach(function (p) { outside.push([p.src, r.name]); }); });
    outside.filter(function (p) { return p[0] !== L.building.image; }).slice(0, 6).forEach(function (p) { $('.track').appendChild(photo(p[0], p[1])); });
    if (!outside.length) $('.strip').remove();
    if (!outside.length && !(P.features || []).length) document.querySelectorAll('#setting,a[href="#setting"]').forEach(function (n) { n.remove(); });
    (P.features || []).forEach(function (f, i) { var li = el('li', 'rise'); li.appendChild(el('i', '', ('0' + (i + 1)).slice(-2))); li.appendChild(el('span', '', f)); $('.features').appendChild(li); });

    plan(unit);
  }

  // The approved 3D floor plan: it assembles itself the first time it scrolls into view.
  function plan(unit) {
    var stage = $('.stage');
    if (!unit.plan.model || !window.Unit3D || !Unit3D.supported()) { $('#plan').remove(); return; }
    new IntersectionObserver(function (es, io) {
      if (!es[0].isIntersecting) return;
      io.disconnect();
      var api = Unit3D.create(stage, unit.plan.model, { rooms: unit.rooms }), busy = true;
      var frame = function () { api.resize(); if (!busy) fitPlan(api, stage, unit.plan.model); };
      addEventListener('resize', frame);
      api.explode({ fast: still }).then(function () { busy = false; frame(); api.interactive = matchMedia('(pointer: fine)').matches; });
    }, { threshold: .45 }).observe(stage);
  }

  // pull the camera back until the whole plan is inside the stage, whatever its shape
  function fitPlan(api, stage, model) {
    var view = api.presets.rest(), tries = 0;
    view.dist *= .9;
    (function step() {
      api.setRig(view);
      requestAnimationFrame(function () { requestAnimationFrame(function () {
        var W = stage.clientWidth, H = stage.clientHeight, out = model.floor.some(function (f) {
          return [[f[0], f[1]], [f[0] + f[2], f[1]], [f[0], f[1] + f[3]], [f[0] + f[2], f[1] + f[3]]].some(function (c) {
            return [0, 11.5].some(function (h) { var p = api.project(c[0], c[1], h); return p.x < W * .02 || p.x > W * .98 || p.y < H * .03 || p.y > H * .97; });
          });
        });
        if (out && tries++ < 24) { view.dist *= 1.05; step(); }
      }); });
    })();
  }

  function motion() {
    var seen = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.rise,.wipe').forEach(function (n) {
      // a fully clipped box never "intersects", so watch the wipe's parent instead
      if (!n.classList.contains('wipe')) return seen.observe(n);
      new IntersectionObserver(function (es, io) { if (es[0].isIntersecting) { n.classList.add('in'); io.disconnect(); } }, { rootMargin: '0px 0px -12% 0px' }).observe(n.closest('.room, .strip'));
    });

    var nav = $('.nav'), say = $('.say'), strip = $('.strip'), y = scrollY, raf = 0;
    function tick() {
      raf = 0;
      var target = scrollY, h = innerHeight;
      y = still ? target : y + (target - y) * .12;
      nav.classList.toggle('stuck', target > 40);
      var night = $('#plan') && $('#plan').getBoundingClientRect();
      nav.classList.toggle('night', !!night && night.top < 40 && night.bottom > 40);
      if (!still) {
        if (y < h * 1.3) document.querySelector('.hero').style.setProperty('--y', y.toFixed(1));
        var r = say.getBoundingClientRect(), spans = say.children, k = (h * .88 - r.top) / (r.height + h * .3);
        for (var i = 0; i < spans.length; i++) spans[i].classList.toggle('on', i < k * spans.length);
        document.querySelectorAll('.frame img').forEach(function (img) {
          var b = img.parentNode.getBoundingClientRect();
          if (b.bottom > 0 && b.top < h) img.style.setProperty('--p', ((b.top + b.height / 2 - h / 2) / h).toFixed(3));
        });
        if (strip && strip.isConnected) {
          var s = strip.getBoundingClientRect(), t = strip.firstElementChild, over = Math.max(0, t.scrollWidth - strip.clientWidth);
          var q = Math.max(0, Math.min(1, (h - s.top) / (h + s.height)));
          t.style.setProperty('--x', (-over * q).toFixed(1) + 'px');
        }
      }
      if (Math.abs(target - y) > .5) raf = requestAnimationFrame(tick);
    }
    var wake = function () { if (!raf) raf = requestAnimationFrame(tick); };
    addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake); wake();
  }

  fetch(base.href).then(function (r) { return r.json(); }).then(function (L) {
    fill(L); motion();
    return Promise.all([hero(L), document.fonts.ready]);
  }).then(function () {
    var word = $('.word'), fit = function () {           // any street name fills the same width
      word.style.fontSize = '';
      var spans = word.children, wide = spans[spans.length - 1].offsetLeft + spans[spans.length - 1].offsetWidth - spans[0].offsetLeft;
      word.style.fontSize = parseFloat(getComputedStyle(word).fontSize) * innerWidth * .93 / wide + 'px';
    };
    // Move the cut-out down until no more than a quarter of the word is hidden, so the street name always reads.
    var place = function () {
      var house = $('.house'); if (!mask) return;
      var heroH = $('.hero').clientHeight, W = house.offsetWidth, H = W * mask.h / mask.w, left = (innerWidth - W) / 2;
      var spans = word.children, x0 = spans[0].offsetLeft, x1 = spans[spans.length - 1].offsetLeft + spans[spans.length - 1].offsetWidth;
      var y0 = word.offsetTop + word.offsetHeight * .18, y1 = word.offsetTop + word.offsetHeight * .82;
      var covered = function (top) {
        var hit = 0, all = 0;
        for (var y = y0; y < y1; y += (y1 - y0) / 24) for (var x = x0; x < x1; x += (x1 - x0) / 80) {
          var mx = Math.floor((x - left) / W * mask.w), my = Math.floor((y - top) / H * mask.h);
          all++; if (my >= 0 && my < mask.h && mx >= 0 && mx < mask.w && mask.d[(my * mask.w + mx) * 4 + 3] > 128) hit++;
        }
        return hit / all;
      };
      var top = heroH - H - (innerWidth <= 800 ? 80 : 0), max = heroH * .42;
      while (top < max && covered(top) > .25) top += 6;
      house.style.top = top + 'px'; house.style.bottom = 'auto';
    };
    var lay = function () { fit(); place(); };
    lay(); addEventListener('resize', lay);
    requestAnimationFrame(function () { document.body.classList.add('ready'); window.__siteReady = true; });
  });
})();
