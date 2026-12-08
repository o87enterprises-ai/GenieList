// Assemble what the Worker serves. An explicit copy, so sample photos, tests and SQL are never published.
// `node scripts/build.mjs demo` builds the no-sign-in demo into dist-demo/ instead.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const demo = process.argv[2] === 'demo';
const out = demo ? 'dist-demo' : 'dist';

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/template`, { recursive: true });
cpSync('web', out, { recursive: true });
cpSync('editor', `${out}/editor`, { recursive: true, filter: (s) => !s.endsWith('.md') });
for (const f of ['index.html', 'template.js', 'template.css', 'unit3d.js', 'vendor']) {
  cpSync(`template/${f}`, `${out}/template/${f}`, { recursive: true });
}

if (demo) {
  mkdirSync(`${out}/demo`, { recursive: true });
  cpSync('demo/api.js', `${out}/lib/api.js`);          // no sign-in, no database
  cpSync('demo/demo.js', `${out}/demo/demo.js`);
  cpSync('demo/view.html', `${out}/demo/index.html`);
  for (const f of ['index.html', 'editor/index.html', 'demo/index.html']) {
    const html = readFileSync(`${out}/${f}`, 'utf8').replace('</body>', '<script src="/demo/demo.js"></script>\n</body>');
    writeFileSync(`${out}/${f}`, html);
  }
}
