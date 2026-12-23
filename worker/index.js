import { billing } from './billing.js';
import { agent } from './agent.js';
import { cloudflare } from './cloudflare.js';

// GenieList's own Worker. Static pages come from dist/; this handles the public tour link and the page config.
// SUPABASE_URL and SUPABASE_ANON_KEY are public values (row level security protects the data).
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const SLUG = /^\/(t|api\/t)\/([a-z0-9-]{1,120})\/?$/;

// Public web pages: /s/<link> is the viewer, /api/s/<link> names the design, /api/s/<link>/data is what it shows.
const PAGE = /^\/(s|api\/s)\/([a-z0-9-]{1,120})(\/data)?\/?$/;
async function publicPage(url, env) {
  const m = PAGE.exec(url.pathname);
  if (!m) return null;
  if (m[1] === 's') {
    if (m[3]) return null;
    return env.ASSETS.fetch(new URL('/page', url));
  }
  const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/public_site', {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ p_slug: m[2] }),
  });
  if (!r.ok) return json({ error: 'unavailable' }, 502);
  const site = await r.json();
  if (!site) return json({ error: 'not_found' }, 404);
  return json(m[3] ? site.data : { look: site.look, palette: site.palette, title: site.title, url: site.url });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const paid = await billing(request, env);
    if (paid) return paid;
    const assisted = await agent(request, env);
    if (assisted) return assisted;
    const hosted = await cloudflare(request, env);
    if (hosted) return hosted;
    if (url.pathname === '/api/config') return json({ url: env.SUPABASE_URL || '', anonKey: env.SUPABASE_ANON_KEY || '' });

    const page = await publicPage(url, env);
    if (page) return page;

    const m = SLUG.exec(url.pathname);
    if (m && m[1] === 'api/t') {
      const r = await fetch(env.SUPABASE_URL + '/rest/v1/rpc/public_tour', {
        method: 'POST',
        headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ p_slug: m[2] }),
      });
      if (!r.ok) return json({ error: 'unavailable' }, 502);
      const listing = await r.json();
      return listing ? json(listing) : json({ error: 'not_found' }, 404);
    }
    if (m) {
      // the template's own files are relative, so give it a base and tell it where this tour's data is
      const page = await env.ASSETS.fetch(new URL('/template/', url));
      const html = (await page.text()).replace('<head>', `<head>\n<base href="/template/">\n<script>window.TOUR_DATA='/api/t/${m[2]}'</script>\n<script src="/lib/contact.js" data-slug="${m[2]}" defer></script>`);
      return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
    }
    return env.ASSETS.fetch(request);
  },
};
