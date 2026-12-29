# ginkgoferry.github.io

Personal website built with Astro. Pure static output; content lives in Markdown; pushing to `main` deploys to GitHub Pages via Actions.

Live: <https://ginkgoferry.github.io>

## Local development

```bash
npm install
npm run dev      # dev server with hot reload → http://localhost:4321
npm run build    # build to dist/
npm run preview  # preview the production build
npm run check    # type check
npm test         # publisher and content-check tests
npm run check:content # verify post metadata, images and slug uniqueness
npm run check:dist    # after build, verify internal links, assets and Feed XML
npm run verify        # run every source, test, build and generated-site gate
```

## First-time setup

In the GitHub repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions** (not "Deploy from a branch"). Every push to `main` then builds and deploys automatically; progress is shown on the Actions tab. The workflow runs the same `npm run verify` gate used locally, so type errors, broken posts, invalid feeds, incomplete search data, and malformed generated pages do not ship.

## Publishing a post

### Option 1: drag-and-drop publisher (recommended for Typora notes)

Run `npm run publish -- `, drag the `.md` file into the terminal (the path is inserted automatically), and press Enter:

```bash
npm run publish -- ~/Notes/post.md                          # convert and write to src/content/posts/
npm run publish -- ~/Notes/post.md --tags 'os,concurrency'  # with tags
npm run publish -- ~/Notes/post.md --category 'os'          # main category (shows on /categories/)
npm run publish -- ~/Notes/post.md --description 'A concise summary for cards, search and SEO'
npm run publish -- ~/Notes/post.md --lang en-US             # default is zh-CN
npm run publish -- ~/Notes/post.md --title 'Title' --date 2026-08-11
npm run publish -- ~/Notes/post.md --slug post --force --no-draft # turn a draft into a published post
npm run publish -- ~/Notes/post.md --commit                 # convert and create a local commit only
npm run publish -- ~/Notes/post.md --push                   # convert, then git add/commit/push in one step
```

The script handles:

