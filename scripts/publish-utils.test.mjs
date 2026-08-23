import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findMarkdownImages,
  localDateString,
  normalizeTaxonomy,
  parsePublishArgs,
  slugError,
  slugify,
  updateFrontmatter,
  validCalendarDate,
} from './publish-utils.mjs';

test('localDateString uses the configured site time zone', () => {
  const date = new Date('2026-08-12T16:30:00.000Z');
  assert.equal(localDateString(date), '2026-08-13');
});

test('slug and taxonomy helpers normalize safe Unicode values', () => {
  assert.equal(slugify('  C++ / 管程  '), 'c-管程');
  assert.equal(slugError('../outside'), 'slug 不能包含路径分隔符、控制字符或相对路径');
  assert.equal(slugError('安全-slug'), null);
  assert.deepEqual(normalizeTaxonomy([' OS ', 'os', '并发', '并发']), ['OS', '并发']);
});

test('calendar dates reject impossible values', () => {
  assert.equal(validCalendarDate('2024-02-29'), true);
  assert.equal(validCalendarDate('2026-02-29'), false);
  assert.equal(validCalendarDate('2026-2-09'), false);
});

test('publish arguments reject unknown flags, missing values and ambiguous batches', () => {
  const parsed = parsePublishArgs([
    'a.md',
    'b.md',
    '--title',
    'Same',
    '--date',
    '2026-02-30',
    '--wat',
  ]);
  assert.ok(parsed.errors.some((error) => error.includes('批量发布')));
  assert.ok(parsed.errors.some((error) => error.includes('日期无效')));
  assert.ok(parsed.errors.some((error) => error.includes('未知选项')));

  const missing = parsePublishArgs(['note.md', '--slug', '--force']);
  assert.ok(missing.errors.some((error) => error.includes('--slug 缺少参数值')));

  const valid = parsePublishArgs([
    'note.md',
    '--description',
    'A sufficiently useful article summary.',
    '--commit',
    '--lang',
    'en-US',
  ]);
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.opts.commit, true);
  assert.equal(valid.opts.description, 'A sufficiently useful article summary.');
  assert.equal(valid.opts.lang, 'en-US');

  const invalidLanguage = parsePublishArgs(['note.md', '--lang', 'not_a_lang']);
  assert.ok(invalidLanguage.errors.some((error) => error.includes('语言标签无效')));
});

test('findMarkdownImages accepts spaces, narrow spaces, angle brackets and titles', () => {
  const source = [
    '![a](screen shot.png)',
    '![b](screen\u202fshot.png)',
    '![c](<folder/screen shot.png> "preview")',
    '![d](screenshot (1).png)',
  ].join('\n');

  assert.deepEqual(
    findMarkdownImages(source).map(({ alt, destination }) => ({ alt, destination })),
    [
      { alt: 'a', destination: 'screen shot.png' },
      { alt: 'b', destination: 'screen\u202fshot.png' },
      { alt: 'c', destination: 'folder/screen shot.png' },
      { alt: 'd', destination: 'screenshot (1).png' },
    ],
  );
});

test('updateFrontmatter replaces, inserts and removes fields', () => {
  const source = "---\ntitle: 'Old'\npubDate: 2026-08-11\ncategory: 'old'\ntags: []\n---\n";
  const actual = updateFrontmatter(source, {
    title: "'New'",
    category: null,
    tags: "['one', 'two']",
    updatedDate: '2026-08-13',
  });

  assert.equal(
    actual,
    "---\ntitle: 'New'\npubDate: 2026-08-11\ntags: ['one', 'two']\nupdatedDate: 2026-08-13\n---\n",
  );
});
