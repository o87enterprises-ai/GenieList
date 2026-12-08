// Prints the demo's feedback, oldest first: `npm run feedback` (add --local for a local test run).
import { execSync } from 'node:child_process';

const where = process.argv.includes('--local') ? '--local' : '--remote';
const wrangler = (args) => execSync(`wrangler kv key ${args} --binding FEEDBACK -c wrangler.demo.jsonc ${where}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

const list = wrangler('list');
const keys = JSON.parse(list.slice(list.indexOf('['))).map((k) => k.name).sort();
if (!keys.length) console.log('No feedback yet.');
for (const key of keys) {
  if (!/^[\w.:-]+$/.test(key)) continue;   // only names this app writes go on a command line
  const f = JSON.parse(wrangler(`get "${key}" --text`));
  // typed by a stranger: strip control characters before it reaches a terminal
  const clean = (s) => String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '');
  console.log(`\n--- ${clean(f.at)}  ${clean(f.page)}\n${clean(f.device)}\n\n${clean(f.text)}`);
}
