import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

test('the app never calls an agent a REALTOR, which only association members may use', () => {
  for (const f of ['web/art.js', 'web/post.js', 'web/lib/pages.js', 'template/listing.json', 'template/multiunit.json']) {
    assert.doesNotMatch(read(f), /realtor/i, f);
  }
});

test('outside the demo, Pick a look shows no blank pictures', () => {
  assert.match(read('web/sites.js'), /if \(GL\.demo\) \{[^}]*b\.appendChild\(art\)/);
  assert.match(read('web/sites.js'), /return GL\.demo \? '\/demo\/looks\//);
  assert.match(read('web/styles.js'), /if \(!src\)/);
});
