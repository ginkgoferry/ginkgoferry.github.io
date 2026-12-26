import type { APIRoute, GetStaticPaths } from 'astro';
import type { CollectionEntry } from 'astro:content';
import sharp from 'sharp';
import { SITE_TITLE } from '../../consts';
import { getSortedPosts, readingTime, siteDateString } from '../../utils/posts';

export const prerender = true;

export const getStaticPaths: GetStaticPaths = async () => {
  const posts = await getSortedPosts();
  return posts.map((post) => ({
    params: { id: post.id },
    props: { post },
  }));
};

function escapeSvg(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 按视觉宽度折行（中文计 2，ASCII 计 1），最多两行，超出加省略号。 */
function wrapTitle(title: string, maxUnits = 26): string[] {
  const chars = Array.from(title.trim());
  const lines: string[] = [];
  let current = '';
  let units = 0;

  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    const w = /[\u0000-\u00ff]/.test(ch) ? 1 : 2;
    if (units + w > maxUnits) {
      if (lines.length === 1) {
        lines.push(`${current.trimEnd()}…`);
        return lines;
      }
      lines.push(current.trimEnd());
      current = ch === ' ' ? '' : ch;
      units = ch === ' ' ? 0 : w;
    } else {
      current += ch;
      units += w;
    }
  }
  if (current) lines.push(current.trimEnd());
  return lines.slice(0, 2);
}

function buildOgSvg(post: CollectionEntry<'posts'>): string {
  const titleLines = wrapTitle(post.data.title, 26);
  const category = post.data.category ? `§ ${post.data.category}` : 'notebook';
  const date = siteDateString(post.data.pubDate);
  const minutes = readingTime(post.body);
  const footer = `${SITE_TITLE} · ${date} · ${minutes} min read`;

  const fontSize = titleLines.length > 1 ? 48 : 56;
  const titleSvg = titleLines.length === 1
    ? `<text x="600" y="305" text-anchor="middle" font-family="'LXGW WenKai','Kaiti SC','STKaiti','AR PL UKai CN','Noto Serif CJK SC',serif" font-size="${fontSize}" font-weight="700" fill="#3a3226">${escapeSvg(titleLines[0])}</text>`
    : `<text x="600" y="278" text-anchor="middle" font-family="'LXGW WenKai','Kaiti SC','STKaiti','AR PL UKai CN','Noto Serif CJK SC',serif" font-size="${fontSize}" font-weight="700" fill="#3a3226">${escapeSvg(titleLines[0])}</text>
       <text x="600" y="344" text-anchor="middle" font-family="'LXGW WenKai','Kaiti SC','STKaiti','AR PL UKai CN','Noto Serif CJK SC',serif" font-size="${fontSize}" font-weight="700" fill="#3a3226">${escapeSvg(titleLines[1])}</text>`;
  const waveY = titleLines.length === 1 ? 334 : 370;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#faf6ec"/>

  <!-- 纸面暗纹点 -->
  <g fill="#e4dbc6">
    <circle cx="90" cy="80" r="3"/>
    <circle cx="1110" cy="560" r="3"/>
    <circle cx="1040" cy="90" r="2.5"/>
    <circle cx="140" cy="540" r="2.5"/>
    <circle cx="600" cy="40" r="2"/>
    <circle cx="620" cy="595" r="2"/>
  </g>

  <!-- 左上：咖啡杯 -->
  <g fill="none" stroke="#3a3226" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.82">
    <path d="M78 122c26-3 54-3 80 0 2 22 2 44-2 66-24 4-50 4-74 0-4-20-6-44-4-66Z"/>
    <path d="M158 136c14-2 24 6 23 18-1 12-12 18-26 18"/>
    <path d="M102 98c-4-9 4-12 2-20M124 98c-4-9 4-12 2-20"/>
  </g>

  <!-- 右上：银杏叶 -->
  <g fill="none" stroke="#6a7f4f" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.9">
    <path d="M1086 144c-38-7-62-36-58-76 42-2 74 24 76 62"/>
    <path d="M1090 148c-5-42 12-74 46-86 10 36-9 72-42 86"/>
    <path d="M1088 148c0 16-2 30-7 42"/>
  </g>

  <!-- 左下：铅笔 -->
  <g fill="none" stroke="#3a3226" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity="0.8">
    <path d="M84 494l7-24 74 54-7 24Z"/>
    <path d="M165 524l64-14 7 24-64 14Z"/>
    <path d="M229 510l44-10"/>
    <path d="M84 494l-18 10 24-34"/>
  </g>

  <!-- 右下：小星星 -->
  <g fill="none" stroke="#c8502e" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
    <path d="M1082 478l7 18 18 7-18 7-7 18-7-18-18-7 18-7Z"/>
  </g>

  <!-- 中间：手账便签卡片 -->
  <g>
    <rect x="190" y="135" width="820" height="360" rx="12" fill="#fffdf6" stroke="#b3a689" stroke-width="4" transform="rotate(-0.6 600 315)"/>
    <!-- 纸胶带 -->
    <path d="M530 122l140-8 6 34-140 8Z" fill="#d5b26a" opacity="0.58" transform="rotate(-1.8 600 138)"/>
    <!-- 分类 -->
    <text x="600" y="216" text-anchor="middle" font-family="'LXGW WenKai','Kaiti SC','STKaiti','AR PL UKai CN',serif" font-size="28" fill="#2f6875">${escapeSvg(category)}</text>
    <!-- 文章标题 -->
    ${titleSvg}
    <!-- 红色手绘波浪线 -->
    <path d="M440 ${waveY}q20 8 40 0t40 0t40 0t40 0t40 0t40 0t40 0t40 0" fill="none" stroke="#c8502e" stroke-width="3.5" stroke-linecap="round"/>
    <!-- 底部站点与元信息 -->
    <text x="600" y="438" text-anchor="middle" font-family="'LXGW WenKai','Kaiti SC','STKaiti','AR PL UKai CN',serif" font-size="26" fill="#7a6e55">${escapeSvg(footer)}</text>
  </g>
</svg>`;
}

export const GET: APIRoute = async ({ props }) => {
  const { post } = props as { post: CollectionEntry<'posts'> };
  const svg = buildOgSvg(post);
  const png = await sharp(Buffer.from(svg))
    .png({ compressionLevel: 9 })
    .toBuffer();

  return new Response(new Uint8Array(png), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
};
