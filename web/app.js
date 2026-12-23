/* The icon home, Pro menu, tours and the one-question-per-screen new tour. Fixing up and publishing happens in editor/. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, text, cls) { var n = document.createElement(tag); if (text) n.textContent = text; if (cls) n.className = cls; return n; };
  var signingUp = false;

  function say(text, bad) { var m = $('msg'); m.textContent = text || ''; m.hidden = !text; m.className = 'msg' + (bad ? ' bad' : ''); }
  var ICONS = {
    key: '<circle cx="8" cy="15" r="5"/><path d="M11.5 11.5L21 2M17 6l3 3"/>',
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2c3 3 4 6.5 4 10s-1 7-4 10c-3-3-4-6.5-4-10s1-7 4-10z"/>',
    send: '<path d="M22 2L11 13M22 2l-7 20-4-9-9-4z"/>',
    megaphone: '<path d="M3 10v4l15 5V5L3 10zM7 15v4a2 2 0 004 0v-3M21 10v4"/>',
    box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6M17 4a4 4 0 010 8M22 21c0-3-1.500-5-4-5.500"/>',
    mail: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 7l10 7 10-7"/>',
    chart: '<path d="M3 3v18h18M8 17v-5M13 17V7M18 17v-8"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-5-5"/>',
    monitor: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    pin: '<path d="M12 22s7-6 7-12a7 7 0 10-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="10" r="2.500"/>',
    plan: '<path d="M3 3h18v18H3zM3 12h8M11 3v6M11 15v6M16 12h5"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.500" cy="8.500" r="1.500"/><path d="M21 15l-5-5L5 21"/>',
  };
  var icon = function (name) { var t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>'; return t.content.firstChild; };
  [].forEach.call(document.querySelectorAll('[data-icon]'), function (n) { n.prepend(icon(n.dataset.icon)); });

  // One tap per job, in the order they are done (the same order as the walkthrough).
  var TILES = [
    ['Tour', 'box', /tour|3d|listing|photo/i],
    ['Site', 'globe', /site|web|page/i],
    ['Leads', 'users', /lead|inquir|message/i],
    ['Clients', 'key', /client|buyer|seller|portal/i],
    ['Ads', 'megaphone', /\bads?\b|advert/i],
    ['Post', 'send', /post|social/i],
    ['Mail', 'mail', /mail|postcard|farm/i],
    ['Charts', 'chart', /chart|visit|stat/i],
    ['Performance', 'search', /perform|competit|rank|google|seo|search/i]
  ];

  // All pre-built modules are enabled in the main app.
  var works = function (label) {
    return label === 'Tour' || label === 'Site' || label === 'Leads' || label === 'Clients' || label === 'Charts' ||
      label === 'Performance' || label === 'Ads' || label === 'Post' || label === 'Mail';
  };

  function open_(label) {
    if (label === 'Tour') return home_tours();
    if (/walkthrough/i.test(label)) return (location.href = '/walkthrough.html');

    if (works(label)) {
      var mods = {
        Site: window.GLSite,
        Leads: window.GLLeads,
        Clients: window.GLClients,
        Charts: window.GLCharts,
        Performance: window.GLPerf,
        Ads: window.GLAds,
        Post: window.GLPost,
        Mail: window.GLMail
      };
      var mod = mods[label];
      if (mod && typeof mod.open === 'function') return mod.open();
    }

    say(label + ' is coming soon.');
  }

  var pro = function () { return localStorage.getItem('genielist.pro') === '1'; };
  function button(label, ic, onClick, soon, cls) {
    var b = el('button', '', cls); b.type = 'button'; b.appendChild(icon(ic)); b.appendChild(el('span', label));
    if (soon) b.appendChild(el('small', 'Soon'));
    b.onclick = onClick; return b;
  }

  TILES.forEach(function (t) {
    var soon = !works(t[0]);
    $('tiles').appendChild(button(t[0], t[1], function () { say(''); open_(t[0]); }, soon, 'tile' + (soon ? ' soon' : '')));
    $('menu').appendChild(button(t[0], t[1], function () { say(''); view(GL.user() ? 'vHome' : 'vAuth'); open_(t[0]); }, soon));
  });

  // Direct access to the high-end product walkthrough from the sidebar and home view.
  $('menu').appendChild(button('Walkthrough', 'monitor', function () { say(''); location.href = '/walkthrough.html'; }));
  $('menu').appendChild(button('Settings', 'gear', function () { say(''); view('vSettings'); }));

  if ($('tiles') && $('tiles').parentNode) {
    var wtLink = el('button', 'Open Product Walkthrough →', 'link');
    wtLink.type = 'button';
    wtLink.style.marginTop = '14px';
    wtLink.onclick = function () { say(''); location.href = '/walkthrough.html'; };
    $('tiles').parentNode.appendChild(wtLink);
  }

  function view(name) {
    ['vAuth', 'vHome', 'vTours', 'vNew', 'vSite', 'vLook', 'vSiteForm', 'vLeads', 'vClients', 'vCharts', 'vPerf', 'vAds', 'vPost', 'vMail', 'vSettings'].forEach(function (v) { $(v).hidden = v !== name; });
    if (name === 'vSettings' && window.GLBilling) GLBilling($('plans'));
    var u = GL.user(); $('who').textContent = (u && u.email) || '';
    $('meBtn').hidden = !u; $('meBtn').textContent = u ? u.email.slice(0, 2).toUpperCase() : '';
    $('menu').hidden = !u || !pro();
    $('pro').checked = pro();
  }
  function fail(e) {
    if (e.status === 401) { GL.signOut(); view('vAuth'); }
    say(e.message, true);
  }

  var home = function () { if (GL.user()) view('vHome'); else view('vAuth'); };
  // Published tours come from the account; unpublished work comes from this device, and shows even if the server is unreachable.
  function myTours() {
    var offline = null;
    return Promise.all([
      GL.rest('tours?select=id,title,status,slug,updated_at&order=updated_at.desc').catch(function (e) { offline = e; return []; }),
      GLLocal.all(GL.user().id),
    ]).then(function (v) {
      var rows = v[0], local = v[1].sort(function (a, b) { return b.updatedAt - a.updatedAt; });
      var mine = {}; local.forEach(function (r) { if (r.remoteId) mine[r.remoteId] = r; });
      var items = local.filter(function (r) { return !rows.some(function (t) { return t.id === r.remoteId; }); })
        .map(function (r) { return { id: r.id, title: r.title, note: 'Draft · on this device', at: r.updatedAt, draft: { local: r.id } }; })
        .concat(rows.map(function (t) {
          var note = t.status === 'published' ? 'Live' : t.status === 'archived' ? 'Taken down' : 'Draft';
          if (mine[t.id] && mine[t.id].dirty) note += ' · changes on this device';
          return { id: mine[t.id] ? mine[t.id].id : t.id, title: t.title, note: note, at: mine[t.id] ? mine[t.id].updatedAt : t.updated_at, slug: t.status === 'published' && t.slug,
            live: t.status === 'published' && t.id,
            draft: t.status === 'draft' && { local: mine[t.id] && mine[t.id].id, remote: t.id } };   // published tours cannot be deleted here
        }));
      return { items: items, offline: offline };
    });
  }

  function home_tours() {
    view('vTours');
    var list = $('tours'); list.textContent = 'Loading…';
    return myTours().then(function (v) {
      var items = v.items, offline = v.offline;
      list.textContent = '';
      if (offline) fail(offline);
      else if (!items.length) list.appendChild(el('li', 'No tours yet. Press "New tour" to make your first one.'));
      items.forEach(function (t) {
        var li = el('li'), name = el('div', t.title || 'Untitled');
        name.appendChild(el('small', t.note));
        li.appendChild(name);
        if (t.slug) {
          var a = el('a', 'View'); a.href = '/t/' + t.slug; a.target = '_blank'; li.appendChild(a);
          var copy = el('button', 'Copy link', 'link'); copy.type = 'button';
          var url = location.origin + '/t/' + t.slug;
          copy.onclick = function () { navigator.clipboard.writeText(url).then(function () { say('Link copied.'); }, function () { say('Copy this link: ' + url); }); };
          li.appendChild(copy);
        }
        if (t.draft) {
          var del = el('button', 'Delete', 'link'); del.type = 'button';
          del.onclick = function () { deleteDraft(t); };
          li.appendChild(del);
        }
        var edit = el('a', 'Edit', 'btn'); edit.href = '/editor/?tour=' + t.id; li.appendChild(edit);
        list.appendChild(li);
      });
    }).catch(function (e) { list.textContent = ''; fail(e); });
  }

  function deleteDraft(t) {
    if (!confirm('Delete the draft "' + (t.title || 'Untitled') + '" and its photos? This cannot be undone.')) return;
    say('');
    removeDraft(t).then(home_tours).then(function () { say('Draft deleted.'); }).catch(fail);
  }
  // the account's copy goes first: if that fails, the one on this device stays
  function removeDraft(t) {
    var gone = t.draft.remote ? GL.rest('tours?id=eq.' + encodeURIComponent(t.draft.remote), { method: 'DELETE' }) : Promise.resolve();
    return gone.then(function () { if (t.draft.local) return GLLocal.remove(t.draft.local); });
  }

  function restoreBackup(file) {
    say('Reading the backup…');
    var owner = GL.user().id;
    GLLocal.restore(file).then(function (b) {
      // keep the link to the published tour only if it is in this account
      var linked = b.remoteId ? GL.rest('tours?id=eq.' + encodeURIComponent(b.remoteId) + '&select=id,status') : Promise.resolve([]);
      return Promise.all([linked, GLLocal.all(owner)]).then(function (v) {
        var row = v[0][0], old = row && v[1].filter(function (r) { return r.remoteId === row.id; })[0];
        if (old && !confirm('Replace the copy of this tour that is already on this device?')) return say('');
        GLLocal.persist();
        var p = b.draft.listing.property;
        return GLLocal.put({ id: old ? old.id : crypto.randomUUID(), owner: owner, title: p.auto ? 'Restored tour' : p.address, draft: b.draft,
          remoteId: row ? row.id : null, published: !!row && row.status !== 'draft', dirty: true, uploaded: old ? old.uploaded : {} })
          .then(function () { return home_tours(); }).then(function () { say('Backup restored.'); });
      });
    }).catch(fail);
  }

  /* ---------------- new tour ---------------- */
  // Shrink before uploading: faster on a phone, fits free storage, and drops the camera's GPS data.
  function toCanvas(file, max) {
    return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
      var k = Math.min(1, max / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close(); return c;
    }, function () { throw new Error(file.name + ' could not be read as a picture. Please use a JPG or PNG.'); });
  }
  var jpeg = function (c) { return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.86); }); };

  function modelFrom(canvas) {
    var d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data, grey = new Uint8Array(canvas.width * canvas.height);
    for (var i = 0; i < grey.length; i++) grey[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
    return planModel(grey, canvas.width, canvas.height);
  }

  // Only the floor plan and photos are asked for. The database wants a unique "address" per tour, so one is made up
  // and marked `auto`, which keeps it off the tour page.
  function starter(urls, model, extra) {
    var rooms = [['living', 'Living room', 35, 35], ['kitchen', 'Kitchen', 65, 35], ['bedroom', 'Primary bedroom', 35, 65], ['bath', 'Bathroom', 65, 65]]
      .map(function (r) { return { id: r[0], name: r[1], size: '', plan: { x: r[2], y: r[3] }, photos: [] }; });
    // what the assistant read off the floor plan and photos replaces the starter rooms
    var loose = urls.photos.map(function (s) { return { src: s }; });
    if (extra && extra.rooms.length) {
      rooms = extra.rooms.map(function (r, i) { return { id: 'room-' + (i + 1), name: r.name, size: '', plan: { x: r.x, y: r.y }, photos: [] }; });
      loose = loose.filter(function (p, i) {
        var room = rooms.filter(function (r) { return r.name === extra.labels[i]; })[0];
        if (room) room.photos.push(p);
        return !room;
      });
    }
    var plan = { image: urls.plan };
    if (model) plan.model = model;
    var listing = {
      schemaVersion: 2,
      property: { address: 'Tour ' + crypto.randomUUID().slice(0, 8), auto: true },
      units: { home: { name: 'Home', plan: plan, rooms: rooms } },
      clips: {}, tour: { type: 'rooms' },
      disclaimer: 'Room positions were placed on the floor plan by the listing agent. Photos are resized, not altered.',
    };
    var items = [
      { id: 'rooms-start', type: 'rooms-start', step: 'plan', text: 'Rename these starter rooms, add any that are missing, and drag each dot into place.' },
      { id: 'photos-start', type: 'photos-start', step: 'photos', text: 'Move each photo from "Not used" into its room.' },
    ];
    if (extra && extra.facts.address) listing.property = Object.assign({}, extra.facts);
    if (extra && extra.rooms.length) {
      items[0].text = 'Check the rooms read from your floor plan, and drag any dot that is off.';
      items[1].text = 'Check each photo is in the right room.';
    }
    return { listing: listing, unassigned: loose, items: items, resolved: [] };
  }

  function createTour(f) {
    var go = $('newGo'); go.disabled = true;
    makeTour(f.plan.files[0], [].slice.call(f.photos.files))
      .then(function (rec) { location.href = '/editor/?tour=' + rec.id; })
      .catch(function (e) { go.disabled = false; fail(e); });
  }
  // a draft from a floor plan and photos, for the New tour screens and the assistant
  function makeTour(planFile, files, extra) {
    var urls = { photos: [] }, model = null, done = 0, total = files.length + 1;
    // saved on this device; nothing is uploaded until Publish
    var send = function (canvas, name) {
      return jpeg(canvas).then(function (b) { return GLLocal.putPhoto(b, name); })
        .then(function (ref) { say('Saving photos… ' + (++done) + ' of ' + total); return ref; });
    };
    GLLocal.persist();
    say('Reading the floor plan…');
    return toCanvas(planFile, 1400).then(function (c) { model = modelFrom(c); return send(c, 'plan.jpg'); })
      .then(function (u) {
        urls.plan = u;
        return files.reduce(function (p, file, i) {   // one at a time: gentle on a phone's memory
          return p.then(function () { return toCanvas(file, 2400); }).then(function (c) { return send(c, 'photo-' + (i + 1) + '.jpg'); })
            .then(function (url) { urls.photos.push(url); });
        }, Promise.resolve());
      })
      .then(function () {
        var title = 'Tour · ' + new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        return GLLocal.put({ id: crypto.randomUUID(), owner: GL.user().id, title: (extra && extra.facts.address) || title, draft: starter(urls, model, extra),
          remoteId: null, published: false, dirty: true, uploaded: {} });
      });
  }

  /* ---------------- new tour, one question per screen ---------------- */
  var steps = [].slice.call(document.querySelectorAll('.step')), at = 0;
  function step(i) {
    at = i;
    steps.forEach(function (s, k) { s.hidden = k !== i; });
    $('dots').textContent = '';
    steps.forEach(function (_, k) { $('dots').appendChild(el('i', '', k <= i ? 'on' : '')); });
    $('newGo').textContent = i === steps.length - 1 ? 'Make my tour' : 'Next';
    var first = steps[i].querySelector('input:not([type=file])'); if (first) first.focus();
  }

  // what the Site tile (sites.js) shares with this file
  window.GLApp = { el: el, say: say, view: view, home: home, toCanvas: toCanvas, jpeg: jpeg, open: open_, tours: myTours, removeDraft: removeDraft, makeTour: makeTour };

  /* ---------------- wiring ---------------- */
  $('authSwap').onclick = function () {
    signingUp = !signingUp; say('');
    $('authTitle').textContent = $('authGo').textContent = signingUp ? 'Create account' : 'Sign in';
    this.textContent = signingUp ? 'Already have an account? Sign in' : 'New here? Create an account';
    $('authForm').password.autocomplete = signingUp ? 'new-password' : 'current-password';
  };
  $('authForm').onsubmit = function (e) {
    e.preventDefault(); say('');
    var f = e.target; $('authGo').disabled = true;
    (signingUp ? GL.signUp : GL.signIn)(f.email.value, f.password.value).then(function () {
      if (GL.user()) return home();
      say('Almost there: open the link we emailed to ' + f.email.value + ' to finish.');
    }).catch(function (err) { say(err.message, true); }).finally(function () { $('authGo').disabled = false; });
  };
  $('homeBtn').onclick = function () { say(''); home(); };
  $('themeBtn').onclick = function () { say('Theme: ' + GLTheme.next()); };
  $('meBtn').onclick = function () { say(''); view('vSettings'); };
  $('pro').onchange = function () { localStorage.setItem('genielist.pro', this.checked ? '1' : '0'); view('vSettings'); };
  $('signOut').onclick = function () { GL.signOut(); say(''); view('vAuth'); };
  $('askForm').onsubmit = function (e) {
    e.preventDefault(); say('');
    var q = e.target.q.value.trim(); if (!q) return;
    e.target.reset();
    if (/walkthrough|preview|demo/i.test(q)) return open_('Walkthrough');
    // Tour is tried last: "post my listing" means Post
    var hit = TILES.slice(1).concat(TILES[0]).filter(function (t) { return t[2].test(q); })[0];
    if (hit) open_(hit[0]); else say('Try "tour", "site", "leads", "clients", "ads", "post", "mail", "charts", "performance", or "walkthrough".');
  };
  $('newBtn').onclick = function () {
    say(''); $('newGo').disabled = false; $('newForm').reset();
    view('vNew'); step(0);
  };
  $('restoreFile').onchange = function () { if (this.files[0]) restoreBackup(this.files[0]); this.value = ''; };
  $('backStep').onclick = function () { say(''); if (at) step(at - 1); else home_tours(); };
  $('newForm').onsubmit = function (e) {
    e.preventDefault(); say('');
    var bad = [].filter.call(steps[at].querySelectorAll('input'), function (i) { return !i.checkValidity(); })[0];
    if (bad) { bad.reportValidity(); return; }
    if (at < steps.length - 1) return step(at + 1);
    createTour(e.target);
  };

  GL.fromLink().catch(function (e) { say(e.message, true); }).then(home).then(function () {
    if (location.search === '?billing=success') say('Thank you. Your plan will be active in a moment.');
    // back from Cloudflare: show the Site screen once every script has loaded
    var cf = /^\?cf=(connected|failed|many)$/.exec(location.search);
    if (!cf || !GL.user()) return;
    history.replaceState(null, '', location.pathname);
    var show = function () {
      window.GLSite.open();
      var told = {
        connected: 'Cloudflare is connected to ' + GL.user().email + '. Publish a page, or move one you already have.',
        failed: 'Cloudflare was not connected. Try again.',
        many: 'That Cloudflare sign-in has more than one account. Press Connect again and allow only your own.',
      };
      say(told[cf[1]], cf[1] !== 'connected');
    };
    if (document.readyState === 'complete') show(); else window.addEventListener('load', show);
  });
})();