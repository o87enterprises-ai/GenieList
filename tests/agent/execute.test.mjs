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

/* ---------------- an ad from the attached photo ---------------- */
const facts = { address: '12 Oak St', city: 'King City', state: 'OR', price: '149900', beds: '1', baths: '1', sqft: '771' };
const photo = (name) => ({ name, type: 'image/jpeg' });
const adPage = (opts) => {
  const w = page(opts);
  w.GLAds.homeAd = async (file, a, format) => { w.did.push(`draw:${file.name}:${format}`); return { canvas: { toDataURL: () => 'data:image/jpeg;base64,xx' }, blob: 'b', name: 'ad.png' }; };
  w.URL = { createObjectURL: () => 'blob:ad' };
  return w;
};

test('an ad is made from the attached photo, not the floor plan, and shown', async () => {
  const w = adPage();
  const out = await execute('make_ad', facts, w, undefined, [photo('floor-plan.jpg'), photo('front.jpg')]);
  assert.ok(w.did.includes('draw:front.jpg:square'));
  assert.equal(out.image, 'data:image/jpeg;base64,xx');
  assert.deepEqual(out.download, { url: 'blob:ad', name: 'ad.png' });
  const named = adPage();
  await execute('make_ad', { ...facts, photo: 'floor-plan.jpg', format: 'tall' }, named, undefined, [photo('floor-plan.jpg'), photo('front.jpg')]);
  assert.ok(named.did.includes('draw:floor-plan.jpg:tall'));
});

test('no photo, or no allowance, means no ad', async () => {
  const none = await execute('make_ad', facts, adPage(), undefined, []);
  assert.ok(none.failed);
  assert.match(none.text, /photo/i);
  const no = await execute('make_ad', facts, adPage({ allowed: false }), undefined, [photo('front.jpg')]);
  assert.ok(no.failed && !no.image && !no.download);
});

test('the picture is shown but never written to storage', async () => {
  const { save, load, settle } = await import('../../web/agent/history.js');
  const kept = {};
  const store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  const items = settle([{ id: 'c', me: false, text: 'card', action: { name: 'make_ad', approval: 'change', state: 'running' } }], 'c', { text: 'Here', image: 'data:x', download: { url: 'blob:ad', name: 'ad.png' } }, 'r');
  assert.equal(items[1].image, 'data:x');
  save('u', store, items);
  assert.equal(load('u', store)[1].image, undefined);
  assert.equal(load('u', store)[1].download, undefined);
});

/* ---------------- a tour from the attached files ---------------- */
const tourPage = () => {
  const w = page();
  w.GLApp.toCanvas = async () => ({ toDataURL: () => 'data:image/jpeg;base64,xx' });
  w.GLApp.makeTour = async (plan, photos, extra) => { w.made = { plan: plan.name, photos: photos.map((f) => f.name), extra }; return { id: 'new1' }; };
  return w;
};
const reader = async (path, method, body) => (body.plan ? { rooms: [{ name: 'Kitchen', x: 30, y: 40 }] } : { labels: body.photos.map(() => 'Kitchen'), captions: body.photos.map(() => 'Kitchen counters'), doors: body.photos.map(() => null) });
const attached = [photo('front.jpg'), photo('floor-plan.jpg'), photo('k.jpg')];

test('a draft tour is built with the rooms read and the photos placed', async () => {
  const w = tourPage();
  const out = await execute('make_tour', { address: '12 Oak St', price: '149900' }, w, reader, attached);
  assert.deepEqual([w.made.plan, w.made.photos], ['floor-plan.jpg', ['front.jpg', 'k.jpg']]);
  assert.deepEqual(w.made.extra.labels, ['Kitchen', 'Kitchen']);
  assert.deepEqual(w.made.extra.facts, { address: '12 Oak St', price: 149900 });
  assert.equal(out.leave, '/editor/?tour=new1');
  assert.match(out.text, /Still to add: .*description, front photo/);
});

