/**
 * 给 Markdown 生成的 <pre> 套一层 .pre-wrap。
 * pre 自身要 overflow-x: auto 滚长代码，会把伸出顶边的纸胶带裁掉；
 * 胶带挂在不会裁剪的外层上才能完整显示。
 * 顺手在纸的下缘贴一张语言小标签（.code-lang，CSS 定位）。
 *
 * ```mermaid 代码块则转为 .mermaid-wrap，保留原始源码作无 JS / RSS 回退，
 * 页面存在该节点时再由客户端按需加载 Mermaid 渲染手绘风 SVG。
 */

/** 从 <pre data-language="..."> 或 <code class="language-cpp"> 取语言名；没有或 plaintext 就不贴 */
function codeLanguage(pre) {
  const dataLang = typeof pre.properties?.dataLanguage === 'string'
    ? pre.properties.dataLanguage.toLowerCase()
    : '';
  if (dataLang && dataLang !== 'plaintext') return dataLang;

  const code = (pre.children ?? []).find(
    (child) => child.type === 'element' && child.tagName === 'code',
  );
  const classes = Array.isArray(code?.properties?.className)
    ? code.properties.className
    : [];
  const langClass = classes.find(
    (name) => typeof name === 'string' && name.startsWith('language-'),
  );
  const lang = langClass ? langClass.slice('language-'.length).toLowerCase() : '';
  return lang && lang !== 'plaintext' ? lang : null;
}

function extractText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.value ?? '';
  if (!Array.isArray(node.children)) return '';
  return node.children.map(extractText).join('');
}

export function rehypePreWrap() {
  return (tree) => walk(tree);
}

function walk(node) {
  if (!node.children) return;

  for (let i = 0; i < node.children.length; i++) {
    const child = node.children[i];
    walk(child);

    if (child.type === 'element' && child.tagName === 'pre') {
      const lang = codeLanguage(child);

      if (lang === 'mermaid') {
        const source = extractText(child).trim();
        node.children[i] = {
          type: 'element',
          tagName: 'figure',
          properties: {
            className: ['mermaid-wrap'],
            dataMermaid: '',
          },
          children: [
            {
              type: 'element',
              tagName: 'div',
              properties: { className: ['mermaid-stage'] },
              children: [],
            },
            {
              type: 'element',
              tagName: 'pre',
              properties: { className: ['mermaid-source'] },
              children: [
                {
                  type: 'element',
                  tagName: 'code',
                  properties: {},
                  children: [{ type: 'text', value: source }],
                },
              ],
            },
          ],
        };
        continue;
      }

      const title =
        typeof child.properties?.dataTitle === 'string'
          ? child.properties.dataTitle.trim()
          : '';

      node.children[i] = {
        type: 'element',
        tagName: 'div',
        properties: {
          className: title ? ['pre-wrap', 'has-title'] : ['pre-wrap'],
        },
        children: [
          child,
          {
            type: 'element',
            tagName: 'button',
            properties: {
              className: ['code-copy'],
              type: 'button',
              ariaLabel: 'copy code',
            },
            children: [{ type: 'text', value: 'copy' }],
          },
          ...(lang
            ? [{
                type: 'element',
                tagName: 'span',
                properties: { className: ['code-lang'], ariaHidden: true },
                children: [{ type: 'text', value: lang }],
              }]
            : []),
          ...(title
            ? [{
                type: 'element',
                tagName: 'span',
                properties: { className: ['code-title'] },
                children: [{ type: 'text', value: title }],
              }]
            : []),
        ],
      };
    }
  }
}
