// A tour states facts about a real home, so one the person never gave is dropped, whatever the model says.
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const TIMES = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 };
const num = (s) => Number(s.replace(/,/g, ''));
const numbersIn = (text) => [
  ...[...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|m|thousand|million)?(?![a-z])/gi)].map((m) => Math.round(num(m[1]) * (TIMES[m[2]?.toLowerCase()] ?? 1) * 100) / 100),
  ...[...text.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => num(m[0])),
  ...WORDS.flatMap((w, i) => (new RegExp(`\\b${w}\\b`, 'i').test(text) ? [i] : [])),
];
const COUNTS = {
  beds: /(\d+)[\s-]*(?:bd|br|beds?|bedrooms?)\b/i,
  baths: /(\d+(?:\.5)?)[\s-]*(?:ba|baths?|bathrooms?)\b/i,
  sqft: /(\d[\d,]*)[\s-]*(?:sq\.?\s*f(?:ee)?t|square[\s-]f(?:ee|oo)t|sf)\b/i,
};

/** args for make_tour, kept to what `message` and the person's `earlier` messages say. */
export function statedFacts(args, message, earlier = []) {
  const out = { ...args };
  const text = [message, ...earlier].join('\n');
  const low = text.toLowerCase();
  const digits = text.replace(/\D/g, '');
  const numbers = numbersIn(text);
  const drop = (keys, ok) => { for (const k of keys) if (out[k] && !ok(String(out[k]))) delete out[k]; };
  drop(['price', 'beds', 'baths', 'sqft', 'built', 'hoa'], (v) => numbers.includes(num(v)));
  drop(['zip', 'phone'], (v) => v.replace(/\D/g, '') !== '' && digits.includes(v.replace(/\D/g, '')));
  drop(['city', 'type', 'status', 'mls', 'name', 'brokerage'], (v) => low.includes(v.toLowerCase()));
  drop(['address'], (v) => low.includes(v.split(/\s/)[0].toLowerCase()));
  // left out though it was said: taken from this message, or from the earlier one about the same address
  const same = out.address && earlier.filter((t) => t.toLowerCase().includes(out.address.toLowerCase())).pop();
  for (const [k, shape] of Object.entries(COUNTS)) {
    const said = shape.exec(message) ?? (same && shape.exec(same));
    if (!out[k] && said) out[k] = said[1].replace(/,/g, '');
  }
  return out;
}
