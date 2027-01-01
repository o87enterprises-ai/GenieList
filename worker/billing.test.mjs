import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { billing } from './billing.js';

const env = {
  STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', SUPABASE_SERVICE_ROLE_KEY: 'svc',
  SUPABASE_URL: 'https://db.test', SUPABASE_ANON_KEY: 'anon',
};
const calls = [];
let replies = {};
globalThis.fetch = async (url, init = {}) => {
  calls.push({ url: String(url), method: init.method || 'GET', body: init.body });
  const hit = Object.keys(replies).find((k) => String(url).includes(k));
  return Response.json(hit ? replies[hit] : []);
};
const req = (path, init) => billing(new Request('https://app.test' + path, init), env);
const hook = (event, secret = env.STRIPE_WEBHOOK_SECRET) => {
  const body = JSON.stringify(event), t = Math.floor(Date.now() / 1000);
  const v1 = createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  return req('/api/stripe', { method: 'POST', body, headers: { 'stripe-signature': `t=${t},v1=${v1}` } });
};

test('plans are for sale only once all three secrets are set', async () => {
  assert.deepEqual((await (await req('/api/plans')).json()).map((p) => p.id), ['pro', 'premium', 'platinum']);
  assert.deepEqual(await (await billing(new Request('https://app.test/api/plans'), { ...env, STRIPE_SECRET_KEY: undefined })).json(), []);
});

test('checkout refuses a plan that is not for sale and prices one that is', async () => {
  replies = { '/auth/v1/user': { id: 'u1', email: 'a@b.test' }, 'checkout/sessions': { url: 'https://pay.test' } };
  const post = (plan) => req('/api/billing', { method: 'POST', body: JSON.stringify({ plan }) });
  assert.equal((await post('gold')).status, 400);
  calls.length = 0;
  assert.equal((await (await post('pro')).json()).url, 'https://pay.test');
  const sent = new URLSearchParams(calls.at(-1).body);
  assert.equal(sent.get('line_items[0][price_data][unit_amount]'), '1000');
  assert.equal(sent.get('subscription_data[metadata][genielist_user]'), 'u1');
});

test('webhook saves a signed subscription and ignores forged or foreign ones', async () => {
  const sub = { id: 'sub_1', status: 'active', metadata: { genielist_user: 'u1', genielist_plan: 'pro' }, items: { data: [{ current_period_end: 2000000000 }] } };
  const event = { type: 'customer.subscription.updated', data: { object: { id: 'sub_1' } } };
  replies = { 'subscriptions/sub_1': sub };
  assert.equal((await hook(event, 'wrong')).status, 400);
  calls.length = 0;
  assert.equal((await hook(event)).status, 200);
  const saved = JSON.parse(calls.at(-1).body);
  assert.equal(saved.plan, 'pro');
  assert.equal(saved.status, 'active');
  replies = { 'subscriptions/sub_1': { ...sub, metadata: { user_id: 'someone-else' } } };
  calls.length = 0;
  await hook(event);
  assert.equal(calls.length, 1);
});

const checkout = async (body, earlier = []) => {
  replies = { '/auth/v1/user': { id: 'u1', email: 'a@b.test' }, 'checkout/sessions': { url: 'https://pay.test' }, 'status=in.': [], 'subscriptions?select': earlier };
  calls.length = 0;
  await req('/api/billing', { method: 'POST', body: JSON.stringify(body) });
  return new URLSearchParams(calls.at(-1).body);
};

test('GENIE50 gives a new subscriber 30 free days with no card', async () => {
  const sent = await checkout({ plan: 'pro', promo: 'genie50 ' });
  assert.equal(sent.get('subscription_data[trial_period_days]'), '30');
  assert.equal(sent.get('payment_method_collection'), 'if_required');
  assert.equal(sent.get('subscription_data[trial_settings][end_behavior][missing_payment_method]'), 'cancel');
  assert.equal(sent.get('subscription_data[metadata][genielist_promo]'), 'GENIE50');
  assert.match(sent.get('custom_text[submit][message]'), /50% off/);
});

test('no offer without the code, or for someone who subscribed before', async () => {
  assert.equal((await checkout({ plan: 'pro' })).get('subscription_data[trial_period_days]'), null);
  assert.equal((await checkout({ plan: 'pro', promo: 'WRONG' })).get('subscription_data[trial_period_days]'), null);
  assert.equal((await checkout({ plan: 'pro', promo: 'GENIE50' }, [{ provider_id: 'sub_old' }])).get('subscription_data[trial_period_days]'), null);
});

test('the half-price months are attached once, as the trial ends', async () => {
  const sub = { id: 'sub_1', status: 'trialing', discounts: [], metadata: { genielist_user: 'u1', genielist_plan: 'pro', genielist_promo: 'GENIE50' }, items: { data: [{}] } };
  const event = { type: 'customer.subscription.trial_will_end', data: { object: { id: 'sub_1' } } };
  replies = { 'subscriptions/sub_1': sub };
  calls.length = 0;
  assert.equal((await hook(event)).status, 200);
  const made = new URLSearchParams(calls.find((c) => c.method === 'POST' && c.url.endsWith('/v1/coupons')).body);
  assert.equal(made.get('percent_off'), '50');
  assert.equal(made.get('duration_in_months'), '3');
  const applied = calls.find((c) => c.method === 'POST' && c.url.endsWith('/v1/subscriptions/sub_1'));
  assert.equal(new URLSearchParams(applied.body).get('discounts[0][coupon]'), made.get('id'));
  replies = { 'subscriptions/sub_1': { ...sub, discounts: ['di_1'] } };
  calls.length = 0;
  await hook(event);
  assert.equal(calls.some((c) => c.method === 'POST' && c.url.includes('api.stripe.com')), false);
});

test('a subscriber gets GenieList\'s own billing portal, not the account default', async () => {
  replies = { '/auth/v1/user': { id: 'u1' }, 'status=in.': [{ provider_id: 'sub_1' }], 'subscriptions/sub_1': { customer: 'cus_1' }, 'billing_portal/sessions': { url: 'https://portal.test' } };
  calls.length = 0;
  await billing(new Request('https://app.test/api/billing', { method: 'POST' }), { ...env, STRIPE_SECRET_KEY: 'rk_live_x', STRIPE_PORTAL_CONFIG: 'bpc_gl' });
  assert.equal(new URLSearchParams(calls.at(-1).body).get('configuration'), 'bpc_gl');
  // it does not exist in test mode, where asking for it fails
  await billing(new Request('https://app.test/api/billing', { method: 'POST' }), { ...env, STRIPE_SECRET_KEY: 'rk_test_x', STRIPE_PORTAL_CONFIG: 'bpc_gl' });
  assert.equal(new URLSearchParams(calls.at(-1).body).get('configuration'), null);
});
