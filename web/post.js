/* The Post tile: two weeks of social posts, each with its picture and words ready. You press post. Demo only for now. */
window.GLPost = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el, studio = window.GLStudio;
  var DONE = 'gl_demo_posted';
  // widely quoted good times for estate agents; a starting point, not measured from anyone's followers
  var SLOTS = { 2: [11, 'tall'], 4: [12, 'square'], 6: [10, 'story'] };
  var run = 0, plan = [];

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
    ][n % 4] + '\n\n' + towns.slice(0, 2).map(tag).join(' ') + (towns.length ? ' ' : '') + '#Realtor';
  }

  // the next six Tuesdays, Thursdays and Saturdays; a given date always gets the same post
  function schedule(subjects) {
    var out = [], day = new Date();
    day.setHours(0, 0, 0, 0);
    while (out.length < 6) {
      var slot = SLOTS[day.getDay()];
      var when = new Date(day); if (slot) when.setHours(slot[0]);
      if (slot && when > new Date()) {
        var seq = Math.floor((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 864e5 + 3) / 7) * 3 + (day.getDay() - 2) / 2;
        var s = subjects[seq % subjects.length];
        out.push({ when: when, subject: s, look: s.looks[Math.floor(seq / subjects.length) % s.looks.length], format: slot[1], words: words(s, seq),
          key: when.getFullYear() + '-' + (when.getMonth() + 1) + '-' + when.getDate() });
      }
      day.setDate(day.getDate() + 1);
    }
    return out;
  }

  var nice = function (d) { return d.toLocaleString('en-US', { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric' }); };
  var name = function (p) { return studio.slug(p.when.toISOString().slice(0, 10) + '-' + p.format) + '.png'; };
  var format = function (key) { return GLArt.formats.filter(function (f) { return f[0] === key; })[0]; };

  // a calendar file with one reminder per post
  function calendar() {
    var stamp = function (d) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); };
    var text = function (s) { return String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1'); };
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//GenieList//Post plan//EN'];
    plan.forEach(function (p) {
      lines.push('BEGIN:VEVENT', 'UID:' + p.key + '@genielist', 'DTSTAMP:' + stamp(new Date()), 'DTSTART:' + stamp(p.when), 'DURATION:PT15M',
        'SUMMARY:' + text('Post: ' + p.subject.label), 'DESCRIPTION:' + text(p.words),
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Time to post', 'TRIGGER:-PT0M', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    studio.save(new Blob([lines.join('\r\n')], { type: 'text/calendar' }), 'genielist-posts.ics');
  }

  function open() {
    app.say(''); app.view('vPost');
    var subjects = studio.subjects(), list = $('posts'), mine = ++run;
    list.textContent = '';
    $('postNone').hidden = subjects.length > 0;
    $('postCal').hidden = !subjects.length;
    if (!subjects.length) return;
    plan = schedule(subjects);
    var done = studio.read(DONE, []);
    var pictures = plan.map(function (p) {
      var li = el('li', '', 'post' + (done.indexOf(p.key) >= 0 ? ' done' : ''));
      var img = el('img'); img.alt = 'Picture for ' + nice(p.when); li.appendChild(img);
      var body = el('div');
      body.appendChild(el('h3', nice(p.when)));
      var box = el('textarea'); box.value = p.words; box.rows = 6; box.setAttribute('aria-label', 'Words for ' + nice(p.when)); body.appendChild(box);
      var row = el('div', '', 'row2');
      var copy = el('button', 'Copy words', 'btn'); copy.type = 'button';
      copy.onclick = function () { navigator.clipboard.writeText(box.value).then(function () { app.say('Copied. Paste it into your post.'); }, function () { box.select(); app.say('Press and hold the words to copy them.'); }); };
      var get = el('button', 'Download picture', 'link'); get.type = 'button';
      get.onclick = function () {
        studio.data(p.subject).then(function (d) { return studio.png(GLArt.draw(p.look, format(p.format), d)); })
          .then(function (b) { studio.save(b, name(p)); }).catch(function (e) { app.say(e.message, true); });
      };
      var mark = el('label', '', 'mark-done'), check = el('input'); check.type = 'checkbox'; check.checked = done.indexOf(p.key) >= 0;
      check.onchange = function () {
        var keys = studio.read(DONE, []).filter(function (k) { return k !== p.key; });
        if (check.checked) keys.push(p.key);
        localStorage.setItem(DONE, JSON.stringify(keys.slice(-60)));
        li.classList.toggle('done', check.checked);
      };
      mark.appendChild(check); mark.appendChild(document.createTextNode(' Posted'));
      [copy, get, mark].forEach(function (n) { row.appendChild(n); });
      body.appendChild(row); li.appendChild(body); list.appendChild(li);
      return { p: p, img: img };
    });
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

  return { open: open };
})();
