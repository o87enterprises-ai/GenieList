/* The Post tile: when to post next on each network, and two weeks of posts with picture and words ready. You press post. Demo only for now. */
window.GLPost = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el, studio = window.GLStudio;
  var DONE = 'gl_demo_posted', MINE = 'gl_demo_networks', RESULTS = 'gl_demo_results';
  // which days get a post, and the picture shape for each
  var DAYS = { 2: 'tall', 4: 'square', 6: 'story' };
  // Starting hours, best first, and the strong weekdays (0 = Sunday), after Buffer's 2026 study of all kinds of business.
  var NETS = [
    { id: 'facebook', name: 'Facebook', hours: [9, 11, 8], days: [1, 2, 3, 4, 5] },
    { id: 'instagram', name: 'Instagram', hours: [9, 18, 12], days: [1, 2, 3, 4, 5] },
    { id: 'linkedin', name: 'LinkedIn', hours: [16, 15, 17], days: [3, 4, 5, 6, 0] },
    { id: 'tiktok', name: 'TikTok', hours: [19, 13, 9], sunday: [9, 13, 19], days: [0, 1, 2, 3, 4, 5, 6] },
    { id: 'x', name: 'X', hours: [9, 10, 11], days: [1, 2, 3, 4, 5] },
  ];
  var run = 0, plan = [], pictures = [], timer = 0;

  var tag = function (town) { return '#' + String(town).replace(/[^A-Za-z0-9]/g, '') + 'RealEstate'; };
  var money = function (n) { return '$' + Number(n).toLocaleString('en-US'); };

  function words(subject, n) {
    var h = subject.home;
    if (h) {
      var facts = h.beds + ' bed, ' + h.baths + ' bath, ' + Number(h.sqft).toLocaleString('en-US') + ' sq ft';
      return [
        'Just listed: ' + h.address + ', ' + h.city + '. ' + facts + ', offered at ' + money(h.price) + '. Call or text ' + h.phone + ' to see it.',
        h.blurb + ' ' + h.address + ', ' + h.city + ', ' + money(h.price) + '. Questions? ' + h.phone,
        'Would this one suit you? ' + facts + ' in ' + h.city + '. Showings by appointment: ' + h.phone + '.',
      ][n % 3] + '\n\n' + tag(h.city) + ' #JustListed #OpenToShowings';
    }
    var me = subject.me, towns = String(me.towns || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    var town = towns[0] || 'town', line = me.line || 'real estate that feels clear.';
    return [
      'Buying, selling, or just wondering what is possible in ' + town + '? Call or text me at ' + me.phone + '.',
      line.charAt(0).toUpperCase() + line.slice(1) + ' I’m ' + me.name + ' with ' + me.brokerage + (towns.length ? ', serving ' + towns.slice(0, 3).join(', ') : '') + '.',
      'Thinking about selling in ' + (towns[1] || town) + '? Let’s talk it through, no pressure. ' + me.phone,
      me.about || 'First home or next one, I’ll walk you through each step. ' + me.phone,
    ][n % 4] + '\n\n' + towns.slice(0, 2).map(tag).join(' ') + (towns.length ? ' ' : '') + '#RealEstate';
  }

  var chosen = function () {
    var ids = studio.read(MINE, ['facebook', 'instagram']);
    return NETS.filter(function (n) { return ids.indexOf(n.id) >= 0; });
  };
  var net = function (id) { return NETS.filter(function (n) { return n.id === id; })[0]; };

  // the starting order, moved by how the agent's own posts did at each hour
  function hour(n, weekday) {
    var tried = studio.read(RESULTS, []).filter(function (r) { return r.net === n.id && r.score != null; });
    var best = null, top = -9;
    ((weekday === 0 && n.sunday) || n.hours).forEach(function (h, i) {
      var at = tried.filter(function (r) { return r.hour === h; });
      var score = [0.5, 0.25, 0][i] + (at.length ? at.reduce(function (sum, r) { return sum + r.score; }, 0) / at.length : 0);
      if (score > top) { top = score; best = h; }
    });
    return best;
  }

  var at = function (day, h) { var d = new Date(day); d.setHours(h, 0, 0, 0); return d; };
  var keyOf = function (d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  var clock = function (h) { return (h % 12 || 12) + (h < 12 ? ' AM' : ' PM'); };
  var date = function (d) { return d.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }); };
  var list = function (names) { return names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1]; };

  // the next six Tuesdays, Thursdays and Saturdays; a given date always gets the same post
  function schedule(subjects) {
    var out = [], day = new Date(), nets = chosen();
    day.setHours(0, 0, 0, 0);
    while (out.length < 6) {
      var shape = DAYS[day.getDay()];
      if (shape) {
        var times = nets.map(function (n) { return { net: n, hour: hour(n, day.getDay()) }; }).sort(function (a, b) { return a.hour - b.hour; });
        // today's post stays until its last hour is over
        if (at(day, times[times.length - 1].hour + 1) > new Date()) {
          var seq = Math.floor((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 864e5 + 3) / 7) * 3 + (day.getDay() - 2) / 2;
          var s = subjects[seq % subjects.length];
          out.push({ when: new Date(day), times: times, subject: s, look: s.looks[Math.floor(seq / subjects.length) % s.looks.length], format: shape, words: words(s, seq), key: keyOf(day) });
        }
      }
      day.setDate(day.getDate() + 1);
    }
    return out;
  }

  // the soonest strong hour on any chosen network, counting the hour now running
  function next(now) {
    for (var i = 0; i < 8; i++) {
      var day = new Date(now); day.setDate(day.getDate() + i);
      var open = chosen().filter(function (n) { return n.days.indexOf(day.getDay()) >= 0; })
        .map(function (n) { return { name: n.name, when: at(day, hour(n, day.getDay())) }; })
        .filter(function (x) { return x.when.getTime() + 36e5 > now.getTime(); })
        .sort(function (a, b) { return a.when - b.when; });
      if (open.length) return { when: open[0].when, names: open.filter(function (x) { return +x.when === +open[0].when; }).map(function (x) { return x.name; }) };
    }
  }

  var wait = function (ms) {
    var m = Math.ceil(ms / 6e4), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60);
    return d ? d + (d > 1 ? ' days ' : ' day ') + h + ' h' : h ? h + ' h ' + m % 60 + ' min' : m + ' min';
  };

  var name = function (p) { return studio.slug(p.key + '-' + p.format) + '.png'; };
  var format = function (key) { return GLArt.formats.filter(function (f) { return f[0] === key; })[0]; };

  function copy(box) {
    navigator.clipboard.writeText(box.value).then(function () { app.say('Copied. Paste it into your post.'); }, function () { box.focus(); box.select(); app.say('Press and hold the words to copy them.'); });
  }
  function download(p) { GLUse('post', p.key, app.say, function () { save(p); }); }
  function picture(p) {
    return studio.data(p.subject).then(function (d) { return studio.png(GLArt.draw(p.look, format(p.format), d)); })
      .then(function (b) { return { blob: b, name: name(p) }; });
  }
  function save(p) {
    picture(p).then(function (made) { studio.save(made.blob, made.name); }).catch(function (e) { app.say(e.message, true); });
  }
  var current = function () { var s = studio.subjects(); return s.length ? schedule(s) : []; };
  // the words as the person last edited them on screen
  var wordsOf = function (p) { var x = pictures.filter(function (i) { return i.p.key === p.key; })[0]; return x ? x.box.value : p.words; };
  function setNetworks(ids) { localStorage.setItem(MINE, JSON.stringify(ids)); if (!$('vPost').hidden) open(true); }
  // false when that network has no post waiting for a rating
  function rate(key, network, score) {
    var rows = studio.read(RESULTS, []), r = rows.filter(function (x) { return x.key === key && x.net === network; })[0];
    if (!r) return false;
    var rest = rows.filter(function (x) { return x !== r; });
    if (score != null) rest.push({ key: r.key, day: r.day, net: r.net, hour: r.hour, score: score });
    localStorage.setItem(RESULTS, JSON.stringify(rest.slice(-120)));
    if (!$('vPost').hidden) open(true);
    return true;
  }
  function button(text, cls, press) { var b = el('button', text, cls); b.type = 'button'; b.onclick = press; return b; }

  // the "post next" panel at the top
  function banner() {
    var box = $('postNext'), now = new Date(), n = next(now);
    var done = studio.read(DONE, []);
    var item = pictures.filter(function (x) { return done.indexOf(x.p.key) < 0; })[0];
    box.textContent = '';
    box.hidden = !n || !item;
    if (box.hidden) return;
    var live = n.when <= now;
    var day = keyOf(n.when) === keyOf(now) ? 'Today' : date(n.when);
    box.appendChild(el('p', live ? 'Good time right now' : 'Best time to post next', 'eyebrow'));
    box.appendChild(el('h2', live ? 'Post on ' + list(n.names) + ' now' : day + ' at ' + clock(n.when.getHours())));
    box.appendChild(el('p', live ? 'This window runs until ' + clock((n.when.getHours() + 1) % 24) + '.' : list(n.names) + ', in ' + wait(n.when - now) + '.'));
    var row = el('div', '', 'row2');
    row.appendChild(button('Copy the next post', 'btn', function () { GLUse('post', item.p.key, app.say, function () { copy(item.box); }); }));
    row.appendChild(button('Download its picture', 'link', function () { download(item.p); }));
    box.appendChild(row);
  }

  // which networks the agent posts on
  function networks() {
    var box = $('postNets'), ids = chosen().map(function (n) { return n.id; });
    box.textContent = '';
    NETS.forEach(function (n) {
      var on = ids.indexOf(n.id) >= 0;
      var chip = button(n.name, 'chip' + (on ? ' on' : ''), function () {
        var kept = on ? ids.filter(function (i) { return i !== n.id; }) : ids.concat(n.id);
        if (!kept.length) return app.say('Keep at least one network on.');
        localStorage.setItem(MINE, JSON.stringify(kept));
        open();
      });
      chip.setAttribute('aria-pressed', on);
      box.appendChild(chip);
    });
  }

  // posts marked as posted and not yet rated
  function ratings() {
    var box = $('postRate'), all = studio.read(RESULTS, []);
    var waiting = all.filter(function (r) { return r.score == null; });
    box.textContent = '';
    box.hidden = !waiting.length;
    if (box.hidden) return;
    box.appendChild(el('h2', 'How did they do?'));
    box.appendChild(el('p', 'Answer after a day or so. Your times move toward what works for you.'));
    waiting.slice(-6).forEach(function (r) {
      var row = el('div', '', 'row2');
      row.appendChild(el('span', net(r.net).name + ', ' + r.day + ' at ' + clock(r.hour)));
      [['Quiet', -1], ['Okay', 0], ['Great', 1], ['Not posted there', null]].forEach(function (choice) {
        row.appendChild(button(choice[0], choice[1] == null ? 'link' : 'chip', function () {
          app.say(choice[1] == null ? '' : 'Thanks. Your times are updated.');
          rate(r.key, r.net, choice[1]);
        }));
      });
      box.appendChild(row);
    });
  }

  function posted(p, yes) {
    var keys = studio.read(DONE, []).filter(function (k) { return k !== p.key; });
    if (yes) keys.push(p.key);
    localStorage.setItem(DONE, JSON.stringify(keys.slice(-60)));
    var rows = studio.read(RESULTS, []).filter(function (r) { return r.key !== p.key; });
    if (yes) p.times.forEach(function (t) {
      rows.push({ key: p.key, day: p.when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }), net: t.net.id, hour: t.hour });
    });
    localStorage.setItem(RESULTS, JSON.stringify(rows.slice(-120)));
  }

  // a calendar file with one reminder per posting time
  function calendar() {
    var stamp = function (d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); };
    var text = function (s) { return String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); };
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GenieList//Post plan//EN'];
    current().forEach(function (p) {
      var hours = {};
      p.times.forEach(function (t) { (hours[t.hour] = hours[t.hour] || []).push(t.net.name); });
      Object.keys(hours).forEach(function (h) {
        var start = at(p.when, Number(h));
        if (start < new Date()) return;
        lines.push('BEGIN:VEVENT', 'UID:' + p.key + '-' + h + '@genielist', 'DTSTAMP:' + stamp(new Date()), 'DTSTART:' + stamp(start), 'DURATION:PT15M',
          'SUMMARY:' + text('Post on ' + list(hours[h]) + ': ' + p.subject.label), 'DESCRIPTION:' + text(wordsOf(p)),
          'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Time to post', 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT');
      });
    });
    lines.push('END:VCALENDAR');
    studio.save(new Blob([lines.join('\r\n')], { type: 'text/calendar' }), 'genielist-posts.ics');
  }

  function open(quiet) {
    if (quiet !== true) app.say('');
    app.view('vPost');
    var subjects = studio.subjects(), ul = $('posts'), mine = ++run;
    // keep words the agent has edited
    var edited = {};
    pictures.forEach(function (x) { if (x.box.value !== x.p.words) edited[x.p.key] = x.box.value; });
    ul.textContent = '';
    pictures = [];
    clearInterval(timer);
    $('postNone').hidden = subjects.length > 0;
    $('postCal').hidden = !subjects.length;
    $('postNetsBox').hidden = !subjects.length;
    $('postNext').hidden = $('postRate').hidden = true;
    if (!subjects.length) return;
    networks();
    plan = schedule(subjects);
    var done = studio.read(DONE, []);
    pictures = plan.map(function (p) {
      var li = el('li', '', 'post' + (done.indexOf(p.key) >= 0 ? ' done' : ''));
      var img = el('img'); img.alt = 'Picture for ' + date(p.when); li.appendChild(img);
      var body = el('div');
      body.appendChild(el('h3', date(p.when)));
      body.appendChild(el('p', p.times.map(function (t) {
        return t.net.name + ' ' + clock(t.hour) + (t.net.days.indexOf(p.when.getDay()) < 0 ? ' (quieter day)' : '');
      }).join('  ·  '), 'times'));
      var box = el('textarea'); box.value = edited[p.key] || p.words; box.rows = 6; box.setAttribute('aria-label', 'Words for ' + date(p.when)); body.appendChild(box);
      var row = el('div', '', 'row2');
      var mark = el('label', '', 'mark-done'), check = el('input'); check.type = 'checkbox'; check.checked = done.indexOf(p.key) >= 0;
      check.onchange = function () {
        posted(p, check.checked);
        li.classList.toggle('done', check.checked);
        ratings(); banner();
      };
      mark.appendChild(check); mark.appendChild(document.createTextNode(' Posted'));
      [button('Copy words', 'btn', function () { GLUse('post', p.key, app.say, function () { copy(box); }); }), button('Download picture', 'link', function () { download(p); }), mark].forEach(function (n) { row.appendChild(n); });
      body.appendChild(row); li.appendChild(body); ul.appendChild(li);
      return { p: p, img: img, box: box };
    });
    ratings(); banner();
    timer = setInterval(function () { if (!$('vPost').hidden) banner(); }, 30000);
    // small pictures, drawn one after another
    pictures.reduce(function (chain, x) {
      return chain.then(function () {
        if (mine !== run) return;
        return studio.data(x.p.subject).then(function (d) {
          var big = GLArt.draw(x.p.look, format(x.p.format), d), small = document.createElement('canvas');
          small.width = 360; small.height = Math.round(360 * big.height / big.width);
          small.getContext('2d').drawImage(big, 0, 0, small.width, small.height);
          x.img.src = small.toDataURL('image/jpeg', .86);
        });
      });
    }, Promise.resolve()).catch(function (e) { app.say(e.message, true); });
    $('postCal').onclick = calendar;
  }

  return { open: function () { open(); }, plan: current, next: next, words: wordsOf, picture: picture, calendar: calendar,
    setNetworks: setNetworks, posted: posted, rate: rate };
})();
