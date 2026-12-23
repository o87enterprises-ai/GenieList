/* What the Ads, Post and Mail tiles share: the person's saved details and photos, ready to draw with. */
window.GLStudio = (function () {
  var read = function (key, or) { try { return JSON.parse(localStorage.getItem(key)) || or; } catch (e) { return or; } };
  var script = null;
  // the cut-out code ships with the site designs
  function tools() {
    return script || (script = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = '/sites/cutout.js';
      s.onload = res;
      s.onerror = function () { script = null; rej(new Error('Could not load the design tools. Check your connection.')); };
      document.head.appendChild(s);
    }));
  }
  var bitmap = function (ref) {
    return GLLocal.photo(ref).then(function (ph) {
      if (!ph) throw new Error('A photo is missing from this device. Open Site, press Edit and add it again.');
      return createImageBitmap(ph.blob);
    });
  };
  // Everything an ad can be about: you (once you have a Director or Editorial page) and each home with a Showcase page.
  function subjects() {
    var me = read('gl_demo_agent', {}), out = [];
    if (me.portraitRef && me.name) out.push({ id: 'me', label: 'Me', looks: ['director', 'editorial'], me: me });
    read('gl_demo_sites', []).forEach(function (s) {
      if (s.look === 'showcase' && s.home && s.home.frontRef) out.push({ id: s.id, label: s.home.address, looks: ['showcase'], home: s.home, slug: s.slug });
    });
    return out;
  }

  var cache = {};
  function data(subject) {
    var key = subject.id + (subject.home ? subject.home.frontRef : subject.me.portraitRef);
    var photo = cache[key] || (cache[key] = tools().then(GLArt.ready).then(function () {
      return bitmap(subject.home ? subject.home.frontRef : subject.me.portraitRef);
    }).then(function (bmp) {
      if (subject.home) return { house: GLArt.house(bmp) };
      var cut = GLArt.portrait(bmp);
      return { portrait: cut, grey: GLArt.mono(cut) };
    }).catch(function (e) { delete cache[key]; throw e; }));
    return photo.then(function (p) {
      var d = Object.assign({}, p);
      if (subject.home) d.home = Object.assign({}, subject.home, { word: window.bigWord(subject.home.address) });
      else {
        var me = subject.me;
        Object.assign(d, { name: me.name, brokerage: me.brokerage, phone: me.phone, line: me.line || 'real estate that feels clear.', about: me.about || '',
          towns: String(me.towns || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean) });
      }
      return d;
    });
  }

  function save(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  }
  var slug = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'genielist'; };
  var png = function (c) { return new Promise(function (res) { c.toBlob(res, 'image/png'); }); };

  return { read: read, tools: tools, subjects: subjects, data: data, save: save, slug: slug, png: png };
})();
