import type { APIRoute } from 'astro';
import { getSortedPosts, postDescription, siteDateString } from '../utils/posts';
import { markdownToPlainText } from '../utils/text.mjs';
import { postPath } from '../utils/urls';

// 构建期生成搜索索引：顶栏搜索框客户端过滤用。
// 标题/标签/分类 + 正文纯文本（剔除大段代码块以控制索引体积；若文章仅含代码则回退保留）。
export const GET: APIRoute = async () => {
  const posts = await getSortedPosts();

  return Response.json(
    posts.map((post) => {
      const prose = markdownToPlainText(post.body ?? '', { includeCode: false });
      const body = prose || markdownToPlainText(post.body ?? '', { includeCode: true });
      return {
        id: post.id,
        url: postPath(post.id),
        title: post.data.title,
        description: postDescription(post),
        tags: post.data.tags,
        category: post.data.category ?? null,
        date: siteDateString(post.data.pubDate),
        body,
      };
    }),
  );
};
