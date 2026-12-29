import type { APIRoute } from 'astro';
import { AUTHOR } from '../consts';
import { escapeXml, getFeedData } from '../utils/feed';

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
  if (!site) return new Response('Site URL is not configured', { status: 500 });

  const feed = await getFeedData(site);
  const items = feed.entries.map((entry) => `
    <item>
      <title>${escapeXml(entry.title)}</title>
      <link>${escapeXml(entry.url)}</link>
      <guid isPermaLink="true">${escapeXml(entry.url)}</guid>
      <pubDate>${entry.published.toUTCString()}</pubDate>
      <dc:creator>${escapeXml(AUTHOR)}</dc:creator>
      <dc:date>${entry.updated.toISOString()}</dc:date>
      <dc:language>${escapeXml(entry.language)}</dc:language>
      <description>${escapeXml(entry.summary)}</description>
${entry.contentHtml ? `      <content:encoded>${escapeXml(entry.contentHtml)}</content:encoded>` : ''}
${entry.categories.map((category) => `      <category>${escapeXml(category)}</category>`).join('\n')}
    </item>`).join('');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<?xml-stylesheet type="text/xsl" href="/rss.xsl"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escapeXml(feed.title)}</title>
    <link>${escapeXml(feed.siteUrl)}</link>
    <description>${escapeXml(feed.description)}</description>
${feed.language ? `    <language>${escapeXml(feed.language)}</language>\n` : ''}    <generator>Astro</generator>
    <atom:link href="${escapeXml(new URL('/rss.xml', site).href)}" rel="self" type="application/rss+xml" />
    <lastBuildDate>${feed.updated.toUTCString()}</lastBuildDate>${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' },
  });
};
