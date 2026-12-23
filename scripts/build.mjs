// Assemble what the Worker serves. An explicit copy, so sample photos, tests and SQL are never published.
// `node scripts/build.mjs demo` builds the no-sign-in demo into dist-demo/ instead.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const demo = process.argv[2] === 'demo';
const out = demo ? 'dist-demo' : 'dist';

rmSync(out, { recursive: true, force: true });
mkdirSync(`${out}/template`, { recursive: true });
cpSync('web', out, { recursive: true });
cpSync('editor', `${out}/editor`, { recursive: true, filter: (s) => !s.endsWith('.md') });
for (const f of ['index.html', 'template.js', 'template.css', 'unit3d.js', 'furnish.js', 'vendor']) {
  cpSync(`template/${f}`, `${out}/template/${f}`, { recursive: true });
}

// the page designs (also used to cut people out of photos); profile.json is a real person's sample and is never published
cpSync('sites', `${out}/sites`, { recursive: true, filter: (s) => !s.endsWith('profile.json') });

if (demo) {
  mkdirSync(`${out}/demo/site`, { recursive: true });
  cpSync('demo/looks', `${out}/demo/looks`, { recursive: true });   // pictures on "Pick a look"
  cpSync('demo/site.html', `${out}/demo/site/index.html`);
  cpSync('demo/api.js', `${out}/lib/api.js`);          // no sign-in, no database
  cpSync('demo/demo.js', `${out}/demo/demo.js`);
  cpSync('demo/guide.js', `${out}/demo/guide.js`);    // the walkthrough
  cpSync('demo/view.html', `${out}/demo/index.html`);
  // the assistant needs an account, so the no-sign-in demo does not have it
  rmSync(`${out}/agent`, { recursive: true });
  for (const f of ['index.html', 'editor/index.html', 'walkthrough.html', 'admin.html']) {
    writeFileSync(`${out}/${f}`, readFileSync(`${out}/${f}`, 'utf8').replace(/\s*<script type="module" src="\/agent\/widget\.js"><\/script>/, ''));
  }
  for (const f of ['index.html', 'editor/index.html', 'demo/index.html', 'demo/site/index.html']) {
    // the walkthrough runs in the app and carries on into the tour editor
    const guide = f === 'index.html' || f === 'editor/index.html' ? '<script src="/demo/guide.js"></script>\n' : '';
    const html = readFileSync(`${out}/${f}`, 'utf8').replace('</body>', `<script src="/demo/demo.js"></script>\n${guide}<script>window.O87_TOUR={steps:[{wait:2500},{wait:6000}]}</script>\n<script src="https://o87-portfolio.pages.dev/o87-tour-agent.js" defer></script>\n</body>`);
    writeFileSync(`${out}/${f}`, html);
  }
}
