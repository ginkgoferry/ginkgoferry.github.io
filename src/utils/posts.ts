import { getCollection, type CollectionEntry } from 'astro:content';
import { SITE_CREATED_DATE, SITE_TIME_ZONE } from '../consts';
import { markdownToPlainText } from './text.mjs';

/** 按发布时间倒序取文章；生产构建里过滤掉草稿。 */
async function loadSortedPosts(): Promise<CollectionEntry<'posts'>[]> {
  const posts = await getCollection('posts', ({ data }: CollectionEntry<'posts'>) =>
    import.meta.env.PROD ? !data.draft : true,
  );

  assertTaxonomyConsistency(posts);

  return [...posts].sort((a, b) => {
    const byDate = b.data.pubDate.valueOf() - a.data.pubDate.valueOf();
    return byDate || a.id.localeCompare(b.id, 'zh-CN');
  });
}

let productionPosts: Promise<CollectionEntry<'posts'>[]> | undefined;

/** 生产构建中所有页面共享同一次内容读取；开发时不缓存，保证 HMR 内容新鲜。 */
export function getSortedPosts(): Promise<CollectionEntry<'posts'>[]> {
  if (import.meta.env.DEV) return loadSortedPosts();
  return productionPosts ??= loadSortedPosts();
}

/**
 * 估算阅读时长。中文按 400 字/分钟，夹在中间的西文按 200 词/分钟。
 */
export function readingTime(body: string | undefined): number {
  if (!body) return 1;

  const { chinese, western } = countTextUnits(body);

  return Math.max(1, Math.ceil(chinese / 400 + western / 200));
}

export interface SiteStats {
  posts: number;
  /** 全站中文字数 + 西文词数 */
  words: number;
  /** 从固定建站日期到今天的完整自然日数 */
  days: number;
  tags: number;
}

function calendarParts(date: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: SITE_TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day') };
}

/** 作者时区下的 YYYY-MM-DD，用于跨本机/CI 一致的日期展示与比较。 */
export function siteDateString(date: Date): string {
  const { year, month, day } = calendarParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** 右侧栏「小本子」统计，全部从真实内容算出来。 */
async function calculateSiteStats(): Promise<SiteStats> {
  const posts = await getSortedPosts();
  const words = posts.reduce((sum, post) => sum + wordCount(post.body), 0);
  const [year, month, day] = SITE_CREATED_DATE.split('-').map(Number);
  const createdUtc = Date.UTC(year, month - 1, day);
  const today = calendarParts(new Date());
  const todayUtc = Date.UTC(today.year, today.month - 1, today.day);
  const days = Math.max(0, Math.floor((todayUtc - createdUtc) / 86400_000));
  const tags = new Set(posts.flatMap((post) => post.data.tags)).size;

  return { posts: posts.length, words, days, tags };
}

let productionStats: Promise<SiteStats> | undefined;

export function getSiteStats(): Promise<SiteStats> {
  if (import.meta.env.DEV) return calculateSiteStats();
  return productionStats ??= calculateSiteStats();
}

/** 12345 → "12.3k"，小数字原样返回。 */
export function formatCount(n: number): string {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

/** 全站最近一次内容变化，优先采用文章的 updatedDate。 */
export function getLatestUpdatedDate(
  posts: CollectionEntry<'posts'>[],
): Date | undefined {
  return posts.reduce<Date | undefined>((latest, post) => {
    const date = post.data.updatedDate ?? post.data.pubDate;
    return !latest || date > latest ? date : latest;
  }, undefined);
}

/** 文章列表每页条数 */
export const POSTS_PER_PAGE = 10;

/** 文章自身摘要优先；缺省时从正文生成适合卡片与 meta 的纯文本摘要。 */
export function postDescription(
  post: CollectionEntry<'posts'>,
  limit = 160,
): string {
  if (post.data.description) return post.data.description;
  const plain = markdownToPlainText(post.body ?? '');
  if (!plain) return post.data.title;
  const characters = Array.from(plain);
  return characters.length > limit
    ? `${characters.slice(0, limit).join('')}…`
    : plain;
}

export interface RelatedPost {
  post: CollectionEntry<'posts'>;
  score: number;
  sharedTags: string[];
  sameCategory: boolean;
}

/** 同分类权重最高，其次按共享标签数；无任何主题交集的文章不冒充“相关”。 */
export function relatedPosts(
  posts: CollectionEntry<'posts'>[],
  current: CollectionEntry<'posts'>,
  limit = 3,
): RelatedPost[] {
  return posts
    .filter((post) => post.id !== current.id)
    .map((post) => {
      const sharedTags = current.data.tags.filter((tag) => post.data.tags.includes(tag));
      const sameCategory = Boolean(
        current.data.category && post.data.category === current.data.category,
      );
      return {
        post,
        sharedTags,
        sameCategory,
        score: (sameCategory ? 4 : 0) + sharedTags.length * 2,
      };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) =>
      b.score - a.score
      || b.post.data.pubDate.valueOf() - a.post.data.pubDate.valueOf()
      || a.post.id.localeCompare(b.post.id, 'zh-CN'),
    )
    .slice(0, limit);
}

export interface CategoryInfo {
  name: string;
  posts: CollectionEntry<'posts'>[];
}

/** 按 category 汇总（每篇一个主分类），篇数多的排前面。 */
async function calculateCategories(): Promise<CategoryInfo[]> {
  const posts = await getSortedPosts();
  const map = new Map<string, CollectionEntry<'posts'>[]>();

  for (const post of posts) {
    const cat = post.data.category;
    if (!cat) continue;
    const existing = map.get(cat);
    if (existing) existing.push(post);
    else map.set(cat, [post]);
  }

  return [...map.entries()]
    .map(([name, list]) => ({ name, posts: list }))
    .sort((a, b) =>
      b.posts.length - a.posts.length || a.name.localeCompare(b.name, 'zh-CN'),
    );
}

let productionCategories: Promise<CategoryInfo[]> | undefined;

export function getCategories(): Promise<CategoryInfo[]> {
  if (import.meta.env.DEV) return calculateCategories();
  return productionCategories ??= calculateCategories();
}

/** 大小写或 Unicode 组合形式不同但视觉同名的分类/标签会产生互相断开的路由。 */
function assertTaxonomyConsistency(posts: CollectionEntry<'posts'>[]): void {
  const categories = new Map<string, string>();
  const tags = new Map<string, string>();

  const remember = (map: Map<string, string>, value: string, kind: string) => {
    const key = value.normalize('NFC').toLowerCase();
    const existing = map.get(key);
    if (existing && existing !== value) {
      throw new Error(`${kind}写法不一致：“${existing}”与“${value}”`);
    }
    map.set(key, value);
  };

  for (const post of posts) {
    if (post.data.category) remember(categories, post.data.category, '分类');
    for (const tag of post.data.tags) remember(tags, tag, '标签');
  }
}

function countTextUnits(body: string): { chinese: number; western: number } {
  const readable = markdownToPlainText(body, { includeCode: true });
  const chinese = readable.match(/\p{Script=Han}/gu)?.length ?? 0;
  const western = readable
    .replace(/\p{Script=Han}/gu, ' ')
    .match(/[a-zA-Z0-9]+(?:['’-][a-zA-Z0-9]+)*/g)?.length ?? 0;

  return { chinese, western };
}

/** 字数：中文按字、西文按词，和 readingTime、全站统计使用同一口径。 */
export function wordCount(body: string | undefined): number {
  if (!body) return 0;

  const { chinese, western } = countTextUnits(body);

  return chinese + western;
}
