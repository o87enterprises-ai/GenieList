// Assemble what the Worker serves. An explicit copy, so sample photos, tests and SQL are never published.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/template', { recursive: true });
cpSync('web', 'dist', { recursive: true });
cpSync('editor', 'dist/editor', { recursive: true, filter: (s) => !s.endsWith('.md') });
for (const f of ['index.html', 'template.js', 'template.css', 'unit3d.js', 'vendor']) {
  cpSync(`template/${f}`, `dist/template/${f}`, { recursive: true });
}
