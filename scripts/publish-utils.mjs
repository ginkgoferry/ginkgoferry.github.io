import { parseDocument } from 'yaml';
import { canonicalLanguageTag } from '../src/utils/language.mjs';

export const SITE_TIME_ZONE = 'Asia/Shanghai';

/** 固定按站点时区生成 YYYY-MM-DD，保证作者本机与 UTC CI 的结果一致。 */
export function localDateString(date = new Date(), timeZone = SITE_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const value = (type) => parts.find((part) => part.type === type)?.value;
  const year = value('year');
  const month = value('month');
  const day = value('day');
  return `${year}-${month}-${day}`;
}

/** Unicode 文字和数字均保留，其余连续符号折叠为单个连字符。 */
export function slugify(value) {
  const slug = String(value)
    .normalize('NFKC')
    .toLocaleLowerCase('en-US')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `post-${Date.now()}`;
}

export function slugError(value) {
  if (typeof value !== 'string' || !value.trim()) return 'slug 不能为空';
  const slug = value.normalize('NFC');
  if (slug !== slug.trim()) return 'slug 首尾不能有空白';
  if (slug.length > 120) return 'slug 不能超过 120 个字符';
  if (slug === '.' || slug === '..' || /[\/\\\u0000-\u001f\u007f-\u009f]/u.test(slug)) {
    return 'slug 不能包含路径分隔符、控制字符或相对路径';
  }
  return null;
}

export function normalizeTaxonomy(values) {
  const seen = new Set();
  const normalized = [];
  for (const raw of values) {
    const value = String(raw).normalize('NFC').trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (!seen.has(key)) normalized.push(value);
    seen.add(key);
  }
  return normalized;
}

export function taxonomyError(value) {
  if (typeof value !== 'string' || !value.trim()) return '不能为空';
  const normalized = value.normalize('NFC').trim();
  if (normalized.length > 80) return '不能超过 80 个字符';
  if (normalized === '.' || normalized === '..') return '不能使用相对路径名称';
  if (/[\/\\\u0000-\u001f\u007f-\u009f]/u.test(normalized)) return '不能包含路径分隔符或控制字符';
  return null;
}

export function validCalendarDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

