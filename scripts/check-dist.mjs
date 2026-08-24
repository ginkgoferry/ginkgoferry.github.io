#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SITE_ORIGIN = 'https://ginkgoferry.github.io';

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(target) : [target];
  });
}

export function xmlError(source) {
  const tags = source.match(/<[^>]+>/g) ?? [];
  const stack = [];
  let roots = 0;

  for (const tag of tags) {
    if (/^<\?|^<!/.test(tag)) continue;
    const closing = tag.match(/^<\/\s*([^\s>]+)\s*>$/);
    if (closing) {
      const opened = stack.pop();
      if (opened !== closing[1]) return `结束标签 </${closing[1]}> 与 <${opened ?? '无'}> 不匹配`;
      continue;
    }
    const opening = tag.match(/^<\s*([^\s/>]+)/);
    if (!opening) return `无法解析标签：${tag}`;
    if (!stack.length) roots += 1;
    if (!/\/\s*>$/.test(tag)) stack.push(opening[1]);
  }

  if (roots !== 1) return `应有一个根元素，实际为 ${roots}`;
  if (stack.length) return `标签未闭合：<${stack.at(-1)}>`;
  return null;
}

function publicPathForFile(dist, file) {
  const relative = path.relative(dist, file).split(path.sep).join('/');
  if (relative === 'index.html') return '/';
  return `/${relative.replace(/index\.html$/, '')}`;
}

function targetFile(dist, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded.replace(/^\/+/, '');
  const direct = path.resolve(dist, relative);
  if (!direct.startsWith(`${path.resolve(dist)}${path.sep}`) && direct !== path.resolve(dist)) return null;
  if (fs.existsSync(direct) && fs.statSync(direct).isFile()) return direct;
  const index = path.join(direct, 'index.html');
  return fs.existsSync(index) ? index : null;
}

function references(source, extension) {
  if (extension === '.html') {
    const direct = [...source.matchAll(/\b(?:href|src|poster)=["']([^"']+)["']/gi)]
      .map((match) => match[1]);
    const responsive = [...source.matchAll(/\bsrcset=["']([^"']+)["']/gi)]
      .flatMap((match) => match[1].split(',').map((candidate) => candidate.trim().split(/\s+/, 1)[0]));
    return [...direct, ...responsive];
  }
  if (extension === '.css') {
    return [...source.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)].map((match) => match[1]);
  }
  return [];
}

function attribute(source, name, value, target = 'content') {
  const tag = source.match(new RegExp(`<(?:meta|link)\\b(?=[^>]*\\b${name}=["']${value}["'])[^>]*>`, 'i'))?.[0];
  return tag?.match(new RegExp(`\\b${target}=["']([^"']+)["']`, 'i'))?.[1] ?? null;
}

function validDate(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function validCalendarDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function decodeEntities(value) {
  return String(value ?? '')
    .replace(/&#(x[\da-f]+|\d+);/gi, (_whole, encoded) => {
      const hex = encoded[0].toLowerCase() === 'x';
      const point = Number.parseInt(hex ? encoded.slice(1) : encoded, hex ? 16 : 10);
      try {
        return String.fromCodePoint(point);
      } catch {
        return '\uFFFD';
      }
    })
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');
}

function unsafeProtocol(value, attribute) {
  let protocol;
  try {
    protocol = new URL(decodeEntities(value), SITE_ORIGIN).protocol;
  } catch {
    return 'invalid';
  }
  const allowed = attribute === 'src'
    ? new Set(['http:', 'https:'])
    : new Set(['http:', 'https:', 'mailto:', 'tel:']);
  return allowed.has(protocol) ? null : protocol;
}

