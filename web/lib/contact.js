/* On a public tour page (/t/…): counts the visit and lets a visitor send the agent a message. */
(function () {
  var slug = document.currentScript.getAttribute('data-slug');
  var call = function (fn, args) {
    return fetch('/api/config').then(function (r) { return r.json(); }).then(function (c) {
      return fetch(c.url + '/rest/v1/rpc/' + fn, {
        method: 'POST',
        headers: { apikey: c.anonKey, authorization: 'Bearer ' + c.anonKey, 'content-type': 'application/json' },
        body: JSON.stringify(args),
      });
    }).then(function (r) { if (!r.ok) throw new Error('failed'); return r.status === 204 ? null : r.json(); });
  };
  call('public_visit', { p_slug: slug }).catch(function () { /* the tour still plays */ });

  var style = document.createElement('style');
  style.textContent = '.gl-ask{position:fixed;right:118px;top:8px;z-index:9998;border:0;border-radius:99px;padding:7px 16px;font:600 13px system-ui,sans-serif;background:#fff;color:#1b0c40;box-shadow:0 4px 16px rgba(0,0,0,.4);cursor:pointer}'
    + '@media(max-width:700px){.gl-ask{padding:6px 12px;font-size:12px;right:112px}}'
    + '.gl-box{border:0;border-radius:22px;padding:24px;width:min(400px,92vw);background:#110c1d;color:#fff;font:16px system-ui,sans-serif;box-sizing:border-box}'
    + '.gl-box::backdrop{background:rgba(0,0,0,.65)}.gl-box h2{margin:0 0 14px;font:italic 400 28px Georgia,serif}'
    + '.gl-box label{display:block;margin-bottom:14px;font-size:13px;color:#aaa4bb}'
    + '.gl-box input{display:block;box-sizing:border-box;width:100%;border:0;border-bottom:1px solid #ffffff40;background:none;color:#fff;font-size:17px;padding:8px 0}'
    + '.gl-box div{display:flex;gap:10px;align-items:center;justify-content:flex-end}.gl-box span{margin-right:auto;font-size:13px}'
    + '.gl-box button{border:0;border-radius:99px;padding:11px 20px;font:600 14px system-ui,sans-serif;background:#fff;color:#1b0c40;cursor:pointer}'
    + '.gl-box button[type=button]{background:none;color:#aaa4bb}';
  document.head.appendChild(style);

  var ask = document.createElement('button');
  ask.type = 'button'; ask.className = 'gl-ask'; ask.textContent = 'Ask about this home';
  var box = document.createElement('dialog');
  box.className = 'gl-box';
  box.innerHTML = '<form novalidate><h2>Ask about this home</h2>' // fixed markup only
    + '<label>Name<input name="name" autocomplete="name" maxlength="120"></label>'
    + '<label>Phone or email<input name="reach" maxlength="200"></label>'
    + '<label>Message<input name="note" maxlength="2000"></label>'
    + '<div><span role="status"></span><button type="button">Close</button><button type="submit">Send</button></div></form>';
  document.body.append(ask, box);
  var form = box.querySelector('form'), note = box.querySelector('[role=status]'), send = box.querySelector('[type=submit]');
  ask.onclick = function () { note.textContent = ''; box.showModal(); };
  box.querySelector('button[type=button]').onclick = function () { box.close(); };
  form.onsubmit = function (e) {
    e.preventDefault();
    var f = function (n) { return form.elements[n].value.trim(); };
    if (!f('name') || !f('reach')) { note.textContent = 'Add your name and a phone or email.'; return; }
    send.disabled = true;
    call('public_lead', { p_slug: slug, p_name: f('name'), p_reach: f('reach'), p_message: f('note') })
      .then(function (ok) {
        if (!ok) throw new Error('refused');
        form.reset(); note.textContent = 'Sent. Thank you!';
      })
      .catch(function () { note.textContent = 'That did not send. Please call instead.'; })
      .finally(function () { send.disabled = false; });
  };
})();
