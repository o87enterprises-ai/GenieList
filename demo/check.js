// The Performance tile's server half: fetch a public web page and report what is on it.
// /api/check always works. /api/speed adds Google's own scores when the owner has set PAGESPEED_KEY.

const MAX = 2_000_000;

// public web addresses only: no IP numbers, local names or odd ports
export function safeUrl(raw) {
  let u;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { return null; }
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || u.password) return null;
  if (!h.includes('.') || h.includes(':') || h.startsWith('[') || /^[\d.]+$/.test(h) || /\.(localhost|local|internal|test|lan|home|arpa)$/.test(h)) return null;
  u.hash = '';
  return u;
}

async function load(url) {
  const signal = AbortSignal.timeout(12000);
  for (let hop = 0; hop < 6; hop++) {
    const started = Date.now();
    const res = await fetch(url, { redirect: 'manual', signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; GenieListCheck/1.0)', accept: 'text/html' } });
    const to = res.status >= 300 && res.status < 400 && res.headers.get('location');
    if (!to) return { res, url, ms: Date.now() - started };
    url = safeUrl(new URL(to, url).href);
    if (!url) break;
  }
  throw new Error('redirects');
}

async function capped(res) {
  const reader = res.body.getReader(), parts = [];
  let size = 0;
  while (size < MAX) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); size += value.length;
  }
  reader.cancel().catch(() => {});
  return new Blob(parts);
}

async function read(res) {
  const found = { title: '', description: '', viewport: false, h1: 0, images: 0, described: 0, preview: false, data: false, noindex: /noindex/i.test(res.headers.get('x-robots-tag') || '') };
  let inTitle = false, titles = 0;
  const rewriter = new HTMLRewriter()
    .on('title', { element(e) { inTitle = ++titles === 1; if (inTitle) e.onEndTag(() => { inTitle = false; }); }, text(t) { if (inTitle) found.title += t.text; } })
    .on('meta', { element(e) {
      const name = (e.getAttribute('name') || e.getAttribute('property') || '').toLowerCase(), content = (e.getAttribute('content') || '').trim();
      if (name === 'description') found.description = content;
      if (name === 'viewport' && /width/i.test(content)) found.viewport = true;
      if (name === 'og:image' && content) found.preview = true;
      if ((name === 'robots' || name === 'googlebot') && /noindex/i.test(content)) found.noindex = true;
    } })
    .on('h1', { element() { found.h1++; } })
    .on('img', { element(e) { found.images++; if ((e.getAttribute('alt') || '').trim()) found.described++; } })
    .on('script[type="application/ld+json"]', { element() { found.data = true; } });
  await rewriter.transform(new Response(await capped(res))).arrayBuffer();
  return found;
}

async function check(url) {
  const page = await load(url);
  if (!page.res.ok || !/html/i.test(page.res.headers.get('content-type') || '')) {
    return { error: [401, 403, 429, 503].includes(page.res.status) ? 'This site blocks automatic checks.' : 'No web page was found at that address.' };
  }
  const f = await read(page.res), title = f.title.trim();
  return {
    host: page.url.hostname.replace(/^www\./, ''),
    ms: page.ms,
    pass: {
      secure: page.url.protocol === 'https:',
      fast: page.ms < 800,
      phone: f.viewport,
      listed: !f.noindex,
      title: title.length >= 10 && title.length <= 70,
      description: f.description.length >= 50,
      heading: f.h1 > 0,
      alt: f.images === 0 || f.described / f.images >= 0.9,
      preview: f.preview,
      data: f.data,
    },
  };
}

async function speed(url, key) {
  const api = new URL('https://www.googleapis.com/pagespeedonline/v5/runPagespeed');
  api.searchParams.set('url', url.href);
  api.searchParams.set('strategy', 'mobile');
  api.searchParams.set('key', key);
  for (const c of ['performance', 'seo', 'accessibility', 'best-practices']) api.searchParams.append('category', c);
  const res = await fetch(api, { signal: AbortSignal.timeout(90000) });
  if (!res.ok) return { error: res.status === 429 ? 'Google’s daily limit is used up. Try tomorrow.' : 'Google could not measure this page.' };
  const cats = (await res.json()).lighthouseResult?.categories || {};
  const score = (k) => (cats[k]?.score == null ? null : Math.round(cats[k].score * 100));
  return { scores: { speed: score('performance'), seo: score('seo'), access: score('accessibility'), practice: score('best-practices') } };
}

export async function performance(request, env, url) {
  // only the demo's own pages may ask, so nobody else can spend the quota
  if (request.headers.get('sec-fetch-site') !== 'same-origin') return new Response('Not found', { status: 404 });
  const target = safeUrl(url.searchParams.get('url') || '');
  if (!target) return Response.json({ error: 'That does not look like a web address.' });
  if (url.pathname === '/api/speed' && !env.PAGESPEED_KEY) return Response.json({ off: true });
  try {
    return Response.json(url.pathname === '/api/speed' ? await speed(target, env.PAGESPEED_KEY) : await check(target));
  } catch {
    return Response.json({ error: 'The site did not answer. Check the address.' });
  }
}
