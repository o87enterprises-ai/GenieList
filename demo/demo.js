/* Demo build only: the "this is a demo" note and the Feedback button. */
(function () {
  var css = document.createElement('style');
  css.textContent = '#signOut,#who{display:none}.card:has(>#signOut){display:none}'
    + '.fb-btn{position:fixed;right:12px;bottom:84px;z-index:9999;border:0;border-radius:24px;padding:12px 18px;font:600 15px system-ui,sans-serif;background:#c9b6ff;color:#1b0c40;box-shadow:0 4px 16px rgba(0,0,0,.4);cursor:pointer}'
    + '@media(max-width:700px){body:has(>header) .fb-btn{top:20px;bottom:auto;right:124px;padding:8px 14px;font-size:13px}}'
    + '.fb-top .fb-btn{top:8px;bottom:auto;padding:6px 14px;font-size:13px}'
    + '.fb-box{border:0;border-radius:14px;padding:18px;width:min(420px,92vw);background:#fff;color:#1b0c40;font:15px system-ui,sans-serif}'
    + '.fb-box::backdrop{background:rgba(0,0,0,.6)}.fb-box textarea{width:100%;box-sizing:border-box;min-height:130px;font:inherit;margin:10px 0;padding:8px;color:inherit;background:#fff}'
    + '.fb-box div{display:flex;gap:8px;justify-content:flex-end}.fb-box button{font:600 14px system-ui,sans-serif;border:1px solid #1b0c40;border-radius:8px;padding:9px 16px;background:#fff;color:#1b0c40;cursor:pointer}'
    + '.fb-box button.go{background:#1b0c40;color:#fff}';
  document.head.appendChild(css);

  var open = document.createElement('button');
  open.type = 'button'; open.className = 'fb-btn'; open.textContent = 'Feedback';
  var box = document.createElement('dialog');
  box.className = 'fb-box';
  box.innerHTML = '<b>Tell us what you think</b><div style="display:block;margin-top:6px">This is a demo: your tours, sites, photos, leads and visit counts stay on this device, and a published link only opens here. Only the website checks and the Mail map go online.</div>'
    + '<textarea maxlength="4000" aria-label="Your feedback" placeholder="What was confusing, broken or missing?"></textarea>'
    + '<div><span role="status" style="margin-right:auto;align-self:center"></span><button type="button">Close</button><button type="button" class="go">Send</button></div>';
  var text = box.querySelector('textarea'), note = box.querySelector('[role=status]'), close = box.querySelectorAll('button')[0], send = box.querySelector('.go');
  open.onclick = function () { note.textContent = ''; box.showModal(); };
  close.onclick = function () { box.close(); };
  send.onclick = function () {
    if (!text.value.trim()) { note.textContent = 'Write something first.'; return; }
    send.disabled = true; note.textContent = 'Sending…';
    fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: text.value, page: location.pathname }) })
      .then(function (r) { if (!r.ok) throw new Error(); text.value = ''; note.textContent = 'Sent. Thank you!'; })
      .catch(function () { note.textContent = 'Not sent. Try again.'; })
      .finally(function () { send.disabled = false; });
  };
  document.body.appendChild(open);
  document.body.appendChild(box);
})();