function htmlUrlAttributes(source) {
  return [...source.matchAll(/(?:^|[\s<])(src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
    .map((match) => ({
      attribute: match[1].toLowerCase(),
      value: match[2] ?? match[3] ?? match[4] ?? '',
    }));
}

function jsonFeedErrors(source) {
  const errors = [];
  let feed;
  try {
    feed = JSON.parse(source);
  } catch (error) {
    return [`JSON 无效：${error.message}`];
  }
  if (feed.version !== 'https://jsonfeed.org/version/1.1') errors.push('version 不是 JSON Feed 1.1');
  if (feed.feed_url !== `${SITE_ORIGIN}/feed.json`) errors.push('feed_url 不正确');
  if (feed.home_page_url !== `${SITE_ORIGIN}/`) errors.push('home_page_url 不正确');
  if (feed.language) {
    try {
      if (Intl.getCanonicalLocales(feed.language)[0] !== feed.language) {
        errors.push('Feed language 不是规范形式');
      }
    } catch {
      errors.push('Feed language 无效');
    }
  }
  if (!Array.isArray(feed.authors) || !feed.authors.some((author) => author?.name)) {
    errors.push('缺少 Feed authors');
  }
  if (!Array.isArray(feed.items)) return [...errors, 'items 不是数组'];

  const ids = new Set();
  feed.items.forEach((item, index) => {
    const label = `第 ${index + 1} 项`;
    if (!item.id || item.id !== item.url) errors.push(`${label} 的 id/url 缺失或不一致`);
    if (ids.has(item.id)) errors.push(`${label} 的 id 重复`);
    ids.add(item.id);
    if (!item.title) errors.push(`${label} 缺少 title`);
    if (!item.content_html && !item.content_text) errors.push(`${label} 缺少正文`);
    if (!validDate(item.date_published) || !validDate(item.date_modified)) {
      errors.push(`${label} 的日期无效`);
    }
    if (validDate(item.date_modified) && validDate(item.date_published)
      && Date.parse(item.date_modified) < Date.parse(item.date_published)) {
      errors.push(`${label} 的修改日期早于发布日期`);
    }
    if (!Array.isArray(item.tags) || item.tags.some((tag) => typeof tag !== 'string')) {
      errors.push(`${label} 的 tags 不是字符串数组`);
    }
    if (!Array.isArray(item.authors) || !item.authors.some((author) => author?.name)) {
      errors.push(`${label} 缺少 authors`);
    }
    if (typeof item.language !== 'string' || !item.language) {
      errors.push(`${label} 缺少 language`);
    } else {
      try {
        if (Intl.getCanonicalLocales(item.language)[0] !== item.language) {
          errors.push(`${label} 的 language 不是规范形式`);
        }
      } catch {
        errors.push(`${label} 的 language 无效`);
      }
    }
    if (item.content_html) {
      for (const { attribute: attr, value } of htmlUrlAttributes(item.content_html)) {
        try {
          new URL(value);
        } catch {
          errors.push(`${label} 的 content_html 含相对 ${attr}：${value}`);
        }
        const protocol = unsafeProtocol(value, attr);
        if (protocol) errors.push(`${label} 的 content_html 含不安全 ${attr} 协议：${protocol}`);
      }
    }
  });
  return errors;
}

function xmlField(source, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const value = source.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'))?.[1];
  return value === undefined ? null : decodeEntities(value.trim());
}

function rssSemanticResult(source) {
  const errors = [];
  const urls = [];
  const channelLanguage = xmlField(source, 'language');
  if (channelLanguage) {
    try {
      if (Intl.getCanonicalLocales(channelLanguage)[0] !== channelLanguage) {
        errors.push('channel language 不是规范形式');
      }
    } catch {
      errors.push('channel language 无效');
    }
  }
  const seen = new Set();
  const items = [...source.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  for (const [index, match] of items.entries()) {
    const item = match[1];
    const label = `第 ${index + 1} 项`;
    const title = xmlField(item, 'title');
    const link = xmlField(item, 'link');
    const guid = xmlField(item, 'guid');
    const published = xmlField(item, 'pubDate');
    const modified = xmlField(item, 'dc:date');
    const language = xmlField(item, 'dc:language');
    if (!title) errors.push(`${label} 缺少 title`);
    if (!link || link !== guid) errors.push(`${label} 的 link/guid 缺失或不一致`);
    if (seen.has(link)) errors.push(`${label} 的 link 重复`);
    seen.add(link);
    if (link) {
      urls.push(link);
      try {
        const url = new URL(link);
        if (url.origin !== SITE_ORIGIN) errors.push(`${label} 的 link 不是站内 URL`);
      } catch {
        errors.push(`${label} 的 link 无效`);
      }
    }
    if (!validDate(published) || !validDate(modified)) errors.push(`${label} 的日期无效`);
    if (validDate(published) && validDate(modified)
      && Date.parse(modified) < Date.parse(published)) {
      errors.push(`${label} 的修改日期早于发布日期`);
    }
    try {
      if (!language || Intl.getCanonicalLocales(language)[0] !== language) {
        errors.push(`${label} 的 language 缺失或不是规范形式`);
      }
    } catch {
      errors.push(`${label} 的 language 无效`);
    }
    const content = xmlField(item, 'content:encoded');
    if (content) {
      for (const { attribute, value } of htmlUrlAttributes(content)) {
        try {
          new URL(value);
        } catch {
          errors.push(`${label} 的全文含相对 ${attribute}：${value}`);
        }
        const protocol = unsafeProtocol(value, attribute);
        if (protocol) errors.push(`${label} 的全文含不安全 ${attribute} 协议：${protocol}`);
      }
    }
  }
  return { errors, urls };
}

function searchIndexResult(source, dist) {
  const errors = [];
  const urls = [];
  let entries;
  try {
    entries = JSON.parse(source);
  } catch (error) {
    return { errors: [`JSON 无效：${error.message}`], urls };
  }
  if (!Array.isArray(entries)) return { errors: ['根值不是数组'], urls };
  const ids = new Set();
  const seenUrls = new Set();
  entries.forEach((entry, index) => {
    const label = `第 ${index + 1} 项`;
    if (!entry || typeof entry !== 'object') {
      errors.push(`${label} 不是对象`);
      return;
    }
    if (!entry.id || ids.has(entry.id)) errors.push(`${label} 的 id 缺失或重复`);
    ids.add(entry.id);
    if (typeof entry.url !== 'string' || !entry.url.startsWith('/posts/')
      || seenUrls.has(entry.url)) {
      errors.push(`${label} 的 url 缺失、重复或不属于文章路由`);
    } else {
      seenUrls.add(entry.url);
      urls.push(new URL(entry.url, SITE_ORIGIN).href);
      if (!targetFile(dist, new URL(entry.url, SITE_ORIGIN).pathname)) {
        errors.push(`${label} 的 url 没有对应文章`);
      }
    }
    if (!entry.title || !entry.description) errors.push(`${label} 缺少标题或摘要`);
    if (!Array.isArray(entry.tags) || entry.tags.some((tag) => typeof tag !== 'string')) {
      errors.push(`${label} 的 tags 不是字符串数组`);
    }
    if (entry.category !== null && typeof entry.category !== 'string') {
      errors.push(`${label} 的 category 既不是字符串也不是 null`);
    }
    if (!validCalendarDay(entry.date)) {
      errors.push(`${label} 的 date 无效`);
    }
    if (typeof entry.body !== 'string' || !entry.body.trim()) errors.push(`${label} 的正文索引为空`);
  });
  return { errors, urls };
}

function jsonLdError(source, canonical) {
  const scripts = [...source.matchAll(/<script\b[^>]*\btype=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  if (!scripts.length) return '缺少 JSON-LD';
  let nodes = [];
  try {
    for (const match of scripts) {
      const value = JSON.parse(match[1]);
      nodes.push(...(Array.isArray(value?.['@graph']) ? value['@graph'] : [value]));
    }
  } catch (error) {
    return `JSON-LD 无效：${error.message}`;
  }
  const posting = nodes.find((node) => node?.['@type'] === 'BlogPosting');
  if (!posting) return '缺少 BlogPosting 结构化数据';
  if (posting.url !== canonical || posting.mainEntityOfPage?.['@id'] !== canonical) {
    return 'BlogPosting URL 与 canonical 不一致';
  }
  if (!posting.headline || !validDate(posting.datePublished) || !validDate(posting.dateModified)) {
    return 'BlogPosting 标题或日期无效';
  }
  if (Date.parse(posting.dateModified) < Date.parse(posting.datePublished)) {
    return 'BlogPosting 修改日期早于发布日期';
  }
  if (!Number.isInteger(posting.wordCount) || posting.wordCount < 1 || !/^PT\d+M$/.test(posting.timeRequired ?? '')) {
    return 'BlogPosting 字数或阅读时长无效';
  }
  const pageLanguage = source.match(/<html\b[^>]*\blang=["']([^"']+)["']/i)?.[1];
  if (!posting.inLanguage || posting.inLanguage !== pageLanguage) {
    return 'BlogPosting 语言与页面语言不一致';
  }
  if (!posting.author?.name || !posting.publisher?.name) {
    return 'BlogPosting 缺少作者或发布者';
  }
  const breadcrumbs = nodes.find((node) => node?.['@type'] === 'BreadcrumbList');
  if (!breadcrumbs) {
    return '缺少 BreadcrumbList 结构化数据';
  }
  const items = breadcrumbs.itemListElement;
  if (!Array.isArray(items) || items.length < 2
    || items.some((item, index) => item?.position !== index + 1)
    || items.at(-1)?.item !== canonical) {
    return 'BreadcrumbList 层级、位置或末项 URL 无效';
  }
  return null;
}

export function checkDist(root) {
  const dist = path.join(root, 'dist');
  const errors = [];
  let rssUrls = [];
  let jsonFeedUrls = [];
  let searchUrls = [];
  if (!fs.existsSync(dist)) return { errors: ['dist 不存在，请先运行 npm run build'], files: 0 };

  for (const feed of ['rss.xml']) {
    const file = path.join(dist, feed);
    if (!fs.existsSync(file)) {
      errors.push(`缺少 Feed：/${feed}`);
      continue;
    }
    const source = fs.readFileSync(file, 'utf8');
    const error = xmlError(source);
    if (error) errors.push(`/${feed} XML 无效：${error}`);
    if (!/\batom:link\b[^>]*\brel=["']self["']/i.test(source)) {
      errors.push(`/${feed} 缺少 Atom self 链接`);
    }
    const semantic = rssSemanticResult(source);
    rssUrls = semantic.urls;
    for (const semanticError of semantic.errors) errors.push(`/${feed} ${semanticError}`);
  }

  const jsonFeedFile = path.join(dist, 'feed.json');
  if (!fs.existsSync(jsonFeedFile)) {
    errors.push('缺少 Feed：/feed.json');
  } else {
    const source = fs.readFileSync(jsonFeedFile, 'utf8');
    for (const error of jsonFeedErrors(source)) {
      errors.push(`/feed.json ${error}`);
    }
    try {
      const parsed = JSON.parse(source);
      jsonFeedUrls = Array.isArray(parsed.items)
        ? parsed.items.map((item) => item?.url).filter((url) => typeof url === 'string')
        : [];
    } catch {
      /* 已由 jsonFeedErrors 报告 */
    }
  }

  const searchIndexFile = path.join(dist, 'search-index.json');
  if (!fs.existsSync(searchIndexFile)) {
    errors.push('缺少搜索索引：/search-index.json');
  } else {
    const result = searchIndexResult(fs.readFileSync(searchIndexFile, 'utf8'), dist);
    searchUrls = result.urls;
    for (const error of result.errors) errors.push(`/search-index.json ${error}`);
  }

  for (const sitemap of ['sitemap-index.xml', 'sitemap-0.xml']) {
    const file = path.join(dist, sitemap);
    if (!fs.existsSync(file)) {
      errors.push(`缺少站点地图：/${sitemap}`);
      continue;
    }
    const error = xmlError(fs.readFileSync(file, 'utf8'));
    if (error) errors.push(`/${sitemap} XML 无效：${error}`);
  }

  const files = walk(dist);
  const pageUrls = new Set();
  const articleUrls = new Set();
  for (const file of files) {
    const extension = path.extname(file).toLowerCase();
    if (extension !== '.html' && extension !== '.css') continue;
    const source = fs.readFileSync(file, 'utf8');
    const base = new URL(publicPathForFile(dist, file), 'https://local.invalid');

    if (extension === '.html') {
      const relative = path.relative(dist, file);
      // Astro 将错误页渲染为 404.html，但路由语义仍是 /404/。
      const expectedPath = relative === '404.html' ? '/404/' : publicPathForFile(dist, file);
      const expectedCanonical = new URL(expectedPath, SITE_ORIGIN).href;
      const pageLanguage = source.match(/<html\b[^>]*\blang=["']([^"']*)["']/i)?.[1];
      if (!pageLanguage) {
        errors.push(`${relative} 缺少页面语言`);
      } else {
        try {
          if (Intl.getCanonicalLocales(pageLanguage)[0] !== pageLanguage) {
            errors.push(`${relative} 的页面语言不是规范形式`);
          }
        } catch {
          errors.push(`${relative} 的页面语言无效`);
        }
      }
      if (!/<title>[^<]+<\/title>/i.test(source)) {
        errors.push(`${relative} 缺少页面标题`);
      }
      if (!/<meta\b[^>]*\bname=["']description["'][^>]*\bcontent=["'][^"']+["']/i.test(source)) {
        errors.push(`${relative} 缺少页面摘要`);
      }
      const canonical = attribute(source, 'rel', 'canonical', 'href');
      if (!canonical) {
        errors.push(`${relative} 缺少 canonical URL`);
      } else if (canonical !== expectedCanonical) {
        errors.push(`${relative} 的 canonical URL 不正确：${canonical}`);
      } else if (relative !== '404.html') {
        pageUrls.add(canonical);
      }
      if (canonical) {
        try {
          const canonicalUrl = new URL(canonical);
          if (canonicalUrl.search || canonicalUrl.hash) {
            errors.push(`${relative} 的 canonical 不应包含查询参数或锚点`);
          }
        } catch {
          errors.push(`${relative} 的 canonical URL 无效`);
        }
      }
      const h1Count = (source.match(/<h1\b/gi) ?? []).length;
      if (h1Count !== 1) errors.push(`${relative} 应有且仅有一个 h1，实际为 ${h1Count}`);
      const ids = [...source.matchAll(/\bid=["']([^"']*)["']/gi)].map((match) => decodeEntities(match[1]));
      if (ids.some((id) => !id)) errors.push(`${relative} 含空 id`);
      const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
      if (duplicateIds.length) {
        errors.push(`${relative} 含重复 id：${[...new Set(duplicateIds)].join(', ')}`);
      }
      if (!/<meta\b[^>]*\bproperty=["']og:image:alt["'][^>]*\bcontent=["'][^"']+["']/i.test(source)) {
        errors.push(`${relative} 缺少分享图片替代文本`);
      }
      const ogUrl = attribute(source, 'property', 'og:url');
      if (canonical && ogUrl !== canonical) {
        errors.push(`${relative} 的 og:url 与 canonical 不一致`);
      }
      if (/\bproperty=["']og:type["']\s+content=["']article["']/i.test(source)) {
        const error = jsonLdError(source, canonical);
        if (error) errors.push(`${relative} 的文章${error}`);
        if (canonical) articleUrls.add(canonical);
      }
      if (!/<link\b[^>]*\btype=["']application\/feed\+json["'][^>]*\bhref=["']\/feed\.json["']/i.test(source)) {
        errors.push(`${relative} 缺少 JSON Feed 发现链接`);
      }
      if (relative === '404.html'
        && !/<meta\b[^>]*\bname=["']robots["'][^>]*\bcontent=["'][^"']*noindex/i.test(source)) {
        errors.push('404.html 缺少 noindex');
      }
    }

    for (const raw of references(source, extension)) {
      if (/^(?:javascript|vbscript|file):/i.test(raw) || /^data:text\/html/i.test(raw)) {
        errors.push(`${path.relative(dist, file)} 使用了不安全 URL：${raw}`);
        continue;
      }
      // #anchor 及 data URL 内部经过编码的 %23anchor 都不是文件引用。
      if (/^(?:[a-z]+:|\/\/|#|%23|data:)/i.test(raw)) continue;
      let url;
      try {
        url = new URL(raw, base);
      } catch {
        errors.push(`${path.relative(dist, file)} 使用了无效 URL：${raw}`);
        continue;
      }
      const target = targetFile(dist, url.pathname);
      if (!target) {
        errors.push(`${path.relative(dist, file)} 引用了不存在的站内资源：${raw}`);
        continue;
      }
      if (extension === '.html' && url.hash && path.extname(target) === '.html') {
        let id;
        try {
          id = decodeURIComponent(url.hash.slice(1));
        } catch {
          errors.push(`${path.relative(dist, file)} 使用了无效锚点编码：${raw}`);
          continue;
        }
        const targetSource = fs.readFileSync(target, 'utf8');
        const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (!new RegExp(`\\bid=["']${escaped}["']`).test(targetSource)) {
          errors.push(`${path.relative(dist, file)} 指向不存在的锚点：${raw}`);
        }
      }
    }
  }

  const sitemapFile = path.join(dist, 'sitemap-0.xml');
  if (fs.existsSync(sitemapFile)) {
    const sitemap = fs.readFileSync(sitemapFile, 'utf8');
    const sitemapUrls = new Set();
    for (const [, raw] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      let url;
      try {
        url = new URL(decodeEntities(raw));
      } catch {
        errors.push(`/sitemap-0.xml 包含无效 URL：${raw}`);
        continue;
      }
      if (url.origin !== SITE_ORIGIN || !targetFile(dist, url.pathname)) {
        errors.push(`/sitemap-0.xml 指向无效站内页面：${raw}`);
      } else {
        sitemapUrls.add(url.href);
      }
    }
    for (const pageUrl of pageUrls) {
      if (!sitemapUrls.has(pageUrl)) errors.push(`/sitemap-0.xml 遗漏页面：${pageUrl}`);
    }
    for (const sitemapUrl of sitemapUrls) {
      if (!pageUrls.has(sitemapUrl)) errors.push(`/sitemap-0.xml 包含不应收录的页面：${sitemapUrl}`);
    }
  }

  const compareArticleUrls = (label, urls) => {
    const actual = new Set(urls);
    for (const articleUrl of articleUrls) {
      if (!actual.has(articleUrl)) errors.push(`${label} 遗漏文章：${articleUrl}`);
    }
    for (const url of actual) {
      if (!articleUrls.has(url)) errors.push(`${label} 包含非文章或无效 URL：${url}`);
    }
  };
  compareArticleUrls('/rss.xml', rssUrls);
  compareArticleUrls('/feed.json', jsonFeedUrls);
  compareArticleUrls('/search-index.json', searchUrls);

  return { errors: [...new Set(errors)], files: files.length };
}

const isMain = process.argv[1]
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const result = checkDist(root);
  if (result.errors.length) {
    console.error(`❌ 构建产物检查失败（${result.errors.length} 项）`);
    for (const error of result.errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log(`✅ 构建产物检查通过：${result.files} 个文件，元数据、结构化数据、站内链接、站点地图与 Feed 均正常`);
  }
}
