// What may not be typed into the chat. Used by the browser (before sending or storing) and by the Worker.
export const SECRET_REPLY = "Don't paste keys or card numbers here. Keys go in the key box.";

const KEYS = /(?<![A-Za-z0-9_-])(?:(?:gsk_|csk-|xai-|hf_|sk_|sk-|rk_|whsec_|ghp_|gho_|ghu_|ghs_|ghr_|github_pat_|nvapi-|sbp_|sb_secret_)[A-Za-z0-9_-]{16,}|AIza[A-Za-z0-9_-]{20,}|AQ\.[A-Za-z0-9_-]{30,}|[0-9a-f]{32}\.[A-Za-z0-9_-]{20,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/;

// 13 to 19 digits, unbroken or grouped the way cards are printed, so two phone numbers side by side are not one
const CARDS = [
  /(?<!\d)\d{13,19}(?!\d)/g,
  /(?<!\d)\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}(?!\d)/g,
  /(?<!\d)\d{4}(?:[ -]\d{4}){3}(?!\d)/g,
  /(?<!\d)\d{4}[ -]\d{6}[ -]\d{4,5}(?!\d)/g,
];

const luhn = (digits) =>
  [...digits].reverse().reduce((sum, c, i) => sum + (i % 2 ? (Number(c) * 2) % 9 || (c === '9' ? 9 : 0) : Number(c)), 0) % 10 === 0;

export const looksSecret = (text) =>
  KEYS.test(String(text)) ||
  CARDS.some((re) => [...String(text).matchAll(re)].some((m) => {
    const digits = m[0].replace(/\D/g, '');
    return digits.length >= 13 && digits.length <= 19 && luhn(digits);
  }));

/** In the message, a file's name or a text file. Pictures are not read. */
export const secretIn = (message, files) => looksSecret(message) || files.some((f) => looksSecret(f.name) || (f.kind === 'text' && looksSecret(f.data)));
