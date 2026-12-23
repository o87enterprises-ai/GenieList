// The registry, the secret and file checks, and the chat history's run-once rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, AREAS, areaOf, checkArgs, toolsFor } from '../../web/agent/actions.js';
import { looksSecret, secretIn } from '../../web/agent/safety.js';
import { checkFiles } from '../../web/agent/files.js';
import { approve, dismiss, load, save, settle, turns } from '../../web/agent/history.js';

const action = (name) => ACTIONS.find((a) => a.name === name);
const memory = () => { const m = new Map(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
const card = (id, approval = 'change') => ({ id, me: false, text: 'Do it', action: { name: 'sign_out', args: {}, approval, state: 'waiting' } });

test('each action has an area with tools, a known approval, and look-ups take no inputs', () => {
  assert.equal(new Set(ACTIONS.map((a) => a.name)).size, ACTIONS.length);
  for (const a of ACTIONS) {
    assert.ok(AREAS[a.area], a.name);
    assert.ok(['read', 'change', 'final', 'handoff'].includes(a.approval), a.name);
    // a look-up runs without asking, so nothing the model says can steer it
    if (a.approval === 'read') assert.deepEqual(a.fields, {}, a.name);
  }
  for (const area of Object.keys(AREAS)) assert.ok(toolsFor(area).length, area);
});

test('deleting, publishing, taking down, downloading and paying need the full card', () => {
  for (const a of ACTIONS.filter((a) => /^(delete|unpublish|publish|download|buy)/.test(a.name))) assert.equal(a.approval, 'final', a.name);
});

test('cards name what and where', () => {
  const label = () => '12 Oak St';
  assert.match(action('delete_draft_tour').card({ tourId: 't1' }, label), /12 Oak St.*cannot be undone/);
  assert.match(action('download_ad').card({ subject: 's', look: 'showcase', format: 'flyer' }, label), /showcase flyer.*12 Oak St.*downloads/);
});

test('inputs are checked', () => {
  assert.equal(typeof checkArgs(action('delete_lead'), {}), 'string');
  assert.equal(typeof checkArgs(action('delete_lead'), { leadId: '../x' }), 'string');
  assert.equal(typeof checkArgs(action('delete_lead'), { leadId: 'a', more: 1 }), 'string');
  assert.equal(typeof checkArgs(action('set_pro_mode'), { on: 'yes' }), 'string');
  assert.equal(typeof checkArgs(action('update_site'), { siteId: 'a' }), 'string');
  assert.equal(typeof checkArgs(action('set_look_colours'), { look: 'editorial', palette: 'ember' }), 'string');
  assert.deepEqual(checkArgs(action('update_site'), { siteId: 'a', price: ' 5 ' }), { siteId: 'a', price: '5' });
});

test('a plain word picks the area; two or none ask the model', () => {
  assert.equal(areaOf('show my leads'), 'leads');
  assert.equal(areaOf('make a tour'), 'tours');
  assert.equal(areaOf('post about my tour'), null);
  assert.equal(areaOf('help'), null);
});

test('keys and card numbers are caught, ordinary numbers are not', () => {
  for (const s of ['gsk_abcdefghijklmnopqrstuvwx', 'card 4242 4242 4242 4242', 'sk_live_abcdefghij1234567890']) assert.ok(looksSecret(s), s);
  for (const s of ['call 503-555-0100 or 503-555-0199', 'price 1250000', 'ask-me-anything-about-the-house-today']) assert.ok(!looksSecret(s), s);
  assert.ok(secretIn('hi', [{ kind: 'text', data: '4111111111111111' }]));
});

test('photos for a tour can all be attached, but the model is shown only a few, the floor plan first', async () => {
  const { forModel } = await import('../../web/agent/files.js');
  const png = (n) => ({ name: n + '.png', type: 'image/png', size: 10 });
  const out = checkFiles([], [...Array.from({ length: 41 }, (_, i) => png(i)), { name: 'a.pdf', type: 'application/pdf', size: 1 }, { name: 'n.md', type: '', size: 1 }]);
  assert.equal(out.files.length, 41);
  assert.equal(out.problems.length, 2);
  const all = [png(1), png(2), png(3), png('floor-plan'), { name: 'n.md', type: '', size: 1 }];
  // pictures are costly on the free allowance: only a question about style needs to see them
  assert.deepEqual(forModel(all, 'Make me a tour').look.map((x) => x.name), ['n.md']);
  assert.deepEqual(forModel(all, 'Make me a tour').named.map((x) => x.name), ['floor-plan.png', '1.png', '2.png', '3.png']);
  assert.deepEqual(forModel(all, 'Use the colours in this picture').look.map((x) => x.name), ['floor-plan.png', '1.png', 'n.md']);
});

test('a card runs once: double press, reload and second tab', () => {
  const store = memory();
  let items = [card('1')];
  save('u', store, items);
  const other = load('u', store); // a second tab, opened before the press
  const first = approve('u', store, items, '1');
  assert.ok(first.run);
  assert.ok(!approve('u', store, first.items, '1').run, 'double press');
  assert.ok(!approve('u', store, other, '1').run, 'second tab');
  assert.equal(load('u', store)[0].action.state, 'interrupted', 'reload before it finished');
  items = settle(first.items, '1', { text: 'Done' }, '2');
  save('u', store, items);
  assert.equal(load('u', store)[0].action.state, 'done');
  save('u', store, other);
  assert.equal(load('u', store)[0].action.state, 'done', 'a stale tab cannot offer it again');
});

test('a cancelled card does not run, and nothing runs if the press cannot be noted', () => {
  const store = memory();
  save('u', store, [card('1')]);
  save('u', store, dismiss('u', store, [card('1')], '1').items);
  assert.ok(!approve('u', store, [card('1')], '1').run);
  const full = { getItem: () => null, setItem: () => { throw new Error('full'); } };
  assert.ok(!approve('u', full, [card('2')], '2').run);
});

test('history is per user, and look-up results never go back to the model', () => {
  const store = memory();
  const items = settle([card('1', 'read')], '1', { text: 'Ann, 503-555-0100' }, '2');
  save('a', store, items);
  assert.deepEqual(load('b', store), []);
  assert.deepEqual(turns(load('a', store)), []); // neither the card nor the result
});

test('cards are not read back to the model, which would copy their words instead of using the tool', async () => {
  const { turns } = await import('../../web/agent/history.js');
  const out = turns([{ me: true, text: 'Make a tour' }, { me: false, text: 'Build a draft tour.', action: { name: 'make_tour', state: 'done' } }, { me: false, text: 'Built it.' }]);
  assert.deepEqual(out.map((t) => t.text), ['Make a tour', 'Built it.']);
});
