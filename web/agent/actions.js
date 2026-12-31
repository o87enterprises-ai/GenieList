// Everything the chat agent may propose, for the Worker and the browser. The Worker only checks the inputs; the
// browser runs an approved action through the same code the buttons use (execute.js), so limits apply the same way.
// approval: read = runs at once; change = one Approve; final = a card naming exactly what and where;
// handoff = opens the screen for the person to finish.
// `covers` names what the action changes. tests/agent/coverage.test.mjs fails when a change has neither an action
// nor a line in EXCLUDED.

export const AREAS = {
  tours: '3D tours: list, new, edit, write the listing description, publish, take down, delete a draft, backups',
  sites: 'websites and pages: list, make, change, delete, colours, search optimization (SEO)',
  leads: 'buyers who got in touch (CRM): list, status, notes, follow-up dates, draft a reply, delete',
  insights: 'visit charts, and checking a website against competitors',
  ads: 'ad pictures and flyers: list, download',
  posts: 'social media posts: schedule, words, pictures, reminders, ratings',
  mail: 'printed postcards and address lists',
  account: 'plan and billing, settings, theme, saved style, opening a screen, signing out',
};

export const LOOKS = ['director', 'editorial', 'showcase'];
export const PALETTES = { director: ['ember', 'violet', 'emerald'], editorial: ['mono', 'navy', 'oxblood'], showcase: ['pearl', 'sand', 'sage'] };
export const FORMATS = ['square', 'tall', 'story', 'flyer'];
export const NETWORKS = ['facebook', 'instagram', 'linkedin', 'tiktok', 'x'];
export const RESULTS = ['quiet', 'okay', 'great', 'not posted'];
export const PAGES = ['home', 'tours', 'sites', 'leads', 'clients', 'charts', 'performance', 'ads', 'posts', 'mail', 'settings', 'walkthrough'];
export const LEAD_STATUS = ['new', 'contacted', 'touring', 'offer', 'closed', 'lost'];
export const SITE_FIELDS = ['name', 'brokerage', 'phone', 'line', 'towns', 'about', 'address', 'city', 'state', 'zip', 'price', 'beds', 'baths', 'sqft', 'blurb'];

const str = (about, max = 200) => ({ type: 'string', about, max, required: true });
const opt = (about, max = 200) => ({ type: 'string', about, max });
const one = (about, oneOf, required = true) => ({ type: 'string', about, oneOf, required });
const bool = (about) => ({ type: 'boolean', about, required: true });
const siteFields = () => Object.fromEntries(SITE_FIELDS.map((f) => [f, opt(f === 'towns' ? 'Towns served, with commas' : f === 'line' ? 'Their one-line slogan' : `The ${f}`, f === 'line' ? 48 : 300)]));

/** Which list of the person's records an id input names. */
export const ID_KINDS = { tourId: 'tours', siteId: 'sites', leadId: 'leads', postKey: 'posts', subject: 'subjects' };
const tourId = str('The id of the tour, from the records', 64);
const siteId = str('The id of the page, from the records', 64);
const postKey = str('The id of the post, from the records', 64);

// label(kind, id) turns an id into what the person knows it by; label(kind, id, 'note') gives what is noted beside it
const q = (label, field, a) => `“${label?.(ID_KINDS[field], a[field]) ?? a[field]}”`;
const beside = (label, field, a) => { const note = label?.(ID_KINDS[field], a[field], 'note'); return note ? ` (${note})` : ''; };
// details a page edit writes to the one record the person's pages, ads and posts all read
const sharedBy = (label, a) => (label?.('sites', a.siteId, 'note') === 'showcase' ? ['name', 'brokerage', 'phone'] : ['name', 'brokerage', 'phone', 'line', 'towns', 'about']).some((k) => a[k]);
// lowest, highest, step
const NUMBERS = { price: [1, 1e9, 1], beds: [0, 50, 1], baths: [0, 50, 0.5], sqft: [1, 100_000, 1], built: [1600, 2100, 1], hoa: [0, 100_000, 1] };
const fields = (a, names) => names.filter((k) => a[k]).map((k) => `${k} ${a[k]}`).join('; ');

