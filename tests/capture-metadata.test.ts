import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCaptureMetadata } from '../src/lib/server/capture-metadata';

test('metadata is extracted as plain text and private image addresses are ignored', () => {
  const item = parseCaptureMetadata(
    '<title>Fallback</title><meta property="og:title" content="A &amp; B"><meta name="author" content="Author"><meta property="og:image" content="http://127.0.0.1/secret">',
    'https://example.com/a',
  );
  assert.deepEqual(item, { title: 'A & B', author: 'Author', coverUrl: null });
});
test('relative public cover URLs resolve against the source', () => {
  const item = parseCaptureMetadata(
    '<title>Example</title><meta property="og:image" content="/cover.jpg">',
    'https://example.com/a',
  );
  assert.equal(item.coverUrl, 'https://example.com/cover.jpg');
  assert.equal(item.title, 'Example');
});
