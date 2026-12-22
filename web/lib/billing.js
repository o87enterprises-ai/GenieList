/* Plan buttons, shared by the publish paywall and Settings. Shows nothing until plans are for sale. */
window.GLBilling = function (box) {
  box.textContent = '';
  var note = document.createElement('p');
  function go(plan) {
    note.textContent = 'Opening secure checkout…';
    GL.token().then(function (t) {
      return fetch('/api/billing', { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify({ plan: plan }) });
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.url) throw new Error(d.error || 'Checkout is not available right now.');
      location.href = d.url;
    }).catch(function (e) { note.textContent = e.message; });
  }
  fetch('/api/plans').then(function (r) { return r.json(); }).then(function (plans) {
    plans.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'btn';
      b.textContent = p.id.charAt(0).toUpperCase() + p.id.slice(1) + ' · $' + p.cents / 100 + '/month · ' + p.includes;
      b.onclick = function () { go(p.id); };
      box.appendChild(b);
    });
    if (plans.length) box.appendChild(note);
  }).catch(function () {});
};
