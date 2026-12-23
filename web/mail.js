/* The Mail tile: pick a neighborhood or bring your own list, and get print-ready postcards. Demo only for now. */
window.GLMail = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el, studio = window.GLStudio;
  var MAX = 100, CARD = [1875, 1275];                 // 6 x 4 inches with bleed, 300 dots to the inch
  var LEAFLET = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';
  var map = null, circle = null, loading = null, addresses = [], subjects = [], wired = false;

  function leaflet() {
    return loading || (loading = new Promise(function (res, rej) {
      var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = LEAFLET + '.css';
      css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = '';
      var js = document.createElement('script'); js.src = LEAFLET + '.js';
      js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; js.crossOrigin = '';
      js.onload = res; js.onerror = function () { loading = null; rej(new Error('The map could not load. You can still upload a list.')); };
      document.head.appendChild(css); document.head.appendChild(js);
    }));
  }

  var radius = function () { return Number($('mailRadius').value); };

  function place(at, zoom) {
    if (!circle) circle = L.circle(at, { radius: radius(), color: '#8f6df0', fillOpacity: .18 }).addTo(map);
    circle.setLatLng(at).setRadius(radius());
    if (zoom) map.fitBounds(circle.getBounds());
    $('mailFind').disabled = false;
  }

  function showMap() {
    return leaflet().then(function () {
      if (map) return map.invalidateSize();
      map = L.map('map', { scrollWheelZoom: false }).setView([39.5, -98.35], 4);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
      map.on('click', function (e) { place(e.latlng); });
    }).catch(function (e) { $('map').hidden = true; app.say(e.message, true); });
  }

  function goTo(e) {
    e.preventDefault();
    var q = e.target.elements.q.value.trim();
    if (!q || !map) return;
    app.say('Looking…');
    fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (hits) {
      if (!hits.length) return app.say('That place was not found. Try a street with the town.', true);
      app.say('Tap the map to move the circle.');
      place(L.latLng(+hits[0].lat, +hits[0].lon), true);
    }).catch(function () { app.say('The search could not run. Are you online?', true); });
  }

  function find() {
    var c = circle.getLatLng(), go = $('mailFind');
    go.disabled = true; app.say('Finding homes in the circle…');
    var q = '[out:json][timeout:25];nwr(around:' + radius() + ',' + c.lat.toFixed(6) + ',' + c.lng.toFixed(6) + ')["addr:housenumber"]["addr:street"];out tags center 600;';
    var ask = function (host) {
      return fetch('https://' + host + '/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(15000) }).then(function (r) {
        if (!r.ok) throw new Error('The address service is busy. Wait a minute and try again.');
        return r.json();
      });
    };
    // the free service is often busy, so a second public copy of it is the fallback
    ask('overpass-api.de').catch(function () { return ask('overpass.kumi.systems'); }).then(function (v) {
      var rows = v.elements.filter(function (n) { var t = n.tags; return !t.shop && !t.amenity && !t.office; }).map(function (n) {
        var t = n.tags, unit = t['addr:unit'] ? ' #' + t['addr:unit'] : '';
        return { name: 'Current Resident', street: t['addr:housenumber'] + ' ' + t['addr:street'] + unit,
          city: t['addr:city'] || '', state: t['addr:state'] || '', zip: t['addr:postcode'] || '' };
      });
      // the free map often leaves off the town: fill it in from the neighbors
      var common = function (k) { var n = {}; rows.forEach(function (r) { if (r[k]) n[r[k]] = (n[r[k]] || 0) + 1; }); return Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0] || ''; };
      var fill = { city: common('city'), state: common('state'), zip: common('zip') };
      rows.forEach(function (r) { Object.keys(fill).forEach(function (k) { r[k] = r[k] || fill[k]; }); });
      take(rows, rows.length ? 'Check the town and ZIP before printing; the free map can miss them.' : 'The free map has no addresses here. Upload a list instead.');
    }).catch(function (e) { app.say(/Timeout|Abort|Syntax/.test(e.name) ? 'The free address service is busy right now. Try again in a minute, or upload a list instead.' : e.message || 'The address search could not run.', true); }).finally(function () { go.disabled = false; });
  }

  function parseCsv(text) {
    var rows = [], row = [], cell = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (quoted) { if (ch !== '"') cell += ch; else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else if (ch === '"') quoted = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (cell || row.length) { row.push(cell); rows.push(row); } row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function upload(file) {
    file.text().then(function (text) {
      var rows = parseCsv(text.replace(/^﻿/, ''));
      var head = (rows.shift() || []).map(function (h) { return h.trim().toLowerCase(); });
      var col = function (re) { for (var i = 0; i < head.length; i++) if (re.test(head[i])) return i; return -1; };
      var at = { name: col(/^(full ?)?name$|owner|resident/), street: col(/street|address/), city: col(/city|town/), state: col(/^state$|^st$/), zip: col(/zip|postal/) };
      if (at.street < 0 || at.city < 0) throw new Error('The first row needs column names, including Address and City.');
      take(rows.map(function (r) {
        var v = function (k) { return at[k] < 0 ? '' : String(r[at[k]] || '').trim(); };
        return { name: v('name') || 'Current Resident', street: v('street'), city: v('city'), state: v('state'), zip: v('zip') };
      }).filter(function (r) { return r.street; }), '');
    }).catch(function (e) { app.say(e.message, true); });
  }

  function take(rows, note) {
    var seen = {};
    addresses = rows.filter(function (r) { var k = (r.street + r.zip).toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; })
      .sort(function (a, b) { return a.street.replace(/^\d+\s*/, '').localeCompare(b.street.replace(/^\d+\s*/, '')) || parseInt(a.street, 10) - parseInt(b.street, 10); });
    var found = addresses.length;
    addresses = addresses.slice(0, MAX);
    app.say((found > MAX ? 'Found ' + found + '; keeping the first ' + MAX + '. ' : '') + note);
    list();
  }

  function list() {
    var ul = $('mailList'); ul.textContent = '';
    $('mailMake').hidden = !addresses.length;
    $('mailCount').textContent = addresses.length + (addresses.length === 1 ? ' address' : ' addresses');
    addresses.forEach(function (r, i) {
      var li = el('li'), who = el('div', r.street);
      who.appendChild(el('small', [r.city, r.state, r.zip].filter(Boolean).join(' ') || 'No town'));
      li.appendChild(who);
      var del = el('button', 'Remove', 'link'); del.type = 'button';
      del.onclick = function () { addresses.splice(i, 1); list(); };
      li.appendChild(del); ul.appendChild(li);
    });
  }

  var chosen = function () { return subjects[Number($('mailAbout').value)] || subjects[0]; };
  var look = function () { return $('mailLook').value; };

  function looks() {
    var sel = $('mailLook'); sel.textContent = '';
    chosen().looks.forEach(function (l) { var o = el('option', l.charAt(0).toUpperCase() + l.slice(1)); o.value = l; sel.appendChild(o); });
    preview();
  }

  var example = { name: 'Current Resident', street: '123 Example Street', city: 'Your Town', state: 'OR', zip: '97000' };
  function preview() {
    var l = look(), s = chosen();
    studio.data(s).then(function (d) {
      if (l !== look() || s !== chosen()) return;
      $('mailFront').src = GLArt.card(l, d).toDataURL('image/jpeg', .85);
      $('mailBack').src = GLArt.cardBack(d, $('mailNote').value, addresses[0] || example).toDataURL('image/jpeg', .85);
    }).catch(function (e) { app.say(e.message, true); });
  }

  // one list is one use, whether it leaves as postcards or as a spreadsheet
  var listKey = function () { return addresses.length + ':' + addresses.slice(0, 3).map(function (r) { return r.street + r.zip; }).join('|'); };
  function make() {
    var go = $('mailPdf'), note = $('mailNote').value, rows = addresses.slice();
    go.disabled = true; app.say('Making ' + rows.length + ' postcards…');
    return studio.data(chosen()).then(function (d) {
      return GLPdf.jpeg(GLArt.card(look(), d)).then(function (front) {
        var pages = [];
        return rows.reduce(function (p, who, i) {
          return p.then(function () { return GLPdf.jpeg(GLArt.cardBack(d, note, who)); }).then(function (back) {
            pages.push({ jpeg: front, w: CARD[0], h: CARD[1] }, { jpeg: back, w: CARD[0], h: CARD[1] });
            if (i % 10 === 9) app.say('Making postcards… ' + (i + 1) + ' of ' + rows.length);
          });
        }, Promise.resolve()).then(function () {
          studio.save(GLPdf.make(pages, 450, 306), 'genielist-postcards.pdf');
          app.say('Done. Print two-sided on 6 × 4 card, or send the file to a print shop.');
        });
      });
    }).catch(function (e) { app.say(e.message, true); return e.message; }).finally(function () { go.disabled = false; });
  }

  // the two downloads, through the plan check. Resolves with nothing once saved, or with why it was not.
  function download(kind) {
    return new Promise(function (res) {
      // checked before the plan is asked, so nothing is counted for cards that cannot be drawn
      if (kind === 'pdf' && !studio.subjects().length) {
        var none = 'Make a page first: postcards use its details and photos.';
        app.say(none, true); return res(none);
      }
      GLUse('mail', listKey(), function (message, bad) { app.say(message, bad); res(message); },
        function () { res(kind === 'pdf' ? make() : csv()); });
    });
  }
  // what the postcard says and looks like; false if that design or home is not one of theirs
  function set(a) {
    if (a.subject) {
      var i = subjects.map(function (s) { return s.id; }).indexOf(a.subject);
      if (i < 0) return false;
      $('mailAbout').value = i; looks();
    }
    if (a.look) {
      if (chosen().looks.indexOf(a.look) < 0) return false;
      $('mailLook').value = a.look;
    }
    if (a.note != null) $('mailNote').value = a.note;
    preview();
    return true;
  }

  function csv() {
    var q = function (v) { v = String(v); if (/^[=+\-@]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
    var text = ['Name,Address,City,State,ZIP'].concat(addresses.map(function (r) { return [r.name, r.street, r.city, r.state, r.zip].map(q).join(','); })).join('\r\n');
    studio.save(new Blob([text], { type: 'text/csv' }), 'genielist-addresses.csv');
  }

  function wire() {
    if (wired) return; wired = true;
    $('mailSearch').onsubmit = goTo;
    $('mailRadius').onchange = function () { if (circle) circle.setRadius(radius()); };
    $('mailFind').onclick = find;
    $('mailFile').onchange = function () { if (this.files[0]) upload(this.files[0]); this.value = ''; };
    $('mailAbout').onchange = looks;
    $('mailLook').onchange = preview;
    $('mailNote').onchange = preview;
    $('mailPdf').onclick = function () { download('pdf'); };
    $('mailCsv').onclick = function () { download('csv'); };
  }

  function open() {
    app.say(''); app.view('vMail');
    wire();
    subjects = studio.subjects();
    $('mailNone').hidden = subjects.length > 0;
    $('mailAll').hidden = !subjects.length;
    if (!subjects.length) return;
    var sel = $('mailAbout'), was = sel.value; sel.textContent = '';
    subjects.forEach(function (s, i) { var o = el('option', s.label); o.value = i; sel.appendChild(o); });
    if (was && subjects[was]) sel.value = was;
    showMap(); looks(); list();
  }

  return { open: open, set: set, download: download, count: function () { return addresses.length; } };
})();
