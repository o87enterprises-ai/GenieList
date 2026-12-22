// Review findings: shared details, number checks, delete cards, file names, the mail count.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { ACTIONS, checkArgs } from '../../web/agent/actions.js';
import { execute, records } from '../../web/agent/execute.js';
import { secretIn } from '../../web/agent/safety.js';

const action = (name) => ACTIONS.find((a) => a.name === name);
const SHARED = 'This also changes your details on your other pages, ads and posts.';
const labels = (look) => (kind, id, field = 'name') => ({ name: 'Ann', note: look })[field];

test('a page edit that writes the shared details says so on the card', () => {
  const card = (args, look) => action('update_site').card({ siteId: 's', ...args }, labels(look));
  for (const k of ['name', 'brokerage', 'phone', 'line', 'towns', 'about']) assert.ok(card({ [k]: 'x' }, 'director').includes(SHARED), k);
  assert.ok(card({ about: 'x' }, 'editorial').includes(SHARED));
  for (const k of ['name', 'brokerage', 'phone']) assert.ok(card({ [k]: 'x' }, 'showcase').includes(SHARED), k);
  assert.ok(!card({ price: '5', about: 'x' }, 'showcase').includes(SHARED));
  assert.ok(!card({ price: '5' }, 'director').includes(SHARED));
});

test('home numbers must be numbers, and the state two letters', () => {
  for (const name of ['update_site', 'create_site']) {
    const base = name === 'update_site' ? { siteId: 'a' } : { look: 'showcase' };
    const check = (more) => checkArgs(action(name), { ...base, ...more });
    const ok = check({ price: '$1,250,000', beds: '3', baths: '2.5', sqft: '1,800', state: 'or' });
    assert.deepEqual(ok, { ...base, price: '1250000', beds: '3', baths: '2.5', sqft: '1800', state: 'OR' });
    for (const [k, v] of [['price', 'about 500k'], ['price', '0'], ['price', '2000000000'], ['beds', '2.5'], ['beds', '99'], ['baths', 'two'],
      ['baths', '1.3'], ['sqft', '-4'], ['sqft', '1e5'], ['state', 'Oregon'], ['state', 'O1']])
      assert.equal(typeof check({ [k]: v }), 'string', `${k} ${v}`);
  }
});

test('an unchecked value is not written to a page', async () => {
  const w = { GLSite: { update: () => assert.fail('wrote'), start: () => assert.fail('opened') } };
  assert.ok((await execute('update_site', { siteId: 'a', price: 'lots' }, w)).failed);
  assert.ok((await execute('create_site', { look: 'showcase', state: 'Oregon' }, w)).failed);
});

test('delete cards say which one: the tour date and where the message came from', async () => {
  const at = new Date(2026, 11, 3).getTime();
  const out = await records({
    GLApp: { tours: async () => ({ items: [{ id: 't1', title: 'Oak', note: 'Draft', at }] }) },
    GL: { leads: () => [{ id: 'l1', name: 'Ann', reach: 'ann@x.test', message: 'private words', from: '12 Oak St', at }] },
  });
  assert.ok(!/private|@/.test(JSON.stringify(out.leads)));
  const label = (kind, id, field = 'name') => out[kind].find((r) => r.id === id)?.[field];
  assert.match(action('delete_draft_tour').card({ tourId: 't1' }, label), /Oak” \(Draft, Thu, Dec 3\)/);
  assert.match(action('delete_lead').card({ leadId: 'l1' }, label), /Ann” \(12 Oak St, Thu, Dec 3\)/);
});

test('file names are checked for secrets too', () => {
  assert.ok(secretIn('hi', [{ kind: 'image', name: 'card 4242 4242 4242 4242.png', data: '' }]));
  assert.ok(secretIn('hi', [{ kind: 'text', name: 'gsk_abcdefghijklmnopqrstuvwx.txt', data: 'x' }]));
  assert.ok(!secretIn('hi', [{ kind: 'image', name: 'kitchen.png', data: '' }]));
});

test('no mail use is counted when there is nothing to draw', async () => {
  const window = { GLApp: { say: () => {} }, GLStudio: { subjects: () => [] } };
  const context = vm.createContext({ window, document: {}, GLUse: () => assert.fail('a use was counted') });
  vm.runInContext(readFileSync(new URL('../../web/mail.js', import.meta.url), 'utf8'), context);
  assert.match(await window.GLMail.download('pdf'), /Make a page first/);
});
