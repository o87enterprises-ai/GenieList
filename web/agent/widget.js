// The chat on every app page: a bubble that opens to a panel. It proposes through /api/agent/chat and runs an
// action only here, after approval (look-ups run at once). Everything shown is set as text, never as HTML.
import { ACTIONS, ID_KINDS, checkArgs } from './actions.js';
import { execute, records, ANYWHERE } from './execute.js';
import { approve, dismiss, load, save, settle, turns } from './history.js';
import { ACCEPT, checkFiles, forModel, readFiles } from './files.js';
import { PROVIDERS } from './providers.js';
import { SECRET_REPLY, secretIn } from './safety.js';

const GL = window.GL;
const OPEN = 'genielist.agent.open';
const PENDING = 'genielist.agent.pending';
const SNAPSHOT = 'genielist.agent.records';
// storage can be blocked (private windows)
const store = {
  getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => localStorage.setItem(k, v),
};
const session = {
  get: (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* not remembered */ } },
};

let uid = null;
let items = [];
let files = [];
let doing = ''; // how far a long action has got
let attachedLast = []; // the files of the last message that had any, for the card it led to
let status = null; // null = not known yet; { on, has }
let notice = '';
let busy = false;

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const button = (text, cls, press) => {
  const b = el('button', cls, text);
  b.type = 'button';
  b.onclick = press;
  return b;
};
const appPage = () => !!window.GLApp;
// most actions use the app's own screens, so elsewhere they mean leaving this page
const runsHere = (name) => appPage() || ANYWHERE.has(name);
// the sign-in is only watched once a second, so it is checked again before anything is sent or run
const stillMe = () => !!uid && GL.user()?.id === uid;
/** Whatever this page has not saved yet (the tour editor's draft) is written before it is left. */
async function leave(to) {
  try {
    await window.GLLeaving?.();
  } catch (e) {
    notice = `Your changes could not be saved, so this page stays open. ${e.message}`;
    return;
  }
  location.assign(to);
}

/* ---------------- server ---------------- */
async function api(path, method = 'GET', body) {
  const token = await GL.token();
  const r = await fetch('/api/agent/' + path, {
    method,
    headers: { authorization: 'Bearer ' + token, ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
    keepalive: path === 'log', // the page may be about to change
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || "That didn't work. Try again."), { status: r.status, data });
  return data;
}

/* ---------------- the shell ---------------- */
const style = document.createElement('link');
style.rel = 'stylesheet';
style.href = '/agent/widget.css';
document.head.appendChild(style);

const root = el('div', 'gla');
root.hidden = true;
const bubble = button('', 'gla-bubble', () => show(true));
bubble.setAttribute('aria-label', 'Open your assistant');
bubble.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a8 8 0 01-8 8H4l2-3a8 8 0 1115-5z"/></svg>';
const panel = el('section', 'gla-panel');
panel.setAttribute('aria-label', 'Assistant');

const head = el('div', 'gla-head');
let adding = false; // the key form, reopened to add more keys
let usedUp = false; // this month's included allowance is gone
const addKey = button('Add key', 'gla-link', () => { adding = !adding; notice = ''; render(); });
const removeKey = button('Remove keys', 'gla-link', async () => {
  if (!confirm(status.shared ? 'Remove all your AI keys? The assistant goes back to your plan allowance.' : 'Remove all your AI keys? The assistant stops until you add one again.')) return;
  try { status = { on: true, ...await api('key', 'DELETE') }; notice = ''; } catch (e) { notice = e.message; }
  render();
});
head.append(el('b', '', 'Assistant'), addKey, removeKey, button('–', 'gla-min', () => show(false)));
head.lastChild.setAttribute('aria-label', 'Minimise');

const log = el('div', 'gla-log');
log.setAttribute('role', 'log');
log.setAttribute('aria-live', 'polite');
const note = el('p', 'gla-note');
note.setAttribute('role', 'status');

/* the composer */
const composer = el('form', 'gla-composer');
const chips = el('div', 'gla-chips');
const input = el('textarea');
input.rows = 2;
input.maxLength = 2000;
input.placeholder = 'What would you like done?';
input.setAttribute('aria-label', 'Message');
const picker = el('input');
picker.type = 'file';
picker.accept = ACCEPT;
picker.multiple = true;
picker.hidden = true;
picker.onchange = () => {
  const checked = checkFiles(files, [...picker.files]);
  files = checked.files;
  notice = checked.problems.join(' ');
  picker.value = '';
  render();
};
const sendButton = el('button', 'gla-btn', 'Send');
sendButton.type = 'submit';
const row = el('div', 'gla-row');
row.append(button('Attach', 'gla-link', () => picker.click()), sendButton);
composer.append(chips, input, row, picker);
composer.onsubmit = (e) => { e.preventDefault(); locked(send); };
input.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); composer.requestSubmit(); }
};

