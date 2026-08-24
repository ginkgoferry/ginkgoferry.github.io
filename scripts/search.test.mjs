import assert from 'node:assert/strict';
import test from 'node:test';
import {
  normalizeSearchText,
  prepareSearchEntries,
  searchEntries,
  snippetParts,
} from '../src/utils/search.mjs';

const entries = prepareSearchEntries([
  {
    id: 'pv',
    url: '/posts/pv/',
    title: 'PV 操作与管程',
    description: '信号量解题模板',
    tags: ['并发'],
    category: '操作系统',
    date: '2026-08-11',
    body: '生产者消费者问题使用 empty full mutex。',
  },
  {
    id: 'notes',
    url: '/posts/notes/',
    title: '随手笔记',
    description: '普通摘要',
    tags: [],
    category: null,
    date: '2026-08-12',
    body: '正文提到了 PV 操作和其他内容。',
  },
]);

test('search normalizes Unicode and ranks title matches above body matches', () => {
  assert.equal(normalizeSearchText(' ＰＶ  管程 '), 'pv 管程');
  const hits = searchEntries(entries, 'ＰＶ');
  assert.deepEqual(hits.map((hit) => hit.post.id), ['pv', 'notes']);
});

test('search uses AND semantics for multiple terms and returns useful snippets', () => {
  const hits = searchEntries(entries, 'PV 模板');
  assert.deepEqual(hits.map((hit) => hit.post.id), ['pv']);
  const bodyHit = searchEntries(entries, '生产者')[0];
  assert.deepEqual(snippetParts(bodyHit.post, bodyHit.bodyTerm)?.[1], '生产者');
});

test('snippet ranges map Unicode compatibility expansions to original text', () => {
  const [entry] = prepareSearchEntries([{
    id: 'ligature',
    url: '/posts/ligature/',
    title: 'Typography',
    description: '',
    tags: [],
    category: null,
    date: '2026-08-13',
    body: 'Prefix ﬃ suffix',
  }]);
  const hit = searchEntries([entry], 'ffi')[0];
  assert.ok(hit);
  const parts = snippetParts(hit.post, hit.bodyTerm);
  assert.equal(parts?.[1], 'ﬃ');
  assert.equal(parts?.join(''), 'Prefix ﬃ suffix');
});
