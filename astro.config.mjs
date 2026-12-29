// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { unified } from '@astrojs/markdown-remark';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { rehypeCallout } from './src/plugins/rehype-callout.mjs';
import { rehypeTableWrap } from './src/plugins/rehype-table-wrap.mjs';
import { rehypeImgAttrs } from './src/plugins/rehype-img-attrs.mjs';
import { rehypePreWrap } from './src/plugins/rehype-pre-wrap.mjs';
import { rehypeHeadingLinks } from './src/plugins/rehype-heading-links.mjs';

/**
 * Parse fence meta strings such as:
 *   ```c title="monitor.c" {2,5-7}
 */
function parseHighlightLines(meta = '') {
  const match = meta.match(/\{([\d,\s-]+)\}/);
  if (!match) return new Set();
  const lines = new Set();
  for (const part of match[1].split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const range = trimmed.match(/^(\d+)\s*-\s*(\d+)$/);
    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      for (let n = Math.min(start, end); n <= Math.max(start, end); n++) lines.add(n);
    } else if (/^\d+$/.test(trimmed)) {
      lines.add(Number(trimmed));
    }
  }
  return lines;
}

function parseCodeTitle(meta = '') {
  const match = meta.match(/(?:^|\s)title=(?:"([^"]+)"|'([^']+)'|(\S+))/);
  return match ? (match[1] ?? match[2] ?? match[3] ?? '') : '';
}

/** @type {import('shiki').ShikiTransformer} */
const codeMetaTransformer = {
  name: 'code-meta-title-and-highlight',
  pre(node) {
    const raw = this.options.meta?.__raw ?? '';
    const title = parseCodeTitle(raw);
    if (title) node.properties['data-title'] = title;
  },
  line(node, lineNumber) {
    const raw = this.options.meta?.__raw ?? '';
    const highlighted = parseHighlightLines(raw);
    if (highlighted.has(lineNumber)) {
      this.addClassToHast(node, 'highlighted');
    }
  },
};

export default defineConfig({
  site: 'https://ginkgoferry.github.io',
  integrations: [mdx(), sitemap()],
  prefetch: {
    prefetchAll: false,
    defaultStrategy: 'hover',
  },
  markdown: {
    processor: unified({
      remarkPlugins: [remarkMath],
      rehypePlugins: [
        rehypeKatex,
        rehypeCallout,
        rehypeTableWrap,
        rehypeImgAttrs,
        rehypePreWrap,
        rehypeHeadingLinks,
      ],
    }),
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark-dimmed',
      },
      wrap: true,
      transformers: [codeMetaTransformer],
    },
  },
});
