// The demo's Worker: static pages, the on-device tour and site viewers at /t/<slug> and /s/<slug>, and a write-only feedback box.
// Nothing here reads feedback back; the owner does that with `npm run feedback`.
import { performance } from './check.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/feedback') {
      if (request.method !== 'POST') return new Response('Not found', { status: 404 });
      const raw = await request.text();
      if (raw.length > 20000) return new Response('Too long', { status: 413 });
      let body;
      try { body = JSON.parse(raw); } catch { return new Response('Bad request', { status: 400 }); }
      const text = String(body?.text ?? '').trim().slice(0, 4000);
      if (!text) return new Response('Bad request', { status: 400 });
      const at = new Date().toISOString();
      await env.FEEDBACK.put(`${at}-${crypto.randomUUID().slice(0, 8)}`, JSON.stringify({
        at, page: String(body.page ?? '').slice(0, 200), device: (request.headers.get('user-agent') || '').slice(0, 200), text,
      }));
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/api/check' || url.pathname === '/api/speed') return performance(request, env, url);
    if (url.pathname.startsWith('/s/')) return env.ASSETS.fetch(new URL('/demo/site/', url));
    if (url.pathname.startsWith('/t/')) return env.ASSETS.fetch(new URL('/demo/', url));
    return env.ASSETS.fetch(request);
  },
};
