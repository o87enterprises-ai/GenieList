/* Editorial: fills the locked layout from the same agent profile Director uses. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var all = function (s) { return document.querySelectorAll(s); };
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var base = new URL(window.siteData(window.SITE_DATA || new URLSearchParams(location.search).get('data'), '../director/profile.json'), location.href);
  var assets = new URL(window.SITE_ASSETS || '../../template/', location.href);
  var get = function (u) { return fetch(u).then(function (r) { return r.json(); }); };
  var asset = function (src) { return new URL(src, assets).href; };

  function figure(src, name) {
    var box = $('.figure'), canvas = box.querySelector('canvas');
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

  function homes(list) {
    var photos = [], fronts = [];
    list.forEach(function (x) {
      var L = x.L, p = L.property, unit = L.units[Object.keys(L.units)[0]];
      fronts.push(asset(L.building.image));
      unit.rooms.forEach(function (r) { if (r.photos[0]) photos.push(asset(r.photos[0].src)); });

      var card = el('a', 'home rise'); card.target = '_top';
      card.href = window.webLink(x.entry.page, base) + '?data=' + encodeURIComponent(x.data.href);
      var frame = el('div', 'frame'), img = el('img'); img.src = asset(L.building.image); img.alt = p.address; img.loading = 'lazy'; frame.appendChild(img);
      var info = el('div', 'info'), dl = el('dl');
      info.appendChild(el('h3', '', p.address));
      info.appendChild(el('p', 'city', p.city + ', ' + p.state + ' ' + (p.zip || '')));
      [['Bed', p.beds], ['Bath', p.baths], ['Sq ft', Number(p.sqft).toLocaleString('en-US')]].forEach(function (f) {
        var d = el('div'); d.appendChild(el('dt', '', f[0])); d.appendChild(el('dd', '', f[1])); dl.appendChild(d);
      });
      info.appendChild(dl);
      info.appendChild(el('p', 'price', '$' + Number(p.price).toLocaleString('en-US')));
      info.appendChild(el('span', 'btn', 'View home'));
      card.appendChild(frame); card.appendChild(info); $('.homes').appendChild(card);
    });
    if (!list.length) all('#work,a[href="#work"]').forEach(function (n) { n.remove(); });
    return { photos: photos, fronts: fronts };
  }

  function fill(P) {
    var A = P.agent, areas = P.areas || [], services = P.services || [];
    var word = P.wordmark || A.name.trim().split(/\s+/).pop();
    var text = { word: word, name: A.name, title: A.title, brokerage: A.brokerage, signline: A.title + ' · ' + A.brokerage,
      areaLine: areas.slice(0, 3).join('  ·  '), areaHead: areas[0] ? areas[0] + ' & nearby' : '' };
    all('[data-t]').forEach(function (n) { if (n.dataset.t !== 'about') n.textContent = text[n.dataset.t] || ''; });
    document.title = A.name + ' · ' + A.brokerage;
    all('[data-phone]').forEach(function (n) { n.textContent = A.phone; n.href = 'tel:' + A.phone.replace(/[^\d+]/g, ''); });

    word.split('').forEach(function (c, i) { var s = el('span', '', c); s.style.transitionDelay = (i * 55) + 'ms'; $('h1').appendChild(s); });
    $('h1').setAttribute('aria-label', A.name);

    // every line on the page is the agent's own wording; the stacked ones are the agent's own service names, never invented slogans
    var three = services.slice(0, 3).map(function (s) { return s.name + '.'; });
    three.forEach(function (t, i) { if (i) $('.creed').appendChild(el('br')); $('.creed').appendChild(document.createTextNode(t + ' ')); });
    $('.words h2').textContent = (P.headline || [])[1] || '';

    var say = $('.say'); say.textContent = '';
    String(P.about || '').split(/\s+/).forEach(function (w) { say.appendChild(el('span', '', w)); say.appendChild(document.createTextNode(' ')); });
    if (!P.about) $('.story').remove();

    var run = $('.run');
    for (var k = 0; k < 4; k++) areas.forEach(function (a) { var s = el('span', '', a); if (k) s.setAttribute('aria-hidden', 'true'); run.appendChild(s); });
    if (!areas.length) $('.marquee').remove();

    var cards = Promise.all((P.listings || []).map(function (entry) {
      var u = new URL(entry.data, base);
      return get(u.href).then(function (L) { return { L: L, entry: entry, data: u }; });
    })).then(function (list) {
      var found = homes(list), pics = found.photos;
      services.forEach(function (s, i) {
        var li = el('li', 'rise');
        li.style.transitionDelay = (i * 90) + 'ms';
        if (pics.length) { var img = el('img'); img.src = pics[i % pics.length]; img.alt = ''; img.loading = 'lazy'; li.appendChild(img); }
        li.appendChild(el('i', '', ('0' + (i + 1)).slice(-2))); li.appendChild(el('h3', '', s.name)); li.appendChild(el('p', '', s.text));
        $('.band ol').appendChild(li);
      });
      var shot = pics[4] || pics[0] || found.fronts[0];
      if (shot && $('.story')) $('.story img').src = shot; else if ($('.story figure')) $('.story figure').remove();
    });

    return Promise.all([cards, A.portrait ? figure(new URL(A.portrait, base).href, A.name) : $('.figure').remove()]);
  }

  function motion() {
    var seen = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px' });
    all('.rise').forEach(function (n) { seen.observe(n); });
    // a fully clipped element never counts as visible, so watch its section instead
    var wipe = $('.wipe');
    if (wipe) new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { wipe.classList.add('in'); o.disconnect(); } }, { threshold: .2 }).observe(wipe.parentNode);
    if (still) return;

    var stage = $('.stage'), run = $('.run'), say = $('.say'), pic = $('.story img'), y = scrollY, raf = 0;
    function tick() {
      raf = 0;
      var target = scrollY, h = innerHeight;
      y += (target - y) * .12;
      if (y < h * 1.3) stage.style.setProperty('--y', y.toFixed(1));
      if (run && run.isConnected) run.style.setProperty('--x', (-(y * .4) % (run.scrollWidth / 4)).toFixed(1) + 'px');
      if (say && say.isConnected) {
        var r = say.getBoundingClientRect(), k = (h * .92 - r.top) / (r.height + h * .2);
        for (var i = 0; i < say.children.length; i++) say.children[i].classList.toggle('on', i < k * say.children.length);
      }
      if (pic && pic.isConnected) { var b = pic.parentNode.getBoundingClientRect(); pic.style.setProperty('--p', ((b.top + b.height / 2 - h / 2) / h).toFixed(3)); }
      if (Math.abs(target - y) > .5) wake();
    }
    function wake() { if (!raf) raf = requestAnimationFrame(tick); }
    addEventListener('scroll', wake, { passive: true }); addEventListener('resize', wake);
    wake();
  }

  // the word always spans the page, whatever the agent's surname is
  function fit() {
    var phone = innerWidth <= 800;
    [['h1', .94, .6], ['.ghost', .96, 1], ['.mark b', 0, 0]].forEach(function (f) {
      var n = $(f[0]); if (!f[1]) return;
      n.style.fontSize = '';
      var r = document.createRange(); r.selectNodeContents(n);
      var size = parseFloat(getComputedStyle(n).fontSize), wide = r.getBoundingClientRect().width;
      var max = f[0] === 'h1' ? $('.stage').clientHeight * (phone ? .5 : .66) : innerHeight * f[2];
      if (wide) n.style.fontSize = Math.min(max, size * innerWidth * f[1] / wide) + 'px';
    });
  }

  get(base.href).then(fill).then(function () {
    motion();
    return document.fonts.load('900 100px Archivo').then(function () { return document.fonts.ready; });
  }).then(function () {
    fit(); addEventListener('resize', fit);
    requestAnimationFrame(function () { document.body.classList.add('ready'); window.__siteReady = true; });
  });
})();
