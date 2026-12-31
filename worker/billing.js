// Paid plans through Stripe: checkout, the customer portal and the webhook. Plain fetch, no SDK.
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY.
// What each plan includes is enforced in the database: db/migrations/0006_limits.sql. Keep the text here in step.
const PLANS = { // US cents per month
  pro: { cents: 1000, includes: 'each feature once a week' },
  premium: { cents: 2000, includes: 'each feature 3 times a week' },
  platinum: { cents: 10000, includes: 'each feature once a day' },
};
// The offer on the press page: 30 free days with no card, then half price for 3 months. New subscribers only.
// The coupon is attached as the trial ends, not at checkout, where the free month would use up one of the three.
const PROMO = { code: 'GENIE50', days: 30, coupon: 'genielist-genie50', percent: 50, months: 3 };
const STATUS = { active: 'active', trialing: 'active', past_due: 'past_due', unpaid: 'past_due', canceled: 'canceled', incomplete_expired: 'canceled' };

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

function forSale(env) {
  if (!(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET && env.SUPABASE_SERVICE_ROLE_KEY)) return [];
  return Object.entries(PLANS).map(([id, p]) => ({ id, ...p }));
}

async function stripe(env, method, path, params) {
  const res = await fetch('https://api.stripe.com/v1/' + path, {
    method,
    headers: { authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'content-type': 'application/x-www-form-urlencoded' },
    body: params && new URLSearchParams(params).toString(),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Stripe ${res.status}: ${data.error?.message}`);
  return data;
}

// The subscriptions table is written with the service role only.
async function db(env, path, init = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const res = await fetch(env.SUPABASE_URL + '/rest/v1/' + path, {
    ...init,
    headers: { apikey: key, authorization: 'Bearer ' + key, 'content-type': 'application/json', ...init.headers },
  });
  if (!res.ok) throw new Error(`Database ${res.status}: ${await res.text()}`);
  return init.method ? null : res.json();
}

const liveSubs = (env, userId) =>
  db(env, `subscriptions?select=provider_id&provider=eq.stripe&status=in.(active,past_due)&user_id=eq.${encodeURIComponent(userId)}`);

// A subscriber goes to the portal to change or cancel; anyone else goes to checkout.
async function start(request, env, origin) {
  const auth = request.headers.get('authorization') || '';
  const who = await fetch(env.SUPABASE_URL + '/auth/v1/user', { headers: { apikey: env.SUPABASE_ANON_KEY, authorization: auth } });
  if (!who.ok) return json({ error: 'Please sign in.' }, 401);
  const user = await who.json();

  const [existing] = await liveSubs(env, user.id);
  if (existing) {
    const sub = await stripe(env, 'GET', 'subscriptions/' + existing.provider_id);
    const own = env.STRIPE_PORTAL_CONFIG && env.STRIPE_SECRET_KEY.includes('_live_'); // ours exists in live mode only
    const portal = await stripe(env, 'POST', 'billing_portal/sessions', {
      customer: sub.customer, return_url: origin + '/', ...(own && { configuration: env.STRIPE_PORTAL_CONFIG }),
    });
    return json({ url: portal.url });
  }

  const { plan, promo } = await request.json().catch(() => ({}));
  const chosen = forSale(env).find((p) => p.id === plan);
  if (!chosen) return json({ error: 'That plan is not open yet.' }, 400);
  const offer = String(promo ?? '').trim().toUpperCase() === PROMO.code
    && !(await db(env, `subscriptions?select=provider_id&provider=eq.stripe&user_id=eq.${encodeURIComponent(user.id)}&limit=1`)).length;
  // Not "user_id": other products share this Stripe account and act on that name.
  const session = await stripe(env, 'POST', 'checkout/sessions', {
    mode: 'subscription',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'usd',
    'line_items[0][price_data][unit_amount]': String(chosen.cents),
    'line_items[0][price_data][recurring][interval]': 'month',
    'line_items[0][price_data][product_data][name]': 'GenieList ' + plan[0].toUpperCase() + plan.slice(1),
    customer_email: user.email,
    'metadata[genielist_user]': user.id,
    'subscription_data[metadata][genielist_user]': user.id,
    'subscription_data[metadata][genielist_plan]': plan,
    ...(offer && {
      payment_method_collection: 'if_required',
      'subscription_data[trial_period_days]': String(PROMO.days),
      'subscription_data[trial_settings][end_behavior][missing_payment_method]': 'cancel',
      'subscription_data[metadata][genielist_promo]': PROMO.code,
      'custom_text[submit][message]': `${PROMO.code}: ${PROMO.days} days free, then ${PROMO.percent}% off for ${PROMO.months} months, then the price shown.`,
    }),
    success_url: origin + '/?billing=success',
    cancel_url: origin + '/',
  });
  return json({ url: session.url });
}

async function halfPrice(env, sub) {
  try {
    await stripe(env, 'POST', 'coupons', {
      id: PROMO.coupon, name: PROMO.code, percent_off: String(PROMO.percent), duration: 'repeating', duration_in_months: String(PROMO.months),
    });
  } catch (e) {
    if (!/already exists/i.test(e.message)) throw e;
  }
  await stripe(env, 'POST', 'subscriptions/' + sub.id, { 'discounts[0][coupon]': PROMO.coupon });
}

// True only if Stripe signed this exact body in the last five minutes.
export async function signed(secret, header, body) {
  const parts = String(header ?? '').split(',').map((p) => p.split('='));
  const t = parts.find(([k]) => k === 't')?.[1];
  if (!t || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const utf8 = (s) => new TextEncoder().encode(s);
  const key = await crypto.subtle.importKey('raw', utf8(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  for (const [k, v] of parts) {
    if (k !== 'v1' || !/^[0-9a-f]{64}$/.test(v)) continue;
    const bytes = Uint8Array.from(v.match(/../g), (h) => parseInt(h, 16));
    if (await crypto.subtle.verify('HMAC', key, bytes, utf8(`${t}.${body}`))) return true;
  }
  return false;
}

async function record(env, event) {
  const object = event.data?.object ?? {};
  const bought = event.type === 'checkout.session.completed';
  const id = bought ? object.subscription : event.type?.startsWith('customer.subscription.') ? object.id : null;
  if (!id) return;
  // Re-read the subscription so a late or repeated event cannot put back an old state.
  const sub = await stripe(env, 'GET', 'subscriptions/' + encodeURIComponent(id));
  const { genielist_user: user, genielist_plan: plan } = sub.metadata || {};
  const status = STATUS[sub.status];
  if (!user || !plan || !status) return; // another product's subscription, or not paid yet

  // Sent 3 days before the trial ends. A repeat finds the discount already there.
  if (event.type === 'customer.subscription.trial_will_end' && sub.metadata.genielist_promo === PROMO.code && !sub.discounts?.length) await halfPrice(env, sub);

  const older = bought ? (await liveSubs(env, user)).filter((s) => s.provider_id !== sub.id) : [];

  const item = sub.items?.data?.[0] || {};
  const iso = (s) => (s ? new Date(s * 1000).toISOString() : null);
  await db(env, 'subscriptions?on_conflict=provider_id', {
    method: 'POST',
    headers: { prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({
      user_id: user, plan, status, provider: 'stripe', provider_id: sub.id,
      current_period_start: iso(item.current_period_start ?? sub.current_period_start),
      current_period_end: iso(item.current_period_end ?? sub.current_period_end),
    }),
  });
  for (const s of older) await stripe(env, 'DELETE', 'subscriptions/' + s.provider_id); // never bill twice
}

/** Returns a response for a billing address, or null for anything else. */
export async function billing(request, env) {
  const url = new URL(request.url);
  const post = request.method === 'POST';
  if (url.pathname === '/api/plans') return json(forSale(env));
  if (post && url.pathname === '/api/billing') {
    return start(request, env, url.origin).catch((e) => {
      console.error(e);
      return json({ error: 'That did not open. Please try again in a minute.' }, 502);
    });
  }
  if (post && url.pathname === '/api/stripe') {
    const body = await request.text();
    if (!env.STRIPE_WEBHOOK_SECRET || !env.STRIPE_SECRET_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'not configured' }, 503);
    if (body.length > 100_000 || !await signed(env.STRIPE_WEBHOOK_SECRET, request.headers.get('stripe-signature'), body)) return json({ error: 'bad signature' }, 400);
    await record(env, JSON.parse(body)); // a failure answers 500, and Stripe tries again
    return json({ received: true });
  }
  return null;
}
