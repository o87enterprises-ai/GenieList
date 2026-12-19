/* Lead-admin screen: request a second admin and approve/reject requests. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var say = function (text, bad) {
    var m = $('msg');
    m.textContent = text || '';
    m.hidden = !text;
    m.className = 'msg' + (bad ? ' bad' : '');
  };

  function show(id, on) { $(id).hidden = !on; }

  function refresh() {
    var user = GL.user();
    $('who').textContent = user ? user.email : '';
    show('admin', !!user);
    show('signIn', !user);
    if (!user) return;

    GL.rpc('is_lead_admin').then(function (isLead) {
      show('leadPanel', isLead === true);
      show('notLead', isLead !== true);
      if (isLead === true) loadRequests();
    }).catch(function (e) {
      say(e.message, true);
    });
  }

  function loadRequests() {
    GL.rest('admin_requests?select=id,email,status,created_at,decided_at&order=created_at.desc')
      .then(function (rows) {
        var body = $('requests').querySelector('tbody');
        body.textContent = '';
        if (!rows.length) {
          var tr = document.createElement('tr');
          var td = document.createElement('td');
          td.colSpan = 3;
          td.textContent = 'No requests yet.';
          tr.appendChild(td);
          body.appendChild(tr);
          return;
        }
        rows.forEach(function (r) {
          var tr = document.createElement('tr');
          tr.appendChild(cell(r.email));
          tr.appendChild(cell(r.status));
          var actions = document.createElement('td');
          if (r.status === 'pending') {
            actions.appendChild(button('Approve', function () {
              GL.rpc('approve_admin', { p_request: r.id }).then(loadRequests)
                .catch(function (e) { say(e.message, true); });
            }));
            actions.appendChild(button('Reject', function () {
              GL.rpc('reject_admin', { p_request: r.id }).then(loadRequests)
                .catch(function (e) { say(e.message, true); });
            }));
          }
          tr.appendChild(actions);
          body.appendChild(tr);
        });
      })
      .catch(function (e) { say(e.message, true); });
  }

  function cell(text) {
    var td = document.createElement('td');
    td.textContent = text || '';
    return td;
  }

  function button(label, onclick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = onclick;
    return b;
  }

  $('requestForm').onsubmit = function (e) {
    e.preventDefault();
    say('');
    var email = e.target.email.value.trim();
    if (!email) return;
    GL.rpc('request_admin', { p_email: email })
      .then(function () {
        e.target.reset();
        say('Request created. Ask them to sign up, then approve it here.');
        loadRequests();
      })
      .catch(function (err) { say(err.message, true); });
  };

  $('signInForm').onsubmit = function (e) {
    e.preventDefault();
    var f = e.target;
    GL.signIn(f.email.value, f.password.value)
      .then(function () { refresh(); })
      .catch(function (err) {
        $('signInMsg').textContent = err.message;
        $('signInMsg').hidden = false;
      });
  };

  refresh();
})();