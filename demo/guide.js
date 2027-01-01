/* Demo build only: the guided walkthrough. It points at the next thing to tap while the person does it for real;
   nothing is blocked. Progress is kept on this device, so it follows them into the tour editor and back. */
(function () {
  var STATE = 'gl_guide', NEVER = 'gl_guide_never', LATER = 'gl_guide_later';
  var read = function (key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } };
  var rows = function (key) { return read(key) || []; };
  var q = function (s) { return document.querySelector(s); };
  var seen = function (s) { var n = q(s); return n && n.getClientRects().length ? n : null; };
  var tile = function (label) { return [].filter.call(document.querySelectorAll('#tiles button'), function (b) { var s = b.querySelector('span'); return s && s.textContent === label; })[0]; };
  var site = function (looks) { return rows('gl_demo_sites').some(function (s) { return looks.indexOf(s.look) >= 0; }); };
  var inEditor = /^\/editor/.test(location.pathname);
  var editorStep = function () { var all = [].slice.call(document.querySelectorAll('#steps .step')); return { all: all, at: all.indexOf(q('#steps .step[aria-current=step]')) }; };

  // where to point when the person is somewhere else in the app
  var toTile = function (label) {
    if (inEditor) return { text: 'Head back to GenieList to carry on.', go: '/' };
    if (seen('#vHome') && tile(label)) return { on: tile(label), text: 'Tap ' + label + '.', dim: true };
    return { on: q('#homeBtn'), text: 'Tap the house to go home.', dim: true };
  };

  var siteStep = function (pick, wrongForm, formText, lookOn, lookText) {
    return function () {
      if (seen('#vSiteForm')) {
        var form = q('#siteForm [name=front]').disabled ? 'agent' : 'home';
        return form === pick ? { on: q('#siteGo'), text: formText } : { on: q('#siteBack'), text: wrongForm, dim: true };
      }
      if (seen('#vLook')) return { on: q(lookOn), text: lookText, dim: true };
      if (seen('#vSite')) return { on: q('#newSite'), text: 'Press New site.', dim: true };
      return toTile('Site');
    };
  };
  var visit = function (view, label, text) { return { title: label, view: view, hint: function () { return seen('#' + view) ? { text: text } : toTile(label); } }; };

  var STEPS = [
    {
      title: 'Make your first tour',
      done: function () { return rows('gl_demo_tours').some(function (t) { return t.status === 'published'; }); },
      hint: function () {
        if (inEditor) {
          var e = editorStep(), n = e.all.length;
          if (e.at >= 0 && e.at === n - 1) return { on: q('#btnExport'), text: 'Press Publish. Your tour goes live.', dim: true };
          var next = e.all[e.at + 1];
          var name = e.all[e.at] ? e.all[e.at].textContent : '';
          if (/photo/i.test(name)) return { on: next, text: 'Put each photo in its room: drag it, or use “Move to…”. Then tap this next step.' };
          if (/plan/i.test(name)) return { on: next, text: 'Drag each purple dot onto its room. Then tap this next step.' };
          return { on: next, text: 'Check this step, then tap the next one.' };
        }
        if (seen('#vNew')) {
          if (seen('#newForm [name=address]')) return { on: q('#newGo'), text: 'Fill in what you know, then press Make my tour.' };
          var photos = !q('#newForm [name=photos]').closest('fieldset').hidden;
          return { on: q('#newForm fieldset:not([hidden]) .drop'), text: photos ?'Choose all your room photos at once, then press Next.' : 'Choose your floor plan picture, then press Next.' };
        }
        if (seen('#vTours')) return { on: q('#newBtn'), text: 'Press New tour. Have a floor plan and room photos ready.', dim: true };
        return toTile('Tour');
      },
    },
    {
      title: 'Make your own page',
      done: function () { return site(['director', 'editorial']); },
      hint: siteStep('agent', 'That one is for a single home. Go back and pick Director or Editorial.',
        'Add your photo on a plain background, fill in each box, then press Publish.', '#looks', 'Pick Director or Editorial. This one is about you.'),
    },
    {
      title: 'Make a page for the home',
      done: function () { return site(['showcase']); },
      hint: siteStep('home', 'That one is about you. Go back and pick Showcase.',
        'Pick your tour, add a photo of the front with some sky, fill in the facts, then press Publish.', '.look.showcase', 'Pick Showcase. It is built from your tour.'),
    },
    {
      title: 'Try it as a buyer',
      done: function () { return rows('gl_demo_leads').length > 0; },
      hint: function () {
        if (seen('#vSite') && q('#sites a')) return { on: q('#sites a'), text: 'Press View. At the bottom of the page, send yourself a message, then come back to this tab.', dim: true };
        return toTile('Site');
      },
    },
    visit('vLeads', 'Leads', 'Every message from your pages and tours lands here. Tap a number or email to answer.'),
    visit('vAds', 'Ads', 'Your ads are drawn for you. Choose a look and press Download.'),
    visit('vPost', 'Post', 'Your best time to post next, and two weeks of posts. Copy the words, download the picture, and post it yourself.'),
    visit('vMail', 'Mail', 'Find homes on the map or upload a list, then download your postcards.'),
    visit('vCharts', 'Charts', 'See how often your pages and tours are opened.'),
    visit('vPerf', 'Performance', 'Type your website and a competitor’s, then press Check them.'),
  ];

  var css = document.createElement('style');
  css.textContent = '.gd-ring{position:fixed;z-index:9990;pointer-events:none;border:2px solid #c9b6ff;border-radius:18px;box-shadow:0 0 22px #c9b6ff;transition:all .25s}'
    + '.gd-ring.dim{box-shadow:0 0 22px #c9b6ff,0 0 0 200vmax rgba(3,1,8,.55)}'
    + '.gd-card{position:fixed;z-index:9998;left:50%;transform:translateX(-50%);bottom:14px;width:min(440px,calc(100vw - 24px));box-sizing:border-box;padding:16px 18px;border-radius:22px;background:#fff;color:#1b0c40;font:15px/1.45 "Inter Tight",system-ui,sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.5)}'
    + '.gd-card.top{top:76px;bottom:auto}'
    + '.gd-card small{display:block;color:#6b5f8a;font-size:12px}'
    + '.gd-card b{display:block;margin:2px 0 4px;font:italic 400 23px "Instrument Serif",Georgia,serif}'
    + '.gd-card p{margin:0}'
    + '.gd-row,.gd-ask div{display:flex;gap:8px;align-items:center;margin-top:12px}'
    + '.gd-card button,.gd-ask button{min-height:40px;padding:0 18px;border:1px solid #1b0c4033;border-radius:99px;background:#fff;color:#1b0c40;font:600 14px "Inter Tight",system-ui,sans-serif;cursor:pointer}'
    + '.gd-card button.go,.gd-ask button.go{background:#1b0c40;border-color:#1b0c40;color:#fff}'
    + '.gd-card button:disabled{opacity:.35;cursor:default}'
    + '.gd-card .gd-end{margin-right:auto;border:0;padding:0;background:none;color:#6b5f8a;text-decoration:underline;font-weight:400}'
    + '.gd-ask{border:0;border-radius:26px;padding:26px;width:min(400px,92vw);background:#fff;color:#1b0c40;font:15px/1.5 "Inter Tight",system-ui,sans-serif}'
    + '.gd-ask::backdrop{background:rgba(3,1,8,.65)}'
    + '.gd-ask b{display:block;font:italic 400 30px/1.15 "Instrument Serif",Georgia,serif;margin-bottom:8px}'
    + '.gd-ask label{display:flex;flex-direction:row;gap:8px;align-items:center;margin:14px 0 0;color:#6b5f8a;font-size:14px}'
    + '.gd-ask input{width:18px;height:18px;margin:0;accent-color:#6d4fd0}'
    + '.gd-ask div{justify-content:flex-end}'
    + 'body.gd-on main{padding-bottom:240px}';
  document.head.appendChild(css);

  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  var button = function (text, cls, onClick) { var b = el('button', cls, text); b.type = 'button'; b.onclick = onClick; return b; };

  var ring = el('div', 'gd-ring'), card = el('div', 'gd-card');
  card.setAttribute('role', 'region'); card.setAttribute('aria-label', 'Walkthrough');
  var count = el('small'), title = el('b'), text = el('p'), row = el('div', 'gd-row');
  text.setAttribute('aria-live', 'polite');
  var end = button('End tour', 'gd-end', function () { stop(); });
  var back = button('Back', '', function () { move(-1); });
  var next = button('Skip', '', function () { move(1); });
  var go = button('Take me there', 'go', function () { location.href = '/'; });
  [end, go, back, next].forEach(function (n) { row.appendChild(n); });
  [count, title, text, row].forEach(function (n) { card.appendChild(n); });

  var at = 0, timer = 0, pointed = null;

  function draw() {
    var finished = at >= STEPS.length, step = STEPS[at];
    var done = !finished && step.done && step.done();
    var arrived = !finished && step.view && !!seen('#' + step.view);
    var hint = finished ? { text: 'That is everything. You can run this again from Settings.' } : done ? { text: 'Done ✓ Press Next.' } : step.hint();
    var say = function (node, value) { if (node.textContent !== value) node.textContent = value; };
    say(count, finished ? 'All done' : 'Step ' + (at + 1) + ' of ' + STEPS.length);
    say(title, finished ? 'You’re set' : step.title);
    say(text, hint.text);
    say(next, finished ? 'Close' : done || arrived ? 'Next' : 'Skip');
    next.className = finished || done || arrived ? 'go' : '';
    back.disabled = at === 0;
    go.hidden = !hint.go;

    var target = hint.on && hint.on.getClientRects().length ? hint.on : null;
    if (target !== pointed) { pointed = target; if (target) target.scrollIntoView({ block: 'nearest' }); }
    ring.hidden = !target;
    if (!target) { card.classList.remove('top'); return; }
    var r = target.getBoundingClientRect();
    ring.classList.toggle('dim', !!hint.dim);
    ring.style.left = r.left - 6 + 'px'; ring.style.top = r.top - 6 + 'px';
    ring.style.width = r.width + 12 + 'px'; ring.style.height = r.height + 12 + 'px';
    // keep the card off the thing it points at
    card.classList.toggle('top', r.bottom > innerHeight - card.offsetHeight - 30 && r.top > card.offsetHeight + 90);
  }

  function move(by) {
    at += by;
    if (at > STEPS.length) return stop();
    localStorage.setItem(STATE, JSON.stringify({ at: at }));
    pointed = null;
    draw();
  }
  function start(from) {
    at = from || 0;
    localStorage.setItem(STATE, JSON.stringify({ at: at }));
    document.body.appendChild(ring); document.body.appendChild(card); document.body.classList.add('gd-on');
    clearInterval(timer); timer = setInterval(draw, 250); draw();
  }
  function stop() {
    clearInterval(timer); localStorage.removeItem(STATE);
    ring.remove(); card.remove(); document.body.classList.remove('gd-on');
  }

  function ask() {
    var box = el('dialog', 'gd-ask');
    box.appendChild(el('b', '', 'Would you like a guided walkthrough?'));
    box.appendChild(el('span', '', 'It points to each step while you do it, in the order that works best.'));
    var never = el('input'); never.type = 'checkbox';
    var label = el('label'); label.appendChild(never); label.appendChild(document.createTextNode('Don’t show this again'));
    box.appendChild(label);
    var choose = function (yes) {
      if (never.checked) localStorage.setItem(NEVER, '1'); else sessionStorage.setItem(LATER, '1');
      box.close(); box.remove();
      if (yes) start(0);
    };
    var row2 = el('div');
    row2.appendChild(button('No', '', function () { choose(false); }));
    row2.appendChild(button('Yes', 'go', function () { choose(true); }));
    box.appendChild(row2);
    box.addEventListener('cancel', function () { choose(false); });
    document.body.appendChild(box);
    box.showModal();
  }

  var settings = q('#vSettings');
  if (settings) {
    var again = el('div', 'card');
    again.appendChild(button('Show me around', 'btn', function () { q('#homeBtn').click(); start(0); }));
    settings.appendChild(again);
  }

  var saved = read(STATE);
  if (saved) start(saved.at);
  else if (!inEditor && !localStorage.getItem(NEVER) && !sessionStorage.getItem(LATER)) ask();
})();
