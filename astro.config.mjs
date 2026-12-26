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

// 用户主站（ginkgoferry.github.io）部署在域名根路径，所以 base 保持默认的 '/'。
// 以后换自定义域名，只需要改 site，并在 public/ 下放一个 CNAME 文件。
export default defineConfig({
  site: 'https://ginkgoferry.github.io',
  integrations: [mdx(), sitemap()],
  // 悬停预取：鼠标扫过链接就悄悄把页面拉下来，配合视图切换近乎即点即开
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
    },
  },
});
