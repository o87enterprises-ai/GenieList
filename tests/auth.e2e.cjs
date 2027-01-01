// Sign-in screens in a phone-sized browser, with Supabase's answers played back. Needs `node scripts/build.mjs` first;
// serves dist/ itself. Run: node tests/auth.e2e.cjs
const { chromium, devices } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert');
const DIR = path.join(__dirname, '..', process.env.DIST || 'dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

(async () => {
  const server = http.createServer((q, r) => {
    let p = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(DIR, p);
    if (!f.startsWith(DIR) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); r.end(fs.readFileSync(f));
  });
  await new Promise((ok) => server.listen(0, ok));
  const base = 'http://localhost:' + server.address().port, b = await chromium.launch();
  const user = { id: 'u1', email: 'a@b.test' }, session = { access_token: 't', refresh_token: 'r', expires_in: 3600, user };
  const errors = [];

  async function open(hash, signup) {
    const c = await b.newContext({ ...devices['iPhone 13'] }), saved = [];
    await c.route((u) => !u.href.startsWith(base), (r) => {
      const u = new URL(r.request().url()), m = r.request().method();
      const json = (status, body) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(body) });
      if (u.host !== 'db.test') return r.abort();
      if (m === 'OPTIONS') return json(200, {});
      if (u.pathname === '/auth/v1/user') { if (m === 'PUT') saved.push(r.request().postDataJSON()); return json(200, user); }
      if (u.pathname === '/auth/v1/signup') return json(200, signup);
      if (u.pathname === '/auth/v1/token') return json(200, session);
      return json(200, []);
    });
    await c.route(base + '/api/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(r.request().url().endsWith('/config') ? { url: 'https://db.test', anonKey: 'k' } : {}) }));
    const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + '/' + hash);
    return { c, p, saved };
  }
  const shows = (p, id) => p.waitForSelector('#' + id + ':not([hidden])', { timeout: 8000 });

  for (const type of ['recovery', 'invite']) {
    const { c, p, saved } = await open('#access_token=t&refresh_token=r&expires_in=3600&type=' + type);
    await shows(p, 'vPass');
    await p.click('#homeBtn'); await p.waitForTimeout(300); assert(await p.isHidden('#vHome')); assert(await p.isVisible('#vPass'));
    await p.click('#meBtn'); assert(await p.isVisible('#vPass'));
    await p.reload(); await shows(p, 'vPass'); assert(await p.isHidden('#vHome'));
    // an hour later: the session is renewed, and the password is still to be chosen
    await p.evaluate(() => { const s = JSON.parse(localStorage.gl_session); s.expires_at = 0; localStorage.gl_session = JSON.stringify(s); return GL.token(); });
    await p.reload(); await shows(p, 'vPass');
    if (process.env.OUT) await p.screenshot({ path: path.join(process.env.OUT, 'vpass.png') });
    await p.fill('#passForm [name=password]', 'longenough'); await p.click('#passGo');
    await shows(p, 'vHome'); assert.deepEqual(saved, [{ password: 'longenough' }]);
    await p.reload(); await shows(p, 'vHome');
    console.log('ok', type, 'link: password screen survives Home, Settings, reload and renewal; gone once saved');
    await c.close();
  }
  {
    const { c, p } = await open('#access_token=t&refresh_token=r&expires_in=3600&type=recovery');
    await shows(p, 'vPass'); await p.click('#passOut'); await shows(p, 'vAuth');
    await p.reload(); await shows(p, 'vAuth');
    console.log('ok sign out leaves the password screen'); await c.close();
  }
  for (const [name, answer, want] of [
    ['taken email', { ...user, identities: [] }, /already have an account/],
    ['new email', { ...user, identities: [{ id: 'i' }] }, /Open the email we sent/],
  ]) {
    const { c, p } = await open('', answer);
    await shows(p, 'vAuth');
    await p.fill('#authForm [name=email]', user.email); await p.fill('#authForm [name=password]', 'longenough'); await p.click('#authGo');
    await p.waitForSelector('#msg:not([hidden])'); assert.match(await p.textContent('#msg'), want);
    assert.equal(await p.textContent('#authTitle'), 'Sign in'); assert(await p.isVisible('#authForgot'));
    if (process.env.OUT && name === 'taken email') await p.screenshot({ path: path.join(process.env.OUT, 'taken.png') });
    await p.click('#authGo'); await shows(p, 'vHome');
    console.log('ok sign-up with a', name); await c.close();
  }
  assert.deepEqual(errors, []);
  await b.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
