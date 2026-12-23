// The Site screen's save: a publish that fails and is tried again must not leave a copy each time.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../../web/sites.js', import.meta.url), 'utf8');

function screen({ fails = 0 } = {}) {
  const store = new Map([['gl_demo_agent', JSON.stringify({ portraitRef: 'local:photo' })]]);
  const node = () => ({ appendChild() {} });
  let ids = 0;
  let left = fails;
  const window = {
    GLApp: { el: node, view() {}, say() {} },
    GL: { demo: false },
    GLLocal: { persist() {} },
    GLPalettes: { chosen: () => 'ember', all: {} },
    GLPages: {
      allow: () => Promise.resolve(),
      putAll: (list) => (left-- > 0 ? Promise.reject(new Error('down')) : Promise.resolve(Object.fromEntries(list.map((s) => [s.id, undefined])))),
    },
  };
  const context = vm.createContext({
    window, GL: window.GL, GLLocal: window.GLLocal, GLPages: window.GLPages, GLPalettes: window.GLPalettes,
    document: { getElementById: node, querySelectorAll: () => [] },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    location: { origin: 'https://app.test' },
    crypto: { randomUUID: () => `${String(++ids).padStart(6, '0')}-page` },
  });
  vm.runInContext(source, context);
  return window.GLSite;
}

const details = () => ({ name: 'Test Agent', brokerage: 'Example Realty', phone: '503-555-0100' });

test('trying again after a failed publish keeps one page at the same address', async () => {
  const sites = screen({ fails: 2 });
  await assert.rejects(sites.make('director', details(), null, null));
  await assert.rejects(sites.make('director', details(), null, null));
  const made = await sites.make('director', details(), null, null);
  assert.strictEqual(sites.all().length, 1);
  assert.strictEqual(made.slug, sites.all()[0].slug);
  assert.strictEqual(sites.all()[0].online, true);
});

test('a new page does not replace one that is already online', async () => {
  const sites = screen();
  await sites.make('director', details(), null, null);
  await sites.make('director', details(), null, null);
  assert.strictEqual(sites.all().length, 2);
});
