// Runs an action the person approved, through the same code the buttons use. The page (`w`) is passed in.
// Returns { text, href?, hrefLabel?, failed?, leave? }. `leave` is an address to go to once the result is saved.
import { ACTIONS, PALETTES, NETWORKS, SITE_FIELDS, checkArgs } from './actions.js';
import { readHome } from './tour.js';

/** These need only the database or the browser, so they run on any page. */
export const ANYWHERE = new Set(['show_plan', 'buy_plan', 'manage_subscription', 'set_theme', 'save_look', 'show_look', 'sign_out']);

const listed = (rows, none) => rows.join('\n') || none;
const fail = (text) => ({ text, failed: true });
/** The inputs checked once more, so an unchecked value is never written to a page. */
const checked = (name, a) => checkArgs(ACTIONS.find((x) => x.name === name), a);
const when = (t) => new Date(t).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const clock = (h) => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');

/** Through GLUse exactly as the buttons do: `work` runs only if the database allows it. */
const metered = (w, feature, item, work) => new Promise((resolve, reject) => {
  w.GLUse(feature, item, (message) => resolve(fail(message)), () => { Promise.resolve().then(work).then(resolve, reject); });
});

const tour = async (w, id) => (await w.GLApp.tours()).items.find((t) => t.id === id);
const post = (w, key) => w.GLPost.plan().find((p) => p.key === key);
const OPEN = { home: 'home', tours: 'Tour', sites: 'Site', leads: 'Leads', clients: 'Clients', charts: 'Charts', performance: 'Performance', ads: 'Ads', posts: 'Post', mail: 'Mail' };
const NOT_YET = 'This app does not collect visits or leads yet (only the demo does), so there is nothing to show.';