test('everything the sample tour shows is passed on', async () => {
  const w = tourPage();
  await execute('make_tour', { address: '12 Oak St #2', type: 'Condo', built: '1967', hoa: '453', blurb: 'One level.', features: 'Patio; Carport ;', name: 'Ann Lee', brokerage: 'Oak Realty', phone: '555-0100' }, w, reader, attached);
  const { facts, agent, captions } = w.made.extra;
  assert.deepEqual(facts, { address: '12 Oak St #2', type: 'Condo', blurb: 'One level.', built: 1967, hoa: 453, features: ['Patio', 'Carport'] });
  assert.deepEqual(agent, { name: 'Ann Lee', brokerage: 'Oak Realty', phone: '555-0100' });
  assert.deepEqual(captions, ['Kitchen counters', 'Kitchen counters']);
});

test('one failed request does not lose the photos', async () => {
  const { readHome } = await import('../../web/agent/tour.js');
  let n = 0;
  const flaky = async (...a) => { if (++n === 2) throw new Error('hiccup'); return reader(...a); };
  const got = await readHome(tourPage(), flaky, attached[1], [attached[0]], async () => {});
  assert.deepEqual([got.labels, got.why], [['Kitchen'], '']);
});

test('the tour is still made when the pictures cannot be read', async () => {
  const w = tourPage();
  const limited = async () => ({ kind: 'limit', retryAfter: 3600, text: 'Today is used up.' });
  const out = await execute('make_tour', {}, w, limited, attached);
  assert.ok(!out.failed);
  assert.match(out.text, /Today is used up/);
  assert.deepEqual(w.made.extra.rooms, []);
});

test('a tour needs a floor plan and photos', async () => {
  for (const files of [[], [photo('front.jpg'), photo('k.jpg')], [photo('floor-plan.jpg')]]) {
    const out = await execute('make_tour', {}, tourPage(), reader, files);
    assert.ok(out.failed, String(files.length));
    assert.match(out.text, /floor plan|photo/i);
  }
});

/* ---------------- the assistant ---------------- */
const house = (connected, over = {}) => {
  const charged = [], removed = [];
  const w = {
    GLPages: { allow: async () => {}, status: async () => ({ connected }) },
    GLSite: { make: async () => ({ url: 'https://x.test/ann/' }), remove: async (id) => { if (over.refuse) throw new Error('Wait half a minute.'); removed.push(id); return true; } },
    GLUse: (feature, item, no, yes) => { charged.push(feature); yes(); },
    GLApp: { open: () => {} },
  };
  return { w, charged, removed };
};
const ASK = { look: 'director', name: 'Ann', brokerage: 'Oak', phone: '555', line: 'Hi', towns: 'Elm' };
const PHOTOS = [{ name: 'me.jpg', type: 'image/jpeg' }];

test('a connected account is not charged a site use, others are', async () => {
  const own = house(true);
  assert.equal((await execute('make_site', ASK, own.w, null, PHOTOS)).failed, undefined);
  assert.deepEqual(own.charged, []);
  const ours = house(false);
  await execute('make_site', ASK, ours.w, null, PHOTOS);
  assert.deepEqual(ours.charged, ['site']);
});

test('the assistant lists where each page really is', async () => {
  const w = { location: { origin: 'https://app.test' }, GLSite: { all: () => [{ title: 'A', look: 'director', slug: 'a', url: 'https://x.test/a/' }, { title: 'B', look: 'director', slug: 'b' }] } };
  const r = await execute('list_sites', {}, w);
  assert.match(r.text, /https:\/\/x\.test\/a\//);
  assert.match(r.text, /https:\/\/app\.test\/s\/b/);
});

test('a delete that fails is said, not reported as done', async () => {
  const w = house(true, { refuse: true });
  const r = await execute('delete_site', { siteId: 'id-1' }, w.w);
  assert.deepEqual([r.failed, r.text], [true, 'Wait half a minute.']);
});

test('sorting photos says how far it has got', async () => {
  const { readHome } = await import('../../web/agent/tour.js');
  const said = [];
  const api = async (_, __, body) => (body.plan ? { rooms: [{ name: 'Kitchen' }] } : { labels: body.photos.map(() => 'Kitchen') });
  const w = { GLApp: { toCanvas: async () => ({ toDataURL: () => 'x' }) } };
  await readHome(w, api, {}, [1, 2, 3, 4], async () => {}, (s) => said.push(s));
  assert.equal(said.length, 3);
  assert.match(said[2], /3 of 4/);
});
