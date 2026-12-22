/* The Ads tile: your details and photos in finished ad pictures, ready to download. Demo only for now. */
window.GLAds = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el, studio = window.GLStudio;
  var NAMES = { director: 'Director', editorial: 'Editorial', showcase: 'Showcase' };
  var list = [], pick = 0, look = '', run = 0, urls = [];
  // Ads asks for itself, even when the colours were already agreed for a site
  var agreed = function () { return studio.read('gl_demo_adlooks', []).indexOf(look) >= 0; };

  function chips(box, labels, on, choose) {
    box.textContent = '';
    labels.forEach(function (label, i) {
      var b = el('button', label, 'chip' + (i === on ? ' on' : '')); b.type = 'button';
      b.setAttribute('aria-pressed', i === on ? 'true' : 'false');
      b.onclick = function () { choose(i); };
      box.appendChild(b);
    });
  }

  function show() {
    var s = list[pick], mine = ++run;
    if (s.looks.indexOf(look) < 0) look = s.looks[0];
    chips($('adAbout'), list.map(function (x) { return x.label; }), pick, function (i) { pick = i; show(); });
    chips($('adLook'), s.looks.map(function (l) { return NAMES[l]; }), s.looks.indexOf(look), function (i) { look = s.looks[i]; show(); colours(); });
    var out = $('adOut'); out.textContent = '';
    urls.forEach(URL.revokeObjectURL); urls = [];
    // nothing to download until they have seen the colours and agreed
    if (!agreed()) return;
    app.say('Drawing your ads…');
    studio.data(s).then(function (data) {
      // one at a time, so a phone is not asked to hold four big pictures at once
      return GLArt.formats.reduce(function (p, format) {
        return p.then(function () {
          if (mine !== run) return;
          var canvas = GLArt.draw(look, format, data), flyer = format[0] === 'flyer';
          var name = studio.slug(s.id === 'me' ? data.name : data.home.address) + '-' + look + '-' + format[0];
          var made = flyer ? GLPdf.jpeg(canvas).then(function (j) { return GLPdf.make([{ jpeg: j, w: canvas.width, h: canvas.height }], 612, 792); }) : studio.png(canvas);
          return Promise.all([made, app.jpeg(canvas)]).then(function (v) {
            if (mine !== run) return;
            var card = el('figure', '', 'ad ' + format[0]), img = el('img'), url = URL.createObjectURL(v[1]);
            urls.push(url);
            img.src = url; img.alt = format[1];
            var cap = el('figcaption'), b = el('button', flyer ? 'Download PDF' : 'Download', 'btn'); b.type = 'button';
            b.onclick = function () { GLUse('ads', s.id, app.say, function () { studio.save(v[0], name + (flyer ? '.pdf' : '.png')); }); };
            cap.appendChild(el('span', format[1])); cap.appendChild(b);
            card.appendChild(img); card.appendChild(cap); out.appendChild(card);
          });
        });
      }, Promise.resolve());
    }).then(function () { if (mine === run) app.say(''); }).catch(function (e) { app.say(e.message, true); });
  }

  // their own ad in each colourway
  function colours() {
    var s = list[pick], l = look;
    var data = studio.data(s);
    GLStyles.ask(l, NAMES[l] + ' ads', function (p) {
      return data.then(function (d) {
        var big = GLArt.draw(l, GLArt.formats[1], d, p), small = document.createElement('canvas');
        small.width = 540; small.height = 675;
        small.getContext('2d').drawImage(big, 0, 0, 540, 675);
        return small.toDataURL('image/jpeg', .88);
      });
    }, function () {
      localStorage.setItem('gl_demo_adlooks', JSON.stringify(studio.read('gl_demo_adlooks', []).filter(function (x) { return x !== l; }).concat(l)));
      show();
    });
  }

  function open() {
    app.say(''); app.view('vAds');
    list = studio.subjects();
    $('adNone').hidden = list.length > 0;
    $('adPick').hidden = !list.length;
    if (!list.length) { $('adOut').textContent = ''; return; }
    if (pick >= list.length) pick = 0;
    show();
    if (!agreed()) colours();
  }
  $('adColours').onclick = colours;

  return { open: open };
})();