const HOME_FACTS = ['city', 'state', 'zip', 'price', 'beds', 'baths', 'sqft', 'type', 'built', 'hoa', 'mls', 'status', 'features', 'name', 'brokerage', 'phone'];

const A = (name, area, approval, about, inputs, card, covers = []) => ({ name, area, approval, about, fields: inputs, card, covers });

export const ACTIONS = [
  A('list_tours', 'tours', 'read', 'Show their tours, with links to the live ones', {}, () => 'Show your tours'),
  A('make_tour', 'tours', 'change', 'Build a draft 3D tour from the floor plan and photos they attached. Use this whenever files are attached and they want a tour. It is saved as a draft, not published. Pass on every fact they gave. If they gave none of address, price, beds, baths and square feet, ask for those once in one short question; if they would rather skip it, build the tour anyway.',
    { plan: opt('File name of the floor plan, if it is not obvious', 100), address: opt('Street address', 80), city: opt('City', 60), state: opt('State, 2 letters', 2), zip: opt('ZIP', 10),
      price: opt('Price in dollars', 20), beds: opt('Bedrooms', 20), baths: opt('Bathrooms', 20), sqft: opt('Square feet', 20),
      type: opt('Kind of home, like Condo or House', 30), built: opt('Year built', 4), hoa: opt('HOA dollars a month', 20), mls: opt('MLS number', 20), status: opt('Active, Coming soon, Pending or Sold, only if they said', 20),
      blurb: opt('A 1 or 2 sentence description you write from stated facts only: never claim a condition, upgrade, view or urgency that nobody stated', 400), features: opt('Up to 6 highlights they stated, separated by ;', 400),
      name: opt('The agent’s name, if they said it', 60), brokerage: opt('Their brokerage, if they said it', 80), phone: opt('Their phone, if they said it', 30) },
    (a) => `Build a draft tour${a.address ? ` of ${a.address}` : ''} from your attached floor plan and photos. Nothing is published.${fields(a, HOME_FACTS) ? ` Facts: ${fields(a, HOME_FACTS)}.` : ''}${a.blurb ? ` Description: ${a.blurb}` : ''}`, ['idb:put', 'idb:putPhoto']),
  A('create_tour', 'tours', 'handoff', 'Open the New tour screen, only when they have attached no files.', {},
    () => 'Open “New tour” so you can add the floor plan and photos', ['idb:put', 'idb:putPhoto']),
  A('edit_tour', 'tours', 'handoff', 'Open the tour editor: rooms, photos, floor plan, details, preview', { tourId },
    (a, l) => `Open the editor for tour ${q(l, 'tourId', a)}`, ['rest:POST tours', 'rest:PATCH tours']),
  A('write_listing', 'tours', 'change', 'Write the listing description for one tour yourself and save it to that tour. Use only the facts given for the tour and in this chat: never claim a condition, upgrade, view, rarity or urgency that nobody stated. Put the whole finished description in words.',
    { tourId, words: str('The finished description, 2 to 5 sentences', 900) },
    (a, l) => `Set the description of tour ${q(l, 'tourId', a)} to: ${a.words}`, ['idb:put']),
  A('publish_tour', 'tours', 'final', 'Publish a tour. Opens the editor, where they press Publish.', { tourId },
    (a, l) => `Open the editor to publish tour ${q(l, 'tourId', a)} at a public link anyone can open. You press Publish there.`, ['rpc:consume_publish', 'storage:upload']),
  A('unpublish_tour', 'tours', 'final', 'Take a live tour down, so its public link stops working', { tourId },
    (a, l) => `Take down tour ${q(l, 'tourId', a)}. Its public link stops working for everyone.`, ['rpc:unpublish_tour']),
  A('delete_draft_tour', 'tours', 'final', 'Delete a draft tour and its photos. Published tours cannot be deleted.', { tourId },
    (a, l) => `Delete the draft tour ${q(l, 'tourId', a)}${beside(l, 'tourId', a)} and its photos, from your account and this device. This cannot be undone.`, ['rest:DELETE tours', 'idb:remove']),
  A('download_tour_backup', 'tours', 'final', 'Download a backup file of a tour saved on this device', { tourId },
    (a, l) => `Download a backup of tour ${q(l, 'tourId', a)}, with its photos, to this device's downloads`),
  A('restore_tour_backup', 'tours', 'handoff', 'Restore a tour from a backup file they choose', {},
    () => 'Open “My tours” so you can press “Restore a backup” and pick the file', ['idb:restore']),

  A('list_sites', 'sites', 'read', 'Show their pages and links', {}, () => 'Show your pages'),
  A('create_site', 'sites', 'handoff', 'Start a new page in a look, with details filled in. They add the photo and publish. showcase is a page for one home.',
    { look: one('The design', LOOKS), ...siteFields() },
    (a) => `Open a new ${a.look} page form${fields(a, SITE_FIELDS) ? ` filled with: ${fields(a, SITE_FIELDS)}` : ''}. You add the photo and publish.`, ['use:site']),
  A('make_site', 'sites', 'final', 'Build a web page from the photo they attached and put it online. Use this when they ask for a website or page and attached a photo. director and editorial are about the agent and need their own photo, name, brokerage, phone and towns. showcase is one home and needs a published tour, the address, price and size facts, and a photo of the home. Ask for a missing fact; write the one-line slogan (line) and the home description (blurb) yourself from stated facts only. about is optional: never ask for it.',
    { look: one('The design', LOOKS), name: str('The agent name from their message', 60), brokerage: str('Brokerage from their message', 60), phone: str('Phone from their message', 30),
      line: str('One-line slogan: theirs, or write one from stated facts', 48), ...Object.fromEntries(Object.entries(siteFields()).filter(([k]) => !['name', 'brokerage', 'phone', 'line'].includes(k))), photo: opt('File name of the attached photo', 100) },
    (a) => `Publish a public ${a.look} page${a.address ? ` for ${a.address}` : a.name ? ` for ${a.name}` : ''}, using your attached photo${fields(a, SITE_FIELDS) ? ` and: ${fields(a, SITE_FIELDS)}` : ''}. Anyone with the link can see it.`, ['use:site']),
  A('connect_cloudflare', 'sites', 'handoff', 'Open the Site screen, where they can host their pages free on their own Cloudflare account. They press Connect themselves.', {},
    () => 'Open the Site screen to connect Cloudflare'),
  A('update_site', 'sites', 'change', 'Change words or details on a page they already made', { siteId, ...siteFields() },
    (a, l) => `On page ${q(l, 'siteId', a)}, set: ${fields(a, SITE_FIELDS)}${sharedBy(l, a) ? '. This also changes your details on your other pages, ads and posts.' : ''}`, ['ls:gl_demo_sites', 'ls:gl_demo_agent']),
  A('delete_site', 'sites', 'final', 'Delete a page', { siteId },
    (a, l) => `Delete the page ${q(l, 'siteId', a)} and take it off the web. This cannot be undone.`, ['ls:gl_demo_sites']),
  A('check_page_search', 'sites', 'read', 'Check their pages for search engines (SEO) and say what to add or improve', {}, () => 'Check your pages for search'),
  A('set_look_colours', 'sites', 'change', 'Choose the colours of a design, for new pages and ads. director: ember, violet, emerald. editorial: mono, navy, oxblood. showcase: pearl, sand, sage.',
    { look: one('The design', LOOKS), palette: one('The colours', Object.values(PALETTES).flat()) },
    (a) => `Use the ${a.palette} colours for the ${a.look} design`, ['ls:gl_demo_palette']),

  A('list_leads', 'leads', 'read', 'Show the messages people left, with how to reply', {}, () => 'Show your leads'),
  A('update_lead', 'leads', 'change', 'Record where a lead stands: status, a note, or the date to follow up', { leadId: str('The id of the message, from the records', 64), status: one('Where they stand', LEAD_STATUS, false), note: opt('Private note to keep on this lead', 500), followUp: opt('Date to get back to them, as YYYY-MM-DD', 10) },
    (a, l) => `Update the lead ${q(l, 'leadId', a)}: ${[a.status && `status ${a.status}`, a.note && `note “${a.note}”`, a.followUp && `follow up on ${a.followUp}`].filter(Boolean).join(', ')}`, ['rest:PATCH tour_leads']),
  A('draft_reply', 'leads', 'change', 'Write a reply to a lead yourself. Nothing is sent: they get a button that opens their own email or text app with it filled in.', { leadId: str('The id of the message, from the records', 64), words: str('The finished reply, short and friendly, only true facts', 800) },
    (a, l) => `Prepare this reply to ${q(l, 'leadId', a)} (you send it yourself): ${a.words}`),
  A('delete_lead', 'leads', 'final', 'Delete one message', { leadId: str('The id of the message, from the records', 64) },
    (a, l) => `Delete the message from ${q(l, 'leadId', a)}${beside(l, 'leadId', a)} on this device. This cannot be undone.`, ['ls:gl_demo_leads']),

  A('show_charts', 'insights', 'read', 'Show visits and leads for the last 14 days', {}, () => 'Show your visit numbers'),
  A('check_websites', 'insights', 'change', 'Check their website beside competitors', { mine: str('Their own website address'), c1: opt('A competitor address'), c2: opt('Another'), c3: opt('Another') },
    (a) => `Fetch and check these sites: ${[a.mine, a.c1, a.c2, a.c3].filter(Boolean).join(', ')}`, ['ls:gl_demo_perf']),
  A('show_last_check', 'insights', 'read', 'Show the result of the last website check', {}, () => 'Show your last website check'),

  A('list_ad_subjects', 'ads', 'read', 'Show what ads can be made about', {}, () => 'Show what your ads can be about'),
  A('open_ads', 'ads', 'handoff', 'Open the Ads screen to see the ads and agree colours', {}, () => 'Open the Ads screen', ['ls:gl_demo_adlooks']),
  A('make_ad', 'ads', 'change', 'Make a new ad picture from the photo of a home they attached, and show it. Use this when they ask for an ad. Needs the price and size facts: ask if one is missing.',
    { address: str('Street address', 80), city: str('City', 60), state: str('State, 2 letters', 2), zip: opt('ZIP', 10), price: str('Price in dollars', 20), beds: str('Bedrooms', 20), baths: str('Bathrooms', 20), sqft: str('Square feet', 20),
      brokerage: opt('Their brokerage', 60), name: opt('Their own name, if they gave it', 60), phone: opt('Their phone, if they gave it', 30), photo: opt('File name of the attached photo of the home, not the floor plan', 100), format: one('square unless they say otherwise', FORMATS, false),
      palette: one('Colours, if they ask for some', PALETTES.showcase, false) },
    (a) => `Make a ${a.format || 'square'} ad for ${a.address}, $${Number(a.price).toLocaleString('en-US')}. It counts against your ad allowance.`, ['use:ads']),
  A('download_ad', 'ads', 'final', 'Download one finished ad picture or flyer. It counts against the plan.',
    { subject: str('The id of what the ad is about, from the records', 64), look: one('The design', LOOKS), format: one('square and tall are posts, story is full screen, flyer is a PDF', FORMATS) },
    (a, l) => `Download the ${a.look} ${a.format} ad about ${q(l, 'subject', a)} to this device's downloads. It counts against your ad allowance.`, ['use:ads']),

  A('write_post', 'posts', 'change', 'Write a new social post yourself about their home or business, using only facts from this chat and their records: never claim a condition, upgrade, view, rarity or urgency that nobody stated. Put the whole finished post in words.',
    { words: str('The finished post: an opening line that earns attention, the facts, what to do next, a few hashtags', 1500), network: one('Where it is for', NETWORKS, false) },
    (a) => `Show the ${a.network ? a.network + ' ' : ''}post I wrote. It counts against your post allowance.`, ['use:post']),
  A('show_post_plan', 'posts', 'read', 'Show when to post next and the coming posts', {}, () => 'Show your posting plan'),
  A('get_post_words', 'posts', 'change', 'Give the words of one planned post, ready to copy. It counts against the plan.', { postKey },
    (a, l) => `Get the words for the post of ${q(l, 'postKey', a)}. It counts against your post allowance.`, ['use:post']),
  A('download_post_picture', 'posts', 'final', 'Download the picture of one planned post. It counts against the plan.', { postKey },
    (a, l) => `Download the picture for the post of ${q(l, 'postKey', a)} to this device's downloads. It counts against your post allowance.`, ['use:post']),
  A('download_post_calendar', 'posts', 'final', 'Download calendar reminders for the posting times', {},
    () => "Download genielist-posts.ics (your posting reminders) to this device's downloads"),
  A('set_post_networks', 'posts', 'change', 'Choose which networks they post on', { networks: str('Comma list of: facebook, instagram, linkedin, tiktok, x') },
    (a) => `Plan posts for: ${a.networks}`, ['ls:gl_demo_networks']),
  A('mark_posted', 'posts', 'change', 'Mark a planned post as posted, or not', { postKey, posted: bool('true if it was posted') },
    (a, l) => `Mark the post of ${q(l, 'postKey', a)} as ${a.posted ? 'posted' : 'not posted'}`, ['ls:gl_demo_posted', 'ls:gl_demo_results']),
  A('rate_post', 'posts', 'change', 'Record how a posted post did, which moves the best posting times', { postKey, network: one('Where it was posted', NETWORKS), result: one('How it did', RESULTS) },
    (a, l) => `Record “${a.result}” for the ${a.network} post of ${q(l, 'postKey', a)}`, ['ls:gl_demo_results']),

  A('open_mail', 'mail', 'handoff', 'Open Mail to pick the neighbourhood on the map or upload a list', { place: opt('Street and town to look for') },
    (a) => `Open the Mail screen${a.place ? ` and look for “${a.place}”` : ''}`),
  A('set_postcard', 'mail', 'change', 'Set what the postcard is about, its design and the note on the back',
    { subject: opt('The id of what it is about, from the records', 64), look: one('The design', LOOKS, false), note: opt('Note on the back', 160) },
    (a, l) => `Set the postcard: ${[a.subject && `about ${q(l, 'subject', a)}`, a.look && `design ${a.look}`, a.note && `note “${a.note}”`].filter(Boolean).join(', ')}`),
  A('download_postcards', 'mail', 'final', 'Download the print-ready postcards for the address list on the Mail screen. It counts against the plan.', {},
    () => "Download genielist-postcards.pdf (a card for each address on your Mail screen) to this device's downloads. It counts against your mail allowance.", ['use:mail']),
  A('download_address_list', 'mail', 'final', 'Download the address list on the Mail screen as a spreadsheet. It counts against the plan.', {},
    () => "Download genielist-addresses.csv (the addresses on your Mail screen) to this device's downloads. It counts against your mail allowance.", ['use:mail']),

  A('show_plan', 'account', 'read', 'Show their plan and what is for sale', {}, () => 'Show your plan', ['rpc:entitlement_status']),
  A('buy_plan', 'account', 'final', 'Start buying a plan. Opens checkout; they pay there themselves.', { plan: one('The plan', ['pro', 'premium', 'platinum']) },
    (a) => `Open Stripe checkout for the ${a.plan} plan. You enter your card and finish there. If you already subscribe, this opens your billing page.`, ['post:/api/billing']),
  A('manage_subscription', 'account', 'handoff', 'Open the billing page to change or cancel a subscription', {},
    () => 'Open your Stripe billing page to change or cancel your subscription'),
  A('set_theme', 'account', 'change', 'Set the colour theme', { theme: one('The theme', ['dark', 'light', 'system']) },
    (a) => `Use the ${a.theme} theme`, ['ls:genielist.theme']),
  A('set_pro_mode', 'account', 'change', 'Turn the side menu (Pro mode) on or off', { on: bool('true to show it') },
    (a) => `Turn Pro mode ${a.on ? 'on' : 'off'}`, ['ls:genielist.pro']),
  A('open_page', 'account', 'handoff', 'Open a screen of the app', { page: one('The screen', PAGES) }, (a) => `Open the ${a.page} screen`),
  A('save_look', 'account', 'change', 'Remember their style (colours, fonts, mood), from their words or a picture they attached',
    { colors: opt('Colours'), fonts: opt('Fonts'), mood: opt('Mood or feel') },
    (a) => `Save your look: ${fields(a, ['colors', 'fonts', 'mood'])}`, ['post:/api/agent/look']),
  A('show_look', 'account', 'read', 'Show the saved style', {}, () => 'Show your saved look'),
  A('sign_out', 'account', 'change', 'Sign out of GenieList on this device', {}, () => 'Sign out on this device', ['auth:signOut']),
];

