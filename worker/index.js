import { billing } from './billing.js';
import { agent } from './agent.js';
import { cloudflare } from './cloudflare.js';

// GenieList's own Worker. Static pages come from dist/; this handles the public tour link and the page config.
// SUPABASE_URL and SUPABASE_ANON_KEY are public values (row level security protects the data).
const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const SLUG = /^\/(t|api\/t)\/([a-z0-9-]{1,120})\/?$/;

// Search engines and link previews do not run the page's script, so the title and description go in on the server.
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function withMeta(html, { title, description, data }) {
  const text = String(description || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  // the first picture that already has a full address
  const image = /https:\/\/[^"\\\s]+\.(?:jpe?g|png|webp)/i.exec(JSON.stringify(data ?? {}))?.[0];
  const tags = [
    `<title>${escape(title)}</title>`,
    text && `<meta name="description" content="${escape(text)}">`,
    `<meta property="og:title" content="${escape(title)}">`,
    text && `<meta property="og:description" content="${escape(text)}">`,
    image && `<meta property="og:image" content="${escape(image)}">`,
    image && '<meta name="twitter:card" content="summary_large_image">',
  ].filter(Boolean).join('\n');
  // a function, so "$" in a price or a description is not read as a pattern
  return html.replace(/<title>[\s\S]*?<\/title>/, () => tags);
}
const htmlPage = (html) => new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' } });
const rpc = (env, fn, slug) => fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
  method: 'POST',
  headers: { apikey: env.SUPABASE_ANON_KEY, authorization: 'Bearer ' + env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
  body: JSON.stringify({ p_slug: slug }),
});
// null when there is nothing to describe: the page then serves as it is
const described = (env, fn, slug) => rpc(env, fn, slug).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// Public web pages: /s/<link> is the viewer, /api/s/<link> names the design, /api/s/<link>/data is what it shows.
const PAGE = /^\/(s|api\/s)\/([a-z0-9-]{1,120})(\/data)?\/?$/;
async function publicPage(url, env) {
  const m = PAGE.exec(url.pathname);
  if (!m) return null;
  if (m[1] === 's') {
    if (m[3]) return null;
    const shell = await env.ASSETS.fetch(new URL('/page', url));
    const found = await described(env, 'public_site', m[2]);
    if (!found) return shell;
    const d = found.data ?? {};
    return htmlPage(withMeta(await shell.text(), { title: found.title, description: d.property?.blurb || d.agent?.about || d.agent?.line, data: d }));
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

    // a client's private page: the script reads the token from the address, nothing is filled in here
    if (/^\/c\/[0-9a-f]{64}\/?$/.test(url.pathname)) {
      const shell = await env.ASSETS.fetch(new URL('/portal', url));
      return htmlPage(await shell.text());
    }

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
      const listing = await described(env, 'public_tour', m[2]);
      const home = listing?.property;
      return htmlPage(home ? withMeta(html, { title: [home.address, home.city, home.state].filter(Boolean).join(', ') + ' · 3D tour', description: home.blurb, data: listing }) : html);
    }
    return env.ASSETS.fetch(request);
  },
};
