import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { canonicalLanguageTag } from './utils/language.mjs';

const taxonomyName = z
  .string()
  .trim()
  .min(1, '分类或标签不能为空')
  .max(80, '分类或标签不能超过 80 个字符')
  .refine((value) => !/[\/\\\u0000-\u001f\u007f-\u009f]/u.test(value), {
    message: '分类或标签不能包含斜杠或控制字符',
  })
  .refine((value) => value !== '.' && value !== '..', {
    message: '分类或标签不能使用相对路径名称',
  })
  .transform((value) => value.normalize('NFC'));

const tags = z
  .array(taxonomyName)
  .max(20, '每篇文章最多使用 20 个标签')
  .default([])
  .superRefine((values, ctx) => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      const key = value.toLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          message: `标签重复：${value}`,
          path: [index],
        });
      }
      seen.add(key);
    });
  });

const posts = defineCollection({
  loader: glob({ base: './src/content/posts', pattern: '**/*.{md,mdx}' }),
  schema: z
    .object({
      title: z.string().trim().min(1).max(120),
      // 用于订阅摘要和 SEO；不填时从正文自动截取。
      description: z.string().trim().min(10).max(240).optional(),
      // 默认中文；英文或其他语言文章可用标准 BCP 47 标签覆盖。
      lang: z
        .string()
        .trim()
        .refine((value) => canonicalLanguageTag(value) !== null, {
          message: 'lang 应为浏览器支持的 BCP 47 语言标签',
        })
        .transform((value) => canonicalLanguageTag(value)!)
        .default('zh-CN'),
      pubDate: z.coerce.date(),
      updatedDate: z.coerce.date().optional(),
      // 主分类（每篇一个），用于 /categories/；不填则只出现在 tags 里
      category: taxonomyName.optional(),
      tags,
      // draft: true 的文章只在 dev 下可见，不会出现在构建产物里
      draft: z.boolean().default(false),
      // pinned: true 的文章在首页 Writing 列表优先置顶展示
      pinned: z.boolean().default(false),
      // 可选目录最大深度（2 只列 h2，3 列 h2+h3）；省略时按标题数量自动决策
      tocDepth: z.union([z.literal(2), z.literal(3)]).optional(),
    })
    .superRefine((post, ctx) => {
      if (post.updatedDate && post.updatedDate < post.pubDate) {
        ctx.addIssue({
          code: 'custom',
          message: 'updatedDate 不能早于 pubDate',
          path: ['updatedDate'],
        });
      }
    }),
});

export const collections = { posts };
