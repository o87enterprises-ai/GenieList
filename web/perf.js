/* The Performance tile: your website checked beside the competitors you name. Demo only for now. */
window.GLPerf = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el;
  var KEY = 'gl_demo_perf';
  // [check, what it is, what to do about it]
  var CHECKS = [
    ['secure', 'Secure padlock', 'Turn on HTTPS. Your web host can do this for free.'],
    ['fast', 'Answers quickly', 'The page takes too long to answer. Ask your web host about speed.'],
    ['phone', 'Fits a phone', 'The page is not set up for phone screens.'],
    ['listed', 'Google may list it', 'The page tells Google to hide it. Turn that setting off.'],
    ['title', 'Good page title', 'Give the page a title of 10 to 70 letters, with your name and town.'],
    ['description', 'Search description', 'Add two sentences that appear under your name in Google.'],
    ['heading', 'Clear headline', 'Add one large headline that says what you do and where.'],
    ['alt', 'Photos described', 'Give each photo a short description, so Google can read it.'],
    ['preview', 'Picture when shared', 'Choose the picture that shows when your link is texted or posted.'],
    ['data', 'Business details for Google', 'Add your business name, phone and area in the form Google reads.'],
  ];
  var GOOGLE = [['speed', 'Speed'], ['seo', 'Search'], ['access', 'Easy to use'], ['practice', 'Good practice']];

  var saved = function () { try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch (e) { return null; } };
  var keep = function (v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage full: results still show */ } };
  var ask = function (path, address) {
    return fetch(path + '?url=' + encodeURIComponent(address)).then(function (r) { return r.json(); })
      .catch(function () { return { error: 'The check could not run. Are you online?' }; });
  };
  var score = function (r) { return CHECKS.filter(function (c) { return r.pass[c[0]]; }).length; };

  function show(data) {
    var out = $('perfOut'); out.textContent = '';
    if (!data || !data.rows) return;
    var ok = data.rows.filter(function (r) { return !r.error; });
    data.rows.forEach(function (r) { if (r.error) out.appendChild(el('p', r.address + ': ' + r.error, 'msg bad')); });
    if (!ok.length) return;

    var tiles = el('div', '', 'stats scores');
    ok.forEach(function (r) {
      var t = el('div', '', 'stat' + (r.mine ? ' mine' : '')), b = el('b', String(score(r)));
      b.appendChild(el('i', '/' + CHECKS.length));
      t.appendChild(b); t.appendChild(el('span', r.mine ? 'You' : r.host)); tiles.appendChild(t);
    });
    out.appendChild(tiles);

    var table = el('table', '', 'table compare'), head = el('tr');
    head.appendChild(el('th', 'Check'));
    ok.forEach(function (r) { head.appendChild(el('th', r.mine ? 'You' : r.host)); });
    table.appendChild(head);
    var line = function (label, cell) {
      var tr = el('tr'); tr.appendChild(el('td', label));
      ok.forEach(function (r) { tr.appendChild(cell(r)); });
      table.appendChild(tr);
    };
    CHECKS.forEach(function (c) {
      line(c[1], function (r) {
        var td = el('td', r.pass[c[0]] ? '✓' : '✕', r.pass[c[0]] ? 'yes' : 'no');
        td.setAttribute('aria-label', r.pass[c[0]] ? 'Yes' : 'No');
        return td;
      });
    });
    line('Seconds to answer', function (r) { return el('td', (r.ms / 1000).toFixed(1)); });
    if (ok.some(function (r) { return r.google; })) {
      GOOGLE.forEach(function (g) {
        line('Google: ' + g[1], function (r) { var v = r.google && r.google[g[0]]; return el('td', v == null ? '–' : String(v)); });
      });
    }
    out.appendChild(table);
    if (data.note) out.appendChild(el('p', data.note, 'lede'));

    var mine = ok.filter(function (r) { return r.mine; })[0];
    if (mine) {
      var todo = CHECKS.filter(function (c) { return !mine.pass[c[0]]; });
      var ahead = function (c) { return ok.filter(function (r) { return !r.mine && r.pass[c[0]]; }).length; };
      todo.sort(function (a, b) { return ahead(b) - ahead(a); });
      out.appendChild(el('h2', todo.length ? 'Fix these next' : 'Your page passes every check.'));
      var ol = el('ol', '', 'fixes');
      todo.forEach(function (c) {
        var li = el('li', c[2]), n = ahead(c);
        if (n) li.appendChild(el('small', n + (n === 1 ? ' competitor already does' : ' competitors already do') + ' this.'));
        ol.appendChild(li);
      });
      out.appendChild(ol);
    }
    out.appendChild(el('p', 'Checked ' + new Date(data.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) +
      '. These checks read each home page as it first arrives; they are not a Google ranking.', 'lede'));
  }

  function run(e) {
    e.preventDefault(); app.say('');
    var f = e.target, mine = f.elements.mine.value.trim();
    var others = [f.elements.c1, f.elements.c2, f.elements.c3].map(function (i) { return i.value.trim(); });
    if (!mine) return app.say('Add your own website address first.', true);
    check(mine, others);
  }
  // resolves with the results once the pages are read; Google's scores arrive on screen afterwards
  function check(mine, others) {
    open();
    var f = $('perfForm');
    f.elements.mine.value = mine;
    others.forEach(function (v, i) { f.elements['c' + (i + 1)].value = v; });
    var rows = [mine].concat(others.filter(Boolean)).map(function (a, i) { return { address: a, mine: i === 0 }; });
    var go = $('perfGo'); go.disabled = true; $('perfOut').textContent = '';
    app.say('Checking ' + rows.length + (rows.length === 1 ? ' site…' : ' sites…'));
    var data = { at: Date.now(), mine: mine, others: others, rows: rows };
    var read = Promise.all(rows.map(function (r) {
      return ask('/api/check', r.address).then(function (v) { Object.assign(r, v.pass || v.error ? v : { error: 'The check is not available.' }); });
    })).then(function () { show(data); keep(data); return data; });
    read.then(function () {
      var ok = rows.filter(function (r) { return !r.error; });
      if (!ok.length) return app.say('');
      app.say('Asking Google for its scores. This can take a minute…');
      return Promise.all(ok.map(function (r) {
        return ask('/api/speed', r.address).then(function (v) {
          if (v.scores) r.google = v.scores;
          else data.note = v.off ? 'Google’s own scores are not switched on yet.' : v.error;
        });
      })).then(function () { show(data); keep(data); app.say(''); });
    }).finally(function () { go.disabled = false; });
    return read;
  }

  function open() {
    app.say(''); app.view('vPerf');
    var data = saved(), f = $('perfForm');
    f.onsubmit = run;
    if (data) {
      f.elements.mine.value = data.mine || '';
      (data.others || []).forEach(function (v, i) { f.elements['c' + (i + 1)].value = v; });
    }
    show(data);
  }

  return { open: open, check: check, saved: saved };
})();
