/* The colourways of each look. One swap table recolours both the site page and the ad pictures,
   so a page and its ads always match. The first of each look is the original design. */
window.GLPalettes = (function () {
  var swap = function (from, to) { var m = {}; from.split(' ').forEach(function (c, i) { m['#' + c] = '#' + to.split(' ')[i]; }); return m; };
  var DIRECTOR = '0d0807 ff5a1f ff9a45 f5ede5 7d2106 2c0d06 ffd2a1 ff8a35 c93405 1c100b ff6a26 ffc98f';
  var EDITORIAL = '0e0e0e eeece8 bdbbb7';
  var SHOWCASE = 'eceef0 14161c 6b707b 0b0e1c f4f5f6 d9dce0 27305a f7f8f9';
  var ALL = {
    director: [
      { id: 'ember', name: 'Ember', map: null },
      { id: 'violet', name: 'Violet hour', map: swap(DIRECTOR, '08060f 8b6cff ab94ff f1edfb 2c147d 160b38 ddd2ff 9a7dff 5636d6 140f24 8f70ff c9baff') },
      { id: 'emerald', name: 'Emerald', map: swap(DIRECTOR, '06100c 1fae7e 4fc79c eef2ea 064a34 052318 c8f0dc 2cbc8b 0e7653 0f1f18 22b283 a5e5c8') }
    ],
    editorial: [
      { id: 'mono', name: 'Black and white', map: null },
      { id: 'navy', name: 'Navy and ivory', map: swap(EDITORIAL, '101d38 f1ece1 b7bfd1') },
      { id: 'oxblood', name: 'Oxblood and blush', map: swap(EDITORIAL, '3b0d16 f3e8e3 d6bab4') }
    ],
    showcase: [
      { id: 'pearl', name: 'Pearl', map: null },
      { id: 'sand', name: 'Sand', map: swap(SHOWCASE, 'efe9df 2a2118 7d7062 1f170f f6f2ea ddd4c5 4d3b26 f9f6f0') },
      { id: 'sage', name: 'Sage', map: swap(SHOWCASE, 'e7ede8 17241d 62726a 0e1c15 f1f5f2 d2dbd4 2c4f3b f5f8f6') }
    ]
  };

  var read = function () { try { return JSON.parse(localStorage.getItem('gl_demo_palette')) || {}; } catch (e) { return {}; } };
  var find = function (look, id) { return (ALL[look] || []).filter(function (p) { return p.id === id; })[0]; };
  // the colourway the person agreed to for this look, if any
  var chosen = function (look) { var p = find(look, read()[look]); return p ? p.id : ''; };
  var keep = function (look, id) { var all = read(); all[look] = id; localStorage.setItem('gl_demo_palette', JSON.stringify(all)); };
  var map = function (look, id) { var p = find(look, id); return p && p.map; };
  // '#0d0807cc' keeps its see-through ending
  var colour = function (m, c) { var to = m[String(c).slice(0, 7).toLowerCase()]; return to ? to + c.slice(7) : c; };

  // a site page opened with ?palette=… recolours its own stylesheet
  var page = /\/sites\/([a-z]+)\//.exec(location.pathname), want = page && map(page[1], new URLSearchParams(location.search).get('palette'));
  if (want) {
    var root = document.documentElement;
    root.style.visibility = 'hidden';
    Promise.all([].map.call(document.querySelectorAll('link[rel=stylesheet]'), function (link) {
      if (new URL(link.href).origin !== location.origin) return null;
      return fetch(link.href).then(function (r) { return r.text(); }).then(function (css) {
        var style = document.createElement('style');
        style.textContent = css.replace(/#[0-9a-f]{8}\b|#[0-9a-f]{6}\b/gi, function (c) { return colour(want, c); });
        link.replaceWith(style);
      });
    })).finally(function () { root.style.visibility = ''; });
  }

  return { all: ALL, chosen: chosen, keep: keep, map: map, colour: colour };
})();