/* getting a key: three pictured steps */
const guide = el('div', 'gla-guide');
const step = (paths, text) => {
  const li = el('li');
  const pic = el('span', 'gla-pic');
  pic.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`; // fixed markup written below
  const words = el('span');
  words.append(...text);
  li.append(pic, words);
  return li;
};
const signUp = (id) => {
  const a = el('a', '', PROVIDERS[id].name);
  a.href = PROVIDERS[id].keys;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
};
const listOf = (free) => Object.keys(PROVIDERS).filter((id) => PROVIDERS[id].free === free).flatMap((id, i) => (i ? [', ', signUp(id)] : [signUp(id)]));
const link = el('a', '', 'console.groq.com/keys');
link.href = 'https://console.groq.com/keys';
link.target = '_blank';
link.rel = 'noopener noreferrer';
const steps = el('ol');
steps.append(
  step('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.500-6 8-6s8 2 8 6"/>', ['Open ', link, ' and sign up. It is free.']),
  step('<circle cx="8" cy="12" r="4"/><path d="M12 12h9M17 12v4M21 12v3"/>', ['Press “Create API Key”, give it any name, and copy it']),
  step('<rect x="6" y="4" width="12" height="17" rx="2"/><path d="M9 4V3h6v1M9 11h6M9 15h4"/>', ['Paste it below and press Save key']),
);
const keyForm = el('form');
const keyInput = el('input');
keyInput.type = 'password';
keyInput.autocomplete = 'off';
keyInput.placeholder = 'Paste a key';
keyInput.setAttribute('aria-label', 'Your AI keys');
const keyFrom = el('select');
keyFrom.setAttribute('aria-label', 'Which provider the key is from');
[['', 'Detect provider from key'], ...Object.keys(PROVIDERS).map((id) => [id, PROVIDERS[id].name]), ['custom', 'Other (OpenAI-compatible)']]
  .forEach(([value, label]) => { const o = el('option', '', label); o.value = value; keyFrom.append(o); });
const keyUrl = el('input');
keyUrl.type = 'url';
keyUrl.placeholder = 'https://…/v1';
keyUrl.setAttribute('aria-label', 'Provider address');
keyUrl.hidden = true;
const keyModel = el('input');
keyModel.placeholder = 'Model (optional)';
keyModel.setAttribute('aria-label', 'Model name');
keyFrom.onchange = () => {
  keyUrl.hidden = keyFrom.value !== 'custom';
  keyModel.placeholder = keyFrom.value === 'custom' ? 'Model name' : 'Model (optional)';
};
const keyGo = el('button', 'gla-btn', 'Save key');
keyGo.type = 'submit';
const more = el('details', 'gla-more');
keyForm.append(keyInput, keyGo, more);
keyForm.onsubmit = (e) => {
  e.preventDefault();
  locked(async () => {
    const key = keyInput.value.trim();
    if (!key) return;
    notice = 'Testing your key…';
    render();
    try {
      const { count } = await api('key', 'POST', { key, provider: keyFrom.value, url: keyUrl.value.trim(), model: keyModel.value.trim() });
      keyInput.value = '';
      status = { ...status, on: true, has: true, count };
      adding = false;
      notice = count > 1 ? `${count} keys saved. When one hits its limit, the next is used.` : 'Your key works. Ask away.';
    } catch (err) {
      notice = err.message;
      if (/provider/i.test(err.message)) more.open = true;
    }
  });
};
const small = (...parts) => { const p = el('p', 'gla-small'); p.append(...parts); return p; };
more.append(el('summary', '', 'I have a key from somewhere else'), keyFrom, keyUrl, keyModel,
  small('Free plans: ', ...listOf(true), '.'),
  small('Paid: ', ...listOf(false), '.'),
  small('Add one key from each of several providers and when one hits its limit the next is used. Keep to one account per provider, as their terms ask.'));
guide.append(el('p', '', 'An AI key is like a password that switches the assistant on. You only do this once.'), steps, keyForm,
  small('Your key is stored encrypted and never shown again. Free plans may use what you send to improve their models.'));

const reads = small("Google's AI reads what you send here to answer you.");
const freeNote = small('Rate limits apply on our free AI. To wait less, get your own free key from ', ...listOf(true),
  ', then press Use my own key. Google may learn from what you send, so leave out anything private.');
composer.append(reads, freeNote);
panel.append(head, log, guide, note, composer);
root.append(panel, bubble);
document.body.appendChild(root);
panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') show(false); });

function show(open) {
  try { store.setItem(OPEN, open ? '1' : '0'); } catch { /* not remembered */ }
  render();
  if (open) (status?.has ? input : keyInput).focus();
  else bubble.focus();
}

/* ---------------- drawing ---------------- */
const STATES = { running: 'Working…', done: 'Approved', failed: 'Not done', cancelled: 'Cancelled', interrupted: 'Interrupted. Check whether it happened, then ask again.' };
const YES = { change: 'Approve', final: 'Yes, do it', handoff: 'Open', read: 'Show' };

function message(item) {
  const box = el('div', 'gla-msg' + (item.me ? ' me' : ''));
  const a = item.action;
  if (a) box.classList.add('gla-card', a.approval);
  box.appendChild(el('p', '', item.text));
  if (item.href && /^(https:\/\/|mailto:|sms:)/.test(item.href)) {
    const go = el('a', '', item.hrefLabel || 'Open');
    go.href = item.href;
    go.target = '_blank';
    go.rel = 'noopener noreferrer';
    box.appendChild(go);
  }
  if (item.image?.startsWith('data:image/')) {
    const pic = el('img', 'gla-art');
    pic.src = item.image;
    pic.alt = item.text;
    // a picture has no height until it loads, so the chat is brought down to it then
    pic.onload = () => { log.scrollTop = log.scrollHeight; };
    box.appendChild(pic);
  }
  if (item.download?.url.startsWith('blob:')) {
    const save = el('a', '', 'Download');
    save.href = item.download.url;
    save.download = item.download.name;
    box.appendChild(save);
  }
  if (!a) return box;
  if (a.state !== 'waiting') box.appendChild(el('small', '', (a.state === 'running' && doing) || STATES[a.state]));
  else {
    const acts = el('div', 'gla-row');
    const yes = button(YES[a.approval], 'gla-btn', () => locked(() => run(item.id)));
    const no = button('Cancel', 'gla-link', () => {
      const out = dismiss(uid, store, items, item.id);
      commit(out.items);
      notice = out.why ?? '';
      render();
    });
    yes.disabled = busy;
    acts.append(no, yes);
    box.appendChild(acts);
  }
  return box;
}

function render() {
  const open = store.getItem(OPEN) === '1';
  root.hidden = !uid || !status?.on;
  panel.hidden = !open;
  bubble.hidden = open;
  if (root.hidden) return;
  guide.hidden = status.has && !adding;
  composer.hidden = !status.has;
  // with the assistant included, keys are only brought up once the allowance is used
  const included = status.shared && !status.count;
  addKey.textContent = included ? 'Use my own key' : 'Add key';
  addKey.hidden = !status.has || (included && !status.free && !usedUp && !adding);
  removeKey.hidden = !status.has || included;
  reads.hidden = !included || status.free || adding;
  freeNote.hidden = !included || !status.free || adding;
  log.hidden = !items.length;
  log.replaceChildren(...items.map(message));
  log.scrollTop = log.scrollHeight;
  // the upgrade address in a limit message is the one link a notice may carry
  const UPGRADE = 'console.groq.com/settings/billing/plans';
  const [before, after] = notice.split(UPGRADE);
  if (after === undefined) note.textContent = notice;
  else {
    const a = document.createElement('a');
    a.href = `https://${UPGRADE}`; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'upgrade plan';
    note.replaceChildren(before, a, after);
  }
  note.hidden = !notice;
  sendButton.disabled = keyGo.disabled = busy;
  chips.replaceChildren(...files.map((f, i) => button(`${f.name} ×`, 'gla-chip', () => { files = files.filter((_, n) => n !== i); render(); })));
}

