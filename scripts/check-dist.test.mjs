import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkDist, xmlError } from './check-dist.mjs';

test('xmlError accepts balanced XML and rejects mismatched tags', () => {
  assert.equal(xmlError('<?xml version="1.0"?><feed><entry /></feed>'), null);
  assert.match(xmlError('<feed><entry></feed>'), /不匹配/);
});

test('dist check reports broken internal links and malformed feeds', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-dist-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dist = path.join(root, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(
    path.join(dist, 'index.html'),
    '<html lang="EN-us"><body><h1 id="same">Home</h1><div id="same"></div><a href="/missing/">broken</a><a href="javascript:alert(1)">unsafe</a><img srcset="/missing.webp 750w"></body></html>',
  );
  fs.writeFileSync(path.join(dist, 'rss.xml'), '<rss><channel></rss>');
  fs.writeFileSync(path.join(dist, 'feed.json'), JSON.stringify({
    version: 'https://jsonfeed.org/version/1',
    feed_url: 'https://wrong.invalid/feed.json',
    home_page_url: 'https://wrong.invalid/',
    items: [{ id: 'one', url: 'two', content_html: '<a href="/relative/">x</a>' }],
  }));

  const result = checkDist(root);
  assert.ok(result.errors.some((error) => error.includes('站内资源')));
  assert.ok(result.errors.some((error) => error.includes('XML 无效')));
  assert.ok(result.errors.some((error) => error.includes('JSON Feed 1.1')));
  assert.ok(result.errors.some((error) => error.includes('id/url')));
  assert.ok(result.errors.some((error) => error.includes('content_html 含相对 href')));
  assert.ok(result.errors.some((error) => error.includes('页面语言不是规范形式')));
  assert.ok(result.errors.some((error) => error.includes('重复 id')));
  assert.ok(result.errors.some((error) => error.includes('不安全 URL')));
  assert.ok(result.errors.some((error) => error.includes('缺少搜索索引')));
  assert.ok(result.errors.some((error) => error.includes('缺少站点地图')));
});
