// The signed-in app reads leads and visits from the database, and the public tour page carries the contact form.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import worker from '../../worker/index.js';

function app() {
  const asked = [];
  const data = {
    tour_leads: [{ id: 'l1', created_at: '2026-12-20T10:00:00Z', source: '12 Oak St', name: 'Cy', reach: 'cy@example.com', message: null }],
    site_visits: [],
  tour_visits: [{ hour: '2026-12-20T10:00:00Z', n: 3, source: '12 Oak St' }],
  };
  const session = JSON.stringify({ access_token: 't', expires_at: Date.now() + 3600e3, user: { id: 'u' } });
  const context = {
    window: {}, Blob, URLSearchParams,
    localStorage: { getItem: () => session, setItem() {}, removeItem() {} },
    fetch: async (url, init = {}) => {
      if (url === '/api/config') return Response.json({ url: 'https://db.test', anonKey: 'anon' });
      asked.push({ url, method: init.method });
      const table = new URL(url).pathname.split('/').pop();
      return init.method === 'DELETE' ? new Response(null, { status: 204 }) : Response.json(data[table]);
    },
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL('../../web/lib/api.js', import.meta.url), 'utf8'), context);
  return { GL: context.window.GL, asked };
}

test('refresh loads leads and visits in the shape the screens use', async () => {
  const { GL } = app();
  assert.equal(GL.leads().length, 0);
  await GL.refresh();
  assert.deepEqual({ ...GL.leads()[0] }, { id: 'l1', at: Date.parse('2026-12-20T10:00:00Z'), from: '12 Oak St', name: 'Cy', reach: 'cy@example.com', message: '', status: 'new', notes: '', followUp: '' });
  assert.equal(GL.visits().length, 3);
  assert.equal(GL.visits()[0].kind, 'tour');
  assert.equal(GL.visits()[0].name, '12 Oak St');
});

test('removing a lead deletes it in the database and from the list', async () => {
  const { GL, asked } = app();
  await GL.refresh();
  await GL.removeLead('l1');
  assert.equal(GL.leads().length, 0);
  assert.ok(asked.some((a) => a.method === 'DELETE' && a.url.endsWith('/rest/v1/tour_leads?id=eq.l1')));
});

test('the public tour page loads the contact form for its own address', async () => {
  const env = { ASSETS: { fetch: async () => new Response('<html><head></head><body></body></html>') } };
  const html = await (await worker.fetch(new Request('https://app.test/t/oak'), env)).text();
  assert.match(html, /<script src="\/lib\/contact\.js" data-slug="oak" defer><\/script>/);
});
