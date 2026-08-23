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
//   - > [!NOTE] 等 callout → 普通引用
//   - 生成 frontmatter（title/pubDate/tags；分享卡片和 SEO 用标题）

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  findMarkdownImages,
  localDateString,
  parsePublishArgs,
  slugify,
  updateFrontmatter,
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

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;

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
  let src = fs.readFileSync(abs, 'utf8');

  // 已有 frontmatter 就原样保留，只转换正文
  let existingFm = '';
  if (/^---\r?\n/.test(src)) {
    const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n)?/);
    if (m) {
      existingFm = m[0];
      src = src.slice(m[0].length);
    }
  }

  const base = path.basename(abs, path.extname(abs));

  // 标题：--title > 现有 frontmatter > 首个一级标题 > 文件名
  const fmTitle = existingFm.match(/^title:\s*(['"]?)(.*?)\1\s*$/m)?.[2]?.trim();
  let title = opts.title || fmTitle;
  const h1 = src.match(/^#\s+(.+)\s*$/m);
  if (!title && h1) {
    title = h1[1].trim();
  }
  if (!title) title = base;
  // 页面会渲染 frontmatter 标题；正文里的 H1 会破坏标题层级，统一移除。
  if (h1) src = src.replace(h1[0], '');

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
          ? decodeURIComponent(srcAttr)
          : path.resolve(path.dirname(abs), decodeURIComponent(srcAttr));
    } catch {
      console.warn(`⚠️ 图片路径无法解析，保持原样：${srcAttr}`);
      return null;
    }
    if (!fs.existsSync(local)) {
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

  // HTML 图片兼容单双引号、属性换序与 file:// URL，再转换为 Markdown 图片。
  const imgTags = [...src.matchAll(/<img\b[^>]*>/gi)];
  for (const mTag of imgTags) {
    const srcMatch = mTag[0].match(/\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i);
    const srcAttr = srcMatch?.[1] ?? srcMatch?.[2] ?? srcMatch?.[3];
    if (!srcAttr) continue;
    const url = await migrate(srcAttr);
    if (!url) continue;
    const altMatch = mTag[0].match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const alt = (altMatch?.[1] ?? altMatch?.[2] ?? '').replace(/]/g, '\\]');
    src = src.replace(mTag[0], `![${alt}](${url})`);
  }
  // ![alt](本地路径) → ![alt](/images/...)
  const mdImgs = findMarkdownImages(src);
  for (const mImg of mdImgs) {
    const url = await migrate(mImg.destination);
    if (url) src = src.replace(mImg.full, `![${mImg.alt}](${url})`);
  }

  // ---------- callout → 普通引用 ----------
  src = src.replace(/^>\s*\[!\w+\]\s*\n>\s*\n/gm, '');
  src = src.replace(/^>\s*\[!\w+\]\s*\n/gm, '');

  const today = localDateString();
  const pubDate = opts.date ?? today;

  let fm;
  if (existingFm) {
    const updates = {};
    if (provided.has('title')) updates.title = q(opts.title);
    if (provided.has('description')) updates.description = q(opts.description);
    if (provided.has('lang')) updates.lang = q(opts.lang);
    if (provided.has('pubDate')) updates.pubDate = opts.date;
    if (provided.has('category')) updates.category = opts.category ? q(opts.category) : null;
    if (provided.has('tags')) updates.tags = `[${opts.tags.map(q).join(', ')}]`;
    if (provided.has('draft')) updates.draft = String(opts.draft);
    if (overwriting) updates.updatedDate = today;
    fm = updateFrontmatter(existingFm, updates);
  } else {
    fm = `---\ntitle: ${q(title)}${opts.description ? `\ndescription: ${q(opts.description)}` : ''}${opts.lang ? `\nlang: ${q(opts.lang)}` : ''}\npubDate: ${pubDate}${overwriting ? `\nupdatedDate: ${today}` : ''}${opts.category ? `\ncategory: ${q(opts.category)}` : ''}\ntags: [${opts.tags.map(q).join(', ')}]${opts.draft ? '\ndraft: true' : ''}\n---\n`;
  }

  fs.mkdirSync(path.dirname(postPath), { recursive: true });
  fs.writeFileSync(postPath, fm + src.replace(/^\n+/, '\n'));

  console.log(`✅ 文章：${path.relative(ROOT, postPath)}${opts.draft ? '（草稿：本地可见，线上不发布）' : overwriting ? '（已覆盖，标记 updatedDate）' : ''}`);
  console.log(`   标题：${title}　日期：${pubDate}　分类：${opts.category || '（无）'}　标签：${opts.tags.join(', ') || '（无）'}`);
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