- Typora absolute-path images (including narrow no-break spaces in filenames) — copied to `public/images/<slug>/` with references rewritten, PNG/JPEG converted to WebP automatically, and wide images get an extra `@750w.webp` responsive variant
- `[!NOTE]` / `[!TIP]` / `[!IMPORTANT]` / `[!WARNING]` / `[!CAUTION]` callouts — preserved and rendered as styled technical callouts (unsupported custom markers are downgraded to plain blockquotes)
- Math & diagrams — supports KaTeX (`$...$` / `$$...$$`) and lazy-loaded Mermaid (` ```mermaid `) blocks synced to the light/dark palette
- Frontmatter generation — title from the first `#` heading or the filename, date defaults to today
- Code-aware parsing — heading, image and callout examples inside fenced or inline code remain untouched; multiple images on one line are migrated separately
- YAML-safe updates — block arrays, nested custom fields, comments and the source line-ending style survive frontmatter edits
- CLI validation — rejects duplicate/conflicting flags, impossible dates, invalid language tags, unsafe slugs/taxonomies and ambiguous batch flags before writing files

`--slug` and `--force` override defaults. Existing posts are never overwritten without `--force`. Use `--draft` to keep a post local-only and `--no-draft` with `--force` to turn an existing draft into a published post. Overwriting a post refreshes its `updatedDate`. Dates use the site's `Asia/Shanghai` calendar regardless of the machine running the publisher. `--commit` stops after a local commit; `--push` additionally deploys through GitHub Actions.

### Option 2: write by hand

Create a `.md` file in `src/content/posts/`; the filename is the URL (`my-post.md` → `/posts/my-post/`). The frontmatter is required:

```yaml
---
title: 'Post title'
lang: zh-CN # optional BCP 47 tag; defaults to zh-CN
pubDate: 2026-08-11
category: os # optional; one main category per post, listed on /categories/
tags: ['astro']
tocDepth: 2 # optional: 2 (h2 only) or 3 (h2+h3); auto-collapses when >30 headings
draft: false # true keeps the post local-only
---
```

The schema is defined in `src/content.config.ts`; invalid frontmatter fails the build. CI also rejects invalid or reversed dates, duplicate titles/tags, inconsistent or route-unsafe taxonomies, empty posts, executable link protocols, unsafe image paths, missing local images, weak image alt text, and post slugs that differ only by letter case.

Images go in `public/images/<slug>/` and are referenced by site-root path: `![alt](/images/pv/img-01.webp)`.

## Where to change what

| Target | File |
| --- | --- |
| Site title, navigation, social links | `src/consts.ts` |
| Colors, fonts, line width, prose layout | `src/styles/global.css` |
| Homepage copy | `src/pages/index.astro` |
| Top bar / sidebar / footer | `src/components/TopBar.astro`, `Sidebar.astro`, `Footer.astro` |
| Image zoom, reading progress, back-to-top | `src/components/Lightbox.astro`, `ReadingProgress.astro`, `BackToTop.astro` |
| Page transitions & prefetch | `<ClientRouter />` in `src/layouts/BaseLayout.astro`, `prefetch` in `astro.config.mjs` |

Colors are defined once as CSS variables at the top of `global.css`; each theme (light/dark) changes in a single place.

## Analytics & comments

Both are configured in `src/consts.ts`. They are enabled in this repository; clearing the corresponding values disables them completely:

- **GoatCounter** (`GOATCOUNTER_ID`): cookie-free pageview stats. Per-post view counts and a site-wide total in the footer appear once the ID is set; the dashboard shows unique visitors. Client-side navigation is counted too (the router re-counts on each view transition). Requires enabling *Allow adding visitor counts* in the GoatCounter site settings.
- **Giscus** (`GISCUS`): GitHub-Discussions-powered comments under each post, theme-synced with the site. Requires enabling Discussions on the repository and installing the giscus app; the four config values come from giscus.app.

## Feed

The site generates an RSS feed during every build:

- RSS: <https://ginkgoferry.github.io/rss.xml>
- JSON Feed 1.1: <https://ginkgoferry.github.io/feed.json>

Feed readers discover both formats automatically from every page, and the RSS link on the homepage links to RSS. Items carry the full rendered post (safe links and images rewritten to absolute URLs; executable protocols removed), author, published/modified dates, per-item language and taxonomies. Add an optional `description` to a post's frontmatter to control its feed and search summary; otherwise one is generated from the visible Markdown text.

## Custom domain

1. Set `site` in `astro.config.mjs` to the new domain.
2. Create `public/CNAME` containing only the domain (e.g. `example.com`).
3. Add a DNS CNAME record pointing to `ginkgoferry.github.io`.
4. Enter the domain under the repository's **Settings → Pages** and enable *Enforce HTTPS*.

## Structure

```text
src/
├── components/     # top bar, sidebar, right rail, note cards, doodle icons, theme toggle,
│                   # search modal, image lightbox, reading progress, back-to-top, TOC
├── content/posts/  # posts
├── layouts/        # page shell
├── pages/          # routes (file path = URL)
├── plugins/        # rehype plugins: table wrap, image attrs (lazy/width/srcset),
│                   # code-block wrap + copy button + language tag, heading anchors
├── styles/         # global CSS (design system)
├── utils/          # sorting, reading time, plain text (search index + feed)
├── consts.ts       # site configuration
└── content.config.ts  # post frontmatter schema
```

The site ships with a validated sitemap, RSS and JSON feeds, category pages, topic pages, an archive timeline, pagination, and ranked full-text search. Search indexes visible labels, image alt text and code without counting Markdown URL destinations; it supports locale-independent Unicode normalization, multi-term AND matching, `Ctrl/Cmd+K` and `/` shortcuts, arrow keys, contextual snippets and Enter-to-open. Articles include keyboard-operable image lightboxes, code copy buttons, linked headings, synchronized tables of contents, hover link previews, reading progress, back-to-top, prev/next navigation, related-post ranking, copy-link/print-PDF/system-share actions, comments and print-only formatting. Post images get verified dimensions injected at build time (no layout shift) plus a responsive variant using its real pixel width when available. Article metadata includes breadcrumbs, category, word count and reading duration in JSON-LD. The visual style is a single-column editorial monograph powered by self-hosted `Newsreader`, `IBM Plex Sans`, and `JetBrains Mono` fonts, a generative Ginkgo branch canvas, and a floating frosted-glass Dock with circular View Transition theme switching. Pages are static HTML with small client-side scripts for search, theme switching, GoatCounter, and Giscus. In-site navigation uses view transitions: the generative canvas, floating Dock, and footer persist while only the content area swaps, and links prefetch on hover.
