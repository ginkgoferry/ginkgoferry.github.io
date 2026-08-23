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
    if (item.date_modified < item.date_published) errors.push(`${label} 的修改日期早于发布日期`);
    if (!Array.isArray(item.tags)) errors.push(`${label} 的 tags 不是数组`);
    if (typeof item.language !== 'string' || !item.language) {
      errors.push(`${label} 缺少 language`);
    }
    if (item.content_html) {
      for (const [, attr, value] of item.content_html.matchAll(/\b(src|href)="([^"]+)"/g)) {
        try {
          new URL(value);
        } catch {
          errors.push(`${label} 的 content_html 含相对 ${attr}：${value}`);
        }
      }
    }
  });
  return errors;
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
  if (!Number.isInteger(posting.wordCount) || posting.wordCount < 1 || !/^PT\d+M$/.test(posting.timeRequired ?? '')) {
    return 'BlogPosting 字数或阅读时长无效';
  }
  if (!nodes.some((node) => node?.['@type'] === 'BreadcrumbList')) {
    return '缺少 BreadcrumbList 结构化数据';
  }
  return null;
}

export function checkDist(root) {
  const dist = path.join(root, 'dist');
  const errors = [];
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
  }

  const jsonFeedFile = path.join(dist, 'feed.json');
  if (!fs.existsSync(jsonFeedFile)) {
    errors.push('缺少 Feed：/feed.json');
  } else {
    for (const error of jsonFeedErrors(fs.readFileSync(jsonFeedFile, 'utf8'))) {
      errors.push(`/feed.json ${error}`);
    }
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
      if (!/<html\b[^>]*\blang=["'][^"']+["']/i.test(source)) {
        errors.push(`${relative} 缺少页面语言`);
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
      // #anchor 及 data URL 内部经过编码的 %23anchor 都不是文件引用。
      if (/^(?:[a-z]+:|\/\/|#|%23|data:)/i.test(raw)) continue;
      const url = new URL(raw, base);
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
    for (const [, raw] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      let url;
      try {
        url = new URL(raw);
      } catch {
        errors.push(`/sitemap-0.xml 包含无效 URL：${raw}`);
        continue;
      }
      if (url.origin !== SITE_ORIGIN || !targetFile(dist, url.pathname)) {
        errors.push(`/sitemap-0.xml 指向无效站内页面：${raw}`);
      }
    }
  }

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
