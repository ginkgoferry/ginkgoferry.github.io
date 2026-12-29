import type { APIRoute, GetStaticPaths } from 'astro';
import type { CollectionEntry } from 'astro:content';
import sharp from 'sharp';
import { SITE_MOTTO, SITE_TITLE } from '../../consts';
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

function wrapTitle(title: string, maxUnits = 24): string[] {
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
  const titleLines = wrapTitle(post.data.title, 24);
  const category = post.data.category || 'Monograph';
  const date = siteDateString(post.data.pubDate);
  const minutes = readingTime(post.body);
  const meta = `${date}   /   ${minutes} min read`;

  const fontSize = titleLines.length > 1 ? 52 : 60;
  const titleSvg = titleLines.length === 1
    ? `<text x="104" y="328" font-family="'IBM Plex Sans','PingFang SC','Hiragino Sans GB','Noto Sans CJK SC',sans-serif" font-size="${fontSize}" font-weight="600" fill="#ecefe9">${escapeSvg(titleLines[0])}</text>`
    : `<text x="104" y="296" font-family="'IBM Plex Sans','PingFang SC','Hiragino Sans GB','Noto Sans CJK SC',sans-serif" font-size="${fontSize}" font-weight="600" fill="#ecefe9">${escapeSvg(titleLines[0])}</text>
       <text x="104" y="368" font-family="'IBM Plex Sans','PingFang SC','Hiragino Sans GB','Noto Sans CJK SC',sans-serif" font-size="${fontSize}" font-weight="600" fill="#ecefe9">${escapeSvg(titleLines[1])}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="glow" cx="85%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#e6b84c" stop-opacity="0.14"/>
      <stop offset="55%" stop-color="#74bdb7" stop-opacity="0.04"/>
      <stop offset="100%" stop-color="#0c0f0e" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="g-og" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#f3d27a"/>
      <stop offset="55%" stop-color="#d4a02c"/>
      <stop offset="100%" stop-color="#9e710b"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="#0c0f0e"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect x="44" y="44" width="1112" height="542" rx="16" fill="none" stroke="#1f2724" stroke-width="1.5"/>

  <!-- Subtle tilted gilded botanical Ginkgo watermark -->
  <g transform="translate(835, 84) scale(6) rotate(14 24 24)" opacity="0.2">
    <path d="M22.8 44.5C23.2 39 23.6 34.2 24 29" stroke="url(#g-og)" stroke-width="1.5" stroke-linecap="round" fill="none"/>
    <path d="M24 29C18.4 25.5 12.1 21.8 6.4 16.4C7.2 13.7 8.9 11.4 11.3 9.9C12.5 9.1 13.7 9.2 15 8.1C16.6 6.9 18.3 6.2 20.1 6.4C21.6 6.6 22.5 7.9 23 9.7L23.8 16.5L25 9C25.6 7.1 26.9 6 28.7 6C30.7 6 32.2 7 33.9 7.8C35.7 8.6 37.5 9.4 39.1 11.2C40.5 12.8 41.4 14.3 41.8 15.9C36.3 21.3 30 25.4 24 29Z" fill="url(#g-og)"/>
    <path d="M24 29C19.8 23.2 15.6 18.4 11.2 14M24 29C21.2 22 18.8 16 16.8 10.6M24 29C22.8 22.5 21.5 16.5 20.6 9.8M24 29C25.4 22.4 26.8 16.4 28 9.6M24 29C27 22 29.6 16 32 10.8M24 29C28.6 23.2 32.8 18.2 37.2 14" stroke="#0c0f0e" stroke-opacity="0.45" stroke-width="0.65" fill="none" stroke-linecap="round"/>
  </g>

  <!-- Brand header -->
  <g transform="translate(98, 96) scale(0.84) rotate(14 24 24)">
    <path d="M22.8 44.5C23.2 39 23.6 34.2 24 29" stroke="url(#g-og)" stroke-width="1.8" stroke-linecap="round" fill="none"/>
    <path d="M24 29C18.4 25.5 12.1 21.8 6.4 16.4C7.2 13.7 8.9 11.4 11.3 9.9C12.5 9.1 13.7 9.2 15 8.1C16.6 6.9 18.3 6.2 20.1 6.4C21.6 6.6 22.5 7.9 23 9.7L23.8 16.5L25 9C25.6 7.1 26.9 6 28.7 6C30.7 6 32.2 7 33.9 7.8C35.7 8.6 37.5 9.4 39.1 11.2C40.5 12.8 41.4 14.3 41.8 15.9C36.3 21.3 30 25.4 24 29Z" fill="url(#g-og)"/>
    <path d="M24 29C19.8 23.2 15.6 18.4 11.2 14M24 29C21.2 22 18.8 16 16.8 10.6M24 29C27 22 29.6 16 32 10.8M24 29C28.6 23.2 32.8 18.2 37.2 14" stroke="#0c0f0e" stroke-opacity="0.38" stroke-width="0.85" fill="none" stroke-linecap="round"/>
  </g>
  <text x="150" y="128" font-family="Georgia,'Songti SC',serif" font-size="30" fill="#ecefe9">${escapeSvg(SITE_TITLE)}</text>
  <text x="1096" y="126" text-anchor="end" font-family="Georgia,serif" font-style="italic" font-size="22" fill="#7f8f89">${escapeSvg(SITE_MOTTO)}</text>

  <!-- Category tag -->
  <text x="104" y="226" font-family="'IBM Plex Sans','PingFang SC','Noto Sans CJK SC',sans-serif" font-size="24" font-weight="500" fill="#8accc7">${escapeSvg(category)}</text>

  <!-- Title -->
  ${titleSvg}

  <!-- Bottom rule & metadata -->
  <line x1="104" y1="472" x2="1096" y2="472" stroke="#1f2724" stroke-width="1.5"/>
  <rect x="104" y="470.5" width="72" height="3" rx="1.5" fill="#e6b84c"/>
  <text x="104" y="520" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="22" fill="#96a49f">${escapeSvg(meta)}</text>
  <text x="1096" y="520" text-anchor="end" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-size="20" fill="#7f8f89">ginkgoferry.github.io</text>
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
