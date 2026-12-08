/* The contact form on every design. The page hosting the design decides where a message goes (GLTakeLead). */
(function () {
  var form = document.querySelector('main form'), note = form.querySelector('p.note');
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var field = function (n) { return form.querySelector('[name=' + n + ']').value.trim(); };
    var lead = { name: field('name'), reach: field('reach'), message: field('note') };
    if (!lead.name || !lead.reach) { note.textContent = 'Please add your name and a phone or email.'; return; }
    var take = null;
    try { take = window.parent !== window && window.parent.GLTakeLead; } catch (x) { take = null; }
    if (!take) { note.textContent = 'Design preview: this form does not send yet.'; return; }
    try { take(lead); } catch (x) { note.textContent = 'That did not send. Please call instead.'; return; }
    form.reset();
    note.textContent = 'Thank you. Your message was sent.';
  });
})();
