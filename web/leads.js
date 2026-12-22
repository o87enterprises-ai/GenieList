/* The Leads tile: everyone who filled in a form on one of your pages or tours. */
window.GLLeads = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el;

  function open() {
    app.say(''); app.view('vLeads');
    if (!GL.refresh) return draw(); // the demo keeps them in this browser
    $('noLeads').hidden = true; $('leads').textContent = '';
    GL.refresh().then(draw, function (e) { app.say(e.message); });
  }

  function draw() {
    var rows = GL.leads(), ul = $('leads');
    ul.textContent = '';
    $('noLeads').hidden = rows.length > 0;
    rows.forEach(function (r) {
      var li = el('li'), who = el('div', r.name);
      var when = new Date(r.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      who.appendChild(el('small', r.from + ' · ' + when));
      if (r.message) who.appendChild(el('p', r.message));
      li.appendChild(who);
      var del = el('button', 'Delete', 'link'); del.type = 'button';
      del.onclick = function () { if (!confirm('Delete the message from "' + r.name + '"? This cannot be undone.')) return; Promise.resolve(GL.removeLead(r.id)).then(open, function (e) { app.say(e.message); }); };
      li.appendChild(del);
      // what they typed is either an email or a phone number; make it one tap to answer
      var mail = r.reach.indexOf('@') > 0, digits = r.reach.replace(/[^\d+]/g, '');
      var reply = el(mail || digits.length >= 7 ? 'a' : 'span', r.reach, mail || digits.length >= 7 ? 'btn' : '');
      if (mail) reply.href = 'mailto:' + encodeURIComponent(r.reach).replace('%40', '@');
      else if (digits.length >= 7) reply.href = 'tel:' + digits;
      li.appendChild(reply);
      ul.appendChild(li);
    });
  }

  return { open: open };
})();
