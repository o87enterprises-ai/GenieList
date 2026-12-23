// The chat panel against a stand-in page.
import test from 'node:test';
import assert from 'node:assert/strict';

const element = (tag) => ({
  tag, children: [], style: {}, value: '', className: '', classList: { add() {} },
  append(...n) { this.children.push(...n); }, appendChild(n) { this.children.push(n); }, replaceChildren(...n) { this.children = n; },
  setAttribute() {}, addEventListener() {}, focus() {}, get lastChild() { return this.children.at(-1); },
});
const find = (n, ok) => (typeof n !== 'object' ? null : ok(n) ? n : n.children.reduce((hit, c) => hit || find(c, ok), null));
const settle = () => new Promise((r) => setTimeout(r, 20));
const memory = (seed = {}) => { const m = new Map(Object.entries(seed)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };

let n = 0;
/** A page that is not the app (no GLApp), such as the tour editor. */
async function open() {
  const did = [];
  let user = { id: 'a' };
  const body = element('body');
  const set = (k, value) => Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
  set('window', { GL: { user: () => user, token: async () => 't' }, GLLeaving: async () => did.push('saved') });
  set('document', { body, head: element('head'), createElement: element });
  set('localStorage', memory({ 'genielist.agent.open': '1' }));
  set('sessionStorage', memory());
  set('location', { assign: (to) => did.push('go:' + to) });
  set('navigator', {});
  set('addEventListener', () => {});
  set('setInterval', () => {});
  set('fetch', async (url) => {
    did.push(url);
    return Response.json(url.endsWith('/key') ? { on: true, has: true } : { kind: 'action', name: 'list_tours', args: {} });
  });
  await import('../../web/agent/widget.js?' + n++);
  await settle();
  const input = find(body, (x) => x.tag === 'textarea');
  const form = find(body, (x) => x.tag === 'form' && x.children.includes(input));
  const say = async (text) => { input.value = text; form.onsubmit({ preventDefault() {} }); await settle(); };
  const press = async (label) => { find(body, (x) => x.tag === 'button' && x.textContent === label).onclick(); await settle(); };
  return { did, say, press, become: (id) => { user = { id }; } };
}

test('off the app, a look-up that would leave the page waits for Show, and saves first', async () => {
  const w = await open();
  await w.say('show my tours');
  assert.ok(!w.did.some((d) => d.startsWith('go:')));
  await w.press('Show');
  assert.deepEqual(w.did.slice(-2), ['saved', 'go:/']);
});

test('nothing is run once someone else has signed in', async () => {
  const w = await open();
  await w.say('show my tours');
  w.become('b');
  await w.press('Show');
  assert.ok(!w.did.some((d) => d.startsWith('go:')));
});

test('nothing is sent once someone else has signed in', async () => {
  const w = await open();
  w.become('b');
  await w.say('show my tours');
  assert.ok(!w.did.includes('/api/agent/chat'));
});
