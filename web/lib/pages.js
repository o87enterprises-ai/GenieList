/* Puts a page made on the Site screen on the web, and takes it down. The page's data is built here from what the
   agent typed (and, for one home, from their published tour). If they connected their own Cloudflare, the page is
   published there and its photos go straight to it; otherwise the photos move to our public storage. */
window.GLPages = (function () {
  var read = function (key, or) { try { return JSON.parse(localStorage.getItem(key)) || or; } catch (e) { return or; } };
  var mine = function (ref) { return GL.user().id + '/site-' + ref.replace('local:', '') + '.jpg'; };
  var GONE = 'A photo for this page is not on this device. Press Edit and add it again.';
  // Pages we host come with the paid plans; on their own Cloudflare they are free. The database enforces both.
  var NEEDS_PLAN = 'Web pages come with a paid plan, or host them free on your own Cloudflare (Site screen).';
  var SOON = 'Showcase pages on your own Cloudflare are coming soon. Director and Editorial work there now.';

  function data(site) {
    var me = read('gl_demo_agent', {});
    var agent = { name: me.name, title: 'Real Estate Agent', brokerage: me.brokerage, phone: me.phone };
    if (site.look === 'showcase') {
      var h = site.home;
      return GL.rest('tours?select=listing,status,slug').then(function (rows) {
        var t = rows.filter(function (r) { return r.slug === h.tour && r.status === 'published'; })[0];
        if (!t) throw new Error('This page is built from a tour. Publish that tour first.');
        var L = JSON.parse(JSON.stringify(t.listing));
        var was = L.property || {};
        L.agent = agent;
        L.property = { address: h.address, city: h.city, state: h.state, zip: h.zip, price: Number(h.price), beds: h.beds, baths: h.baths, sqft: Number(h.sqft), type: was.type || 'For sale', blurb: h.blurb, features: was.features || [], built: was.built, mls: was.mls };
        L.building = { image: h.frontRef };
        L.tourUrl = location.origin + '/t/' + t.slug;
        return L;
      });
    }
    var towns = String(me.towns || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    agent.portrait = me.portraitRef;
    return Promise.resolve({
      agent: agent,
      headline: [String(me.name).split(/\s+/)[0], me.line],
      intro: 'A real estate agent with ' + me.brokerage + (towns[0] ? ' serving ' + towns[0] + ' and the surrounding communities.' : '.'),
      about: me.about || '',
      areas: towns,
      services: [
        { name: 'Buying', text: 'Your first home or your next one, with straightforward guidance.' },
        { name: 'Selling', text: 'Selling and moving on, with communication that keeps you informed.' },
        { name: 'Exploring', text: "Not sure yet? Talk through the market and what's possible." },
        { name: '3D tours', text: 'Walk the floor plan and every room before you visit.' },
      ],
    });
  }

  function save(site, made) {
    return GL.rest('sites?on_conflict=id', {
      method: 'POST',
      headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
      body: { id: site.id, slug: site.slug, look: site.look, palette: site.palette || null, title: String(site.title).slice(0, 200), data: made, updated_at: new Date().toISOString() },
    });
  }
  var remove = function (id) { return GL.rest('sites?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }); };

  // Each device photo is uploaded once; the address is remembered so an edit does not upload it again.
  function uploaded(value) {
    var urls = read('gl_site_urls', {});
    return GLLocal.refs(value).reduce(function (chain, ref) {
      if (urls[ref]) return chain;
      return chain.then(function () { return GLLocal.photo(ref); }).then(function (ph) {
        if (!ph) throw new Error(GONE);
        return GL.upload(mine(ref), ph.blob).then(function (url) { urls[ref] = url; localStorage.setItem('gl_site_urls', JSON.stringify(urls)); });
      });
    }, Promise.resolve()).then(function () { return GLLocal.map(value, function (s) { return urls[s] || s; }); });
  }
  var ours = function (site) { return data(site).then(uploaded).then(function (made) { return save(site, made); }); };

  /* ---------------- their own Cloudflare ---------------- */
  function cf(path, method, body) {
    return GL.token().then(function (t) {
      var headers = { authorization: 'Bearer ' + t };
      if (body) headers['content-type'] = 'application/json';
      return fetch('/api/cf/' + path, { method: method || 'GET', headers: headers, body: body && JSON.stringify(body) });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) { return { status: r.status, body: b }; });
    });
  }
  // A failed answer must not read as "not connected": the photos would then go to our storage.
  function status() {
    if (window.GL.demo) return Promise.resolve({ on: false });
    return cf('status').then(function (r) {
      if (r.status !== 200) throw new Error(r.body.error || 'Your account could not be reached. Try again.');
      return r.body;
    });
  }

  function base64(blob) {
    return blob.arrayBuffer().then(function (buffer) {
      var bytes = new Uint8Array(buffer), s = '';
      for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      return btoa(s);
    });
  }
  // The photo for an id, from this device, or an error naming the page that needs it.
  function add(photos, id) {
    return GLLocal.photo('local:' + id).then(function (ph) {
      if (ph) return base64(ph.blob).then(function (s) { photos[id] = s; });
      return GL.rest('sites?select=title,data').then(function (rows) {
        var page = rows.filter(function (r) { return JSON.stringify(r.data).indexOf(id) >= 0; })[0];
        throw new Error(page ? 'Add the photo for "' + page.title + '" again: it is not on this device.' : GONE);
      });
    });
  }
  var each = function (list, work) { return list.reduce(function (chain, x) { return chain.then(function () { return work(x); }); }, Promise.resolve()); };

  // One publish at a time: two at once would spend the same sign-in token twice.
  var queue = Promise.resolve();
  function publish(ids, pages) {
    var run = function () {
      var photos = {}, name, waited = false, asked = 0;
      var send = function () {
        return cf('publish', 'POST', { photos: photos, subdomain: name, pages: pages }).then(function (r) {
          if (r.status === 200) {
            if (r.body.warning) window.alert(r.body.warning);
            return r.body.url;
          }
          if (r.body.missing && asked++ < 2) return each(r.body.missing, function (id) { return add(photos, id); }).then(send);
          if (r.body.retryAfter && !waited) {
            waited = true;
            return new Promise(function (done) { setTimeout(done, r.body.retryAfter * 1000); }).then(send);
          }
          if (r.body.needSubdomain) {
            var suggested = String(read('gl_demo_agent', {}).name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            name = window.prompt(r.body.error + '\nSmall letters, numbers and dashes. It is part of your web address.', name || suggested);
            if (name) return send();
          }
          throw new Error(r.body.error || 'Publishing did not work. Try again.');
        });
      };
      return each(ids, function (id) { return add(photos, id); }).then(send);
    };
    var result = queue.then(run, run);
    queue = result.catch(function () {});
    return result;
  }

  // Sends the pages with /p/ photo addresses. The Worker saves our copy only once they are live.
  function hosted(sites) {
    var ids = [], pages = [];
    return each(sites, function (site) {
      return data(site).then(function (made) {
        var out = GLLocal.map(made, function (s) {
          if (s.indexOf('local:') !== 0) return s;
          var id = s.slice(6);
          if (ids.indexOf(id) < 0) ids.push(id);
          return '/p/' + id + '.jpg';
        });
        pages.push({ id: site.id, slug: site.slug, look: site.look, palette: site.palette || null, title: String(site.title).slice(0, 200), data: out });
      });
    }).then(function () { return publish(ids, pages); });
  }

  function allow(look) {
    return GL.rpc('can_save_pages').then(function (ok) {
      if (ok !== true) throw new Error(NEEDS_PLAN);
      if (look !== 'showcase') return;
      return GL.rpc('can_publish_pages').then(function (paid) { if (paid !== true) throw new Error(SOON); });
    });
  }

  // Puts several pages online at once. Gives {id: address} for the ones now on their own Cloudflare.
  function putAll(sites) {
    var where = {};
    var cloud, paid = false;
    return status().then(function (found) {
      cloud = found;
      return cloud.connected ? GL.rpc('can_publish_pages').then(function (ok) { paid = ok === true; }) : null;
    }).then(function () {
      // a paid agent's page that we serve now stays with us until they choose to move it
      var own = cloud.connected ? sites.filter(function (s) { return s.look !== 'showcase' && (s.url || s.move || !s.online || !paid); }) : [];
      var rest = sites.filter(function (s) { return own.indexOf(s) < 0; });
      return each(rest, function (site) {
        // we host these: paid plans only, asked before any upload so the reason is plain
        return GL.rpc('can_publish_pages').then(function (paid) {
          if (paid !== true) throw new Error(site.look === 'showcase' && cloud.connected ? SOON : NEEDS_PLAN);
          return ours(site);
        });
      }).then(function () {
        if (!own.length) return where;
        return hosted(own).then(function (url) {
          own.forEach(function (s) { where[s.id] = url + '/' + s.slug + '/'; });
          return where;
        });
      });
    });
  }
  var put = function (site) { return putAll([site]).then(function (where) { return where[site.id]; }); };

  // `spare` is the page's device photo, removed from our storage too when no other page uses it.
  function drop(id, spare, there) {
    return remove(id).then(function () {
      // their site is rebuilt without it; if that fails the page is still listed here to delete again
      return there ? status().then(function (cloud) { return cloud.connected ? publish([], []) : null; }) : null;
    }).then(function () {
      var urls = read('gl_site_urls', {});
      if (!spare || !urls[spare]) return;
      return GL.removeUpload(mine(spare)).then(function () { delete urls[spare]; localStorage.setItem('gl_site_urls', JSON.stringify(urls)); }, function () {});
    });
  }

  function connect() {
    return cf('start', 'POST').then(function (r) {
      if (!r.body.url) throw new Error(r.body.error || 'That did not work. Try again.');
      location.href = r.body.url;
    });
  }
  function disconnect() {
    return cf('disconnect', 'POST').then(function (r) { if (r.status !== 200) throw new Error(r.body.error || 'That did not work. Try again.'); });
  }

  return { put: put, putAll: putAll, drop: drop, allow: allow, status: status, connect: connect, disconnect: disconnect };
})();
