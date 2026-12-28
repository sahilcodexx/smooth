import type { APIRoute } from 'astro';
import { neon } from '@neondatabase/serverless';
import { getSessionUser } from '../../../lib/auth';

export const prerender = false;

const MAX_SYNC_BATCH = 50;

export const POST: APIRoute = async ({ request }) => {
  try {
    const user = await getSessionUser(request.headers.get('Cookie'));
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized. Please sign in.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const data = await request.json();
    const { posts } = data; // Array of guest posts

    if (!Array.isArray(posts) || posts.length === 0) {
      return new Response(JSON.stringify({ success: true, message: 'No posts to sync.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (posts.length > MAX_SYNC_BATCH) {
      return new Response(
        JSON.stringify({ error: `Cannot sync more than ${MAX_SYNC_BATCH} posts at once.` }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const validPosts = posts
      .filter(
        (post: any) =>
          typeof post?.id === 'string' &&
          post.id &&
          typeof post?.content === 'string' &&
          post.content &&
          !/data:image\//i.test(post.content),
      )
      .map((post: any) => ({
        id: post.id,
        title: typeof post.title === 'string' && post.title.trim() ? post.title : 'Untitled Note',
        content: post.content,
      }));

    if (validPosts.length === 0) {
      return new Response(JSON.stringify({ success: true, message: 'No valid posts to sync.' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const sql = neon(import.meta.env.DATABASE_URL);

    // Single batched upsert; never overwrite another user's post on ID conflict.
    const synced = await sql`
      INSERT INTO posts (id, title, content, user_id, updated_at)
      SELECT p.id, p.title, p.content, ${user.id}, CURRENT_TIMESTAMP
      FROM jsonb_to_recordset(${JSON.stringify(validPosts)}::jsonb)
        AS p(id TEXT, title TEXT, content TEXT)
      ON CONFLICT (id)
      DO UPDATE SET
        title = EXCLUDED.title,
        content = EXCLUDED.content,
        updated_at = CURRENT_TIMESTAMP
      WHERE posts.user_id = ${user.id}
      RETURNING id;
    `;

    return new Response(
      JSON.stringify({ success: true, message: `${synced.length} posts synced successfully.` }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error: any) {
    console.error('Error syncing local posts:', error);
    return new Response(JSON.stringify({ error: error.message || 'Failed to sync posts.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