/** Changes the agent does not make, and why. */
export const EXCLUDED = {
  "unknown:GL.rest('clients?id=eq.' + encodeURIComponent(c.id), { method: 'DELETE' }).then(open, fail);": 'ends a client\'s private link; the person presses Delete and confirms',
  "unknown:return fetch(c.url + '/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(Object.assign({ p_token: token }, args)),": 'portal.js: the client\'s own page, not the account holder',
  'rpc:public_portal': 'the client opening their own page',
  'rpc:public_portal_tick': 'the client ticking their own checklist',
  'rpc:public_portal_answer': 'the client answering a showing time',
  'rpc:public_portal_ask': 'the client writing to the agent',
  "unknown:GL.rest('rpc/portal_reply', { method: 'POST', body: { p_id: c.id, p_text: text } }).then(function (ok) {": 'a message to a client; the person writes and sends it',
  'rpc:portal_reply': 'a message to a client; the person writes and sends it',
  'ls:genielist.agentcard': 'remembers the agent name and phone for the next client form',
  'ls:gl_promo': 'keeps the promo code from the sign-up link until checkout; paying is the person\'s own step',
  'auth:signIn': 'passwords: the person signs in themselves',
  'auth:signUp': 'passwords: the person creates the account themselves',
  'rpc:is_lead_admin': 'only asks who the lead admin is, on admin.html',
  'post:overpass': 'only looks up addresses inside the circle on the map; the person presses Find homes',
  'ls:tour-editor:': 'the editor saving the sample tour it opens without an account',
  'rpc:use_feature': 'the plan limit check; every metered action calls it through GLUse',
  'rpc:request_admin': 'grants admin power; the lead admin does it on admin.html',
  'rpc:approve_admin': 'grants admin power; the lead admin does it on admin.html',
  'rpc:reject_admin': 'admin power; the lead admin does it on admin.html',
  'post:/api/agent/key': 'credentials: only the key box sends the Groq key',
  'delete:/api/agent/key': 'credentials: only the chat settings remove the key',
  'post:/api/agent/chat': 'the agent itself',
  'post:/api/agent/tour': 'the agent reading the floor plan and photos it was given',
  'post:/api/agent/log': 'the record of approved actions',
  'ls:gl_session': 'the sign-in session',
  'ls:gl_known': 'remembers that someone has signed in on this device, so the first screen says Sign in',
  'ls:genielist.agent': "the chat's own history",
  'ls:genielist.agent.open': 'whether the chat is open',
};

