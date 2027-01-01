/* The little bit of Supabase the app uses, over plain fetch (no library, no build). */
window.GL = (function () {
  var KEY = 'gl_session';
  var cfg = null;
  var config = function () { return cfg || (cfg = fetch('/api/config').then(function (r) { return r.json(); })); };
  var read = function () { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  var write = function (s) { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); };

  // choosing: came in by an emailed link and still has no password of their own; kept with the session so a reload cannot lose it
  function keep(d, choosing) {
    if (d && d.access_token) write({ choosing: !!choosing, access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user: d.user });
    return d;
  }
  function parse(r) {
    return r.text().then(function (t) {
      var d = null; try { d = t ? JSON.parse(t) : null; } catch (e) { d = t; }
      if (!r.ok) { var err = new Error((d && (d.msg || d.message || d.error_description || d.error)) || 'Request failed (' + r.status + ')'); err.status = r.status; throw err; }
      return d;
    });
  }
  function call(path, opts, token) {
    return config().then(function (c) {
      if (!c.url) throw new Error('GenieList is not connected to its database yet.');
      var headers = Object.assign({ apikey: c.anonKey, authorization: 'Bearer ' + (token || c.anonKey) }, opts.headers);
      var body = opts.body;
      if (body && !(body instanceof Blob)) { headers['content-type'] = 'application/json'; body = JSON.stringify(body); }
      return fetch(c.url + path, { method: opts.method || 'GET', headers: headers, body: body }).then(parse);
    });
  }
  var refreshing = null;
  function token() {
    var s = read();
    if (!s) return Promise.reject(Object.assign(new Error('Please sign in.'), { status: 401 }));
    if (s.expires_at - Date.now() > 60000) return Promise.resolve(s.access_token);
    refreshing = refreshing || call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: s.refresh_token } })
      .then(function (d) { return keep(d, (read() || {}).choosing).access_token; })
      .catch(function (e) { if (e.status === 400 || e.status === 401) write(null); throw e; })
      .finally(function () { refreshing = null; });
    return refreshing;
  }
  var authed = function (path, opts) { return token().then(function (t) { return call(path, opts || {}, t); }); };

  // The link in the confirmation email comes back here with the session in the #fragment.
  function fromLink() {
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get('error_description')) {
      history.replaceState(null, '', location.pathname + location.search);
      return Promise.reject(new Error('That link has expired or was already used. Type your email and press “Forgot password?” for a new one.'));
    }
    if (!h.get('access_token')) return Promise.resolve();
    // an invitation or a reset is for choosing a password; it replaces whoever was signed in, because they asked for it by email
    var choosing = /^(recovery|invite)$/.test(h.get('type') || '');
    // someone already signed in stays who they are: a link must not swap the account under them
    if (read() && !choosing) { history.replaceState(null, '', location.pathname + location.search); return Promise.resolve(); }
    var t = h.get('access_token');
    history.replaceState(null, '', location.pathname + location.search);
    return call('/auth/v1/user', {}, t).then(function (user) {
      keep({ access_token: t, refresh_token: h.get('refresh_token'), expires_in: Number(h.get('expires_in')), user: user }, choosing);
      return choosing;
    });
  }

  var publicUrl = function (path) { return config().then(function (c) { return c.url + '/storage/v1/object/public/photos/' + path; }); };

  // Leads and visits from the public tour pages. The screens read them without waiting, so refresh() loads them first.
  var leadRows = [], visitRows = [], loadedFor = null;
  var owner = function () { var s = read(); return (s && s.user && s.user.id) || null; };
  var mine = function (rows) { return loadedFor === owner() ? rows : []; };
  function refresh() {
    var who = owner(), since = new Date(Date.now() - 15 * 864e5).toISOString();
    return Promise.all([
      authed('/rest/v1/tour_leads?select=*&order=created_at.desc&limit=500'),
      authed('/rest/v1/tour_visits?select=hour,n,source&hour=gte.' + since + '&order=hour.desc&limit=1000'),
      authed('/rest/v1/site_visits?select=hour,n,source&hour=gte.' + since + '&order=hour.desc&limit=1000'),
    ]).then(function (got) {
      leadRows = got[0].map(function (r) { return { id: r.id, at: Date.parse(r.created_at), from: r.source, name: r.name, reach: r.reach, message: r.message || '', status: r.status || 'new', notes: r.notes || '', followUp: r.follow_up || '' }; });
      visitRows = [];
      [['tour', got[1]], ['site', got[2]]].forEach(function (pair) {
        pair[1].forEach(function (r) { for (var i = 0; i < r.n; i++) visitRows.push({ at: Date.parse(r.hour), kind: pair[0], name: r.source }); });
      });
      loadedFor = who;
    });
  }
  function removeLead(id) {
    return authed('/rest/v1/tour_leads?id=eq.' + encodeURIComponent(id), { method: 'DELETE' })
      .then(function () { leadRows = leadRows.filter(function (r) { return r.id !== id; }); });
  }

  // change: { status, notes, follow_up }
  function updateLead(id, change) {
    return authed('/rest/v1/tour_leads?id=eq.' + encodeURIComponent(id), { method: 'PATCH', body: change })
      .then(function () {
        leadRows.forEach(function (r) {
          if (r.id !== id) return;
          if ('status' in change) r.status = change.status;
          if ('notes' in change) r.notes = change.notes || '';
          if ('follow_up' in change) r.followUp = change.follow_up || '';
        });
      });
  }

  return {
    updateLead: updateLead,
    refresh: refresh,
    leads: function () { return mine(leadRows); },
    visits: function () { return mine(visitRows); },
    removeLead: removeLead,
    fromLink: fromLink,
    token: token,
    user: function () { var s = read(); return s && s.user; },
    signIn: function (email, password) { return call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: password } }).then(function (d) { return keep(d); }); },
    signUp: function (email, password) { return call('/auth/v1/signup', { method: 'POST', body: { email: email, password: password } }).then(function (d) {
      // for an email that already has an account Supabase answers as if all went well, with no identities, and sends nothing
      if (d && d.identities && !d.identities.length) throw new Error('User already registered');
      return keep(d);
    }); },
    forgot: function (email) { return call('/auth/v1/recover?redirect_to=' + encodeURIComponent(location.origin + '/'), { method: 'POST', body: { email: email } }); },
    setPassword: function (password) { return authed('/auth/v1/user', { method: 'PUT', body: { password: password } }).then(function (d) {
      var s = read(); if (s) { s.choosing = false; write(s); }
      return d;
    }); },
    choosing: function () { return !!(read() || {}).choosing; },
    signOut: function () { write(null); },
    rest: function (path, opts) { return authed('/rest/v1/' + path, opts); },
    rpc: function (fn, args) { return authed('/rest/v1/rpc/' + fn, { method: 'POST', body: args || {} }); },
    upload: function (path, blob) {
      return authed('/storage/v1/object/photos/' + path, { method: 'POST', body: blob, headers: { 'content-type': 'image/jpeg' } })
        .then(function () { return publicUrl(path); });
    },
    publicUrl: publicUrl,
    removeUpload: function (path) { return authed('/storage/v1/object/photos/' + path, { method: 'DELETE' }); },
  };
})();
