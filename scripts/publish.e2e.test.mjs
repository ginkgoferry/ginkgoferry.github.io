import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./publish.mjs', import.meta.url));

test('publish --no-draft turns an existing draft into a published post', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-publish-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const postsDir = path.join(root, 'src/content/posts');
  const source = path.join(root, 'draft.md');
  fs.mkdirSync(postsDir, { recursive: true });
  fs.writeFileSync(source, [
    '---',
    "title: 'Draft post'",
    'pubDate: 2026-08-11',
    'tags: []',
    'draft: true',
    '---',
    '',
    'Draft body.',
  ].join('\n'));
  fs.copyFileSync(source, path.join(postsDir, 'draft-post.md'));

  execFileSync(
    process.execPath,
    [script, source, '--slug', 'draft-post', '--force', '--no-draft'],
    {
      env: { ...process.env, BLOG_PUBLISH_ROOT: root },
      stdio: 'pipe',
    },
  );

  const published = fs.readFileSync(path.join(postsDir, 'draft-post.md'), 'utf8');
  assert.match(published, /^draft: false$/m);
  assert.match(published, /^updatedDate: \d{4}-\d{2}-\d{2}$/m);
  assert.doesNotMatch(published, /^draft: true$/m);
});

test('force overwrite preserves target metadata when the source has no frontmatter', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-publish-preserve-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const postsDir = path.join(root, 'src/content/posts');
  const source = path.join(root, 'updated-note.md');
  fs.mkdirSync(postsDir, { recursive: true });
  fs.writeFileSync(path.join(postsDir, 'existing.md'), [
    '---',
    'title: Existing title',
    'description: Existing article description.',
    'pubDate: 2026-08-11',
    'category: operating-systems',
    'tags: [concurrency, synchronization]',
    'draft: true',
    'custom:',
    '  source: notebook',
    '---',
    '',
    'Old body.',
  ].join('\n'));
  fs.writeFileSync(source, '# Replacement heading\n\nUpdated body.');

  execFileSync(
    process.execPath,
    [script, source, '--slug', 'existing', '--force', '--no-draft'],
    {
      env: { ...process.env, BLOG_PUBLISH_ROOT: root },
      stdio: 'pipe',
    },
  );

  const published = fs.readFileSync(path.join(postsDir, 'existing.md'), 'utf8');
  assert.match(published, /^title: Existing title$/m);
  assert.match(published, /^description: Existing article description\.$/m);
  assert.match(published, /^pubDate: 2026-08-11$/m);
  assert.match(published, /^category: operating-systems$/m);
  assert.match(published, /^tags: \[\s*concurrency, synchronization\s*\]$/m);
  assert.match(published, /^custom:\n  source: notebook$/m);
  assert.match(published, /^draft: false$/m);
  assert.match(published, /^updatedDate: \d{4}-\d{2}-\d{2}$/m);
  assert.match(published, /Updated body\./);
  assert.doesNotMatch(published, /Replacement heading/);
});

test('publish ignores code examples and migrates same-line images in source order', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-publish-images-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));

  const postsDir = path.join(root, 'src/content/posts');
  const sourceDir = path.join(root, 'notes');
  fs.mkdirSync(postsDir, { recursive: true });
  fs.mkdirSync(sourceDir, { recursive: true });
  for (const name of ['fake.svg', 'first.svg', 'second.svg']) {
    fs.writeFileSync(
      path.join(sourceDir, name),
      '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"></svg>',
    );
  }
  const source = path.join(sourceDir, 'article.md');
  fs.writeFileSync(source, [
    '```md',
    '# fake title',
    '![fake](fake.svg)',
    '> [!NOTE]',
    '```',
    '# **Real** title',
    '![first](first.svg) ![second](second.svg)',
    '> [!NOTE]',
    '>',
    '> Real callout body.',
    '',
    '> [!CUSTOM]',
    '>',
    '> Unsupported callout body.',
  ].join('\n'));

  const stdout = execFileSync(
    process.execPath,
    [script, source, '--slug', 'article'],
    {
      env: { ...process.env, BLOG_PUBLISH_ROOT: root },
      encoding: 'utf8',
    },
  );

  const published = fs.readFileSync(path.join(postsDir, 'article.md'), 'utf8');
  assert.match(published, /^title: Real title$/m);
  assert.match(published, /^# fake title$/m);
  assert.doesNotMatch(published, /^# \*\*Real\*\* title$/m);
  assert.match(published, /!\[fake\]\(fake\.svg\)/);
  assert.match(published, /!\[first\]\(\/images\/article\/img-01\.svg\) !\[second\]\(\/images\/article\/img-02\.svg\)/);
  // 代码示例中的 [!NOTE] 和正文标准 [!NOTE] 均保留；非标准 [!CUSTOM] 被清理。
  assert.equal((published.match(/^> \[!NOTE\]$/gm) ?? []).length, 2);
  assert.doesNotMatch(published, /^> \[!CUSTOM\]$/m);
  assert.match(published, /^> Real callout body\.$/m);
  assert.match(published, /^> Unsupported callout body\.$/m);
  assert.equal(fs.existsSync(path.join(root, 'public/images/article/img-03.svg')), false);
  assert.match(stdout, /图片：2 张/);
});

test('publish validates preserved metadata before copying images', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-publish-invalid-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceDir = path.join(root, 'notes');
  fs.mkdirSync(path.join(root, 'src/content/posts'), { recursive: true });
  fs.mkdirSync(sourceDir, { recursive: true });
  fs.writeFileSync(
    path.join(sourceDir, 'photo.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"></svg>',
  );
  const source = path.join(sourceDir, 'invalid.md');
  fs.writeFileSync(source, [
    '---',
    'title: Invalid taxonomy',
    'pubDate: 2026-08-12',
    "category: '..'",
    '---',
    '![photo](photo.svg)',
  ].join('\n'));

  assert.throws(() => execFileSync(
    process.execPath,
    [script, source, '--slug', 'invalid'],
    {
      env: { ...process.env, BLOG_PUBLISH_ROOT: root },
      stdio: 'pipe',
    },
  ));
  assert.equal(fs.existsSync(path.join(root, 'src/content/posts/invalid.md')), false);
  assert.equal(fs.existsSync(path.join(root, 'public/images/invalid')), false);
});
