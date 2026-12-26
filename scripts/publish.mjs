#!/usr/bin/env node
// 拖拽发布：把 Typora / Markdown 笔记转换成站内文章。
//
// 用法（在终端里敲 `npm run publish -- ` 后把 .md 文件拖进窗口即可）：
//   npm run publish -- ~/Notes/xxx.md                     转换并写入 src/content/posts/
//   npm run publish -- ~/Notes/xxx.md --tags '操作系统,并发'  带标签
//   npm run publish -- ~/Notes/xxx.md --category '操作系统'   主分类（/categories/ 书架）
//   npm run publish -- ~/Notes/xxx.md --description '文章摘要' 卡片、搜索与 SEO 摘要
//   npm run publish -- ~/Notes/xxx.md --lang en-US        覆盖默认的中文语言标签
//   npm run publish -- ~/Notes/xxx.md --title '标题'        指定标题（默认取首个 # 或文件名）
//   npm run publish -- ~/Notes/xxx.md --force --no-draft   覆盖草稿并改为正式发布
//   npm run publish -- ~/Notes/xxx.md --commit            只创建本地 commit，不 push
//   npm run publish -- ~/Notes/xxx.md --push              转换后 git add/commit/push 上线
//
// 它会自动处理：
//   - Typora 的绝对路径图片（含文件名里的窄空格）→ 拷进 public/images/<slug>/ 并改写引用
//   - PNG/JPEG 自动转 WebP（依赖 sharp，转不了就原样保留）
//   - > [!NOTE] 等标准 callout 原样保留，交由站内手绘便签样式渲染
//   - 生成 frontmatter（title/pubDate/tags；分享卡片和 SEO 用标题）

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { canonicalLanguageTag } from '../src/utils/language.mjs';
import {
  findMarkdownImages,
  firstMarkdownH1,
  formatFrontmatter,
  localDateString,
  maskMarkdownCode,
  parsePublishArgs,
  parseFrontmatter,
  slugify,
  taxonomyError,
  updateFrontmatter,
  validCalendarDate,
} from './publish-utils.mjs';

// 可选依赖：装了 sharp 就把 PNG/JPEG 转成 WebP，体积大约降到 1/5
let sharp = null;
try {
  sharp = (await import('sharp')).default;
} catch {
  console.warn('⚠️ 未安装 sharp，图片将保持原格式（npm install -D sharp 即可启用 WebP 转换）');
}

// 测试可把输出定向到临时站点；日常运行始终使用仓库根目录。
const ROOT = process.env.BLOG_PUBLISH_ROOT
  ? path.resolve(process.env.BLOG_PUBLISH_ROOT)
  : path.resolve(fileURLToPath(new URL('..', import.meta.url)));

function metadataErrors(data) {
  const errors = [];
  if (typeof data.title !== 'string' || !data.title.trim() || data.title.trim().length > 120) {
    errors.push('title 应为 1–120 个字符');
  }
  if (data.description !== undefined
    && (typeof data.description !== 'string'
      || data.description.trim().length < 10
      || data.description.trim().length > 240)) {
    errors.push('description 应为 10–240 个字符');
  }
  if (data.lang !== undefined && !canonicalLanguageTag(data.lang)) {
    errors.push('lang 不是有效的 BCP 47 语言标签');
  }
  if (typeof data.pubDate !== 'string' || !validCalendarDate(data.pubDate)) {
    errors.push('pubDate 应为真实的 YYYY-MM-DD');
  }
  if (data.updatedDate !== undefined
    && (typeof data.updatedDate !== 'string' || !validCalendarDate(data.updatedDate))) {
    errors.push('updatedDate 应为真实的 YYYY-MM-DD');
  } else if (data.updatedDate && data.updatedDate < data.pubDate) {
    errors.push('updatedDate 不能早于 pubDate');
  }
  if (data.category !== undefined
    && (typeof data.category !== 'string' || taxonomyError(data.category))) {
    errors.push('category 无效');
  }
  if (data.tags !== undefined) {
    if (!Array.isArray(data.tags) || data.tags.length > 20) {
      errors.push('tags 应为最多 20 项的数组');
    } else {
      const seen = new Set();
      for (const tag of data.tags) {
        if (typeof tag !== 'string' || taxonomyError(tag)) {
          errors.push('tags 含无效标签');
          continue;
        }
        const key = tag.normalize('NFC').trim().toLowerCase();
        if (seen.has(key)) errors.push(`tags 含重复标签：${tag}`);
        seen.add(key);
      }
    }
  }
  if (data.draft !== undefined && typeof data.draft !== 'boolean') {
    errors.push('draft 必须是布尔值');
  }
  if (data.tocDepth !== undefined && data.tocDepth !== 2 && data.tocDepth !== 3) {
    errors.push('tocDepth 只能为 2 或 3');
  }
  return errors;
}

