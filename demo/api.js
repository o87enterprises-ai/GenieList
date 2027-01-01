/* Demo build only: stands in for web/lib/api.js. No sign-in and no database; tours live in this browser. */
window.GL = (function () {
  var KEY = 'gl_demo_tours';
  var me = { id: 'demo', email: 'Demo' };
  var read = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var write = function (rows) { localStorage.setItem(KEY, JSON.stringify(rows)); };
  var now = function () { return new Date().toISOString(); };
  var done = function (v) { return Promise.resolve(v); };

  // the few "tours?..." requests the app and editor make
  function rest(path, opts) {
    var q = new URLSearchParams(path.split('?')[1] || ''), method = (opts && opts.method) || 'GET';
    var id = (q.get('id') || '').replace('eq.', ''), rows = read();
    var hit = rows.filter(function (r) { return !id || r.id === id; });
    if (method === 'POST') {
      var row = Object.assign({ id: crypto.randomUUID(), status: 'draft', slug: null, updated_at: now() }, opts.body);
      write([row].concat(rows));
      return done([row]);
    }
    if (method === 'PATCH') { hit.forEach(function (r) { Object.assign(r, opts.body, { updated_at: now() }); }); write(rows); return done(null); }
    if (method === 'DELETE') { write(rows.filter(function (r) { return hit.indexOf(r) < 0 || r.status !== 'draft'; })); return done(null); }
    return done(hit);
  }
  function rpc(fn, args) {
    if (fn === 'use_feature') return done({ allowed: true });
    if (fn === 'entitlement_status') return done({ free_use_available: true, credits: 0, subscription: null });
    var rows = read(), t = rows.filter(function (r) { return r.id === args.p_tour_id; })[0];
    if (!t) return Promise.reject(new Error('That tour is not on this device.'));
    t.slug = t.slug || String(t.listing.property.address).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 80) + '-' + t.id.slice(0, 6);
    t.status = 'published';
    write(rows);
    return done({ allowed: true, slug: t.slug });
  }
  // nothing is uploaded: a "published" photo is the copy already on this device
  var publicUrl = function (path) { return done('local:' + path.split('/').pop().replace(/\.jpg$/, '')); };

  var LEADS = 'gl_demo_leads';
  var leads = function () { try { return JSON.parse(localStorage.getItem(LEADS)) || []; } catch (e) { return []; } };
  var keepLeads = function (rows) { localStorage.setItem(LEADS, JSON.stringify(rows.slice(0, 500))); };
  var cut = function (s, n) { return String(s || '').slice(0, n); };

  var visits = function () { try { return JSON.parse(localStorage.getItem('gl_demo_visits')) || []; } catch (e) { return []; } };

  return {
    visits: visits,
    visit: function (kind, name) { try { localStorage.setItem('gl_demo_visits', JSON.stringify(visits().concat({ at: Date.now(), kind: kind, name: name }).slice(-5000))); } catch (e) { /* storage full: the page still opens */ } },
    leads: leads,
    takeLead: function (l, from) { keepLeads([{ id: crypto.randomUUID(), at: Date.now(), from: from, name: cut(l.name, 120), reach: cut(l.reach, 200), message: cut(l.message, 2000) }].concat(leads())); },
    removeLead: function (id) { keepLeads(leads().filter(function (r) { return r.id !== id; })); },
    demo: true, fromLink: done, user: function () { return me; }, signIn: done, signUp: done, signOut: function () {}, choosing: function () { return false; },
    rest: rest, rpc: rpc, upload: publicUrl, publicUrl: publicUrl,
  };
})();
