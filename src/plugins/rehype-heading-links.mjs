/**
 * 给正文的 h2/h3 追加 # 锚点链接：hover 标题时显形，
 * 点击跳转并把小节 hash 写进地址栏，方便分享某一节。
 *
 * 两个实现细节都和 Astro 的流水线顺序有关（用户插件先于内部
 * rehypeHeadingIds 运行）：
 * 1. id 自己算：使用和 Astro 相同的 github-slugger 规则（项目直接依赖）。
 *    Astro 之后发现标题已有 id 会跳过，
 *    TOC 的 slug 也直接采用这里的值，两边天然一致。
 * 2. 锚点里不放文字（# 由 CSS 画）：否则 Astro 采集标题文本时会把
 *    这个符号也算进去，污染 TOC 显示。
 */
import Slugger from 'github-slugger';

/** 只给这两级挂锚点，和右栏目录的层级一致 */
const ANCHOR_LEVELS = new Set(['h2', 'h3']);
const HEADING = /^h[1-6]$/;

export function rehypeHeadingLinks() {
  return (tree) => {
    const slugger = new Slugger();
    walk(tree, slugger, new Set());
  };
}

/** 与 Astro rehypeHeadingIds 的文本提取口径一致：拼接所有后代文本节点 */
function headingText(node) {
  let text = '';
  for (const child of node.children ?? []) {
    if (child.type === 'text') text += child.value;
    else if (child.type === 'raw' && !/^\n?<.*>\n?$/.test(child.value)) {
      text += child.value;
    }
    if (child.children) text += headingText(child);
  }
  return text;
}

function walk(node, slugger, usedIds) {
  if (!node.children) return;

  for (const child of node.children) {
    if (child.type === 'element' && HEADING.test(child.tagName)) {
      child.properties = child.properties ?? {};
      // 所有级别都补 id，保证同级/跨级重名标题的去重计数一致
      const explicitId = typeof child.properties.id === 'string'
        ? child.properties.id.trim()
        : '';
      if (explicitId) {
        let resolvedId = explicitId;
        let suffix = 1;
        while (usedIds.has(resolvedId)) resolvedId = `${explicitId}-${suffix++}`;
        child.properties.id = resolvedId;
        usedIds.add(resolvedId);
      } else {
        let generatedId = slugger.slug(headingText(child));
        while (usedIds.has(generatedId)) generatedId = slugger.slug(headingText(child));
        child.properties.id = generatedId;
        usedIds.add(generatedId);
      }

      if (ANCHOR_LEVELS.has(child.tagName)) {
        const id = String(child.properties.id);
        if (child.tagName === 'h2') {
          child.children = [{
            type: 'element',
            tagName: 'span',
            properties: { className: ['heading-label'] },
            children: child.children,
          }];
        }
        child.children.push({
          type: 'element',
          tagName: 'a',
          properties: {
            className: ['heading-anchor'],
            href: `#${id}`,
            // 避免“link to this section”被并入标题的可访问名称；
            // 键盘/读屏用户使用右栏或浮动目录里的完整文字链接。
            ariaHidden: 'true',
            tabIndex: -1,
          },
          children: [],
        });
      }
    }
    walk(child, slugger, usedIds);
  }
}
