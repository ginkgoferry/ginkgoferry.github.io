/**
 * 将 GitHub / Obsidian 风格的 callout 引用块转为带语义类名与标题的手绘便签块：
 *   > [!NOTE]
 *   > 内容
 *
 * 支持 NOTE / TIP / IMPORTANT / WARNING / CAUTION，并允许同行自定义标题：
 *   > [!TIP] 实用技巧
 *   > 内容
 */

const CALLOUT_LABELS = {
  note: 'Note',
  tip: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
};

const MARKER_RE = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+([^\r\n]*))?(?:\r?\n|$)/i;

function isWhitespaceText(node) {
  return node?.type === 'text' && !node.value.trim();
}

function trimLeadingBreak(children) {
  while (children.length) {
    const first = children[0];
    if (first.type === 'text' && !first.value) {
      children.shift();
      continue;
    }
    if (first.type === 'element' && first.tagName === 'br') {
      children.shift();
      continue;
    }
    if (first.type === 'text' && /^\r?\n/.test(first.value)) {
      first.value = first.value.replace(/^\r?\n/, '');
      if (!first.value) {
        children.shift();
        continue;
      }
    }
    break;
  }
}

function transformBlockquote(node) {
  if (!Array.isArray(node.children)) return;
  const firstIndex = node.children.findIndex((child) => !isWhitespaceText(child));
  if (firstIndex === -1) return;

  const first = node.children[firstIndex];
  if (first.type !== 'element' || first.tagName !== 'p' || !Array.isArray(first.children)) {
    return;
  }

  const head = first.children[0];
  if (head?.type !== 'text') return;

  const match = head.value.match(MARKER_RE);
  if (!match) return;

  const type = match[1].toLowerCase();
  const title = match[2]?.trim() || CALLOUT_LABELS[type];
  head.value = head.value.slice(match[0].length);
  trimLeadingBreak(first.children);

  if (first.children.every(isWhitespaceText)) {
    node.children.splice(firstIndex, 1);
  }

  const props = node.properties ?? (node.properties = {});
  const existing = Array.isArray(props.className)
    ? props.className
    : typeof props.className === 'string'
      ? props.className.split(/\s+/).filter(Boolean)
      : [];
  props.className = [...new Set([...existing, 'callout', `callout-${type}`])];
  props.dataCallout = type;

  node.children.unshift({
    type: 'element',
    tagName: 'p',
    properties: { className: ['callout-title'] },
    children: [{ type: 'text', value: title }],
  });
}

function walk(node) {
  if (!Array.isArray(node.children)) return;
  for (const child of node.children) {
    walk(child);
    if (child.type === 'element' && child.tagName === 'blockquote') {
      transformBlockquote(child);
    }
  }
}

export function rehypeCallout() {
  return (tree) => walk(tree);
}
