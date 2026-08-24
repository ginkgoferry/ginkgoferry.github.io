import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findMarkdownLinks,
  findMarkdownImages,
  firstMarkdownH1,
  localDateString,
  normalizeTaxonomy,
  parseFrontmatter,
  parsePublishArgs,
  slugError,
  slugify,
  taxonomyError,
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
  assert.equal(slugError('hidden\u007fcontrol'), 'slug 不能包含路径分隔符、控制字符或相对路径');
  assert.equal(slugError('安全-slug'), null);
  assert.deepEqual(normalizeTaxonomy([' OS ', 'os', '并发', '并发']), ['OS', '并发']);
  assert.match(taxonomyError('..'), /相对路径/);
  assert.match(taxonomyError('bad/tag'), /路径分隔符/);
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

  const conflicts = parsePublishArgs([
    'note.md',
    '--title',
    'First',
    '--title',
    'Second',
    '--category',
    '..',
    '--tags',
    'safe,.,bad/tag',
    '--commit',
    '--commit',
    '--push',
  ]);
  assert.ok(conflicts.errors.some((error) => error.includes('--title 不能重复')));
  assert.ok(conflicts.errors.some((error) => error.includes('分类不能使用相对路径')));
  assert.ok(conflicts.errors.some((error) => error.includes('标签“.”')));
  assert.ok(conflicts.errors.some((error) => error.includes('标签“bad/tag”')));
  assert.ok(conflicts.errors.some((error) => error.includes('--commit 与 --push')));
  assert.ok(conflicts.errors.some((error) => error.includes('--commit 不能重复')));

  const canonicalLanguage = parsePublishArgs(['note.md', '--lang', 'EN-us', '--tags', '']);
  assert.deepEqual(canonicalLanguage.errors, []);
  assert.equal(canonicalLanguage.opts.lang, 'en-US');
  assert.deepEqual(canonicalLanguage.opts.tags, []);
});

test('findMarkdownImages accepts spaces, narrow spaces, angle brackets and titles', () => {
  const source = [
    '![a](screen shot.png)',
    '![b](screen\u202fshot.png)',
    '![c](<folder/screen shot.png> "preview")',
    '![d](screenshot (1).png)',
    '![e [nested]](nested.png)',
    '![f](plain.png "title with an unmatched (")',
    '![g](plain-2.png (parenthesized title))',
  ].join('\n');

  assert.deepEqual(
    findMarkdownImages(source).map(({ alt, destination }) => ({ alt, destination })),
    [
      { alt: 'a', destination: 'screen shot.png' },
      { alt: 'b', destination: 'screen\u202fshot.png' },
      { alt: 'c', destination: 'folder/screen shot.png' },
      { alt: 'd', destination: 'screenshot (1).png' },
      { alt: 'e [nested]', destination: 'nested.png' },
      { alt: 'f', destination: 'plain.png' },
      { alt: 'g', destination: 'plain-2.png' },
    ],
  );
});

test('Markdown scanners ignore code and preserve separate same-line targets', () => {
  const source = [
    '`![inline](hidden.png)` and `[inline](javascript:alert(1))`',
    '```md',
    '![fenced](hidden-too.png)',
    '[fenced link](javascript:alert(2))',
    '```',
    '![first](screen (1).png) ![second](<folder/other image.png> "preview")',
    '[real link](docs/(intro).html)',
  ].join('\n');

  assert.deepEqual(
    findMarkdownImages(source).map(({ alt, destination }) => ({ alt, destination })),
    [
      { alt: 'first', destination: 'screen (1).png' },
      { alt: 'second', destination: 'folder/other image.png' },
    ],
  );
  assert.deepEqual(
    findMarkdownLinks(source).map(({ label, destination }) => ({ label, destination })),
    [{ label: 'real link', destination: 'docs/(intro).html' }],
  );
});

test('firstMarkdownH1 skips code examples and extracts formatted headings', () => {
  const source = [
    '```md',
    '# fake title',
    '```',
    '`# inline example`',
    '# **Real** [title](docs/(intro).html "nested link") #',
    '',
    '# Later',
  ].join('\n');
  const heading = firstMarkdownH1(source);
  assert.equal(heading?.title, 'Real title');
  assert.equal(source.slice(heading?.start, heading?.end).trim(), '# **Real** [title](docs/(intro).html "nested link") #');

  assert.equal(firstMarkdownH1('Setext *title*\n===\nbody')?.title, 'Setext title');
});

test('updateFrontmatter preserves YAML structures and line endings', () => {
  const source = [
    '---',
    "title: 'Old' # keep this comment",
    'pubDate: 2026-08-11',
    "category: 'old'",
    'tags:',
    '  - legacy',
    'extra:',
    '  nested: true',
    '---',
    '',
  ].join('\r\n');
  const actual = updateFrontmatter(source, {
    title: 'New',
    category: null,
    tags: ['one', 'two'],
    updatedDate: '2026-08-13',
  });

  assert.doesNotMatch(actual, /(?<!\r)\n/);
  assert.match(actual, /# keep this comment/);
  assert.deepEqual(parseFrontmatter(actual), {
    title: 'New',
    pubDate: '2026-08-11',
    tags: ['one', 'two'],
    extra: { nested: true },
    updatedDate: '2026-08-13',
  });
});
