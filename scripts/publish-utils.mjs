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
  if (slug === '.' || slug === '..' || /[\/\\\u0000-\u001f]/u.test(slug)) {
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
    const key = value.toLocaleLowerCase();
    if (!seen.has(key)) normalized.push(value);
    seen.add(key);
  }
  return normalized;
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
      opts.push = true;
      continue;
    }
    if (arg === '--commit') {
      opts.commit = true;
      continue;
    }
    if (arg === '--force') {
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
      const { value, consumed } = take(argv, i, arg, key === 'category');
      i += consumed;
      if (!consumed) continue;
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
    if (/[\/\\\u0000-\u001f]/u.test(opts.category)) {
      errors.push('分类不能包含路径分隔符或控制字符');
    }
  }
  if (opts.description) {
    opts.description = opts.description.normalize('NFC').trim();
    if (Array.from(opts.description).length < 10 || Array.from(opts.description).length > 240) {
      errors.push('description 应为 10–240 个字符');
    }
  }
  if (opts.lang && !/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(opts.lang)) {
    errors.push(`语言标签无效：${opts.lang}（应为 BCP 47，如 zh-CN 或 en-US）`);
  }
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
  const pattern = /!\[([^\]]*)\]\(\s*(<[^>]+>|[^\r\n]*(?:\([^()\r\n]*\)[^()\r\n]*)?)\s*\)/g;
  const images = [];

  for (const match of source.matchAll(pattern)) {
    let inner = match[2].trim();
    let destination;

    if (inner.startsWith('<')) {
      const end = inner.indexOf('>');
      if (end === -1) continue;
      destination = inner.slice(1, end);
    } else {
      // Markdown 的可选标题只在路径后以空白 + 引号出现。
      inner = inner.replace(/\s+(?:"[^"]*"|'[^']*')\s*$/, '');
      destination = inner.trim();
    }

    if (!destination) continue;
    images.push({ full: match[0], alt: match[1], destination });
  }

  return images;
}

/** 更新已有 YAML frontmatter 的顶层字段；null 表示删除字段。 */
export function updateFrontmatter(frontmatter, updates) {
  const newline = frontmatter.includes('\r\n') ? '\r\n' : '\n';
  const lines = frontmatter.replace(/\r?\n$/, '').split(/\r?\n/);

  if (lines[0] !== '---' || lines.at(-1) !== '---') {
    throw new Error('无法更新格式不正确的 frontmatter');
  }

  for (const [key, value] of Object.entries(updates)) {
    const index = lines.findIndex((line, i) => i > 0 && line.startsWith(`${key}:`));

    if (value === null) {
      if (index !== -1) lines.splice(index, 1);
    } else if (index !== -1) {
      lines[index] = `${key}: ${value}`;
    } else {
      lines.splice(lines.length - 1, 0, `${key}: ${value}`);
    }
  }

  return `${lines.join(newline)}${newline}`;
}