function commit(next, who = uid) {
  save(who, store, next);
  if (who === uid) items = next;
}

async function locked(work) {
  if (busy) return;
  busy = true;
  render();
  try { await work(); } finally { busy = false; render(); }
}

/* ---------------- sending and running ---------------- */
// Names only, so a card can say what it is about. Kept for the editor and other pages, which cannot list them.
async function currentRecords() {
  if (!appPage()) return session.get(SNAPSHOT)?.uid === uid ? session.get(SNAPSHOT).records : {};
  const found = await records(window);
  session.set(SNAPSHOT, { uid, records: found });
  return found;
}

async function send() {
  if (!stillMe()) return watch();
  const who = uid;
  const text = input.value.trim();
  const attached = files;
  if (!text && !attached.length) return;
  notice = '';
  let reply, found;
  try {
    const { look, named } = forModel(attached, text);
    const read = [...await readFiles(look), ...named.map((f) => ({ name: f.name, kind: 'name', data: '' }))];
    // checked here so it is neither sent nor kept
    if (secretIn(text, read)) { notice = SECRET_REPLY; return; }
    found = await currentRecords();
    reply = await api('chat', 'POST', { message: text, files: read, history: turns(items), records: found });
  } catch (e) {
    // the message and files stay in the box
    if (e.data?.needKey) status = { on: true, has: false };
    else notice = e.message;
    return;
  }
  if (who !== uid) return;
  usedUp = Boolean(reply.spent);
  if (reply.kind === 'limit') { notice = reply.text; return; }
  const mine = { id: crypto.randomUUID(), me: true, text: [text, attached.length ? `Attached: ${attached.map((f) => f.name).join(', ')}` : ''].filter(Boolean).join('\n') };
  let answer = { id: crypto.randomUUID(), me: false, text: reply.text };
  let action = null;
  if (reply.kind === 'action') {
    action = ACTIONS.find((a) => a.name === reply.name);
    const args = action && checkArgs(action, reply.args);
    if (!action || typeof args === 'string') { notice = "I didn't get that. Could you say that another way?"; return; }
    const label = (kind, id, field = 'name') => found[kind]?.find((r) => r.id === id)?.[field];
    if (Object.entries(args).some(([k, v]) => ID_KINDS[k] && !label(ID_KINDS[k], v))) { notice = "I couldn't find that one in your account."; return; }
    answer = {
      id: answer.id, me: false, text: action.card(args, label),
      action: { name: action.name, args, approval: action.approval, state: 'waiting' },
      private: args.leadId ? true : undefined, // names a stranger typed stay out of later prompts
    };
  }
  if (attached.length) attachedLast = attached;
  input.value = '';
  files = files.filter((f) => !attached.includes(f));
  commit([...items, mine, answer]);
  // only a look-up runs by itself, and the registry here decides what a look-up is; one that would leave the page
  // waits for its button
  if (action?.approval === 'read' && runsHere(action.name)) await run(answer.id);
}

