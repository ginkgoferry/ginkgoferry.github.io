import type { CollectionEntry } from 'astro:content';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
import { AUTHOR, SITE_CREATED_DATE, SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { getSortedPosts, postDescription } from './posts';
import { postPath } from './urls';

export interface FeedEntry {
  title: string;
  url: string;
  published: Date;
  updated: Date;
  summary: string;
  /** 渲染后的全文 HTML（content:encoded 用）；渲染失败时缺省 */
  contentHtml?: string;
  categories: string[];
  language: string;
}

export interface FeedData {
  title: string;
  description: string;
  siteUrl: string;
  updated: Date;
  entries: FeedEntry[];
  /** 所有文章同语言时提供 Feed 级语言；混合语言 Feed 只保留条目级语言。 */
  language?: string;
}

export function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => {
    const entities: Record<string, string> = {
      '<': '&lt;',
      '>': '&gt;',
      '&': '&amp;',
      '"': '&quot;',
      "'": '&apos;',
    };
    return entities[char];
  });
}

/**
 * Feed 全文渲染器：不带站内 rehype 插件（复制按钮/纸胶带对阅读器是噪音），
 * 代码块也不着色——阅读器里纯文本代码反而干净。
 */
let feedProcessor: Promise<Awaited<ReturnType<typeof createMarkdownProcessor>>> | null =
  null;

function getFeedProcessor() {
  feedProcessor ??= createMarkdownProcessor({ syntaxHighlight: false });
  return feedProcessor;
}

async function postContentHtml(
  post: CollectionEntry<'posts'>,
  postUrl: URL,
): Promise<string | undefined> {
  if (!post.body) return undefined;
  try {
    const { code } = await (await getFeedProcessor()).render(post.body);
    // 根路径、相对路径和 #锚点都按文章 URL 解析；外链协议会由 URL 原样保留。
    return code.replace(/\b(src|href)="([^"]+)"/g, (whole, attr, value) => {
      if (/^(?:data|javascript):/i.test(value)) return whole;
      try {
        return `${attr}="${new URL(value, postUrl).href}"`;
      } catch {
        return whole;
      }
    });
  } catch {
    // 单篇渲染失败不该拖垮整条 Feed，退回纯摘要
    return undefined;
  }
}

export async function getFeedData(site: URL): Promise<FeedData> {
  const posts = await getSortedPosts();
  const created = new Date(`${SITE_CREATED_DATE}T00:00:00+08:00`);
  const entries = await Promise.all(
    posts.map(async (post) => {
      const updated = post.data.updatedDate ?? post.data.pubDate;
      const url = new URL(postPath(post.id), site);
      return {
        title: post.data.title,
        url: url.href,
        published: post.data.pubDate,
        updated,
        summary: postDescription(post, 180),
        contentHtml: await postContentHtml(post, url),
        categories: [...new Set(
          [post.data.category, ...post.data.tags].filter(
            (value): value is string => Boolean(value),
          ),
        )],
        language: post.data.lang,
      };
    }),
  );
  const updated = entries.reduce(
    (latest, entry) => entry.updated > latest ? entry.updated : latest,
    created,
  );
  const languages = new Set(entries.map((entry) => entry.language));

  return {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteUrl: site.href,
    updated,
    entries,
    language: languages.size === 1 ? entries[0]?.language : undefined,
  };
}

export function jsonFeed(feed: FeedData): object {
  return {
    version: 'https://jsonfeed.org/version/1.1',
    title: feed.title,
    home_page_url: feed.siteUrl,
    feed_url: new URL('/feed.json', feed.siteUrl).href,
    description: feed.description,
    ...(feed.language ? { language: feed.language } : {}),
    authors: [{ name: AUTHOR }],
    items: feed.entries.map((entry) => ({
      id: entry.url,
      url: entry.url,
      title: entry.title,
      summary: entry.summary,
      ...(entry.contentHtml
        ? { content_html: entry.contentHtml }
        : { content_text: entry.summary }),
      date_published: entry.published.toISOString(),
      date_modified: entry.updated.toISOString(),
      tags: entry.categories,
      authors: [{ name: AUTHOR }],
      language: entry.language,
    })),
  };
}
