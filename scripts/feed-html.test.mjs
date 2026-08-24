import assert from 'node:assert/strict';
import test from 'node:test';
import { absolutizeFeedHtml } from '../src/utils/feed-html.mjs';

test('feed HTML absolutizes links and strips executable protocols', () => {
  const post = new URL('https://example.com/posts/demo/');
  const html = [
    '<a href="../other/?a=1&amp;b=2">relative</a>',
    '<img src=/images/photo.webp>',
    '<a href="javascript:alert(1)">unsafe</a>',
    '<img src="data:text/html;base64,PHNjcmlwdD4=">',
    '<a href="mailto:hello@example.com">mail</a>',
  ].join('');
  const result = absolutizeFeedHtml(html, post);

  assert.match(result, /href="https:\/\/example\.com\/posts\/other\/\?a=1&amp;b=2"/);
  assert.match(result, /src="https:\/\/example\.com\/images\/photo\.webp"/);
  assert.match(result, /href="mailto:hello@example\.com"/);
  assert.doesNotMatch(result, /javascript:|data:text\/html/);
});
