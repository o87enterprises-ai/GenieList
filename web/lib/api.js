/* The little bit of Supabase the app uses, over plain fetch (no library, no build). */
window.GL = (function () {
  var KEY = 'gl_session';
  var cfg = null;
  var config = function () { return cfg || (cfg = fetch('/api/config').then(function (r) { return r.json(); })); };
  var read = function () { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  var write = function (s) { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); };

  function keep(d) {
    if (d && d.access_token) write({ access_token: d.access_token, refresh_token: d.refresh_token, expires_at: Date.now() + (d.expires_in || 3600) * 1000, user: d.user });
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
      .then(keep).then(function (d) { return d.access_token; })
      .catch(function (e) { if (e.status === 400 || e.status === 401) write(null); throw e; })
      .finally(function () { refreshing = null; });
    return refreshing;
  }
  var authed = function (path, opts) { return token().then(function (t) { return call(path, opts || {}, t); }); };

  // The link in the confirmation email comes back here with the session in the #fragment.
  function fromLink() {
    var h = new URLSearchParams(location.hash.slice(1));
    if (!h.get('access_token')) return Promise.resolve();
    var t = h.get('access_token');
    history.replaceState(null, '', location.pathname + location.search);
    return call('/auth/v1/user', {}, t).then(function (user) {
      keep({ access_token: t, refresh_token: h.get('refresh_token'), expires_in: Number(h.get('expires_in')), user: user });
    });
  }

  var publicUrl = function (path) { return config().then(function (c) { return c.url + '/storage/v1/object/public/photos/' + path; }); };

  return {
    fromLink: fromLink,
    token: token,
    user: function () { var s = read(); return s && s.user; },
    signIn: function (email, password) { return call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: password } }).then(keep); },
    signUp: function (email, password) { return call('/auth/v1/signup', { method: 'POST', body: { email: email, password: password } }).then(keep); },
    signOut: function () { write(null); },
    rest: function (path, opts) { return authed('/rest/v1/' + path, opts); },
    rpc: function (fn, args) { return authed('/rest/v1/rpc/' + fn, { method: 'POST', body: args || {} }); },
    upload: function (path, blob) {
      return authed('/storage/v1/object/photos/' + path, { method: 'POST', body: blob, headers: { 'content-type': 'image/jpeg' } })
        .then(function () { return publicUrl(path); });
    },
    publicUrl: publicUrl,
  };
})();