async function run(id) {
  if (!stillMe()) return watch();
  const who = uid;
  const card = items.find((i) => i.id === id);
  if (!card?.action) return;
  // go to the app and carry on there, still counting as this one approval
  if (!runsHere(card.action.name)) {
    session.set(PENDING, { uid: who, id });
    await leave('/');
    return;
  }
  const claim = () => {
    const pressed = approve(who, store, items, id);
    commit(pressed.items, who);
    notice = pressed.why ?? '';
    return pressed.run;
  };
  // two tabs pressing at once take turns
  const mayRun = navigator.locks ? await navigator.locks.request('genielist.agent', claim) : claim();
  if (!mayRun) return;
  render();
  const { name, args } = card.action;
  let done;
  try {
    done = await execute(name, args, window, api, attachedLast, (t) => { doing = t; render(); });
  } catch (e) {
    done = { text: e.message || "That didn't work. Try again.", failed: true };
  }
  doing = '';
  // the result belongs to whoever pressed, even if someone else has signed in since
  commit(settle(who === uid ? items : load(who, store), id, done, crypto.randomUUID()), who);
  if (ACTIONS.find((a) => a.name === name).approval !== 'read' && name !== 'sign_out') api('log', 'POST', { name, args, ok: !done.failed }).catch(() => {});
  if (done.leave) await leave(done.leave);
}

/* ---------------- who is signed in ---------------- */
async function watch() {
  const now = GL.user()?.id ?? null;
  if (now === uid) return;
  uid = now;
  status = null;
  adding = usedUp = false;
  files = attachedLast = [];
  notice = '';
  input.value = keyInput.value = '';
  items = now ? load(now, store) : [];
  if (!now) { session.set(SNAPSHOT, null); session.set(PENDING, null); render(); return; }
  try { status = await api('key'); } catch { status = { on: false }; }
  if (now !== uid) return;
  render();
  if (!status.on) return;
  if (appPage()) currentRecords().catch(() => {});
  const pending = session.get(PENDING);
  session.set(PENDING, null);
  if (pending?.uid === uid) locked(() => run(pending.id));
}
addEventListener('storage', (e) => { if (uid && e.key?.startsWith('genielist.agent.' + uid)) { items = load(uid, store); render(); } });
setInterval(watch, 1000);
watch();
