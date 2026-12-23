// The designs take their words from an address in the page link, so what they fetch and link to is checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const c = { URL, location: new URL('https://app.test/sites/director/?x=1') };
c.window = c;
vm.runInNewContext(read('sites/cutout.js'), c);

test('page words come only from the same site', () => {
  assert.equal(c.siteData('/api/s/a/data', 'profile.json'), '/api/s/a/data');
  assert.equal(c.siteData('blob:https://app.test/1234', 'profile.json'), 'blob:https://app.test/1234');
  for (const bad of ['https://evil.test/x.json', '//evil.test/x.json', 'data:application/json,{}', null]) assert.equal(c.siteData(bad, 'profile.json'), 'profile.json');
});

test('links in the words are web addresses only', () => {
  assert.equal(c.webLink('/s/a', 'https://app.test/'), 'https://app.test/s/a');
  assert.equal(c.webLink('https://other.test/t', 'https://app.test/'), 'https://other.test/t');
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x']) assert.equal(c.webLink(bad, 'https://app.test/'), '#');
});

test('every design uses both checks', () => {
  for (const d of ['director', 'editorial', 'showcase']) {
    const js = read(`sites/${d}/${d}.js`);
    assert.match(js, /siteData\(/, d);
    assert.match(js, /webLink\(/, d);
  }
});

test('a sign-in link cannot swap the account someone is already in', async () => {
  const store = { gl_session: JSON.stringify({ access_token: 'mine', expires_at: Date.now() + 1e7, user: { id: 'me' } }) };
  let asked = 0;
  const a = {
    URLSearchParams, location: new URL('https://app.test/#access_token=theirs&refresh_token=r'), history: { replaceState: () => {} },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } },
    fetch: async () => { asked++; return Response.json({ url: 'https://db.test', anonKey: 'k', id: 'attacker' }); },
  };
  a.window = a;
  vm.runInNewContext(read('web/lib/api.js'), a);
  await a.GL.fromLink();
  assert.equal(a.GL.user().id, 'me');
  assert.equal(asked, 0);
});
