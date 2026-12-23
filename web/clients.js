/* The Clients tile: give each buyer or seller a private page, and keep it up to date. */
window.GLClients = (function () {
  var $ = function (id) { return document.getElementById(id); };
  var app = window.GLApp, el = app.el;
  var STAGES = { seller: ['Getting ready', 'On the market', 'Offers', 'Under contract', 'Sold'], buyer: ['Pre-approval', 'Looking', 'Offer', 'Under contract', 'Keys'] };
  var editing = null, showings = [];
  var fail = function (e) { app.say(e.message, true); };
  var form = function () { return $('clientForm'); };
  var when = function (at) { return new Date(at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

  function open() {
    app.say(''); app.view('vClients');
    form().hidden = true; $('clientChat').hidden = true; $('clientList').hidden = false; $('newClient').hidden = !!GL.demo;
    var ul = $('clients');
    if (GL.demo) { ul.textContent = 'Client pages need a real account. They are off in the demo.'; return; }
    ul.textContent = 'Loading…';
    return GL.rest('clients?select=*&order=created_at.desc').then(function (rows) {
      ul.textContent = '';
      if (!rows.length) ul.appendChild(el('li', 'No clients yet. Press "New client".'));
      rows.forEach(function (c) { ul.appendChild(row(c)); });
    }, function (e) { ul.textContent = ''; fail(e); });
  }

  var waiting = function (c) { var m = c.messages || []; return !!m.length && m[m.length - 1].from === 'client'; };

  function row(c) {
    var li = el('li'), who = el('div', c.name);
    var moves = c.showings.filter(function (s) { return c.answers[s.id] === 'move'; }).length;
    who.appendChild(el('small', (c.kind === 'seller' ? 'Seller' : 'Buyer') + ' · ' + STAGES[c.kind][c.stage] + (moves ? ' · wants to move a showing' : '') + (waiting(c) ? ' · new message' : '')));
    li.appendChild(who);
    var url = location.origin + '/c/' + c.token;
    var copy = el('button', 'Copy link', 'link'); copy.type = 'button';
    copy.onclick = function () { navigator.clipboard.writeText(url).then(function () { app.say('Link copied. Send it only to ' + c.name + '.'); }, function () { app.say('Copy this link: ' + url); }); };
    var view = el('a', 'View'); view.href = url; view.target = '_blank'; view.rel = 'noopener';
    var del = el('button', 'Delete', 'link'); del.type = 'button';
    del.onclick = function () {
      if (!confirm('Delete ' + c.name + '? Their link stops working. This cannot be undone.')) return;
      GL.rest('clients?id=eq.' + encodeURIComponent(c.id), { method: 'DELETE' }).then(open, fail);
    };
    var edit = el('button', 'Edit', 'btn'); edit.type = 'button'; edit.onclick = function () { fill(c); };
    [view, copy, del, edit].forEach(function (n) { li.appendChild(n); });
    return li;
  }

  function drawShowings(answers) {
    var ul = $('clientShowings'); ul.textContent = '';
    showings.forEach(function (s) {
      var li = el('li'), a = (answers || {})[s.id];
      li.appendChild(el('span', when(s.at) + (s.address ? ' · ' + s.address : '') + (a === 'yes' ? ' · confirmed' : a === 'move' ? ' · asked to move' : '')));
      var x = el('button', 'Remove', 'link'); x.type = 'button';
      x.onclick = function () { showings = showings.filter(function (o) { return o !== s; }); drawShowings(answers); };
      li.appendChild(x); ul.appendChild(li);
    });
  }

  function stages(kind, at) {
    var s = form().stage; s.textContent = '';
    STAGES[kind].forEach(function (name, i) { var o = el('option', name); o.value = i; s.appendChild(o); });
    s.value = at || 0;
  }

  function fill(c) {
    editing = c; showings = c ? c.showings.slice() : [];
    var f = form(); f.reset(); f.hidden = false; $('clientList').hidden = true; $('newClient').hidden = true; app.say('');
    var last = {}; try { last = JSON.parse(localStorage.getItem('genielist.agentcard')) || {}; } catch (e) { /* first client */ }
    f.kind.value = c ? c.kind : 'seller'; f.kind.disabled = !!c;
    stages(f.kind.value, c && c.stage);
    f.who.value = c ? c.name : ''; f.contact.value = (c && c.contact) || ''; f.note.value = (c && c.note) || '';
    f.agent.value = (c ? c.agent_name : last.name) || ''; f.phone.value = (c ? c.agent_phone : last.phone) || '';
    f.links.value = c ? c.links.map(function (l) { return l.label + ' | ' + l.url; }).join('\n') : '';
    drawShowings(c && c.answers);
    $('clientChat').hidden = !c; $('replyForm').reset();
    if (c) window.GLThread($('clientThread'), c.messages, 'agent');
    var box = $('clientTours'); box.textContent = 'Loading…';
    GL.rest('tours?select=id,title,listing&status=eq.published&order=updated_at.desc').then(function (rows) {
      box.textContent = '';
      if (!rows.length) box.appendChild(el('p', 'Publish a tour to add it here.', 'lede'));
      rows.forEach(function (t) {
        var label = el('label', '', 'tick'), i = el('input'); i.type = 'checkbox'; i.name = 'tour'; i.value = t.id;
        i.checked = !!c && c.tour_ids.indexOf(t.id) >= 0;
        var p = t.listing && t.listing.property;
        label.appendChild(i); label.appendChild(el('span', (p && !p.auto && p.address) || t.title || 'Untitled')); box.appendChild(label);
      });
    }, function (e) { box.textContent = ''; fail(e); });
  }

  // one home per line: "12 Oak Street | https://..."
  function parseLinks(text) {
    return text.split('\n').map(function (line) {
      var at = line.search(/https?:\/\//i);
      if (at < 0) return null;
      var url = line.slice(at).trim();
      return { label: line.slice(0, at).replace(/[|\s]+$/, '').trim() || 'A home', url: url };
    }).filter(Boolean);
  }

  $('newClient').onclick = function () { fill(null); };
  $('clientBack').onclick = open;
  $('replyForm').onsubmit = function (e) {
    e.preventDefault();
    var f = e.target, c = editing, text = f.reply.value.trim(), go = f.querySelector('button');
    if (!c || !text) return;
    go.disabled = true;
    GL.rest('rpc/portal_reply', { method: 'POST', body: { p_id: c.id, p_text: text } }).then(function (ok) {
      if (!ok) throw new Error('That did not send.');
      return GL.rest('clients?select=messages&id=eq.' + encodeURIComponent(c.id));
    }).then(function (rows) {
      c.messages = rows[0].messages;
      if (editing === c) { f.reset(); window.GLThread($('clientThread'), c.messages, 'agent'); }
    }).catch(fail).finally(function () { go.disabled = false; });
  };
  form().kind.onchange = function () { stages(this.value, 0); };
  // the address is looked up once, here, so the client's page only has to draw it
  function locate(address) {
    if (!address) return Promise.resolve(null);
    return fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(address))
      .then(function (r) { return r.json(); }).then(function (hits) { return hits[0] || null; }, function () { return null; });
  }
  $('addShowing').onclick = function () {
    var f = form(), at = f.showing.value, address = f.showAt.value.trim(), go = this, list = showings;
    if (!at) return;
    go.disabled = true;
    locate(address).then(function (hit) {
      go.disabled = false;
      if (list !== showings) return; // moved to another client while looking up
      var s = { id: crypto.randomUUID(), at: at };
      if (address) s.address = address;
      if (hit) { s.lat = Number(hit.lat); s.lng = Number(hit.lon); }
      showings.push(s);
      list = showings.sort(function (a, b) { return a.at < b.at ? -1 : 1; });
      f.showing.value = f.showAt.value = ''; drawShowings(editing && editing.answers);
      app.say(address && !hit ? 'Added. That address was not found, so there is no map; directions still work.' : '');
    });
  };
  form().onsubmit = function (e) {
    e.preventDefault();
    var f = e.target; if (!f.reportValidity()) return;
    var go = $('clientGo'); go.disabled = true;
    var row = { name: f.who.value.trim(), contact: f.contact.value.trim(), agent_name: f.agent.value.trim(), agent_phone: f.phone.value.trim(),
      stage: Number(f.stage.value), note: f.note.value.trim(), links: parseLinks(f.links.value), showings: showings };
    // if the list of homes has not loaded, leave the saved one alone
    var loaded = f.querySelectorAll('input[name=tour]');
    if (loaded.length) row.tour_ids = [].filter.call(loaded, function (i) { return i.checked; }).map(function (i) { return i.value; });
    if (!editing) row.kind = f.kind.value;
    localStorage.setItem('genielist.agentcard', JSON.stringify({ name: row.agent_name, phone: row.agent_phone }));
    GL.rest(editing ? 'clients?id=eq.' + encodeURIComponent(editing.id) : 'clients', { method: editing ? 'PATCH' : 'POST', body: row })
      .then(open).then(function () { app.say('Saved.'); }, fail).finally(function () { go.disabled = false; });
  };

  return { open: open };
})();