/** CLI 参数只在这里解析，未知选项、缺值和冲突都明确报错。 */
export function parsePublishArgs(argv) {
  const files = [];
  const opts = {
    tags: [],
    push: false,
    commit: false,
    force: false,
    draft: false,
    category: '',
  };
  const provided = new Set();
  const errors = [];
  let help = false;
  let positionalOnly = false;

  const take = (args, index, option, allowEmpty = false) => {
    const value = args[index + 1];
    if (value === undefined || (!allowEmpty && !value) || value.startsWith('--')) {
      errors.push(`${option} 缺少参数值`);
      return { value: '', consumed: 0 };
    }
    return { value, consumed: 1 };
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (positionalOnly) {
      files.push(arg);
      continue;
    }
    if (arg === '--') {
      positionalOnly = true;
      continue;
    }
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--push') {
      if (provided.has('push')) errors.push('--push 不能重复使用');
      provided.add('push');
      opts.push = true;
      continue;
    }
    if (arg === '--commit') {
      if (provided.has('commit')) errors.push('--commit 不能重复使用');
      provided.add('commit');
      opts.commit = true;
      continue;
    }
    if (arg === '--force') {
      if (provided.has('force')) errors.push('--force 不能重复使用');
      provided.add('force');
      opts.force = true;
      continue;
    }
    if (arg === '--draft' || arg === '--no-draft') {
      if (provided.has('draft')) errors.push('--draft 与 --no-draft 不能重复或同时使用');
      provided.add('draft');
      opts.draft = arg === '--draft';
      continue;
    }

    const optionMap = {
      '--tags': 'tags',
      '--title': 'title',
      '--description': 'description',
      '--lang': 'lang',
      '--slug': 'slug',
      '--date': 'pubDate',
      '--category': 'category',
    };
    const key = optionMap[arg];
    if (key) {
      const { value, consumed } = take(
        argv,
        i,
        arg,
        key === 'category' || key === 'tags',
      );
      i += consumed;
      if (!consumed) continue;
      if (provided.has(key)) errors.push(`${arg} 不能重复使用`);
      provided.add(key);
      if (key === 'tags') opts.tags = normalizeTaxonomy(value.split(/[,，]/));
      else if (key === 'pubDate') opts.date = value;
      else opts[key] = value;
      continue;
    }
    if (arg.startsWith('-')) {
      errors.push(`未知选项：${arg}`);
      continue;
    }
    files.push(arg);
  }

  if (opts.slug) {
    const error = slugError(opts.slug);
    if (error) errors.push(error);
    else opts.slug = opts.slug.normalize('NFC');
  }
  if (opts.date && !validCalendarDate(opts.date)) {
    errors.push(`日期无效：${opts.date}（应为真实的 YYYY-MM-DD）`);
  }
  if (opts.category) {
    opts.category = opts.category.normalize('NFC').trim();
    const error = taxonomyError(opts.category);
    if (error) errors.push(`分类${error}`);
  }
  if (opts.tags.length > 20) errors.push('每篇文章最多使用 20 个标签');
  for (const tag of opts.tags) {
    const error = taxonomyError(tag);
    if (error) errors.push(`标签“${tag}”${error}`);
  }
  if (opts.title !== undefined) {
    opts.title = opts.title.normalize('NFC').trim();
    if (!opts.title || opts.title.length > 120) {
      errors.push('title 应为 1–120 个字符');
    }
  }
  if (opts.description) {
    opts.description = opts.description.normalize('NFC').trim();
    if (opts.description.length < 10 || opts.description.length > 240) {
      errors.push('description 应为 10–240 个字符');
    }
  }
  if (opts.lang) {
    const canonical = canonicalLanguageTag(opts.lang);
    if (!canonical) {
      errors.push(`语言标签无效：${opts.lang}（应为 BCP 47，如 zh-CN 或 en-US）`);
    } else {
      opts.lang = canonical;
    }
  }
  if (opts.commit && opts.push) errors.push('--commit 与 --push 不能同时使用');
  if (files.length > 1
    && (provided.has('slug') || provided.has('title') || provided.has('description'))) {
    errors.push('批量发布时不能使用 --slug、--title 或 --description；请逐篇指定');
  }

  return { files, opts, provided, errors, help };
}

/**
 * 找出 Markdown 图片。兼容以下写法：
 *   ![alt](image.png)
 *   ![alt](image with spaces.png)
 *   ![alt](<image with spaces.png> "title")
 *
 * 路径中的一层括号也可以保留，例如 screenshot (1).png。
 */
