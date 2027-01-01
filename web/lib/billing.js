/* Plan buttons, shared by the publish paywall and Settings. Shows nothing until plans are for sale. */
// A code in the address (?promo=…) is kept until checkout, which can be after signing up.
(function () {
  var code = new URLSearchParams(location.search).get('promo');
  if (code) try { localStorage.setItem('gl_promo', code.slice(0, 40)); } catch (e) { /* private window */ }
})();

window.GLBilling = function (box) {
  box.textContent = '';
  var note = document.createElement('p');
  var code = document.createElement('input');
  code.placeholder = 'Promo code';
  code.setAttribute('aria-label', 'Promo code, for new subscribers');
  try { code.value = localStorage.getItem('gl_promo') || ''; } catch (e) { /* private window */ }
  function go(plan) {
    note.textContent = plan ? 'Opening secure checkout…' : 'Opening your plan…';
    GL.token().then(function (t) {
      return fetch('/api/billing', { method: 'POST', headers: { authorization: 'Bearer ' + t, 'content-type': 'application/json' }, body: JSON.stringify({ plan: plan, promo: code.value }) });
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (!d.url) throw new Error(d.error || 'Checkout is not available right now.');
      location.href = d.url;
    }).catch(function (e) { note.textContent = e.message; });
  }
  function button(text, plan) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'btn'; b.textContent = text;
    b.onclick = function () { go(plan); };
    box.appendChild(b);
  }
  var name = function (id) { return id.charAt(0).toUpperCase() + id.slice(1); };
  Promise.all([
    fetch('/api/plans').then(function (r) { return r.json(); }),
    GL.rpc('entitlement_status').catch(function () { return null; }), // unknown: show the plans, as for anyone new
  ]).then(function (got) {
    var plans = got[0], mine = got[1] && got[1].subscription;
    box.textContent = '';
    if (!plans.length) return;
    if (mine) {
      var on = document.createElement('p');
      on.textContent = 'You’re on ' + name(mine.plan) + '.';
      box.appendChild(on);
      if (mine.current_period_end) button('Change or cancel');   // no end date: free access from GenieList, nothing to cancel
      return box.appendChild(note);
    }
    plans.forEach(function (p) { button(name(p.id) + ' · $' + p.cents / 100 + '/month · ' + p.includes, p.id); });
    box.append(code, note);
  }).catch(function () {});
};
