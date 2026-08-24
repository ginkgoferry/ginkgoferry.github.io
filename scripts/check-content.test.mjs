import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { checkContent } from './check-content.mjs';

test('content check reports source-content integrity issues', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-content-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const posts = path.join(root, 'src/content/posts');
  fs.mkdirSync(posts, { recursive: true });
  fs.writeFileSync(path.join(posts, 'Post.md'), [
    '---',
    "title: 'Duplicate'",
    'pubDate: 2026-08-12',
    'updatedDate: 2026-08-11',
    '---',
    '![Screenshot 2026-01-01](/images/missing.png)',
  ].join('\n'));
  fs.writeFileSync(path.join(posts, 'post.mdx'), [
    '---',
    "title: 'duplicate'",
    'pubDate: 2026-08-12',
    '---',
    '![ok](/images/also-missing.png)',
  ].join('\n'));

  const result = checkContent(root);
  assert.equal(result.posts, 2);
  assert.equal(result.errors.length, 6);
  assert.ok(result.errors.some((error) => error.includes('slug 冲突')));
  assert.ok(result.errors.some((error) => error.includes('不存在的图片')));
  assert.ok(result.errors.some((error) => error.includes('标题重复')));
  assert.ok(result.errors.some((error) => error.includes('早于 pubDate')));
  assert.ok(result.errors.some((error) => error.includes('替代文本缺少描述')));
});

test('content check rejects invalid dates, empty alt text and escaped paths', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-content-safe-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const posts = path.join(root, 'src/content/posts');
  fs.mkdirSync(posts, { recursive: true });
  fs.writeFileSync(path.join(posts, 'unsafe.md'), [
    '---',
    "title: 'Unsafe'",
    'pubDate: 2026-02-30',
    'updatedDate: tomorrow',
    '---',
    '![](../../../../etc/passwd)',
  ].join('\n'));
  fs.writeFileSync(path.join(posts, 'empty.md'), [
    '---',
    "title: 'Empty'",
    'pubDate: 2026-08-12',
    '---',
    '',
  ].join('\n'));

  const result = checkContent(root);
  assert.ok(result.errors.some((error) => error.includes('pubDate 无效')));
  assert.ok(result.errors.some((error) => error.includes('updatedDate 无效')));
  assert.ok(result.errors.some((error) => error.includes('替代文本为空')));
  assert.ok(result.errors.some((error) => error.includes('超出站点目录')));
  assert.ok(result.errors.some((error) => error.includes('正文为空')));
});

test('content check rejects disguised unsafe protocols but ignores code examples', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-content-links-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const posts = path.join(root, 'src/content/posts');
  fs.mkdirSync(posts, { recursive: true });
  fs.writeFileSync(path.join(posts, 'links.md'), [
    '---',
    "title: 'Link safety'",
    'pubDate: 2026-08-12',
    "category: '..'",
    'tags:',
    "  - 'safe'",
    "  - '.'",
    '---',
    '[unsafe](javascript&#58;alert(1))',
    '<a href=vbscript:alert(2)>unsafe HTML</a>',
    '<img src="data:text/html;base64,PHNjcmlwdD4=" alt="payload">',
    '`[code](javascript:alert(3))`',
    '```html',
    '<a href="javascript:alert(4)">example</a>',
    '```',
  ].join('\n'));

  const result = checkContent(root);
  assert.ok(result.errors.some((error) => error.includes('category 无效')));
  assert.ok(result.errors.some((error) => error.includes('无效标签')));
  assert.equal(result.errors.filter((error) => error.includes('不安全的链接协议')).length, 2);
  assert.equal(result.errors.filter((error) => error.includes('不安全的图片协议')).length, 1);
  assert.ok(result.errors.some((error) => error.includes('javascript')));
  assert.ok(result.errors.some((error) => error.includes('vbscript')));
});
