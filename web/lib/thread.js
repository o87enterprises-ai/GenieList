/* A message thread, used by the client's page and the agent's Clients screen. */
window.GLThread = function (box, list, mine) {
  box.textContent = '';
  (list || []).forEach(function (m) {
    var b = document.createElement('div'), text = document.createElement('span'), when = document.createElement('small');
    b.className = 'bubble-msg' + (m.from === mine ? ' me' : '');
    text.textContent = m.text;
    when.textContent = new Date(m.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    b.appendChild(text); b.appendChild(when); box.appendChild(b);
  });
  box.scrollTop = box.scrollHeight;
};
