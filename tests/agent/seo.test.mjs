import test from 'node:test';
import assert from 'node:assert/strict';
import { withMeta } from '../../worker/index.js';

test('a public page gets its own title and description, safely escaped', () => {
  const html = withMeta('<head><title>Listing Tour</title></head>', { title: '12 "Oak" <St>', description: 'Only $1,000\n to see it', data: { p: 'https://x.test/a.jpg' } });
  assert.ok(html.includes('<title>12 &quot;Oak&quot; &lt;St&gt;</title>'));
  assert.ok(html.includes('content="Only $1,000 to see it"'));
  assert.ok(html.includes('<meta property="og:image" content="https://x.test/a.jpg">'));
});