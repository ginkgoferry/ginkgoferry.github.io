import assert from 'node:assert/strict';
import test from 'node:test';
import { markdownToPlainText } from '../src/utils/text.mjs';

const markdown = [
  '# A **useful** title',
  '',
  '![Architecture diagram](screen (1).png)',
  '[Visible label](https://example.com/path?q=ignored) &amp; `inline()`.',
  '',
  '```js',
  'const answer = 42;',
  '```',
  '',
  '<kbd>Enter</kbd>',
].join('\n');

test('plain-text conversion keeps visible labels but drops Markdown destinations', () => {
  const text = markdownToPlainText(markdown);
  assert.equal(text, 'A useful title Architecture diagram Visible label & inline(). Enter');
  assert.doesNotMatch(text, /example\.com|screen \(1\)\.png|answer/);
});

test('plain-text conversion can include fenced code for full-text search', () => {
  const text = markdownToPlainText(markdown, { includeCode: true });
  assert.match(text, /const answer = 42;/);
  assert.doesNotMatch(text, /example\.com|screen \(1\)\.png/);
});

test('unclosed and longer-closing fences follow Markdown fence semantics', () => {
  assert.equal(markdownToPlainText('before\n```js\nhidden'), 'before');
  assert.equal(
    markdownToPlainText('before\n```js\nshown\n````\nafter', { includeCode: true }),
    'before shown after',
  );
});
