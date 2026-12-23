/* The page a buyer or seller opens from their agent's link, /c/<token>. No sign-in: the token is the key. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, text, cls) { var n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
  var token = location.pathname.split('/')[2] || '';
  var config = fetch('/api/config').then(function (r) { return r.json(); });
  function rpc(fn, args) {
    return config.then(function (c) {
      return fetch(c.url + '/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(Object.assign({ p_token: token }, args)),
        headers: { apikey: c.anonKey, authorization: 'Bearer ' + c.anonKey, 'content-type': 'application/json' } });
    }).then(function (r) { if (!r.ok) throw new Error('That did not work. Please try again.'); return r.json(); });
  }
  function say(text, bad) { var m = $('msg'); m.textContent = text; m.hidden = !text; m.className = 'msg' + (bad ? ' bad' : ''); if (text) m.scrollIntoView({ block: 'nearest' }); }
  var failed = function (e) { say(e.message, true); };

  // Each list answers one of the pains in docs/superpowers/specs/2026-12-23-buyer-seller-portals-design.md.
  var PLAN = {
    seller: {
      stages: ['Getting ready', 'On the market', 'Offers', 'Under contract', 'Sold'],
      lists: [
        ['Get the home ready', [['declutter', 'Clear counters and closets'], ['repairs', 'Fix small repairs'], ['paint', 'Touch up paint'], ['clean', 'Deep clean'], ['photos', 'Photos and floor plan taken']]],
        ['So the sale holds together', [['funds', 'Ask for proof of funds or pre-approval'], ['insure', 'Ask if the buyer can get home insurance'], ['inspect', 'Plan for the inspection'], ['appraise', 'Plan for the appraisal'], ['timeline', 'Set your move date']]],
      ],
    },
    buyer: {
      stages: ['Pre-approval', 'Looking', 'Offer', 'Under contract', 'Keys'],
      lists: [
        ['Before you offer', [['approve', 'Get pre-approved'], ['budget', 'Set a top monthly payment'], ['musts', 'List your must-haves'], ['insure', 'Get a home insurance quote']]],
        ['Costs to ask about', [['closing', 'Closing costs'], ['inspfee', 'Inspection fee'], ['apprfee', 'Appraisal fee'], ['hoa', 'HOA dues'], ['taxes', 'Property taxes'], ['movers', 'Moving']]],
      ],
    },
  };

  function card(title) { var c = el('section', '', 'card'); c.appendChild(el('h2', title)); $('out').appendChild(c); return c; }
  function act(label, onClick, cls) { var b = el('button', label, cls || 'link'); b.type = 'button'; b.onclick = onClick; return b; }
  function link(label, href, cls) { var a = el('a', label, cls); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
  function share(url) {
    if (navigator.share) return navigator.share({ url: url }).catch(function () {});
    navigator.clipboard.writeText(url).then(function () { say('Link copied.'); }, function () { say('Copy this link: ' + url); });
  }
  var seen = '';
  function thread(list) {
    var box = $('thread'), now = JSON.stringify(list || []);
    if (box && now !== seen) { seen = now; window.GLThread(box, list, 'client'); }
  }
  // new replies appear without reloading, so maps and half-typed words stay put
  function check() { if (!document.hidden) rpc('public_portal', {}).then(function (p) { if (p) thread(p.messages); }, function () {}); }

  function ask(text, thanks) {
    return rpc('public_portal_ask', { p_message: text }).then(function (ok) {
      say(ok ? thanks : 'That did not send. Please call or text instead.', !ok); if (ok) check(); return ok;
    }, failed);
  }

  // One hour, in the calendar's own time zone (no Z), the same clock time the page shows.
  function calendarLink(title, at, where) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var stamp = function (d) { return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + 'T' + p(d.getHours()) + p(d.getMinutes()) + '00'; };
    var start = new Date(at), end = new Date(start.getTime() + 3600000);
    return link('Add to Google Calendar', 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) +
      '&dates=' + stamp(start) + '/' + stamp(end) + (where ? '&location=' + encodeURIComponent(where) : ''));
  }
  var longTime = function (at) { return new Date(at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

  // "Request a showing": opens the device's own calendar, then sends the chosen time to the agent.
  function requester(box, home, detail) {
    var form = null;
    return act('Request a showing', function () {
      if (form) { form.remove(); form = null; return; }
      form = el('form', '', 'ask');
      var input = el('input'), send = el('button', 'Send request', 'btn');
      var now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
      input.type = 'datetime-local'; input.required = true; input.min = now.toISOString().slice(0, 16);
      input.setAttribute('aria-label', 'When would you like to see it?'); send.type = 'submit';
      form.appendChild(input); form.appendChild(send);
      form.onsubmit = function (e) {
        e.preventDefault(); send.disabled = true;
        var at = input.value, mine = form;
        ask('Please set up a showing: ' + home + (detail ? ' ' + detail : '') + ' on ' + longTime(at), 'Sent. Your agent will confirm the time.').then(function (ok) {
          if (!ok) { send.disabled = false; return; }
          mine.textContent = '';
          mine.appendChild(el('span', 'Requested ' + longTime(at)));
          mine.appendChild(calendarLink('Showing (not confirmed yet): ' + home, at, home));
        });
      };
      box.appendChild(form);
      try { input.showPicker(); } catch (e) { input.focus(); } // older browsers: the field itself still opens it
    });
  }

  // The Truegle map's two layers (satellite first), drawn with Leaflet. Loaded only when there is a place to show.
  var leafletReady;
  function leaflet() {
    return leafletReady || (leafletReady = new Promise(function (ok, no) {
      var css = el('link'), js = el('script');
      css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; css.crossOrigin = '';
      js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; js.crossOrigin = '';
      js.onload = ok; js.onerror = no;
      document.head.appendChild(css); document.head.appendChild(js);
    }));
  }
  function drawMap(box, at) {
    leaflet().then(function () {
      var map = L.map(box, { scrollWheelZoom: false }).setView(at, 17);
      var satellite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        { maxZoom: 19, attribution: 'Imagery © Esri, Maxar, Earthstar Geographics' }).addTo(map);
      var streets = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',
        { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' });
      L.control.layers({ Satellite: satellite, Map: streets }, null, { collapsed: false }).addTo(map);
      L.marker(at, { icon: L.divIcon({ className: 'pin', iconSize: [22, 22] }), keyboard: false }).addTo(map);
    }).catch(function () { box.textContent = 'The map did not load. Directions still work.'; });
  }
  function place(s) {
    var wrap = el('div', '', 'place'), dir = 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(s.address);
    var label = el('label', 'Address'), input = el('input');
    input.readOnly = true; input.value = s.address; label.appendChild(input); wrap.appendChild(label);
    if (typeof s.lat === 'number' && typeof s.lng === 'number') {
      var box = el('div', '', 'showmap'); wrap.appendChild(box);
      setTimeout(function () { drawMap(box, [s.lat, s.lng]); }); // after it is on the page, so it has a size
    }
    var row = el('div', '', 'row2');
    row.appendChild(link('Directions', dir, 'btn'));
    row.appendChild(link('Start turn-by-turn', dir + '&dir_action=navigate'));
    wrap.appendChild(row);
    return wrap;
  }

  function draw(p) {
    var plan = PLAN[p.kind], done = p.done || [];
    $('hi').textContent = 'Hi ' + p.name.split(' ')[0] + '.';
    $('out').textContent = '';

    var where = card('Where you are');
    var steps = el('ol', '', 'stages');
    plan.stages.forEach(function (s, i) { var li = el('li', s, i < p.stage ? 'past' : i === p.stage ? 'now' : ''); if (i === p.stage) li.setAttribute('aria-current', 'step'); steps.appendChild(li); });
    where.appendChild(steps);
    if (p.note) where.appendChild(el('p', p.note));

    if (p.showings.length) {
      var sh = card('Showings');
      p.showings.forEach(function (s) {
        var row = el('div', '', 'row2'), a = (p.answers || {})[s.id];
        row.appendChild(el('b', longTime(s.at)));
        [['yes', 'Works'], ['move', 'Ask to move']].forEach(function (o) {
          var b = act(o[1], function () {
            rpc('public_portal_answer', { p_showing: s.id, p_answer: o[0] }).then(load).then(function () { say('Your agent can see that.'); }, failed);
          }, 'chip' + (a === o[0] ? ' on' : ''));
          b.setAttribute('aria-pressed', a === o[0]); row.appendChild(b);
        });
        row.appendChild(calendarLink(s.address ? 'Showing: ' + s.address : 'Home showing', s.at, s.address));
        sh.appendChild(row);
        if (p.kind === 'buyer' && s.address) sh.appendChild(place(s));
      });
    }

    var homes = card(p.kind === 'seller' ? 'Your home' : 'Your homes');
    if (!p.tours.length && !p.links.length) homes.appendChild(el('p', 'Nothing here yet.', 'lede'));
    p.tours.forEach(function (t) {
      var url = location.origin + '/t/' + t.slug, box = el('div', '', 'home-row');
      box.appendChild(el('b', t.title));
      if (p.kind === 'seller') box.appendChild(el('p', t.views + ' tour views in 14 days · ' + t.inquiries + ' inquiries', 'lede'));
      var row = el('div', '', 'row2');
      row.appendChild(link('Open 3D tour', url, 'btn'));
      row.appendChild(act('Share', function () { share(url); }));
      if (p.kind === 'buyer') row.appendChild(requester(box, t.title));
      box.appendChild(row); homes.appendChild(box);
    });
    p.links.forEach(function (l) {
      if (!/^https?:\/\//i.test(l.url)) return;
      var box = el('div', '', 'home-row'), row = el('div', '', 'row2');
      box.appendChild(el('b', l.label));
      row.appendChild(link('View listing', l.url, 'btn'));
      if (p.kind === 'buyer') row.appendChild(requester(box, l.label, l.url));
      box.appendChild(row); homes.appendChild(box);
    });

    plan.lists.forEach(function (list) {
      var c = card(list[0]);
      list[1].forEach(function (item) {
        var label = el('label', '', 'tick'), box = el('input');
        box.type = 'checkbox'; box.checked = done.indexOf(item[0]) >= 0;
        box.onchange = function () {
          rpc('public_portal_tick', { p_key: item[0], p_on: box.checked }).catch(function (e) { box.checked = !box.checked; failed(e); });
        };
        label.appendChild(box); label.appendChild(el('span', item[1])); c.appendChild(label);
      });
    });

    var talk = card(p.agent ? 'Messages with ' + p.agent : 'Messages');
    var log = el('div', '', 'thread'); log.id = 'thread'; log.setAttribute('aria-live', 'polite'); talk.appendChild(log);
    var form = el('form', '', 'ask'), input = el('input');
    input.name = 'q'; input.required = true; input.maxLength = 500; input.placeholder = 'Type a message'; input.setAttribute('aria-label', 'Your message');
    var send = el('button', 'Send', 'btn'); send.type = 'submit';
    form.appendChild(input); form.appendChild(send);
    form.onsubmit = function (e) { e.preventDefault(); ask(input.value, 'Sent.').then(function (ok) { if (ok) form.reset(); }); };
    talk.appendChild(form);
    seen = ''; thread(p.messages);
    var digits = (p.phone || '').replace(/[^\d+]/g, '');
    if (digits.length >= 7) {
      var row = el('div', '', 'row2');
      row.appendChild(link('Text', 'sms:' + digits, 'btn')); row.appendChild(link('Call', 'tel:' + digits));
      talk.appendChild(row);
    }
  }

  function load() {
    return rpc('public_portal', {}).then(function (p) {
      if (!p) { $('hi').textContent = 'This link is off.'; $('out').textContent = 'Ask your agent for a new one.'; return; }
      draw(p);
    });
  }
  setInterval(check, 30000);
  document.addEventListener('visibilitychange', check);
  load().catch(function (e) { $('hi').textContent = 'Not loaded.'; failed(e); });
})();
