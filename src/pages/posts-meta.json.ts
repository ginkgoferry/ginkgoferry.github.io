import type { APIRoute } from 'astro';
import { getSortedPosts, postDescription, siteDateString } from '../utils/posts';
import { postPath } from '../utils/urls';

// Lightweight metadata-only index for hover link previews (< 1 KB vs full search-index.json).
export const GET: APIRoute = async () => {
  const posts = await getSortedPosts();

  return Response.json(
    posts.map((post) => ({
      url: postPath(post.id),
      title: post.data.title,
      description: postDescription(post),
      category: post.data.category ?? null,
      date: siteDateString(post.data.pubDate),
    })),
  );
};
