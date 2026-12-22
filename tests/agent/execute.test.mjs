// Approved actions go through the app's own code, against a stand-in page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS } from '../../web/agent/actions.js';
import { execute, records } from '../../web/agent/execute.js';

function page({ allowed = true, agreed = true } = {}) {
  const did = [];
  const subject = { id: 's1', label: '12 Oak St', looks: ['showcase'] };
  const planned = { key: '2026-12-24', when: new Date(2026, 11, 24), subject, times: [] };
  return {
    did,
    location: { origin: 'https://app.test' },
    GLUse: (feature, item, say, then) => { did.push(`use:${feature}:${item}`); if (allowed) then(); else say('That is all your free plan includes for now.', true); },
    GLStudio: { subjects: () => [subject], save: (blob, name) => did.push('save:' + name) },
    GLAds: { agreed: () => agreed, make: async () => ({ blob: 'b', name: 'ad.png' }) },
    GLPost: { plan: () => [planned], words: () => 'Just listed', picture: async () => ({ blob: 'b', name: 'post.png' }) },
    GLMail: { count: () => 2, download: async () => (allowed ? undefined : 'No more this month.') },
    GLApp: { open: (l) => did.push('open:' + l), tours: async () => ({ items: [{ id: 't1', title: 'Oak', note: 'Live', live: 'r1' }] }), removeDraft: async () => did.push('removed') },
    GL: {
      rpc: async (fn, args) => did.push(`rpc:${fn}:${args?.p_tour_id}`),
      leads: () => [{ id: 'l1', name: 'Ann', reach: 'ann@x.test', message: 'private words', from: 'site', at: 0 }],
    },
  };
}
const ad = { subject: 's1', look: 'showcase', format: 'square' };

test('metered work goes through GLUse and nothing is saved when it says no', async () => {
  for (const [name, args] of [['download_ad', ad], ['download_post_picture', { postKey: '2026-12-24' }], ['get_post_words', { postKey: '2026-12-24' }]]) {
    const yes = page();
    assert.ok(!(await execute(name, args, yes)).failed, name);
    assert.match(yes.did[0], /^use:(ads|post):/, name);
    const no = page({ allowed: false });
    const out = await execute(name, args, no);
    assert.ok(out.failed, name);
    assert.match(out.text, /free plan/);
    assert.ok(!no.did.some((d) => d.startsWith('save:')), name);
  }
  assert.ok((await execute('download_postcards', {}, page({ allowed: false }))).failed);
});

test('an ad is not downloaded before its colours are agreed', async () => {
  const w = page({ agreed: false });
  assert.ok((await execute('download_ad', ad, w)).failed);
  assert.deepEqual(w.did, ['open:Ads']);
});

test('taking down uses the database, and only drafts are deleted', async () => {
  const w = page();
  assert.ok(!(await execute('unpublish_tour', { tourId: 't1' }, w)).failed);
  assert.ok(w.did.includes('rpc:unpublish_tour:r1'));
  assert.ok((await execute('delete_draft_tour', { tourId: 't1' }, w)).failed);
  assert.ok(!w.did.includes('removed'));
});

test('publishing only opens the editor', async () => {
  const w = page();
  assert.equal((await execute('publish_tour', { tourId: 't1' }, w)).leave, '/editor/?tour=t1');
  assert.deepEqual(w.did, []);
});

test('leads and visits say so where the app does not have them', async () => {
  const w = page();
  delete w.GL.leads;
  for (const name of ['list_leads', 'show_charts']) assert.ok((await execute(name, {}, w)).failed, name);
});

test('records sent to the model carry names only', async () => {
  const out = await records(page());
  assert.deepEqual(out.leads.map((l) => [l.id, l.name]), [['l1', 'Ann']]);
  assert.ok(!JSON.stringify(out).includes('ann@x.test'));
  assert.ok(!JSON.stringify(out).includes('private words'));
  assert.deepEqual(out.sites, []); // a list that cannot be read is empty, not an error
});

test('every action can be run', async () => {
  for (const a of ACTIONS) await assert.doesNotReject(async () => {
    try { await execute(a.name, {}, {}, async () => ({})); } catch (e) { if (/Unknown action/.test(e.message)) throw e; }
  }, a.name);
});

test('a post the agent wrote is shown once the plan allows it', async () => {
  const words = 'Just listed: 12 Oak St.';
  const yes = page();
  assert.equal((await execute('write_post', { words }, yes)).text, words);
  assert.match(yes.did[0], /^use:post:agent:/);
  const no = await execute('write_post', { words }, page({ allowed: false }));
  assert.ok(no.failed);
  assert.doesNotMatch(no.text, /Oak/);
});
