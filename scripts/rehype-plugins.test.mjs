import assert from 'node:assert/strict';
import test from 'node:test';
import { rehypeHeadingLinks } from '../src/plugins/rehype-heading-links.mjs';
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
  const anchor = tree.children[0].children[1];
  assert.deepEqual(anchor.properties, {
    className: ['heading-anchor'],
    href: '#同名',
    ariaHidden: 'true',
    tabIndex: -1,
  });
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