// words from two areas mean we cannot tell, so the model is asked instead
const WORDS = [
  ['ads', /\b(ads?|advert\w*|flyers?)\b/i],
  ['posts', /\b(posts?|caption|instagram|tiktok|linkedin)\b/i],
  ['mail', /\b(mail\w*|postcards?)\b/i],
  ['leads', /\b(leads?|buyers?|messages?|follow[- ]?ups?|crm)\b/i],
  ['insights', /\b(charts?|visits?|traffic|competitors?|performance)\b/i],
  ['tours', /\b(tours?|listing descriptions?)\b/i],
  ['sites', /\b(web ?sites?|sites?|web ?page|home ?page|seo|search engines?)\b/i],
  ['account', /\b(plans?|billing|subscri\w+|theme|settings|dark mode|light mode|sign ?out|log ?out|walkthrough|my (look|style))\b/i],
];
export const areaOf = (text) => {
  const hits = WORDS.filter(([, re]) => re.test(text));
  return hits.length === 1 ? hits[0][0] : null;
};

/** The checked inputs, or a sentence saying what is wrong. */
export const checkArgs = (a, raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return 'The inputs were not readable.';
  const extra = Object.keys(raw).find((k) => !Object.hasOwn(a.fields, k));
  if (extra !== undefined) return `${a.name} does not take "${extra}".`;
  const out = {};
  for (const [name, f] of Object.entries(a.fields)) {
    let v = Object.hasOwn(raw, name) ? raw[name] : undefined;
    if (typeof v === 'string') v = v.trim();
    if (v === undefined || v === null || v === '') {
      if (f.required) return `${name} is missing.`;
      continue;
    }
    if (typeof v !== f.type) return `${name} should be a ${f.type}.`;
    // "Square" is square
    if (f.oneOf && typeof v === 'string') v = f.oneOf.find((o) => o === v.toLowerCase()) ?? v;
    if (typeof v === 'string') {
      if (f.max && v.length > f.max) return `${name} is longer than ${f.max} characters.`;
      if (f.oneOf && !f.oneOf.includes(v)) return `${name} should be one of: ${f.oneOf.join(', ')}.`;
      // ids go into addresses, so nothing that could point them elsewhere
      if (Object.hasOwn(ID_KINDS, name) && !/^[\w-]+$/.test(v)) return `${name} is not a valid id.`;
    }
    if (Object.hasOwn(NUMBERS, name)) {
      const [low, high, step] = NUMBERS[name];
      // "771 sq ft" and "1 bed" are the numbers in them
      const digits = v.replace(/\s*(sq\.? ?f(ee)?t|square feet|bed(room)?s?|bath(room)?s?|dollars)\.?\s*$/i, '').replace(/[$,\s]/g, '');
      const n = Number(digits);
      if (!/^\d+(\.\d+)?$/.test(digits) || n < low || n > high || n % step) return `${name} should be a number from ${low} to ${high}.`;
      v = String(n);
    }
    if (name === 'state') {
      if (!/^[a-z]{2}$/i.test(v)) return 'state should be 2 letters, like OR.';
      v = v.toUpperCase();
    }
    out[name] = v;
  }
  // a change that changes nothing is not offered
  if (a.name === 'update_site' && !SITE_FIELDS.some((k) => out[k])) return 'Nothing to change.';
  if (a.name === 'save_look' && !Object.keys(out).length) return 'Nothing to save.';
  if (a.name === 'set_postcard' && !Object.keys(out).length) return 'Nothing to set.';
  if (a.name === 'update_lead' && !(out.status || out.note || out.followUp)) return 'Nothing to change.';
  if (out.followUp && !(/^\d{4}-\d{2}-\d{2}$/.test(out.followUp) && !Number.isNaN(Date.parse(out.followUp)))) return 'followUp should be a date like 2026-05-30.';
  if (a.name === 'set_look_colours' && !PALETTES[out.look].includes(out.palette)) return `${out.look} has no ${out.palette} colours.`;
  return out;
};

export const toolsFor = (area) =>
  ACTIONS.filter((a) => a.area === area).map((a) => ({
    type: 'function',
    function: {
      name: a.name,
      description: a.about,
      parameters: {
        type: 'object',
        properties: Object.fromEntries(Object.entries(a.fields).map(([k, f]) => [k, { type: f.type, description: f.about, ...(f.max && { maxLength: f.max }), ...(f.oneOf && { enum: f.oneOf }) }])),
        required: Object.keys(a.fields).filter((k) => a.fields[k].required),
        additionalProperties: false,
      },
    },
  }));
