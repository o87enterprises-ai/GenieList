/* The Charts tile: real visits to your pages and tours, and the leads they brought. */
window.GLCharts = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el;
  var DAYS = 14, DAY = 864e5;
  var startOfDay = function (t) { var d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  var short = function (t) { return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); };
  var plural = function (n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); };

  function recentRows() {
    var since = startOfDay(Date.now()) - (DAYS - 1) * DAY - 12 * 36e5;   // half a day of slack for clock changes
    var recent = function (r) { return r.at >= since; };
    return { visits: GL.visits().filter(recent), leads: GL.leads().filter(recent) };
  }
  var count = function (visits, kind) { return visits.filter(function (v) { return v.kind === kind; }).length; };
  function summary() { var r = recentRows(); return { site: count(r.visits, 'site'), tour: count(r.visits, 'tour'), leads: r.leads.length }; }

  function open() {
    app.say(''); app.view('vCharts');
    if (!GL.refresh) return draw(); // the demo keeps them in this browser
    GL.refresh().then(draw, function (e) { app.say(e.message); });
  }

  function draw() {
    var rows = recentRows(), visits = rows.visits, leads = rows.leads;

    var tiles = $('stats'); tiles.textContent = '';
    [['Page visits', count(visits, 'site')], ['Tour views', count(visits, 'tour')], ['Leads', leads.length]].forEach(function (s) {
      var t = el('div', '', 'stat'); t.appendChild(el('b', s[1].toLocaleString('en-US'))); t.appendChild(el('span', s[0])); tiles.appendChild(t);
    });

    // one series, one hue: visits a day
    var days = [];
    for (var i = DAYS - 1; i >= 0; i--) { var noon = new Date(); noon.setHours(12, 0, 0, 0); noon.setDate(noon.getDate() - i); days.push({ at: startOfDay(noon.getTime()), n: 0 }); }
    visits.forEach(function (v) { var d = startOfDay(v.at); days.forEach(function (x) { if (x.at === d) x.n++; }); });
    var top = Math.max.apply(null, days.map(function (d) { return d.n; }).concat(4));
    var bars = $('bars'), tip = $('tip'); bars.textContent = ''; tip.textContent = '';
    $('top').textContent = top;
    days.forEach(function (d) {
      var col = el('button', '', 'col'); col.type = 'button';
      var text = short(d.at) + ': ' + plural(d.n, 'visit');
      col.setAttribute('aria-label', text);
      var bar = el('i'); bar.style.height = d.n / top * 100 + '%'; col.appendChild(bar);
      col.onpointerenter = col.onfocus = col.onclick = function () { tip.textContent = text; };
      col.onpointerleave = col.onblur = function () { tip.textContent = ''; };
      bars.appendChild(col);
    });
    $('from').textContent = short(days[0].at); $('to').textContent = 'Today';

    var by = {};
    var row = function (name) { return by[name] || (by[name] = { visits: 0, leads: 0 }); };
    visits.forEach(function (v) { row(v.name).visits++; });
    leads.forEach(function (l) { row(l.from).leads++; });
    var body = $('pages'); body.textContent = '';
    Object.keys(by).sort(function (a, b) { return by[b].visits - by[a].visits; }).forEach(function (name) {
      var tr = el('tr'); [name, by[name].visits, by[name].leads].forEach(function (c) { tr.appendChild(el('td', String(c))); }); body.appendChild(tr);
    });
    $('noVisits').hidden = visits.length + leads.length > 0;
    $('pagesTable').hidden = !(visits.length + leads.length);
  }

  return { open: open, summary: summary };
})();
