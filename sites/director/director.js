/* Director: fills the locked layout from the agent's profile and the listings they have. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var base = new URL(window.siteData(window.SITE_DATA || new URLSearchParams(location.search).get('data'), 'profile.json'), location.href);
  // listing paths are written relative to the tour page, so resolve them the way the tour does
  var assets = new URL(window.SITE_ASSETS || '../../template/', location.href);
  var get = function (u) { return fetch(u).then(function (r) { return r.json(); }); };
  var photos = [];

  function portrait(src, name) {
    var box = $('.portrait'), canvas = box.querySelector('canvas');
    canvas.setAttribute('aria-label', name);
    return new Promise(function (done) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () {
        canvas.width = img.naturalWidth; canvas.height = img.naturalHeight;
        var ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        var cut = false;
        try { cut = window.cutBackdrop(ctx, canvas.width, canvas.height); } catch (e) { cut = false; }
        box.classList.toggle('feather', !cut);
        done();
      };
      img.onerror = function () { box.remove(); done(); };
      img.src = src;
    });
  }

  function fill(P) {
    var A = P.agent;
    var text = { name: A.name, title: A.title, brokerage: A.brokerage, intro: P.intro, line1: P.headline[0], line2: P.headline[1], signline: A.title + ' · ' + A.brokerage };
    document.querySelectorAll('[data-t]').forEach(function (n) { n.textContent = text[n.dataset.t] || ''; });
    document.title = A.name + ' · ' + A.brokerage;
    var phone = $('[data-phone]'); phone.textContent = A.phone; phone.href = 'tel:' + A.phone.replace(/[^\d+]/g, '');

    var say = $('.say');
    String(P.about || '').split(/\s+/).forEach(function (w) { say.appendChild(el('span', '', w)); say.appendChild(document.createTextNode(' ')); });
    if (!P.about) $('.about').remove();

    var run = $('.run');
    for (var k = 0; k < 3; k++) (P.areas || []).forEach(function (a) { var s = el('span', '', a); if (k) s.setAttribute('aria-hidden', 'true'); run.appendChild(s); });
    if (!(P.areas || []).length) $('.marquee').remove();

    (P.services || []).forEach(function (s, i) {
      var li = el('li', 'rise');
      li.appendChild(el('i', '', ('0' + (i + 1)).slice(-2))); li.appendChild(el('h3', '', s.name)); li.appendChild(el('p', '', s.text));
      $('.services ol').appendChild(li);
    });

    var cards = Promise.all((P.listings || []).map(function (entry) {
      var u = new URL(entry.data, base);
      return get(u.href).then(function (L) { return { L: L, entry: entry, data: u }; });
    })).then(function (list) {
      list.forEach(function (x) {
        var L = x.L, p = L.property, unit = L.units[Object.keys(L.units)[0]];
        var a = el('a', 'card rise'); a.target = '_top';
        a.href = window.webLink(x.entry.page, base) + '?data=' + encodeURIComponent(x.data.href);
        var frame = el('div', 'frame'), img = el('img'); img.src = new URL(L.building.image, assets).href; img.alt = p.address; img.loading = 'lazy';
        frame.appendChild(img); frame.appendChild(el('b', '', 'View home'));
        var meta = el('div', 'meta'), left = el('div'), right = el('div', 'price', '$' + Number(p.price).toLocaleString('en-US'));
        left.appendChild(el('h3', '', p.address)); left.appendChild(el('p', '', p.city + ', ' + p.state + ' · ' + p.beds + ' bed · ' + p.baths + ' bath · ' + Number(p.sqft).toLocaleString('en-US') + ' sq ft'));
        meta.appendChild(left); meta.appendChild(right); a.appendChild(frame); a.appendChild(meta); $('.cards').appendChild(a);
        unit.rooms.forEach(function (r) { if (r.photos[0]) photos.push(new URL(r.photos[0].src, assets).href); });
      });
      if (!list.length) document.querySelectorAll('#work,a[href="#work"]').forEach(function (n) { n.remove(); });
    });

    return Promise.all([cards, A.portrait ? portrait(new URL(A.portrait, base).href, A.name) : $('.portrait').remove()]);
  }

  function motion() {
    var seen = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.rise').forEach(function (n) { seen.observe(n); });

    var nav = $('.nav'), hero = $('.hero'), run = $('.run'), say = $('.say'), y = scrollY, mx = 0, my = 0, tx = 0, ty = 0, raf = 0;
    function tick() {
      raf = 0;
      var target = scrollY, h = innerHeight;
      y = still ? target : y + (target - y) * .12; mx += (tx - mx) * .06; my += (ty - my) * .06;
      nav.classList.toggle('stuck', target > 40);
      if (!still) {
        if (y < h * 1.3) { hero.style.setProperty('--y', y.toFixed(1)); hero.style.setProperty('--mx', mx.toFixed(3)); hero.style.setProperty('--my', my.toFixed(3)); }
        if (run && run.isConnected) run.style.setProperty('--x', (-(y * .35) % (run.scrollWidth / 3)).toFixed(1) + 'px');
        if (say && say.isConnected) {
          var r = say.getBoundingClientRect(), k = (h * .9 - r.top) / (r.height + h * .25);
          for (var i = 0; i < say.children.length; i++) say.children[i].classList.toggle('on', i < k * say.children.length);
        }
        document.querySelectorAll('.card img').forEach(function (img) {
          var b = img.parentNode.getBoundingClientRect();
          if (b.bottom > 0 && b.top < h) img.style.setProperty('--p', ((b.top + b.height / 2 - h / 2) / h).toFixed(3));
        });
      }
      if (Math.abs(target - y) > .5 || Math.abs(tx - mx) > .004 || Math.abs(ty - my) > .004) wake();
    }
    function wake() { if (!raf) raf = requestAnimationFrame(tick); }
    addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake);
    addEventListener('pointermove', function (e) { if (e.pointerType !== 'mouse') return; tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; wake(); }, { passive: true });
    wake();

    // a photo from the listing follows the pointer over each service
    var peek = $('.peek'), img = peek.querySelector('img');
    document.querySelectorAll('.services li').forEach(function (li, i) {
      li.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'mouse' || !photos.length) return; img.src = photos[i % photos.length]; peek.classList.add('on'); });
      li.addEventListener('pointermove', function (e) { peek.style.setProperty('--px', Math.min(e.clientX + 36, innerWidth * .7 - 330) + 'px'); peek.style.setProperty('--py', (e.clientY - 180) + 'px'); });
      li.addEventListener('pointerleave', function () { peek.classList.remove('on'); });
    });
  }

  // each headline line fills its own share of the width, however long the agent's words are
  function fit() {
    var phone = innerWidth <= 800;
    [['.back', .93, .46], ['.front', .62, .12]].forEach(function (f) {
      var n = $(f[0]);
      n.style.fontSize = ''; if (phone && f[0] === '.front') return;
      n.style.width = 'max-content';
      var size = parseFloat(getComputedStyle(n).fontSize), wide = n.offsetWidth;
      n.style.width = ''; n.style.fontSize = Math.min(innerHeight * f[2], size * innerWidth * f[1] / wide) + 'px';
    });
  }

  get(base.href).then(fill).then(function () {
    motion();
    return document.fonts.ready;
  }).then(function () {
    fit(); addEventListener('resize', fit);
    requestAnimationFrame(function () { document.body.classList.add('ready'); window.__siteReady = true; });
  });
})();
