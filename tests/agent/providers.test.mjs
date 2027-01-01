import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, customBase, detect, pickModel } from '../../web/agent/providers.js';
import { propose } from '../../worker/agent.js';
import { looksSecret } from '../../web/agent/safety.js';

test('every provider has a secure address, a sign-up link and a way to pick a model', () => {
  for (const [id, p] of Object.entries(PROVIDERS)) assert.ok(p.base.startsWith('https://') && p.keys.startsWith('https://') && p.pick.length, id);
});

test('keys are recognised by their start, and are never allowed into the chat', () => {
  const made = { groq: 'gsk_', openrouter: 'sk-or-', anthropic: 'sk-ant-', xai: 'xai-', nvidia: 'nvapi-', cerebras: 'csk-', huggingface: 'hf_' };
  for (const [id, start] of Object.entries(made)) {
    const key = start + 'a'.repeat(30);
    assert.equal(detect(key), id);
    assert.ok(looksSecret(key), id);
  }
});

test('a model is picked from the list, and only a free one on OpenRouter', () => {
  assert.equal(pickModel('gemini', ['models/gemini-2.5-flash', 'models/gemini-3.5-flash', 'models/gemini-3.5-flash-image']), 'gemini-3.5-flash');
  assert.equal(pickModel('openrouter', ['google/gemma-4-31b-it', 'other/model:free']), 'other/model:free');
  assert.equal(pickModel('openrouter', ['google/gemma-4-31b-it']), null);
});

test('a custom address must be public https', () => {
  assert.equal(customBase('https://llm.example.com/v1/chat/completions'), 'https://llm.example.com/v1');
  for (const bad of ['http://llm.example.com', 'https://localhost/v1', 'https://10.0.0.1/v1', 'https://[::1]/v1', 'https://box.local/v1', 'https://u:p@llm.example.com']) assert.equal(customBase(bad), null, bad);
});

test('when one provider fails the next is asked, each at its own address', async () => {
  const asked = [];
  const f = async (url) => {
    asked.push(url);
    if (url.startsWith(PROVIDERS.gemini.base)) return new Response('{}', { status: 500 });
    return Response.json({ choices: [{ message: { content: 'Hello' } }] });
  };
  const keys = [{ p: 'gemini', k: 'a', m: 'gemini-3.5-flash' }, { p: 'openrouter', k: 'b', m: 'x:free' }];
  const got = await propose({ keys, message: 'sign out of my plan', files: [], history: [], records: {}, look: '' }, f);
  assert.deepEqual(got, { kind: 'say', text: 'Hello' });
  assert.deepEqual(asked, [`${PROVIDERS.gemini.base}/chat/completions`, `${PROVIDERS.openrouter.base}/chat/completions`]);
});

// Told only the names, a real model answered that the photos never came through.
test('the model is told that attached files have arrived', async () => {
  let sent;
  const f = async (url, init) => {
    sent = JSON.parse(init.body).messages;
    return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  await propose({ keys: ['gsk_aaaaaaaaaaaaaaaaaaaa'], message: 'make a tour', files: [{ name: 'plan.jpg', kind: 'name', data: '' }], history: [], records: { tours: [] }, look: '' }, f);
  assert.match(sent[0].content, /have arrived/);
  assert.match(sent.at(-1).content, /Attached: plan\.jpg/);
});
