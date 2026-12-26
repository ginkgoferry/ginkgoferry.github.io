#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { canonicalLanguageTag } from '../src/utils/language.mjs';
import {
  findMarkdownImages,
  findMarkdownLinks,
  maskMarkdownCode,
  parseFrontmatter,
  taxonomyError,
  validCalendarDate,
} from './publish-utils.mjs';

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(dir, entry.name);
    return entry.isDirectory() ? walk(target) : [target];
  });
}

function images(source) {
  const markdown = findMarkdownImages(source).map((image) => ({
    destination: image.destination,
    alt: image.alt,
  }));
  const masked = maskMarkdownCode(source);
  const html = [...masked.matchAll(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)].map((match) => {
    const tag = source.slice(match.index, match.index + match[0].length);
    return {
      destination: htmlAttribute(tag, 'src') ?? '',
      alt: htmlAttribute(tag, 'alt'),
    };
  });
  return [...markdown, ...html].filter((image) => Boolean(image.destination));
}

function htmlAttribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

function isGenericImageAlt(value) {
  return /^(?:image|img|screen(?:shot)?|截图|截屏)(?:[\s_.-]|\d|$)/i.test(value.trim());
}

function frontmatter(source) {
  const match = source.match(/^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
  if (!match) return null;
  return { raw: match[0], data: parseFrontmatter(match[0]) };
}

function withoutQueryOrHash(value) {
  return value.split(/[?#]/, 1)[0];
}

function decodePath(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function decodeEntities(value) {
  return value
    .replace(/&#(x[\da-f]+|\d+);?/gi, (_whole, encoded) => {
      const hex = encoded[0].toLowerCase() === 'x';
      const point = Number.parseInt(hex ? encoded.slice(1) : encoded, hex ? 16 : 10);
      try {
        return String.fromCodePoint(point);
      } catch {
        return '\uFFFD';
      }
    })
    .replace(/&colon;?/gi, ':')
    .replace(/&amp;?/gi, '&');
}

function unsafeProtocol(value, kind) {
  const compact = decodeEntities(value).trim().replace(/[\u0000-\u0020]+/g, '');
  if (!compact || compact.startsWith('/') || compact.startsWith('#')) return null;
  const scheme = compact.match(/^([a-z][a-z\d+.-]*):/i)?.[1]?.toLowerCase();
  if (!scheme) return null;
  const allowed = kind === 'image'
    ? new Set(['http', 'https'])
    : new Set(['http', 'https', 'mailto', 'tel']);
  if (kind === 'image' && scheme === 'data') {
    return /^data:image\/(?:avif|gif|jpeg|png|svg\+xml|webp)(?:[;,]|$)/i.test(compact)
      ? null
      : scheme;
  }
  return allowed.has(scheme) ? null : scheme;
}

function linkDestinations(source) {
  const markdown = findMarkdownLinks(source).map((link) => link.destination);
  const masked = maskMarkdownCode(source);
  const html = [...masked.matchAll(/<[a-z][^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi)]
    .map((match) => match[1] ?? match[2] ?? match[3] ?? '');
  const definitions = [...masked.matchAll(/^ {0,3}\[[^\]]+\]:\s*(?:<([^>]+)>|(\S+))/gm)]
    .map((match) => match[1] ?? match[2] ?? '');
  return [...markdown, ...html, ...definitions].filter(Boolean);
}

export function checkContent(root) {
  const postsDir = path.join(root, 'src/content/posts');
  const publicDir = path.join(root, 'public');
  const posts = walk(postsDir).filter((file) => /\.(md|mdx)$/i.test(file));
  const errors = [];
  const slugs = new Map();
  const titles = new Map();
  const categories = new Map();
  const tags = new Map();

  const rememberTaxonomy = (map, value, kind, relative) => {
    const key = value.normalize('NFC').toLowerCase();
    const previous = map.get(key);
    if (previous && previous.value !== value) {
      errors.push(`${kind}写法不一致：${previous.relative} 的“${previous.value}”与 ${relative} 的“${value}”`);
    } else if (!previous) {
      map.set(key, { value, relative });
    }
  };

  for (const post of posts) {
    const relative = path.relative(postsDir, post);
    const rawSlug = relative.replace(/\.(md|mdx)$/i, '');
    if (rawSlug !== rawSlug.normalize('NFC')) {
      errors.push(`${relative} 的文件名不是 NFC Unicode 形式`);
    }
    const slugSegments = rawSlug.split(path.sep);
    if (slugSegments.some((segment) => !segment || segment === '.' || segment === '..'
      || /[\\\u0000-\u001f\u007f-\u009f]/u.test(segment))) {
      errors.push(`${relative} 含有不安全的 URL 路径段`);
    }
    const slug = rawSlug.normalize('NFC').toLowerCase();
    const existing = slugs.get(slug);
    if (existing) {
      errors.push(`slug 冲突：${existing} 与 ${relative}`);
    } else {
      slugs.set(slug, relative);
    }

    const source = fs.readFileSync(post, 'utf8').replace(/^\uFEFF/, '');
    let metadata = null;
    try {
      metadata = frontmatter(source);
    } catch (error) {
      errors.push(`${relative} 的 ${error.message}`);
    }
    if (!metadata) errors.push(`${relative} 缺少有效 frontmatter`);
    const data = metadata?.data ?? {};
    const body = source.slice(metadata?.raw.length ?? 0).trim();
    if (!body) errors.push(`${relative} 的正文为空`);
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    if (!title || title.length > 120) {
      errors.push(`${relative} 缺少有效 title`);
    } else {
      const titleKey = title.normalize('NFC').trim().toLowerCase();
      const existingTitle = titles.get(titleKey);
      if (existingTitle) {
        errors.push(`标题重复：${existingTitle} 与 ${relative}（${title}）`);
      } else {
        titles.set(titleKey, relative);
      }
    }

    const pubDate = typeof data.pubDate === 'string' ? data.pubDate : '';
    const updatedDate = typeof data.updatedDate === 'string' ? data.updatedDate : '';
    if (!pubDate || !validCalendarDate(pubDate)) {
      errors.push(`${relative} 的 pubDate 无效（应为真实的 YYYY-MM-DD）`);
    }
    if (updatedDate && !validCalendarDate(updatedDate)) {
      errors.push(`${relative} 的 updatedDate 无效（应为真实的 YYYY-MM-DD）`);
    } else if (updatedDate && pubDate && validCalendarDate(pubDate) && updatedDate < pubDate) {
      errors.push(`${relative} 的 updatedDate ${updatedDate} 早于 pubDate ${pubDate}`);
    }

    if (data.description !== undefined
      && (typeof data.description !== 'string'
        || data.description.trim().length < 10
        || data.description.trim().length > 240)) {
      errors.push(`${relative} 的 description 应为 10–240 个字符`);
    }
    if (data.lang !== undefined && !canonicalLanguageTag(data.lang)) {
      errors.push(`${relative} 的 lang 不是有效语言标签`);
    }
    if (data.category !== undefined) {
      if (typeof data.category !== 'string' || taxonomyError(data.category)) {
        errors.push(`${relative} 的 category 无效`);
      } else {
        rememberTaxonomy(categories, data.category.normalize('NFC').trim(), '分类', relative);
      }
    }
    if (data.tags !== undefined) {
      if (!Array.isArray(data.tags) || data.tags.length > 20) {
        errors.push(`${relative} 的 tags 应为最多 20 项的数组`);
      } else {
        const ownTags = new Set();
        for (const tag of data.tags) {
          if (typeof tag !== 'string' || taxonomyError(tag)) {
            errors.push(`${relative} 含有无效标签`);
            continue;
          }
          const normalized = tag.normalize('NFC').trim();
          const key = normalized.toLowerCase();
          if (ownTags.has(key)) errors.push(`${relative} 的标签重复：${normalized}`);
          ownTags.add(key);
          rememberTaxonomy(tags, normalized, '标签', relative);
        }
      }
    }
    if (data.draft !== undefined && typeof data.draft !== 'boolean') {
      errors.push(`${relative} 的 draft 必须是布尔值`);
    }
    if (data.tocDepth !== undefined && data.tocDepth !== 2 && data.tocDepth !== 3) {
      errors.push(`${relative} 的 tocDepth 只能为 2 或 3`);
    }

    for (const destination of linkDestinations(source)) {
      const protocol = unsafeProtocol(destination, 'link');
      if (protocol) errors.push(`${relative} 使用了不安全的链接协议 ${protocol}: ${destination}`);
    }

    for (const image of images(source)) {
      if (image.alt === undefined) {
        errors.push(`${relative} 的 HTML 图片缺少 alt 属性：${image.destination}`);
      } else if (!image.alt.trim()) {
        errors.push(`${relative} 的图片替代文本为空：${image.destination}`);
      } else if (isGenericImageAlt(image.alt)) {
        errors.push(`${relative} 的图片替代文本缺少描述：${image.alt}`);
      }

      const rawTarget = image.destination;
      const protocol = unsafeProtocol(rawTarget, 'image');
      if (protocol) {
        errors.push(`${relative} 使用了不安全的图片协议 ${protocol}: ${rawTarget}`);
        continue;
      }
      if (/^(?:[a-z]+:)?\/\//i.test(rawTarget) || /^(?:data:|#)/i.test(rawTarget)) continue;
      if (/^[a-z][a-z\d+.-]*:/i.test(rawTarget)) continue;
      const target = decodePath(withoutQueryOrHash(rawTarget));
      const resolved = target.startsWith('/')
        ? path.resolve(publicDir, `.${target}`)
        : path.resolve(path.dirname(post), target);

      const allowedRoot = target.startsWith('/') ? path.resolve(publicDir) : path.resolve(root);
      if (resolved !== allowedRoot && !resolved.startsWith(`${allowedRoot}${path.sep}`)) {
        errors.push(`${relative} 的图片路径超出站点目录：${rawTarget}`);
        continue;
      }

      if (!fs.existsSync(resolved)) {
        errors.push(`${relative} 引用了不存在的图片：${rawTarget}`);
      }
    }
  }

  return { errors, posts: posts.length };
}

const isMain = process.argv[1]
  && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
  const result = checkContent(root);
  if (result.errors.length) {
    console.error(`❌ 内容检查失败（${result.errors.length} 项）`);
    for (const error of result.errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    console.log(`✅ 内容检查通过：${result.posts} 篇文章`);
  }
}
