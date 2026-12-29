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
  </defs>

  <rect width="1200" height="630" fill="#0c0f0e"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <rect x="44" y="44" width="1112" height="542" rx="16" fill="none" stroke="#1f2724" stroke-width="1.5"/>

  <!-- Subtle architectural Ginkgo biloba watermark -->
  <g transform="translate(860, 96) scale(11)" fill="none" stroke="#e6b84c" stroke-linecap="round" stroke-linejoin="round" opacity="0.2">
    <path d="M12 15.2C8.2 14.9 4.5 13.1 2.8 9.8C3.8 6.9 6.5 4.8 9.5 4.9C10.4 4.9 11.1 5.3 11.4 6.1L12 8.7L12.6 6.1C12.9 5.3 13.6 4.9 14.5 4.9C17.5 4.8 20.2 6.9 21.2 9.8C19.5 13.1 15.8 14.9 12 15.2Z" fill="#e6b84c" fill-opacity="0.08" stroke-width="0.8"/>
    <path d="M12 15.2C11.9 17.4 11.7 19.4 11.3 21.4" stroke-width="0.8"/>
    <path d="M12 15.2C10.1 12.6 8.2 10.3 6.2 8.4M12 15.2C10.9 12.2 10 9.6 9.2 7.2M12 15.2C13.1 12.2 14 9.6 14.8 7.2M12 15.2C13.9 12.6 15.8 10.3 17.8 8.4" stroke-width="0.48" opacity="0.65"/>
  </g>

  <!-- Brand header -->
  <g transform="translate(102, 100) scale(1.5)" fill="none" stroke="#e6b84c" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 15.2C8.2 14.9 4.5 13.1 2.8 9.8C3.8 6.9 6.5 4.8 9.5 4.9C10.4 4.9 11.1 5.3 11.4 6.1L12 8.7L12.6 6.1C12.9 5.3 13.6 4.9 14.5 4.9C17.5 4.8 20.2 6.9 21.2 9.8C19.5 13.1 15.8 14.9 12 15.2Z" fill="#e6b84c" fill-opacity="0.14" stroke-width="1.45"/>
    <path d="M12 15.2C11.9 17.4 11.7 19.4 11.3 21.4" stroke-width="1.45"/>
    <path d="M12 15.2C10.1 12.6 8.2 10.3 6.2 8.4M12 15.2C13.9 12.6 15.8 10.3 17.8 8.4" stroke-width="0.9" opacity="0.65"/>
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
