/* Puts a page made on the Site screen on the web, and takes it down. The page's data is built here from what the
   agent typed (and, for one home, from their published tour); photos move from this device to public storage. */
window.GLPages = (function () {
  var read = function (key, or) { try { return JSON.parse(localStorage.getItem(key)) || or; } catch (e) { return or; } };
  var mine = function (ref) { return GL.user().id + '/site-' + ref.replace('local:', '') + '.jpg'; };

  function data(site) {
    var me = read('gl_demo_agent', {});
    var agent = { name: me.name, title: 'REALTOR®', brokerage: me.brokerage, phone: me.phone };
    if (site.look === 'showcase') {
      var h = site.home;
      return GL.rest('tours?select=listing,status,slug').then(function (rows) {
        var t = rows.filter(function (r) { return r.slug === h.tour && r.status === 'published'; })[0];
        if (!t) throw new Error('This page is built from a tour. Publish that tour first.');
        var L = JSON.parse(JSON.stringify(t.listing));
        L.agent = agent;
        L.property = { address: h.address, city: h.city, state: h.state, zip: h.zip, price: Number(h.price), beds: h.beds, baths: h.baths, sqft: Number(h.sqft), type: 'For sale', blurb: h.blurb, features: [] };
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

  // Each device photo is uploaded once; the address is remembered so an edit does not upload it again.
  function uploaded(value) {
    var urls = read('gl_site_urls', {});
    return GLLocal.refs(value).reduce(function (chain, ref) {
      if (urls[ref]) return chain;
      return chain.then(function () { return GLLocal.photo(ref); }).then(function (ph) {
        if (!ph) throw new Error('A photo for this page is not on this device. Press Edit and add it again.');
        return GL.upload(mine(ref), ph.blob).then(function (url) { urls[ref] = url; localStorage.setItem('gl_site_urls', JSON.stringify(urls)); });
      });
    }, Promise.resolve()).then(function () { return GLLocal.map(value, function (s) { return urls[s] || s; }); });
  }

  // Pages come with the paid plans. The database enforces it; asking first gives a plain reason before any upload.
  var NEEDS_PLAN = 'Web pages come with a paid plan. Choose one in Settings, then try again.';
  function allow() {
    return GL.rpc('can_publish_pages').then(function (ok) { if (ok !== true) throw new Error(NEEDS_PLAN); });
  }

  function put(site) {
    return allow().then(function () { return data(site); }).then(uploaded).then(function (made) {
      return GL.rest('sites?on_conflict=id', {
        method: 'POST',
        headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
        body: { id: site.id, slug: site.slug, look: site.look, palette: site.palette || null, title: String(site.title).slice(0, 200), data: made, updated_at: new Date().toISOString() },
      });
    });
  }

  // `spare` is the page's device photo, removed from public storage too when no other page uses it.
  function drop(id, spare) {
    return GL.rest('sites?id=eq.' + encodeURIComponent(id), { method: 'DELETE' }).then(function () {
      var urls = read('gl_site_urls', {});
      if (!spare || !urls[spare]) return;
      return GL.removeUpload(mine(spare)).then(function () { delete urls[spare]; localStorage.setItem('gl_site_urls', JSON.stringify(urls)); }, function () {});
    });
  }

  return { put: put, drop: drop, allow: allow };
})();