const RUN = {
  async list_tours(w) {
    const { items, offline } = await w.GLApp.tours();
    const rows = items.map((t) => `${t.title || 'Untitled'}: ${t.note}${t.slug ? ` ${w.location.origin}/t/${t.slug}` : ''}`);
    return { text: listed(rows, offline ? 'Your account could not be reached.' : 'You have no tours yet.') };
  },
  async make_tour(w, a, api, files, say) {
    const pictures = (files || []).filter((f) => /^image\//.test(f.type));
    const plan = pictures.find((f) => f.name === a.plan) || pictures.find((f) => /plan/i.test(f.name));
    if (!plan) return fail('Attach the floor plan (with “plan” in its file name, or tell me which file it is) and your photos, then ask again.');
    const photos = pictures.filter((f) => f !== plan);
    if (!photos.length) return fail('Attach your room photos along with the floor plan, then ask again.');
    const { rooms, labels, captions, doors, why } = await readHome(w, api, plan, photos, undefined, say);
    const facts = {}, agent = {};
    for (const k of ['address', 'city', 'state', 'zip', 'type', 'status', 'mls', 'blurb']) if (a[k]) facts[k] = a[k];
    for (const k of ['price', 'beds', 'baths', 'sqft', 'built', 'hoa']) if (a[k]) facts[k] = Number(a[k]);
    if (a.features) facts.features = a.features.split(/[;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
    for (const k of ['name', 'brokerage', 'phone']) if (a[k]) agent[k] = a[k];
    const made = await w.GLApp.makeTour(plan, photos, { facts, agent, rooms, labels, captions, doors });
    const placed = labels.filter(Boolean).length;
    // what the sample tour shows that this one does not have yet
    const lacks = [['address', 'address'], ['price', 'price'], ['beds', 'bedrooms'], ['baths', 'baths'], ['sqft', 'square feet'], ['blurb', 'description']].filter(([k]) => !facts[k]).map(([, word]) => word);
    if (!why && !labels.includes('Front')) lacks.push('front photo');
    return {
      text: `Built a draft tour: ${rooms.length || 'no'} rooms, ${placed} of ${photos.length} photos placed.${lacks.length ? ` Still to add: ${lacks.join(', ')}.` : ''}${why ? ` ${why} Sort the rest in the editor.` : ' Check them, then press Publish when you are happy.'}`,
      leave: `/editor/?tour=${made.id}`,
    };
  },
  async create_tour(w) {
    w.GLApp.open('Tour'); w.document.getElementById('newBtn').click();
    return { text: 'Add your floor plan, then your room photos.' };
  },
  async edit_tour(w, a) { return { text: 'Opening the editor.', leave: `/editor/?tour=${a.tourId}` }; },
  async publish_tour(w, a) { return { text: 'Opening the editor. Check the tour, then press Publish.', leave: `/editor/?tour=${a.tourId}` }; },
  async unpublish_tour(w, a) {
    const t = await tour(w, a.tourId);
    if (!t?.live) return fail('That tour is not live, so there is nothing to take down.');
    await w.GL.rpc('unpublish_tour', { p_tour_id: t.live });
    w.GLApp.open('Tour');
    return { text: `Took down “${t.title || 'Untitled'}”.` };
  },
  async delete_draft_tour(w, a) {
    const t = await tour(w, a.tourId);
    if (!t) return fail('That tour is gone already.');
    if (!t.draft) return fail('Only drafts can be deleted. A published tour can be taken down instead.');
    await w.GLApp.removeDraft(t);
    w.GLApp.open('Tour');
    return { text: 'Draft deleted.' };
  },
  async download_tour_backup(w, a) {
    const records = await w.GLLocal.all(w.GL.user().id);
    const rec = records.find((r) => r.id === a.tourId || r.remoteId === a.tourId);
    if (!rec) return fail('That tour is not saved on this device, so there is nothing to back up here.');
    w.GLStudio.save(await w.GLLocal.backup(rec), 'genielist-backup.json');
    return { text: 'Backup downloaded.' };
  },
  async restore_tour_backup(w) { w.GLApp.open('Tour'); return { text: 'Press “Restore a backup” under your tours and pick the file.' }; },

  async write_listing(w, args) {
    const a = checked('write_listing', args);
    if (typeof a === 'string') return fail(a);
    const rec = (await w.GLLocal.all(w.GL.user().id)).find((r) => r.id === a.tourId || r.remoteId === a.tourId);
    const home = rec?.draft?.listing?.property;
    if (!home) return { text: `${a.words}\n\nThis tour has no draft on this device, so paste that into Description in its editor.` };
    home.blurb = a.words;
    rec.dirty = true;
    await w.GLLocal.put(rec);
    return { text: 'Saved the description to the tour on this device. Publish it from the editor to show it online.' };
  },

  async list_sites(w) {
    return { text: listed(w.GLSite.all().map((s) => `${s.title} (${s.look}) ${s.url || `${w.location.origin}/s/${s.slug}`}`), 'You have no pages yet.') };
  },
  async create_site(w, args) {
    const a = checked('create_site', args);
    if (typeof a === 'string') return fail(a);
    const values = Object.fromEntries(SITE_FIELDS.filter((k) => a[k]).map((k) => [k, a[k]]));
    try { await w.GLSite.start(a.look, values); } catch (e) { return fail(e.message); }
    return { text: 'Add your photo, check the words, then press Publish.' };
  },
  async make_site(w, args, api, files) {
    const a = checked('make_site', args);
    if (typeof a === 'string') return fail(a);
    const pictures = (files || []).filter((f) => /^image\//.test(f.type));
    const file = pictures.find((f) => f.name === a.photo) || pictures.find((f) => !/plan/i.test(f.name));
    if (!file) return fail('Attach a photo with your message, then ask me again.');
    const home = a.look === 'showcase';
    const need = home ? ['address', 'city', 'state', 'price', 'beds', 'baths', 'sqft', 'blurb', 'name', 'brokerage', 'phone'] : ['name', 'brokerage', 'phone', 'line', 'towns'];
    const missing = need.filter((k) => !a[k]);
    if (missing.length) return fail(`I still need: ${missing.join(', ')}.`);
    const v = Object.fromEntries(SITE_FIELDS.map((k) => [k, a[k] || '']));
    if (home) {
      const live = (await w.GL.rest('tours?select=slug,title,status')).filter((t) => t.status === 'published');
      const match = live.find((t) => String(t.title || '').toLowerCase().includes(a.address.toLowerCase())) || (live.length === 1 ? live[0] : null);
      if (!match) return fail(live.length ? 'Which published tour is this home? Put its address the way the tour has it.' : 'A one-home page is built from a tour. Publish the tour first, or ask for a director page.');
      v.tour = match.slug;
    }
    try {
      await w.GLPages.allow(a.look); // before counting it, so a free account is not charged for a refusal
      const work = async () => {
        const made = await w.GLSite.make(a.look, v, file, null);
        w.GLApp.open('Site');
        return { text: `Your page is online: ${made.url}` };
      };
      // pages on their own Cloudflare do not use up the plan
      if (!home && (await w.GLPages.status()).connected) return await work();
      return await metered(w, 'site', 'agent:' + (a.address || a.name), work);
    } catch (e) { return fail(e.message); }
  },
  async update_site(w, args) {
    const a = checked('update_site', args);
    if (typeof a === 'string') return fail(a);
    const values = Object.fromEntries(SITE_FIELDS.filter((k) => a[k]).map((k) => [k, a[k]]));
    const changed = w.GLSite.update(a.siteId, values);
    if (!changed) return fail('That page is gone.');
    w.GLApp.open('Site');
    const skipped = Object.keys(values).filter((k) => !changed.includes(k));
    if (!changed.length) return fail(`That page has no ${skipped.join(', ')}.`);
    return { text: `Changed ${changed.join(', ')}.${skipped.length ? ` This page has no ${skipped.join(', ')}.` : ''}` };
  },
  async connect_cloudflare(w) {
    w.GLApp.open('Site');
    return { text: 'On the Site screen, press Connect Cloudflare. Cloudflare asks you to sign in and allow it.' };
  },
  async delete_site(w, a) {
    try {
      if (!(await w.GLSite.remove(a.siteId))) return fail('That page is gone already.');
    } catch (e) { return fail(e.message); }
    w.GLApp.open('Site');
    return { text: 'Page deleted.' };
  },
  async check_page_search(w) {
    const pages = w.GLSite.all();
    if (!pages.length) return { text: 'You have no pages yet, so there is nothing to check.' };
    let me = {};
    try { me = JSON.parse(w.localStorage.getItem('gl_demo_agent')) || {}; } catch { /* no saved details */ }
    const rows = pages.map((s) => {
      const tips = [];
      if (s.home) {
        if (String(s.home.blurb || '').length < 120) tips.push('write a description of at least 120 characters (it shows under the link in search)');
        if (!s.home.city) tips.push('add the city');
      } else {
        if (!me.towns) tips.push('name the towns you serve');
        if (String(me.about || '').length < 120) tips.push('add an about paragraph of at least 120 characters');
      }
      return `${s.title}: ${tips.length ? tips.join('; ') : 'has what search needs'}`;
    });
    return { text: rows.join('\n') };
  },
  async set_look_colours(w, a) {
    if (!PALETTES[a.look]?.includes(a.palette)) return fail('That design has no such colours.');
    w.GLPalettes.keep(a.look, a.palette);
    return { text: `The ${a.look} design now uses ${a.palette} for new pages and ads.` };
  },

  async list_leads(w) {
    if (!w.GL.leads) return fail(NOT_YET);
    await w.GL.refresh?.();
    const extra = (r) => [r.status && r.status !== 'new' && r.status, r.followUp && `follow up ${r.followUp}`, r.notes && `note: ${r.notes}`].filter(Boolean).join(', ');
    return { text: listed(w.GL.leads().slice(0, 30).map((r) => `${r.name}, ${r.reach} (${r.from}, ${when(r.at)})${r.message ? `: ${r.message}` : ''}${extra(r) ? ` [${extra(r)}]` : ''}`), 'No messages yet.') };
  },
  async update_lead(w, args) {
    const a = checked('update_lead', args);
    if (typeof a === 'string') return fail(a);
    if (!w.GL.updateLead) return fail(NOT_YET);
    const change = {};
    if (a.status) change.status = a.status;
    if (a.note) change.notes = a.note;
    if (a.followUp) change.follow_up = a.followUp;
    await w.GL.updateLead(a.leadId, change);
    w.GLApp.open('Leads');
    return { text: 'Lead updated.' };
  },
  async draft_reply(w, args) {
    const a = checked('draft_reply', args);
    if (typeof a === 'string') return fail(a);
    if (!w.GL.leads) return fail(NOT_YET);
    await w.GL.refresh?.();
    const lead = w.GL.leads().find((r) => r.id === a.leadId);
    if (!lead) return fail('That message is gone.');
    // what the visitor typed only ever becomes an address or digits
    const mail = lead.reach.indexOf('@') > 0;
    const digits = lead.reach.replace(/[^\d+]/g, '');
    if (!mail && digits.length < 7) return { text: a.words };
    const href = mail ? `mailto:${encodeURIComponent(lead.reach).replace('%40', '@')}?subject=${encodeURIComponent('Your message')}&body=${encodeURIComponent(a.words)}` : `sms:${digits}?&body=${encodeURIComponent(a.words)}`;
    return { text: a.words, href, hrefLabel: mail ? 'Open email' : 'Open text message' };
  },
  async delete_lead(w, a) {
    if (!w.GL.removeLead) return fail(NOT_YET);
    await w.GL.removeLead(a.leadId);
    w.GLApp.open('Leads');
    return { text: 'Message deleted.' };
  },

  async show_charts(w) {
    if (!w.GL.visits || !w.GL.leads) return fail(NOT_YET);
    await w.GL.refresh?.();
    w.GLApp.open('Charts');
    const s = w.GLCharts.summary();
    return { text: `Last 14 days: ${s.site} page visits, ${s.tour} tour views, ${s.leads} leads.` };
  },
  async check_websites(w, a) {
    const data = await w.GLPerf.check(a.mine, [a.c1, a.c2, a.c3].map((v) => v || ''));
    return data ? performance(data) : fail('The check did not run.');
  },
  async show_last_check(w) {
    const data = w.GLPerf.saved();
    return data ? performance(data) : { text: 'No website check yet.' };
  },

  async list_ad_subjects(w) {
    return { text: listed(w.GLStudio.subjects().map((s) => `${s.label} (${s.looks.join(', ')})`), 'Make a page first: ads use its details and photos.') };
  },
  async open_ads(w) { w.GLApp.open('Ads'); return { text: 'Here are your ads.' }; },
  async make_ad(w, a, api, files) {
    const pictures = (files || []).filter((f) => /^image\//.test(f.type));
    const file = pictures.find((f) => f.name === a.photo) || pictures.find((f) => !/plan/i.test(f.name)) || pictures[0];
    if (!file) return fail('Attach a photo of the home with your message, then ask me again.');
    const made = await w.GLAds.homeAd(file, a, a.format || 'square'); // drawn first, so a failed drawing is not counted
    return metered(w, 'ads', 'agent:' + a.address, () => ({
      text: 'Here is your ad.',
      image: made.canvas.toDataURL('image/jpeg', 0.8),
      download: { url: w.URL.createObjectURL(made.blob), name: made.name },
    }));
  },
  async download_ad(w, a) {
    const s = w.GLStudio.subjects().find((x) => x.id === a.subject);
    if (!s) return fail('Make a page first: ads use its details and photos.');
    if (!s.looks.includes(a.look)) return fail(`That ad comes in: ${s.looks.join(', ')}.`);
    // the Ads screen offers no download until the colours are agreed, so neither does this
    if (!w.GLAds.agreed(a.look)) { w.GLApp.open('Ads'); return fail('Agree the colours for that design first, then ask me again.'); }
    const made = await w.GLAds.make(s, a.look, a.format); // drawn first, so a failed drawing is not counted
    return metered(w, 'ads', s.id, () => { w.GLStudio.save(made.blob, made.name); return { text: `Downloaded ${made.name}.` }; });
  },

  async show_post_plan(w) {
    if (!w.GLStudio.subjects().length) return { text: 'Make a page first: posts use its details and photos.' };
    const next = w.GLPost.next(new Date());
    const rows = w.GLPost.plan().map((p) => `${when(p.when)}: ${p.subject.label}, ${p.times.map((t) => `${t.net.name} ${clock(t.hour)}`).join(', ')}`);
    if (next) rows.unshift(`Best time to post next: ${when(next.when)} ${clock(next.when.getHours())} on ${next.names.join(', ')}.`);
    return { text: rows.join('\n') };
  },
  async write_post(w, a) {
    return metered(w, 'post', 'agent:' + a.words, () => ({ text: a.words }));
  },
  async get_post_words(w, a) {
    const p = post(w, a.postKey);
    if (!p) return fail('That post is no longer in the plan.');
    return metered(w, 'post', p.key, () => ({ text: w.GLPost.words(p) }));
  },
  async download_post_picture(w, a) {
    const p = post(w, a.postKey);
    if (!p) return fail('That post is no longer in the plan.');
    const made = await w.GLPost.picture(p);
    return metered(w, 'post', p.key, () => { w.GLStudio.save(made.blob, made.name); return { text: `Downloaded ${made.name}.` }; });
  },
  async download_post_calendar(w) {
    if (!w.GLStudio.subjects().length) return fail('Make a page first: posts use its details and photos.');
    w.GLPost.calendar();
    return { text: 'Downloaded genielist-posts.ics. Open it to add the reminders.' };
  },
  async set_post_networks(w, a) {
    const ids = a.networks.toLowerCase().split(/[\s,]+/).filter((n) => NETWORKS.includes(n));
    if (!ids.length) return fail(`Choose from: ${NETWORKS.join(', ')}.`);
    w.GLPost.setNetworks(ids);
    return { text: `Posts are now planned for ${ids.join(', ')}.` };
  },
  async mark_posted(w, a) {
    const p = post(w, a.postKey);
    if (!p) return fail('That post is no longer in the plan.');
    w.GLPost.posted(p, a.posted);
    return { text: a.posted ? 'Marked as posted. Tell me later how it did.' : 'Marked as not posted.' };
  },
  async rate_post(w, a) {
    const score = { quiet: -1, okay: 0, great: 1, 'not posted': null }[a.result];
    if (!w.GLPost.rate(a.postKey, a.network, score)) return fail('Mark that post as posted on that network first.');
    return { text: 'Thanks. Your posting times are updated.' };
  },

  async open_mail(w, a) {
    w.GLApp.open('Mail');
    if (a.place) w.document.querySelector('#mailSearch [name=q]').value = a.place;
    return { text: a.place ? 'Press Go to find it on the map, tap to move the circle, then “Find homes”.' : 'Pick the neighbourhood on the map, or upload your list.' };
  },
  async set_postcard(w, a) {
    if (!w.GLStudio.subjects().length) return fail('Make a page first: postcards use its details and photos.');
    w.GLApp.open('Mail');
    if (!w.GLMail.set(a)) return fail('The postcard cannot use that design or home.');
    return { text: 'The postcard is updated.' };
  },
  download_postcards: (w) => mailOut(w, 'pdf'),
  download_address_list: (w) => mailOut(w, 'csv'),

  async show_plan(w) {
    const [mine, sale] = await Promise.all([w.GL.rpc('entitlement_status'), w.fetch('/api/plans').then((r) => r.json())]);
    const rows = [`Your plan: ${mine.subscription?.plan ?? 'free (each feature once a month)'}.`];
    if (mine.credits) rows.push(`Tour credits: ${mine.credits}.`);
    for (const p of sale) rows.push(`${p.id}: $${p.cents / 100} a month, ${p.includes}.`);
    if (!sale.length) rows.push('Paid plans are not on sale yet.');
    return { text: rows.join('\n') };
  },
  buy_plan: (w, a) => checkout(w, a.plan),
  manage_subscription: async (w) => {
    const mine = await w.GL.rpc('entitlement_status');
    return mine.subscription ? checkout(w, undefined) : fail('You have no paid subscription to manage.');
  },
  async set_theme(w, a) { w.GLTheme.set(a.theme); return { text: `Theme: ${a.theme}.` }; },
  async set_pro_mode(w, a) {
    const box = w.document.getElementById('pro');
    box.checked = a.on; box.onchange();
    return { text: `Pro mode is ${a.on ? 'on' : 'off'}.` };
  },
  async open_page(w, a) {
    if (a.page === 'walkthrough') return { text: 'Opening the walkthrough.', leave: '/walkthrough.html' };
    if (a.page === 'settings') w.GLApp.view('vSettings');
    else if (a.page === 'home') w.GLApp.home();
    else w.GLApp.open(OPEN[a.page]);
    return { text: `Opened ${a.page}.` };
  },
  async save_look(w, a, api) { await api('look', 'POST', a); return { text: 'Your look is saved.' }; },
  async show_look(w, a, api) {
    const { look } = await api('look');
    const rows = Object.entries(look || {}).map(([k, v]) => `${k}: ${v}`);
    return { text: listed(rows, 'No saved look yet.') };
  },
  async sign_out(w) {
    w.GL.signOut();
    return { text: 'Signed out.', leave: '/' };
  },
};

function performance(data) {
  const rows = data.rows.map((r) => (r.error ? `${r.address}: ${r.error}` : `${r.mine ? 'You' : r.host}: ${Object.values(r.pass).filter(Boolean).length} of ${Object.keys(r.pass).length} checks`));
  return { text: rows.join('\n'), failed: data.rows.every((r) => r.error) || undefined };
}

async function mailOut(w, kind) {
  w.GLApp.open('Mail');
  if (!w.GLMail.count()) return fail('There are no addresses yet. On the Mail screen, find homes or upload a list, then ask again.');
  const no = await w.GLMail.download(kind);
  return no ? fail(no) : { text: `Downloaded ${kind === 'pdf' ? 'your postcards' : 'your address list'}.` };
}

// the server answers with Stripe's page; the person pays or cancels there
async function checkout(w, plan) {
  const token = await w.GL.token();
  const d = await w.fetch('/api/billing', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ plan }) }).then((r) => r.json());
  if (!d.url || !/^https:\/\//.test(d.url)) return fail(d.error || 'Checkout is not available right now.');
  return { text: 'Opening Stripe. Finish there.', href: d.url, hrefLabel: 'Open Stripe', leave: d.url };
}

export async function execute(name, args, w, api, files, say) {
  if (!ACTIONS.some((x) => x.name === name) || !Object.hasOwn(RUN, name)) throw new Error(`Unknown action: ${name}`);
  return RUN[name](w, args, api, files, say);
}

/** The person's records, for the model to pick ids from and for cards to name them. No contacts or messages. */
export async function records(w) {
  const get = async (f) => { try { return (await f()) || []; } catch { return []; } };
  const [tours, sites, leads, posts, subjects] = await Promise.all([
    get(async () => (await w.GLApp.tours()).items.map((t) => ({ id: t.id, name: t.title || 'Untitled', note: [t.note, t.at && when(t.at)].filter(Boolean).join(', ') }))),
    get(() => w.GLSite.all().map((s) => ({ id: s.id, name: s.title, note: s.look }))),
    get(async () => (await w.GL.refresh?.(), w.GL.leads()).slice(0, 20).map((l) => ({ id: l.id, name: l.name, note: [l.from, l.at && when(l.at)].filter(Boolean).join(', ') }))),
    get(() => w.GLPost.plan().map((p) => ({ id: p.key, name: `${when(p.when)}, ${p.subject.label}` }))),
    get(() => w.GLStudio.subjects().map((s) => ({ id: s.id, name: s.label, note: s.looks.join('/') }))),
  ]);
  // what a description may be written from: the facts saved on the tour
  await get(async () => {
    for (const r of await w.GLLocal.all(w.GL.user().id)) {
      const p = r.draft?.listing?.property;
      const row = p && tours.find((t) => t.id === r.id || t.id === r.remoteId);
      if (!row) continue;
      row.facts = [p.address, p.city, p.beds && `${p.beds} bed`, p.baths && `${p.baths} bath`, p.sqft && `${p.sqft} sq ft`, p.price && `$${p.price}`, p.built && `built ${p.built}`, ...(p.features || [])].filter(Boolean).join(', ').slice(0, 300);
    }
  });
  return { tours: tours.slice(0, 20), sites: sites.slice(0, 20), leads, posts, subjects: subjects.slice(0, 20) };
}
