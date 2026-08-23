import type { APIRoute } from 'astro';
import { getFeedData, jsonFeed } from '../utils/feed';

export const prerender = true;

export const GET: APIRoute = async ({ site }) => {
  if (!site) return new Response('Site URL is not configured', { status: 500 });

  return Response.json(jsonFeed(await getFeedData(site)), {
    headers: {
      'Content-Type': 'application/feed+json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
    },
  });
};