// ---------- 参数 ----------
const { files, opts, provided, errors, help } = parsePublishArgs(process.argv.slice(2));
if (help) {
  console.log('用法: npm run publish -- <笔记.md> [--title 标题] [--description 摘要] [--lang zh-CN] [--slug url名] [--tags a,b] [--category 分类] [--date YYYY-MM-DD] [--draft | --no-draft] [--commit | --push] [--force]');
  process.exit(0);
}
if (errors.length) {
  for (const error of errors) console.error(`❌ ${error}`);
  process.exit(1);
}
if (files.length === 0) {
  console.error('❌ 把 .md 文件拖进来：npm run publish -- <笔记.md>');
  process.exit(1);
}

// ---------- 转换单篇 ----------
let failed = false;
for (const file of files) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    console.error(`❌ 找不到文件：${abs}`);
    failed = true;
    continue;
  }
  if (!fs.statSync(abs).isFile() || !/\.(?:md|markdown)$/i.test(abs)) {
    console.error(`❌ 只支持 Markdown 文件：${abs}`);
    failed = true;
    continue;
  }
  let src = fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');

  // 已有 frontmatter 就原样保留，只转换正文
  let existingFm = '';
  let existingData = {};
  if (/^---[ \t]*\r?\n/.test(src)) {
    const m = src.match(/^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n)?/);
    if (m) {
      existingFm = m[0];
      src = src.slice(m[0].length);
      try {
        existingData = parseFrontmatter(existingFm);
      } catch (error) {
        console.error(`❌ ${path.basename(abs)} 的 ${error.message}`);
        failed = true;
        continue;
      }
    }
  }

  const base = path.basename(abs, path.extname(abs));
  const slug = opts.slug ?? slugify(base);
  const postsDir = path.join(ROOT, 'src/content/posts');
  const postPath = path.resolve(postsDir, `${slug}.md`);
  if (!postPath.startsWith(`${path.resolve(postsDir)}${path.sep}`)) {
    console.error(`❌ slug 超出文章目录：${slug}`);
    failed = true;
    continue;
  }
  const overwriting = fs.existsSync(postPath);
  if (overwriting && !opts.force) {
    console.error(`❌ 已存在 ${path.relative(ROOT, postPath)}，要覆盖请加 --force，或换 --slug`);
    failed = true;
    continue;
  }

  // 覆盖时以目标文章的元数据为基线：拖入的新笔记即使没有 frontmatter，
  // 也不能悄悄清空原发布日期、分类、标签或自定义字段。
  let targetFm = '';
  let targetData = {};
  if (overwriting) {
    const targetSource = fs.readFileSync(postPath, 'utf8').replace(/^\uFEFF/, '');
    const targetMatch = targetSource.match(
      /^---[ \t]*\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n)?/,
    );
    if (targetMatch) {
      targetFm = targetMatch[0];
      try {
        targetData = parseFrontmatter(targetFm);
      } catch (error) {
        console.error(`❌ 目标文章 ${path.relative(ROOT, postPath)} 的 ${error.message}`);
        failed = true;
        continue;
      }
    }
  }
  const preservedData = { ...targetData, ...existingData };

  // 标题：--title > 源/目标 frontmatter > 首个一级标题 > 文件名
  const fmTitle = typeof preservedData.title === 'string' ? preservedData.title.trim() : '';
  let title = opts.title || fmTitle;
  const h1 = firstMarkdownH1(src);
  if (!title && h1) {
    title = h1.title;
  }
  if (!title) title = base.normalize('NFC').trim();
  if (!title || title.length > 120) {
    console.error(`❌ 标题应为 1–120 个字符：${title || '（空）'}`);
    failed = true;
    continue;
  }
  // 页面会渲染 frontmatter 标题；正文里的 H1 会破坏标题层级，统一移除。
  if (h1) src = src.slice(0, h1.start) + src.slice(h1.end);

  // 在任何图片复制之前先确定并验证日期，避免元数据错误留下孤立资源。
  const today = localDateString();
  const existingPubDate = typeof preservedData.pubDate === 'string'
    ? preservedData.pubDate
    : '';
  const pubDate = (opts.date ?? existingPubDate) || today;
  if (!validCalendarDate(pubDate)) {
    console.error(`❌ ${path.basename(abs)} 的 pubDate 无效：${pubDate || '（缺失）'}`);
    failed = true;
    continue;
  }

  let fm;
  let finalData;
  try {
    const baseFm = existingFm || targetFm;
    if (baseFm) {
      // 源 frontmatter 优先；源中没写的字段从目标文章补回。
      const updates = existingFm
        ? Object.fromEntries(
            Object.entries(targetData).filter(([key]) => !(key in existingData)),
          )
        : {};
      if (provided.has('title') || !fmTitle) updates.title = title;
      if (provided.has('description')) updates.description = opts.description;
      if (provided.has('lang')) updates.lang = opts.lang;
      if (provided.has('pubDate') || !existingPubDate) updates.pubDate = pubDate;
      if (provided.has('category')) updates.category = opts.category || null;
      if (provided.has('tags')) updates.tags = opts.tags;
      if (provided.has('draft')) updates.draft = opts.draft;
      if (overwriting) updates.updatedDate = today >= pubDate ? today : null;
      fm = updateFrontmatter(baseFm, updates);
      finalData = { ...preservedData, ...updates };
      for (const [key, value] of Object.entries(finalData)) {
        if (value === null) delete finalData[key];
      }
    } else {
      finalData = {
        title,
        ...(opts.description ? { description: opts.description } : {}),
        ...(opts.lang ? { lang: opts.lang } : {}),
        pubDate,
        ...(overwriting && today >= pubDate ? { updatedDate: today } : {}),
        ...(opts.category ? { category: opts.category } : {}),
        tags: opts.tags,
        ...(opts.draft ? { draft: true } : {}),
      };
      fm = formatFrontmatter(finalData);
    }
  } catch (error) {
    console.error(`❌ ${path.basename(abs)} 的 frontmatter 无法更新：${error.message}`);
    failed = true;
    continue;
  }
  const invalidMetadata = metadataErrors(finalData);
  if (invalidMetadata.length) {
    for (const error of invalidMetadata) {
      console.error(`❌ ${path.basename(abs)} 的 ${error}`);
    }
    failed = true;
    continue;
  }

  // ---------- 图片迁移 ----------
  const imgDir = path.join(ROOT, 'public/images', slug);
  const seen = new Map(); // 源路径 -> 站内名
  let n = 0;
  let webpCount = 0;
  const migrate = async (srcAttr) => {
    if (/^(?:https?:)?\/\//i.test(srcAttr) || srcAttr.startsWith('/images/')) return null;
    if (/^[a-z][a-z\d+.-]*:/i.test(srcAttr) && !srcAttr.toLowerCase().startsWith('file:')) return null;
    let local;
    try {
      local = srcAttr.toLowerCase().startsWith('file:')
        ? fileURLToPath(srcAttr)
        : srcAttr.startsWith('/')
          ? decodeURIComponent(srcAttr).split(/[?#]/, 1)[0]
          : path.resolve(
              path.dirname(abs),
              decodeURIComponent(srcAttr).split(/[?#]/, 1)[0],
            );
    } catch {
      console.warn(`⚠️ 图片路径无法解析，保持原样：${srcAttr}`);
      return null;
    }
    if (!fs.existsSync(local) || !fs.statSync(local).isFile()) {
      console.warn(`⚠️ 图片不存在，保持原样：${srcAttr}`);
      return null;
    }
    if (!seen.has(local)) {
      n += 1;
      fs.mkdirSync(imgDir, { recursive: true });
      const ext = (path.extname(local) || '.png').toLowerCase();
      const convertible = sharp && ['.png', '.jpg', '.jpeg'].includes(ext);
      const name = `img-${String(n).padStart(2, '0')}${convertible ? '.webp' : ext}`;
      const dest = path.join(imgDir, name);
      if (convertible) {
        try {
          await sharp(local).webp({ quality: 80 }).toFile(dest);
          webpCount += 1;
          // 宽图顺手出一张 750w 变体：正文列宽 ~660px，普通屏用小图，Retina 用原图
          try {
            const meta = await sharp(dest).metadata();
            if (meta.width > 900) {
              await sharp(dest).resize({ width: 750 }).webp({ quality: 80 })
                .toFile(path.join(imgDir, `${name.replace(/\.webp$/, '')}@750w.webp`));
            }
          } catch {
            /* 变体失败不影响发布 */
          }
        } catch (err) {
          console.warn(`⚠️ WebP 转换失败，保留原图：${path.basename(local)}（${err.message}）`);
          fs.copyFileSync(local, path.join(imgDir, `img-${String(n).padStart(2, '0')}${ext}`));
          seen.set(local, `img-${String(n).padStart(2, '0')}${ext}`);
          return `/images/${slug}/${seen.get(local)}`;
        }
      } else {
        fs.copyFileSync(local, dest);
      }
      seen.set(local, name);
    }
    return `/images/${slug}/${seen.get(local)}`;
  };

  // HTML/Markdown 图片按原文顺序处理；代码示例里的图片语法不会被误迁移。
  const masked = maskMarkdownCode(src);
  const htmlImages = [...masked.matchAll(/<img\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)]
    .map((match) => ({
      kind: 'html',
      index: match.index,
      full: src.slice(match.index, match.index + match[0].length),
    }));
  const markdownImages = findMarkdownImages(src).map((image) => ({
    kind: 'markdown',
    ...image,
  }));
  const replacements = [];
  for (const image of [...htmlImages, ...markdownImages].sort((a, b) => a.index - b.index)) {
    if (image.kind === 'markdown') {
      const url = await migrate(image.destination);
      if (url) replacements.push({
        start: image.index,
        end: image.index + image.full.length,
        value: `![${image.alt}](${url})`,
      });
      continue;
    }

    const srcMatch = image.full.match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const srcAttr = srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3];
    if (!srcAttr) continue;
    const url = await migrate(srcAttr);
    if (!url) continue;
    const altMatch = image.full.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const alt = (altMatch?.[1] ?? altMatch?.[2] ?? altMatch?.[3] ?? '')
      .replace(/\\/g, '\\\\')
      .replace(/]/g, '\\]');
    replacements.push({
      start: image.index,
      end: image.index + image.full.length,
      value: `![${alt}](${url})`,
    });
  }
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    src = src.slice(0, replacement.start) + replacement.value + src.slice(replacement.end);
  }

  // ---------- 保留标准 callout（NOTE/TIP/IMPORTANT/WARNING/CAUTION） ----------
  // 站内 rehype-callout 插件会把它们渲染为手绘便签块；仅清理非标准自定义标记。
  const calloutMask = maskMarkdownCode(src);
  const calloutRemovals = [];
  const supportedCallouts = new Set(['note', 'tip', 'important', 'warning', 'caution']);
  for (const match of calloutMask.matchAll(/^>\s*\[!([A-Za-z0-9_-]+)\]\s*(?:\r?\n|$)/gm)) {
    if (supportedCallouts.has(match[1].toLowerCase())) continue;
    let end = match.index + match[0].length;
    const blankQuote = calloutMask.slice(end).match(/^>\s*(?:\r?\n|$)/);
    if (blankQuote) end += blankQuote[0].length;
    calloutRemovals.push({ start: match.index, end });
  }
  for (const removal of calloutRemovals.sort((a, b) => b.start - a.start)) {
    src = src.slice(0, removal.start) + src.slice(removal.end);
  }

  fs.mkdirSync(path.dirname(postPath), { recursive: true });
  fs.writeFileSync(postPath, fm + src.replace(/^\n+/, '\n'));

  const finalDraft = finalData.draft === true;
  const finalCategory = typeof finalData.category === 'string' ? finalData.category : '';
  const finalTags = Array.isArray(finalData.tags) ? finalData.tags : [];
  const updateLabel = overwriting && finalData.updatedDate === today
    ? '（已覆盖，标记 updatedDate）'
    : overwriting ? '（已覆盖；发布日期在未来，未写入更早的 updatedDate）' : '';
  console.log(`✅ 文章：${path.relative(ROOT, postPath)}${finalDraft ? '（草稿：本地可见，线上不发布）' : updateLabel}`);
  console.log(`   标题：${title}　日期：${pubDate}　分类：${finalCategory || '（无）'}　标签：${finalTags.join(', ') || '（无）'}`);
  console.log(`   图片：${seen.size} 张 → public/images/${slug}/` + (webpCount ? `（${webpCount} 张已转 WebP）` : ''));

  // ---------- 上线 ----------
  if (opts.commit || opts.push) {
    const rel = [path.relative(ROOT, postPath), ...(seen.size ? [`public/images/${slug}`] : [])];
    try {
      // 用 argv 数组调 git，不经 shell，标题/路径里的特殊字符不会被解释
      execFileSync('git', ['add', '--', ...rel], { cwd: ROOT, stdio: 'inherit' });
      execFileSync('git', ['commit', '-m', `publish: ${title}`], { cwd: ROOT, stdio: 'inherit' });
      if (opts.push) {
        execFileSync('git', ['push'], { cwd: ROOT, stdio: 'inherit' });
        console.log('🚀 已 commit 并 push，等 Actions 部署完成即可上线');
      } else {
        console.log('✅ 已创建本地 commit；确认无误后再手动 push');
      }
    } catch {
      console.error(`❌ ${opts.push ? 'commit/push' : 'commit'} 失败，请检查 Git 状态后手动处理`);
      failed = true;
    }
  } else {
    console.log('   预览：npm run dev → http://localhost:4321；满意后可用 --commit 保存，或 --push 直接上线');
  }
}

if (failed) process.exitCode = 1;