export function findMarkdownImages(source) {
  const masked = maskMarkdownCode(source);
  const images = [];
  for (let start = 0; start < masked.length - 3; start += 1) {
    if (masked[start] !== '!' || masked[start + 1] !== '[' || isEscaped(masked, start)) continue;
    let bracketDepth = 1;
    let altEnd = start + 2;
    while (altEnd < masked.length && bracketDepth > 0) {
      if (!isEscaped(masked, altEnd)) {
        if (masked[altEnd] === '[') bracketDepth += 1;
        else if (masked[altEnd] === ']') bracketDepth -= 1;
      }
      if (bracketDepth > 0) altEnd += 1;
    }
    if (masked[altEnd] !== ']' || masked[altEnd + 1] !== '(') continue;

    const closing = inlineDestinationEnd(masked, altEnd + 1);
    if (closing === -1) continue;
    const end = closing + 1;

    const full = source.slice(start, end);
    const alt = source.slice(start + 2, altEnd);
    let inner = source.slice(altEnd + 2, end - 1).trim();
    let destination;

    if (inner.startsWith('<')) {
      const angleEnd = inner.indexOf('>');
      if (angleEnd === -1) continue;
      destination = inner.slice(1, angleEnd);
    } else {
      // Markdown 的可选标题只在路径后以空白 + 引号出现。
      inner = inner.replace(/\s+(?:"[^"]*"|'[^']*'|\([^)]*\))\s*$/, '');
      destination = inner.trim();
    }

    if (!destination) continue;
    images.push({
      full,
      alt,
      destination: destination.replace(/\\([\\()<> ])/g, '$1'),
      index: start,
    });
    start = end - 1;
  }

  return images;
}

/** Find ordinary inline Markdown links outside code (images are excluded). */
export function findMarkdownLinks(source) {
  const masked = maskMarkdownCode(source);
  const links = [];
  for (let start = 0; start < masked.length - 2; start += 1) {
    if (masked[start] !== '[' || masked[start - 1] === '!' || isEscaped(masked, start)) continue;
    let bracketDepth = 1;
    let labelEnd = start + 1;
    while (labelEnd < masked.length && bracketDepth > 0) {
      if (!isEscaped(masked, labelEnd)) {
        if (masked[labelEnd] === '[') bracketDepth += 1;
        else if (masked[labelEnd] === ']') bracketDepth -= 1;
      }
      if (bracketDepth > 0) labelEnd += 1;
    }
    if (masked[labelEnd] !== ']' || masked[labelEnd + 1] !== '(') continue;

    const closing = inlineDestinationEnd(masked, labelEnd + 1);
    if (closing === -1) continue;
    const end = closing + 1;

    let inner = source.slice(labelEnd + 2, end - 1).trim();
    let destination;
    if (inner.startsWith('<')) {
      const angleEnd = inner.indexOf('>');
      if (angleEnd === -1) continue;
      destination = inner.slice(1, angleEnd);
    } else {
      inner = inner.replace(/\s+(?:"[^"]*"|'[^']*'|\([^)]*\))\s*$/, '');
      destination = inner.trim();
    }
    if (!destination) continue;
    links.push({
      full: source.slice(start, end),
      label: source.slice(start + 1, labelEnd),
      destination: destination.replace(/\\([\\()<> ])/g, '$1'),
      index: start,
    });
    start = end - 1;
  }
  return links;
}

/** Replace Markdown code with spaces while preserving source offsets/newlines. */
export function maskMarkdownCode(source) {
  const output = source.split('');
  const hide = (start, end) => {
    for (let i = start; i < end; i += 1) {
      if (output[i] !== '\n' && output[i] !== '\r') output[i] = ' ';
    }
  };
  let fence = null;
  for (const match of source.matchAll(/.*(?:\r?\n|$)/g)) {
    if (!match[0]) continue;
    const start = match.index;
    const end = start + match[0].length;
    const line = match[0].replace(/\r?\n$/, '');
    if (fence) {
      hide(start, end);
      const close = line.match(/^ {0,3}(`+|~+)[ \t]*$/);
      if (close && close[1][0] === fence.char && close[1].length >= fence.length) {
        fence = null;
      }
      continue;
    }
    const open = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
      fence = { char: open[1][0], length: open[1].length };
      hide(start, end);
      continue;
    }

    let cursor = start;
    const lineEnd = start + line.length;
    while (cursor < lineEnd) {
      if (source[cursor] !== '`' || isEscaped(source, cursor)) {
        cursor += 1;
        continue;
      }
      let runEnd = cursor;
      while (source[runEnd] === '`') runEnd += 1;
      const ticks = source.slice(cursor, runEnd);
      let close = source.indexOf(ticks, runEnd);
      while (close !== -1
        && (source[close - 1] === '`' || source[close + ticks.length] === '`')) {
        close = source.indexOf(ticks, close + 1);
      }
      if (close === -1 || close >= lineEnd) {
        cursor = runEnd;
        continue;
      }
      hide(cursor, close + ticks.length);
      cursor = close + ticks.length;
    }
  }
  return output.join('');
}

function isEscaped(source, index) {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && source[i] === '\\'; i -= 1) slashes += 1;
  return slashes % 2 === 1;
}

/** Find an inline link/image's outer `)` while ignoring parentheses in titles. */
function inlineDestinationEnd(source, openIndex) {
  let depth = 0;
  let quote = null;
  let angle = false;
  for (let index = openIndex; index < source.length; index += 1) {
    const character = source[index];
    if (isEscaped(source, index)) continue;
    if (angle) {
      if (character === '>') angle = false;
      continue;
    }
    if (quote) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '<' && depth === 1) {
      angle = true;
      continue;
    }
    if ((character === '"' || character === "'")
      && depth === 1
      && /\s/.test(source[index - 1] ?? '')) {
      quote = character;
      continue;
    }
    if (character === '(') depth += 1;
    else if (character === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function headingText(value) {
  let visible = value;
  const replacements = [
    ...findMarkdownImages(value).map((image) => ({
      start: image.index,
      end: image.index + image.full.length,
      value: image.alt,
    })),
    ...findMarkdownLinks(value).map((link) => ({
      start: link.index,
      end: link.index + link.full.length,
      value: link.label,
    })),
  ].sort((a, b) => b.start - a.start);
  for (const replacement of replacements) {
    visible = visible.slice(0, replacement.start)
      + replacement.value
      + visible.slice(replacement.end);
  }
  return visible
    .replace(/<[^>]+>/g, '')
    .replace(/[`*_~]/g, '')
    .replace(/\\([\\`*{}\[\]()#+\-.!_>])/g, '$1')
    .trim();
}

/** Find the first real H1 outside fenced/inline code and return its source range. */
export function firstMarkdownH1(source) {
  const masked = maskMarkdownCode(source);
  const lines = [...masked.matchAll(/.*(?:\r?\n|$)/g)].filter((match) => match[0]);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const plain = line[0].replace(/\r?\n$/, '');
    const atx = plain.match(/^ {0,3}#[ \t]+/);
    if (atx) {
      const original = source.slice(line.index, line.index + plain.length);
      const raw = original.slice(atx[0].length).replace(/[ \t]+#+[ \t]*$/, '');
      const title = headingText(raw);
      if (title) return { title, start: line.index, end: line.index + line[0].length };
    }

    const next = lines[i + 1];
    if (!plain.trim() || !next) continue;
    const underline = next[0].replace(/\r?\n$/, '');
    if (!/^ {0,3}=+[ \t]*$/.test(underline) || /^ {4}/.test(plain)) continue;
    const original = source.slice(line.index, line.index + plain.length);
    const title = headingText(original);
    if (title) {
      return { title, start: line.index, end: next.index + next[0].length };
    }
  }
  return null;
}

function frontmatterDocument(frontmatter) {
  const newline = frontmatter.includes('\r\n') ? '\r\n' : '\n';
  const match = frontmatter.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n)?$/);
  if (!match) {
    throw new Error('无法更新格式不正确的 frontmatter');
  }
  const document = parseDocument(match[1], { prettyErrors: false, uniqueKeys: true });
  if (document.errors.length) throw new Error(`frontmatter YAML 无效：${document.errors[0].message}`);
  const data = document.toJS();
  if (data !== null && (typeof data !== 'object' || Array.isArray(data))) {
    throw new Error('frontmatter 顶层必须是对象');
  }
  return { document, data: data ?? {}, newline };
}

export function parseFrontmatter(frontmatter) {
  return frontmatterDocument(frontmatter).data;
}

export function formatFrontmatter(data, newline = '\n') {
  const document = parseDocument('');
  document.contents = document.createNode(data);
  const yaml = document.toString({ lineWidth: 0 }).trimEnd().replace(/\n/g, newline);
  return `---${newline}${yaml}${newline}---${newline}`;
}

/** 更新已有 YAML frontmatter 的顶层字段；null 表示删除字段。 */
export function updateFrontmatter(frontmatter, updates) {
  const { document, newline } = frontmatterDocument(frontmatter);

  for (const [key, value] of Object.entries(updates)) {
    if (value === null) document.delete(key);
    else document.set(key, value);
  }
  const yaml = document.toString({ lineWidth: 0 }).trimEnd().replace(/\n/g, newline);
  return `---${newline}${yaml}${newline}---${newline}`;
}
