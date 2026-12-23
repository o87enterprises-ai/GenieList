/* The Site tile: pick a look, add a few details, publish. Pages are drafted on this device; publishing puts them
   on the web at /s/… (the no-sign-in demo keeps them on the device). */
window.GLSite = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el;
  var LOOKS = {
    director: ['Director', 'You, front and centre'],
    editorial: ['Editorial', 'Bold black and white'],
    showcase: ['Showcase', 'One home, beautifully'],
  };
  var read = function (key, or) { try { return JSON.parse(localStorage.getItem(key)) || or; } catch (e) { return or; } };
  var sites = function () { return read('gl_demo_sites', []); };
  var keep = function (list) { localStorage.setItem('gl_demo_sites', JSON.stringify(list)); };
  var me = function () { return read('gl_demo_agent', {}); };
  var slugify = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); };
  var editing = null, look = '';
  // whether pages publish to their own Cloudflare; asked each time the screen opens
  var cloud = { on: false };

  // Their own Cloudflare: how to connect, or where the pages are going.
  function card() {
    [].forEach.call(document.querySelectorAll('.cfHost'), function (box) {
      box.textContent = ''; box.hidden = !cloud.on;
      if (!cloud.on) return;
      box.appendChild(el('h2', 'Host on my Cloudflare'));
      var go = el('button', cloud.connected ? 'Disconnect' : 'Connect Cloudflare', cloud.connected ? 'link' : 'btn'); go.type = 'button';
      if (cloud.connected) {
        box.appendChild(el('p', 'Your pages publish to your Cloudflare account: ' + cloud.account + '.'));
        if (cloud.url) { var a = el('a', cloud.url); a.href = cloud.url; a.target = '_blank'; a.rel = 'noopener'; box.appendChild(a); }
        go.onclick = function () {
          if (!confirm('Disconnect Cloudflare? Your pages stay up in your account, and GenieList can no longer change or remove them.')) return;
          go.disabled = true;
          GLPages.disconnect().then(function () { app.say('Disconnected.'); host(); }, function (e) { go.disabled = false; app.say(e.message, true); });
        };
      } else {
        box.appendChild(el('p', 'You are signed in to GenieList as ' + ((GL.user() || {}).email || 'this account') + '.'));
        box.appendChild(el('p', 'Your website lives in your own free Cloudflare account, on every GenieList plan.'));
        var steps = el('ol'), first = el('li'), join = el('a', 'Sign up at Cloudflare');
        join.href = 'https://dash.cloudflare.com/sign-up'; join.target = '_blank'; join.rel = 'noopener';
        first.appendChild(join); steps.appendChild(first);
        steps.appendChild(el('li', 'Open their email and confirm your address.'));
        steps.appendChild(el('li', 'Come back here and press Connect Cloudflare.'));
        box.appendChild(steps);
        box.appendChild(el('p', 'Cloudflare will ask you to let GenieList manage Workers in your account. GenieList only touches the one named genielist-site.'));
        go.onclick = function () { go.disabled = true; GLPages.connect().catch(function (e) { go.disabled = false; app.say(e.message, true); }); };
      }
      box.appendChild(go);
    });
  }
  function host() {
    if (GL.demo) return;
    GLPages.status().then(function (now) { cloud = now; card(); if (!$('vSite').hidden) rows(); }, function () { /* the pages still list */ });
  }

  function list() {
    app.say(''); app.view('vSite');
    if (!sites().length) return looks();
    rows(); host();
  }
  function rows() {
    var ul = $('sites');
    ul.textContent = '';
    sites().forEach(function (s) {
      var li = el('li'), name = el('div', s.title);
      var shown = GL.demo || s.online;
      name.appendChild(el('small', LOOKS[s.look][0] + (s.online ? ' · online' : ' · on this device')));
      li.appendChild(name);
      var url = s.url || location.origin + '/s/' + s.slug;
      var copy = el('button', 'Copy link', 'link'); copy.type = 'button';
      copy.onclick = function () { navigator.clipboard.writeText(url).then(function () { app.say(GL.demo ? 'Link copied. In the demo it opens on this device only.' : 'Link copied.'); }, function () { app.say('Copy this link: ' + url); }); };
      var edit = el('button', 'Edit', 'link'); edit.type = 'button'; edit.onclick = function () { form(s.look, s); };
      var del = el('button', 'Delete', 'link'); del.type = 'button';
      del.onclick = function () {
        var stays = s.url && !cloud.connected ? ' It stays live in your Cloudflare account until you remove it there.' : '';
        if (!confirm('Delete the page "' + s.title + '"? This cannot be undone.' + stays)) return;
        remove(s.id).then(list, function (e) { app.say(e.message, true); });
      };
      var view = el('a', 'View', 'btn'); view.href = url; view.target = '_blank';
      var up = el('button', 'Put online', 'btn'); up.type = 'button';
      up.onclick = function () {
        if (s.online && !confirm('Move "' + s.title + '" to your Cloudflare account? The moved page does not list your homes yet.')) return;
        s.move = !!s.online;
        up.disabled = true; app.say('Putting your page online…'); online(s).then(function () { list(); app.say('Your page is online.'); }, function (e) { up.disabled = false; app.say(e.message, true); });
      };
      var move = shown && cloud.connected && !s.url && s.look !== 'showcase';
      if (move) up.textContent = 'Move to my Cloudflare';
      (shown ? [copy, edit, del, view].concat(move ? [up] : []) : [edit, del, up]).forEach(function (n) { li.appendChild(n); });
      ul.appendChild(li);
    });
  }

  function mark(id, url) { keep(sites().map(function (x) { if (x.id === id) { x.online = true; x.url = url; } return x; })); }
  // several at once are published once; url is set for pages on their own Cloudflare
  function online(list) {
    if (GL.demo) return Promise.resolve();
    return GLPages.putAll([].concat(list)).then(function (where) { [].concat(list).forEach(function (s) { s.url = where[s.id]; mark(s.id, s.url); }); });
  }
  // Takes the page off the web first, so a failure never leaves a public page the agent can no longer see.
  function remove(id) {
    var site = sites().filter(function (x) { return x.id === id; })[0];
    if (!site) return Promise.resolve(false);
    var rest = sites().filter(function (x) { return x.id !== id; });
    var spare = site.home ? site.home.frontRef : rest.some(function (x) { return x.look !== 'showcase'; }) ? null : me().portraitRef;
    return (site.online && !GL.demo ? GLPages.drop(id, spare, !!site.url) : Promise.resolve()).then(function () { keep(rest); return true; });
  }
  // Changes the words on a page already made, as the edit form does (which costs nothing). Returns the fields changed.
  var HOME = ['address', 'city', 'state', 'zip', 'price', 'beds', 'baths', 'sqft', 'blurb', 'name', 'brokerage', 'phone'];
  var AGENT = ['name', 'brokerage', 'phone', 'line', 'towns', 'about'];
  function update(id, values) {
    var list = sites(), site = list.filter(function (x) { return x.id === id; })[0];
    if (!site) return null;
    var home = site.look === 'showcase', agent = me();
    var changed = (home ? HOME : AGENT).filter(function (k) { return values[k] != null; });
    if (!changed.length) return changed;
    changed.forEach(function (k) {
      if (home) site.home[k] = values[k];
      if (!home || k === 'name' || k === 'brokerage' || k === 'phone') agent[k] = values[k];
    });
    if (home) site.title = site.home.address;
    else {
      // your own pages all read the same details
      list.forEach(function (x) { if (x.look !== 'showcase') x.title = agent.name + ' · ' + LOOKS[x.look][0]; });
    }
    localStorage.setItem('gl_demo_agent', JSON.stringify(agent));
    keep(list);
    // pages already online show the new words too
    var live = list.filter(function (x) { return x.online && (x.id === id || (!home && x.look !== 'showcase')); });
    if (live.length) online(live).catch(function (e) { app.say(e.message, true); });
    return changed;
  }
  // a new page with details already filled in; they add the photo and press Publish, which checks the plan
  function start(key, values) { return allow(key).then(function () { form(key, null, values); }); }

  var allow = function (key) { return GL.demo ? Promise.resolve() : GLPages.allow(key); };
  function looks() { app.say(''); app.view('vLook'); host(); allow().catch(function (e) { app.say(e.message, true); }); }
  Object.keys(LOOKS).forEach(function (key) {
    var b = el('button', '', 'look ' + key); b.type = 'button';
    var art = el('img', '', 'art'); art.alt = ''; art.width = 600; art.height = 1200; art.loading = 'lazy';
        if (GL.demo) { art.src = '/demo/looks/' + key + '.jpg'; b.appendChild(art); }   // the approved designs; sample people, so demo only
      b.appendChild(el('strong', LOOKS[key][0])); b.appendChild(el('small', LOOKS[key][1]));
    // first the look in all its colours, then the details
    b.onclick = function () {
      GLStyles.ask(key, LOOKS[key][0], function (p) { return GL.demo ? '/demo/looks/' + key + (p === GLPalettes.all[key][0].id ? '' : '-' + p) + '.jpg' : ''; }, function () { form(key, null); });
    };
    $('looks').appendChild(b);
  });

  function form(key, site, values) {
    look = key; editing = site; app.say('');
    var f = $('siteForm'), home = key === 'showcase', saved = Object.assign({}, me(), site && site.home, values);
    f.reset();
    var tours = [];
    var ready = home ? GL.rest('tours?select=listing,status,slug,title').then(function (rows) { tours = rows.filter(function (t) { return t.status === 'published'; }); }) : Promise.resolve();
    ready.then(function () {
      if (home && !tours.length) { app.view('vLook'); return app.say('Showcase is built from a tour. Publish a tour first, then come back.'); }
      app.view('vSiteForm');
      $('siteTitle').textContent = LOOKS[key][0];
      [].forEach.call(f.querySelectorAll('[data-for]'), function (n) {
        var on = n.dataset.for === (home ? 'home' : 'agent'); n.hidden = !on;
        [].forEach.call(n.querySelectorAll('input,select,textarea'), function (i) { i.disabled = !on; });
      });
      f.tour.textContent = '';
      tours.forEach(function (t) { var o = el('option', t.title || 'Untitled'); o.value = t.slug; f.tour.appendChild(o); });
      [].forEach.call(f.elements, function (i) { if (i.name && i.type !== 'file' && !i.disabled && saved[i.name] != null) i.value = saved[i.name]; });
      f.portrait.required = !home && !saved.portraitRef;
      f.front.required = home && !saved.frontRef;
    }).catch(function (e) { app.say(e.message, true); });
  }

  // Poor photos are refused with a plain reason, so no page ever looks cheap.
  function picture(file, minSide, max) {
    return app.toCanvas(file, max).then(function (c) {
      if (Math.max(c.width, c.height) < minSide) throw new Error('That photo is too small to look sharp. Please use one at least ' + minSide + ' pixels wide.');
      var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, sum = 0, n = 0;
      for (var i = 0; i < d.length; i += 400) { sum += d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; n++; }
      if (sum / n < 45) throw new Error('That photo is too dark. Please use a brighter one.');
      return app.jpeg(c).then(function (b) { return GLLocal.putPhoto(b, 'site.jpg'); });
    });
  }

  function publish(e) {
    e.preventDefault();
    var f = e.target, home = look === 'showcase';
    if (!f.reportValidity()) return;
    var go = $('siteGo'); go.disabled = true; app.say('Making your page…');
    var v = {};
    [].forEach.call(f.elements, function (i) { if (i.name && i.type !== 'file' && !i.disabled) v[i.name] = i.value.trim(); });
    var before = (editing && editing.home) || {}, agent = me();
    var file = home ? f.front.files[0] : f.portrait.files[0];
    save(look, v, file, editing).then(function () { list(); app.say('Your page is ready. Press View.'); })
      .catch(function (err) { app.say(err.message, true); }).finally(function () { go.disabled = false; });
  }

  // Saves the page and puts it online. Also what the assistant uses to make one from an attached photo.
  function save(key, v, file, editing) {
    var home = key === 'showcase', before = (editing && editing.home) || {}, agent = me(), site;
    GLLocal.persist();
    return allow(key).then(function () {
      return file ? picture(file, home ? 1200 : 500, home ? 2400 : 1600) : (home ? before.frontRef : agent.portraitRef);
    }).then(function (photo) {
      if (!photo) throw new Error('Add a photo for this page.');
      var title;
      if (home) { v.frontRef = photo; title = v.address; ['name', 'brokerage', 'phone'].forEach(function (k) { agent[k] = v[k]; }); }
      else { v.portraitRef = photo; Object.assign(agent, v); title = v.name + ' · ' + LOOKS[key][0]; }
      localStorage.setItem('gl_demo_agent', JSON.stringify(agent));
      // one that never got online is a failed earlier try: take it over instead of leaving a copy each time
      var old = editing || (!GL.demo && sites().filter(function (x) { return x.look === key && x.title === title && !x.online; })[0]);
      var id = old ? old.id : crypto.randomUUID();
      site = { id: id, look: key, title: title, online: !!(editing && editing.online), url: editing ? editing.url : undefined, slug: old ? old.slug : slugify(home ? v.address : v.name) + '-' + id.slice(0, 6), home: home ? v : null,
        palette: editing ? editing.palette : GLPalettes.chosen(key) };
      keep([site].concat(sites().filter(function (x) { return x.id !== id; })));
      return online(site);
    }).then(function () { return { slug: site.slug, url: site.url || location.origin + '/s/' + site.slug }; });
  }

  $('siteForm').onsubmit = function (e) {
    e.preventDefault();
    var form = e.target;
    if (editing) return publish(e);
    if (!form.reportValidity()) return;
    var make = function () { publish({ preventDefault: function () {}, target: form }); };
    (GL.demo ? Promise.resolve({}) : GLPages.status()).then(function (now) {
      // pages on their own Cloudflare do not use up the plan
      if (now.connected && look !== 'showcase') make();
      else GLUse('site', Date.now(), app.say, make);
    }).catch(function (err) { app.say(err.message, true); });
  };
  $('newSite').onclick = looks;
  $('lookBack').onclick = function () { if (sites().length) list(); else app.home(); };
  $('siteBack').onclick = function () { if (editing) list(); else looks(); };

  return { open: list, all: sites, update: update, remove: remove, start: start, make: save };
})();
