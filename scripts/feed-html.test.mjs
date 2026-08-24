import assert from 'node:assert/strict';
import test from 'node:test';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import {
  absolutizeFeedHtml,
  feedRehypePlugins,
} from '../src/utils/feed-html.mjs';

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

test('feed Markdown removes active HTML but keeps ordinary article markup', async () => {
  const processor = await createMarkdownProcessor({
    syntaxHighlight: false,
    rehypePlugins: feedRehypePlugins,
  });
  const { code } = await processor.render([
    '# Safe heading',
    '',
    '<script>alert(1)</script>',
    '<iframe src="https://example.com/embed"></iframe>',
    '<img src="/safe.png" alt="safe" onerror="alert(1)">',
    '<a href="/notes/" onclick="alert(1)">safe link</a>',
    '',
    '| A | B |',
    '| - | - |',
    '| 1 | 2 |',
  ].join('\n'));
  const html = absolutizeFeedHtml(code, new URL('https://example.com/posts/demo/'));

  assert.doesNotMatch(html, /<script|<iframe|onerror|onclick|alert\(1\)/i);
  assert.match(html, /<h1 id="safe-heading">Safe heading<\/h1>/);
  assert.match(html, /<img src="https:\/\/example\.com\/safe\.png" alt="safe">/);
  assert.match(html, /<a href="https:\/\/example\.com\/notes\/">safe link<\/a>/);
  assert.match(html, /<table>/);
});
