/* The Site tile: pick a look, add a few details, publish. Demo only for now: pages are kept on this device. */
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

  function list() {
    app.say(''); app.view('vSite');
    var rows = sites(), ul = $('sites');
    ul.textContent = '';
    if (!rows.length) return looks();
    rows.forEach(function (s) {
      var li = el('li'), name = el('div', s.title);
      name.appendChild(el('small', LOOKS[s.look][0] + ' · on this device'));
      li.appendChild(name);
      var url = location.origin + '/s/' + s.slug;
      var copy = el('button', 'Copy link', 'link'); copy.type = 'button';
      copy.onclick = function () { navigator.clipboard.writeText(url).then(function () { app.say('Link copied. In the demo it opens on this device only.'); }, function () { app.say('Copy this link: ' + url); }); };
      var edit = el('button', 'Edit', 'link'); edit.type = 'button'; edit.onclick = function () { form(s.look, s); };
      var del = el('button', 'Delete', 'link'); del.type = 'button';
      del.onclick = function () { if (!confirm('Delete the page "' + s.title + '"? This cannot be undone.')) return; remove(s.id); list(); };
      var view = el('a', 'View', 'btn'); view.href = '/s/' + s.slug; view.target = '_blank';
      [copy, edit, del, view].forEach(function (n) { li.appendChild(n); });
      ul.appendChild(li);
    });
  }

  function remove(id) {
    var rest = sites().filter(function (x) { return x.id !== id; }), found = rest.length < sites().length;
    if (found) keep(rest);
    return found;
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
    return changed;
  }
  // a new page with details already filled in; they add the photo and press Publish, which checks the plan
  function start(key, values) { form(key, null, values); }

  function looks() { app.say(''); app.view('vLook'); }
  Object.keys(LOOKS).forEach(function (key) {
    var b = el('button', '', 'look ' + key); b.type = 'button';
    var art = el('img', '', 'art'); art.alt = ''; art.width = 600; art.height = 1200; art.loading = 'lazy';
    if (GL.demo) art.src = '/demo/looks/' + key + '.jpg';   // the approved designs; sample people, so demo only
    b.appendChild(art); b.appendChild(el('strong', LOOKS[key][0])); b.appendChild(el('small', LOOKS[key][1]));
    // first the look in all its colours, then the details
    b.onclick = function () {
      GLStyles.ask(key, LOOKS[key][0], function (p) { return '/demo/looks/' + key + (p === GLPalettes.all[key][0].id ? '' : '-' + p) + '.jpg'; }, function () { form(key, null); });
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
    var ref = file ? picture(file, home ? 1200 : 500, home ? 2400 : 1600) : Promise.resolve(home ? before.frontRef : agent.portraitRef);
    GLLocal.persist();
    ref.then(function (photo) {
      var title;
      if (home) { v.frontRef = photo; title = v.address; ['name', 'brokerage', 'phone'].forEach(function (k) { agent[k] = v[k]; }); }
      else { v.portraitRef = photo; Object.assign(agent, v); title = v.name + ' · ' + LOOKS[look][0]; }
      localStorage.setItem('gl_demo_agent', JSON.stringify(agent));
      var id = editing ? editing.id : crypto.randomUUID();
      var site = { id: id, look: look, title: title, slug: editing ? editing.slug : slugify(home ? v.address : v.name) + '-' + id.slice(0, 6), home: home ? v : null,
        palette: editing ? editing.palette : GLPalettes.chosen(look) };
      keep([site].concat(sites().filter(function (x) { return x.id !== id; })));
      list(); app.say('Your page is ready. Press View.');
    }).catch(function (err) { app.say(err.message, true); }).finally(function () { go.disabled = false; });
  }

  $('siteForm').onsubmit = function (e) {
    e.preventDefault();
    var form = e.target;
    if (editing) return publish(e);
    if (form.reportValidity()) GLUse('site', Date.now(), app.say, function () { publish({ preventDefault: function () {}, target: form }); });
  };
  $('newSite').onclick = looks;
  $('lookBack').onclick = function () { if (sites().length) list(); else app.home(); };
  $('siteBack').onclick = function () { if (editing) list(); else looks(); };

  return { open: list, all: sites, update: update, remove: remove, start: start };
})();
