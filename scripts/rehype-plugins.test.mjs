import assert from 'node:assert/strict';
import test from 'node:test';
import { rehypeCallout } from '../src/plugins/rehype-callout.mjs';
import { rehypeHeadingLinks } from '../src/plugins/rehype-heading-links.mjs';
import { rehypeImgAttrs } from '../src/plugins/rehype-img-attrs.mjs';
import { rehypePreWrap } from '../src/plugins/rehype-pre-wrap.mjs';
import { rehypeTableWrap } from '../src/plugins/rehype-table-wrap.mjs';

test('heading links keep deterministic ids without polluting accessible names', () => {
  const tree = {
    type: 'root',
    children: [
      { type: 'element', tagName: 'h2', properties: {}, children: [{ type: 'text', value: '同名' }] },
      { type: 'element', tagName: 'h2', properties: {}, children: [{ type: 'text', value: '同名' }] },
    ],
  };
  rehypeHeadingLinks()(tree);

  assert.equal(tree.children[0].properties.id, '同名');
  assert.equal(tree.children[1].properties.id, '同名-1');
  assert.deepEqual(tree.children[0].children[0], {
    type: 'element',
    tagName: 'span',
    properties: { className: ['heading-label'] },
    children: [{ type: 'text', value: '同名' }],
  });
  const anchor = tree.children[0].children[1];
  assert.deepEqual(anchor.properties, {
    className: ['heading-anchor'],
    href: '#同名',
    ariaHidden: 'true',
    tabIndex: -1,
  });
});

test('heading slugs follow inline text order and reserve explicit ids', () => {
  const tree = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'h2',
        properties: { id: 'important-note' },
        children: [
          { type: 'element', tagName: 'em', properties: {}, children: [{ type: 'text', value: 'Custom' }] },
          { type: 'text', value: ' label' },
        ],
      },
      {
        type: 'element',
        tagName: 'h2',
        properties: {},
        children: [
          { type: 'element', tagName: 'strong', properties: {}, children: [{ type: 'text', value: 'Important' }] },
          { type: 'text', value: ' note' },
        ],
      },
    ],
  };

  rehypeHeadingLinks()(tree);
  assert.equal(tree.children[0].properties.id, 'important-note');
  assert.equal(tree.children[1].properties.id, 'important-note-1');
  assert.equal(tree.children[1].children.at(-1).properties.href, '#important-note-1');
});

test('image plugin reads real dimensions and responsive variant widths', async () => {
  const tree = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'img',
        properties: { src: '/images/pv-管程/img-01.webp', alt: 'example' },
        children: [],
      },
    ],
  };

  await rehypeImgAttrs()(tree);
  const properties = tree.children[0].properties;
  assert.equal(properties.loading, 'eager');
  assert.equal(properties.fetchPriority, 'high');
  assert.equal(properties.decoding, 'async');
  assert.equal(properties.width, 1404);
  assert.equal(properties.height, 692);
  assert.match(properties.srcSet, /img-01@750w\.webp 750w/);
  assert.match(properties.srcSet, /img-01\.webp 1404w/);
});

test('table and code plugins add the expected interaction wrappers', () => {
  const tree = {
    type: 'root',
    children: [
      { type: 'element', tagName: 'table', properties: {}, children: [] },
      {
        type: 'element',
        tagName: 'pre',
        properties: {},
        children: [{
          type: 'element',
          tagName: 'code',
          properties: { className: ['language-cpp'] },
          children: [{ type: 'text', value: 'int main() {}' }],
        }],
      },
    ],
  };

  rehypeTableWrap()(tree);
  rehypePreWrap()(tree);

  assert.deepEqual(tree.children[0].properties.className, ['table-scroll']);
  assert.deepEqual(tree.children[1].properties.className, ['pre-wrap']);
  assert.equal(tree.children[1].children[1].tagName, 'button');
  assert.equal(tree.children[1].children[2].children[0].value, 'cpp');
});

test('pre-wrap renders optional code title metadata alongside language badge', () => {
  const tree = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'pre',
        properties: { dataLanguage: 'c', dataTitle: 'monitor.c' },
        children: [{
          type: 'element',
          tagName: 'code',
          properties: {},
          children: [{ type: 'text', value: 'void enter() {}' }],
        }],
      },
    ],
  };

  rehypePreWrap()(tree);
  assert.deepEqual(tree.children[0].properties.className, ['pre-wrap', 'has-title']);
  assert.equal(tree.children[0].children[3].properties.className[0], 'code-title');
  assert.equal(tree.children[0].children[3].children[0].value, 'monitor.c');
});

test('pre-wrap converts mermaid blocks into lazy mermaid-wrap figures', () => {
  const tree = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'pre',
        properties: { dataLanguage: 'mermaid' },
        children: [{
          type: 'element',
          tagName: 'code',
          properties: {},
          children: [{ type: 'text', value: 'graph LR\n  A --> B' }],
        }],
      },
    ],
  };

  rehypePreWrap()(tree);
  assert.equal(tree.children[0].tagName, 'figure');
  assert.deepEqual(tree.children[0].properties.className, ['mermaid-wrap']);
  assert.equal(tree.children[0].children[1].children[0].children[0].value, 'graph LR\n  A --> B');
});

test('callout plugin transforms GitHub/Obsidian callouts into styled blockquotes', () => {
  const tree = {
    type: 'root',
    children: [
      {
        type: 'element',
        tagName: 'blockquote',
        properties: {},
        children: [
          {
            type: 'element',
            tagName: 'p',
            properties: {},
            children: [{ type: 'text', value: '[!TIP] 小贴士\n内容在这里' }],
          },
        ],
      },
    ],
  };

  rehypeCallout()(tree);
  const quote = tree.children[0];
  assert.deepEqual(quote.properties.className, ['callout', 'callout-tip']);
  assert.equal(quote.properties.dataCallout, 'tip');
  assert.equal(quote.children[0].children[0].value, '小贴士');
  assert.equal(quote.children[1].children[0].value, '内容在这里');
});
