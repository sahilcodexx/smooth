import type { APIRoute } from 'astro';
import { neon } from '@neondatabase/serverless';
import { getSessionUser, initAuthTables } from '../../../lib/auth';

export const prerender = false;

export const GET: APIRoute = async ({ request }) => {
  try {
    const user = await getSessionUser(request.headers.get('Cookie'));
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    if (!id) {
      return new Response(JSON.stringify({ error: 'Post ID is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    await initAuthTables();
    const sql = neon(import.meta.env.DATABASE_URL);

    const versions = await sql`
      SELECT id, title, content, created_at
      FROM post_versions
      WHERE post_id = ${id} AND user_id = ${user.id}
      ORDER BY created_at DESC
      LIMIT 10;
    `;

    return new Response(JSON.stringify({ versions }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('Error fetching post versions:', err);
    return new Response(JSON.stringify({ error: 'Failed to load versions' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
