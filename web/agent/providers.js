// Every AI service a person can bring a key for. All of them speak the OpenAI chat format, so one request shape
// serves them all. Shared by the Worker (which calls them) and the key box (which links to their sign-up pages).
// `pick`: models to look for in the provider's own list, best first, so a retired name does not break anything.
// `open`: the model list answers without a key, so a key is checked with a one-word chat instead.
const P = (name, base, keys, free, pick, extra = {}) => ({ name, base, keys, free, pick, ...extra });

export const PROVIDERS = {
  groq: P('Groq', 'https://api.groq.com/openai/v1', 'https://console.groq.com/keys', true, ['qwen/qwen3.8-27b', /qwen/i, /llama-4/i, /gpt-oss/i], { fallback: 'qwen/qwen3.8-27b', prefix: /^gsk_/ }),
  gemini: P('Google Gemini', 'https://generativelanguage.googleapis.com/v1beta/openai', 'https://aistudio.google.com/apikey', true, [/^gemini-[\d.]+-flash$/, /^gemini-.*flash/], { prefix: /^(AIza|AQ\.)/ }),
  // only ":free" names are picked here, so a free account is never billed
  openrouter: P('OpenRouter', 'https://openrouter.ai/api/v1', 'https://openrouter.ai/settings/keys', true, ['google/gemma-4-31b-it:free', /gemma.*:free$/i, /vl.*:free$/i, /:free$/], { open: true, prefix: /^sk-or-/ }),
  nvidia: P('NVIDIA', 'https://integrate.api.nvidia.com/v1', 'https://build.nvidia.com/settings/api-keys', true, [/^qwen\//, /nemotron.*super-vl/, /nemotron-3-ultra/], { open: true, prefix: /^nvapi-/ }),
  cerebras: P('Cerebras', 'https://api.cerebras.ai/v1', 'https://cloud.cerebras.ai/', true, [/qwen/i, /gpt-oss/i, /llama/i], { prefix: /^csk-/ }),
  mistral: P('Mistral', 'https://api.mistral.ai/v1', 'https://console.mistral.ai/api-keys', true, ['mistral-small-latest', 'mistral-medium-latest']),
  sambanova: P('SambaNova', 'https://api.sambanova.ai/v1', 'https://cloud.sambanova.ai/apis', true, [/llama-4/i, /qwen/i, /gpt-oss/i], { open: true }),
  huggingface: P('Hugging Face', 'https://router.huggingface.co/v1', 'https://huggingface.co/settings/tokens', true, [/qwen.*vl/i, /qwen/i, /llama/i], { open: true, prefix: /^hf_/ }),
  ollama: P('Ollama Cloud', 'https://ollama.com/v1', 'https://ollama.com/settings/keys', true, [/qwen.*vl/i, /qwen/i, /gemma/i, /gpt-oss/i], { open: true }),
  openai: P('OpenAI (ChatGPT)', 'https://api.openai.com/v1', 'https://platform.openai.com/api-keys', false, [/^gpt-[\d.]+-mini$/, /^gpt-[\d.]+-(nano|luna)$/, /^gpt-\d/], { prefix: /^sk-(proj|svcacct)-/ }),
  anthropic: P('Anthropic (Claude)', 'https://api.anthropic.com/v1', 'https://console.anthropic.com/settings/keys', false, [/haiku/, /sonnet/], { prefix: /^sk-ant-/ }),
  xai: P('xAI (Grok)', 'https://api.x.ai/v1', 'https://console.x.ai/', false, [/^grok-[\d.]+-fast/, /^grok-\d/], { prefix: /^xai-/ }),
  deepseek: P('DeepSeek', 'https://api.deepseek.com/v1', 'https://platform.deepseek.com/api_keys', false, ['deepseek-chat', /deepseek/]),
  together: P('Together', 'https://api.together.xyz/v1', 'https://api.together.ai/settings/api-keys', false, [/qwen.*vl/i, /qwen/i, /llama/i]),
  fireworks: P('Fireworks', 'https://api.fireworks.ai/inference/v1', 'https://app.fireworks.ai/settings/users/api-keys', false, [/qwen/i, /llama/i]),
  cohere: P('Cohere', 'https://api.cohere.ai/compatibility/v1', 'https://dashboard.cohere.com/api-keys', false, [/^command-a/, /^command/]),
};

export const detect = (key) => Object.keys(PROVIDERS).find((id) => PROVIDERS[id].prefix?.test(key)) ?? null;

export const MODEL_SHAPE = /^[\w.:/~@-]{1,120}$/;

/** A person's own OpenAI-compatible address: public https only. Returns it tidied, or null. */
export const customBase = (raw) => {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return null; }
  const host = u.hostname;
  // no addresses by number, and nothing that names a machine on a private network
  if (u.protocol !== 'https:' || u.username || u.password || u.search || !host.includes('.') || /^[\d.]+$|^\[|\.(local|internal|localhost|lan|home)$/i.test(host)) return null;
  return u.origin + u.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
};

/** The best of the listed models for a provider, or null. Newest first among equals. */
export const pickModel = (id, listed) => {
  const names = listed.map((n) => String(n).replace(/^models\//, '')).filter((n) => MODEL_SHAPE.test(n) && !/embed|guard|whisper|tts|audio|image|rerank|moderation/i.test(n))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  for (const want of PROVIDERS[id]?.pick ?? []) {
    const hit = names.find((n) => (typeof want === 'string' ? n === want : want.test(n)));
    if (hit) return hit;
  }
  return PROVIDERS[id]?.fallback ?? null;
};
