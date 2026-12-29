import type { APIRoute } from 'astro';
import crypto from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { getSessionUser, initAuthTables } from '../../lib/auth';

export const prerender = false;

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
    const { id, title, content, tags, expectedUpdatedAt, force } = data;

    if (!id || !content) {
      return new Response(JSON.stringify({ error: 'ID and content are required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (/data:image\//i.test(content)) {
      return new Response(
        JSON.stringify({ error: 'Inline base64 images are not allowed. Use an image URL instead.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const normalizedTags = Array.isArray(tags)
      ? Array.from(
          new Set(
            tags
              .filter((t): t is string => typeof t === 'string')
              .map((t) => t.trim().toLowerCase().replace(/^#+/, ''))
              .filter((t) => t.length > 0 && t.length <= 32)
          )
        ).slice(0, 12)
      : [];

    await initAuthTables();
    const sql = neon(import.meta.env.DATABASE_URL);

    // Verify ownership & detect cross-device edit conflicts if post already exists
    const existing = await sql`
      SELECT user_id, title, content, updated_at FROM posts WHERE id = ${id} LIMIT 1;
    `;
    if (existing.length > 0) {
      const current = existing[0];
      const ownerId = current.user_id;
      if (ownerId && ownerId !== user.id) {
        return new Response(JSON.stringify({ error: 'Forbidden. You do not own this post.' }), {
          status: 403,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (!force && expectedUpdatedAt && current.updated_at) {
        const expectedMs = new Date(expectedUpdatedAt).getTime();
        const serverMs = new Date(current.updated_at).getTime();
        if (Number.isFinite(expectedMs) && Number.isFinite(serverMs) && serverMs > expectedMs + 1500) {
          return new Response(
            JSON.stringify({
              error: 'A newer version exists on another device.',
              conflict: true,
              serverPost: {
                id,
                title: current.title,
                content: current.content,
                updated_at: current.updated_at,
              },
            }),
            { status: 409, headers: { 'Content-Type': 'application/json' } },
          );
        }
      }

      // Save a version snapshot if content changed and last snapshot is >5 min old (keep latest 10)
      if (current.content && current.content !== content && ownerId === user.id) {
        const lastSnap = await sql`
          SELECT created_at FROM post_versions
          WHERE post_id = ${id} AND user_id = ${user.id}
          ORDER BY created_at DESC
          LIMIT 1;
        `;
        const lastMs = lastSnap[0]?.created_at ? new Date(lastSnap[0].created_at).getTime() : 0;
        if (Date.now() - lastMs > 5 * 60 * 1000) {
          await sql`
            INSERT INTO post_versions (id, post_id, user_id, title, content)
            VALUES (${crypto.randomUUID()}, ${id}, ${user.id}, ${current.title || 'Untitled'}, ${current.content});
          `;
          await sql`
            DELETE FROM post_versions
            WHERE post_id = ${id} AND user_id = ${user.id}
              AND id NOT IN (
                SELECT id FROM post_versions
                WHERE post_id = ${id} AND user_id = ${user.id}
                ORDER BY created_at DESC
                LIMIT 10
              );
          `;
        }
      }
    }

    // Upsert the post with user_id mapping and extracted tags
    const [saved] = await sql`
      INSERT INTO posts (id, title, content, user_id, tags, updated_at)
      VALUES (${id}, ${title}, ${content}, ${user.id}, ${normalizedTags}, CURRENT_TIMESTAMP)
      ON CONFLICT (id)
      DO UPDATE SET
        title = EXCLUDED.title,
        content = EXCLUDED.content,
        tags = EXCLUDED.tags,
        updated_at = CURRENT_TIMESTAMP
      RETURNING updated_at;
    `;

    return new Response(
      JSON.stringify({ success: true, id, tags: normalizedTags, updated_at: saved?.updated_at ?? new Date().toISOString() }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('Error saving post to DB:', error);
    return new Response(JSON.stringify({ error: 'Failed to save post' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

export const PATCH: APIRoute = async ({ request }) => {
  try {
    const user = await getSessionUser(request.headers.get('Cookie'));
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized. Please sign in.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const data = await request.json();
    const { id, pinned, restore, share } = data;

    if (!id) {
      return new Response(JSON.stringify({ error: 'ID is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    await initAuthTables();
    const sql = neon(import.meta.env.DATABASE_URL);

    if (share === true) {
      const existing = await sql`
        SELECT share_slug FROM posts
        WHERE id = ${id} AND user_id = ${user.id} AND deleted_at IS NULL
        LIMIT 1;
      `;
      if (existing.length === 0) {
        return new Response(JSON.stringify({ error: 'Post not found' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      let shareSlug = existing[0].share_slug as string | null;
      if (!shareSlug) {
        shareSlug = crypto.randomBytes(6).toString('base64url');
        await sql`
          UPDATE posts
          SET share_slug = ${shareSlug}
          WHERE id = ${id} AND user_id = ${user.id};
        `;
      }
      return new Response(JSON.stringify({ success: true, share_slug: shareSlug }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (share === false) {
      await sql`
        UPDATE posts
        SET share_slug = NULL
        WHERE id = ${id} AND user_id = ${user.id};
      `;
      return new Response(JSON.stringify({ success: true, share_slug: null }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (restore) {
      await sql`
        UPDATE posts
        SET deleted_at = NULL, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND user_id = ${user.id};
      `;
    } else if (typeof pinned === 'boolean') {
      await sql`
        UPDATE posts
        SET pinned = ${pinned}, updated_at = CURRENT_TIMESTAMP
        WHERE id = ${id} AND user_id = ${user.id} AND deleted_at IS NULL;
      `;
    } else {
      return new Response(JSON.stringify({ error: 'Nothing to update' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error updating post:', error);
    return new Response(JSON.stringify({ error: 'Failed to update post' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

export const DELETE: APIRoute = async ({ request }) => {
  try {
    const user = await getSessionUser(request.headers.get('Cookie'));
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized. Please sign in.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const data = await request.json();
    const { id, ids, permanent } = data;

    if (!id && (!ids || ids.length === 0)) {
      return new Response(JSON.stringify({ error: 'ID or IDs array is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    await initAuthTables();
    const sql = neon(import.meta.env.DATABASE_URL);

    // Soft-delete by default (30-day Trash); permanent=true hard-deletes.
    if (permanent) {
      if (ids && Array.isArray(ids)) {
        await sql`DELETE FROM posts WHERE id = ANY(${ids}) AND user_id = ${user.id}`;
      } else if (id) {
        await sql`DELETE FROM posts WHERE id = ${id} AND user_id = ${user.id}`;
      }
    } else {
      if (ids && Array.isArray(ids)) {
        await sql`
          UPDATE posts
          SET deleted_at = CURRENT_TIMESTAMP, pinned = FALSE
          WHERE id = ANY(${ids}) AND user_id = ${user.id}
        `;
      } else if (id) {
        await sql`
          UPDATE posts
          SET deleted_at = CURRENT_TIMESTAMP, pinned = FALSE
          WHERE id = ${id} AND user_id = ${user.id}
        `;
      }
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error deleting posts:', error);
    return new Response(JSON.stringify({ error: 'Failed to delete posts' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};

export const GET: APIRoute = async ({ request }) => {
  try {
    const user = await getSessionUser(request.headers.get('Cookie'));
    if (!user) {
      return new Response(JSON.stringify({ error: 'Unauthorized. Please sign in.' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    const url = new URL(request.url);
    const id = url.searchParams.get('id');
    const isTrash = url.searchParams.get('trash') === '1';

    await initAuthTables();
    const sql = neon(import.meta.env.DATABASE_URL);

    // List mode: no ?id -> return the authenticated user's posts as JSON.
    // The native app has no server-side render pass, so it needs this to
    // build its feed. Mirrors the SSR query in src/pages/index.astro.
    if (!id) {
      const limit = Math.min(
        Math.max(parseInt(url.searchParams.get('limit') || '100') || 100, 1),
        500
      );
      const offset = Math.max(parseInt(url.searchParams.get('offset') || '0') || 0, 0);
      const search = url.searchParams.get('q')?.trim();

      if (isTrash) {
        // Opportunistic cleanup (no cron job needed on Vercel free tier)
        await sql`
          DELETE FROM posts
          WHERE user_id = ${user.id}
            AND deleted_at IS NOT NULL
            AND deleted_at < CURRENT_TIMESTAMP - INTERVAL '30 days';
        `;
        const rows = await sql`
          SELECT id, title, created_at, updated_at, deleted_at, pinned, tags
          FROM posts
          WHERE user_id = ${user.id} AND deleted_at IS NOT NULL
          ORDER BY deleted_at DESC
          LIMIT ${limit} OFFSET ${offset};
        `;
        return new Response(
          JSON.stringify({ posts: rows, total: rows.length }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const rows = search
        ? await sql`
            SELECT id, title, created_at, updated_at, pinned, tags, share_slug
            FROM posts
            WHERE user_id = ${user.id}
              AND deleted_at IS NULL
              AND (title ILIKE ${'%' + search + '%'} OR content ILIKE ${'%' + search + '%'})
            ORDER BY pinned DESC, COALESCE(updated_at, created_at) DESC
            LIMIT ${limit} OFFSET ${offset};
          `
        : await sql`
            SELECT id, title, created_at, updated_at, pinned, tags, share_slug
            FROM posts
            WHERE user_id = ${user.id}
              AND deleted_at IS NULL
            ORDER BY pinned DESC, COALESCE(updated_at, created_at) DESC
            LIMIT ${limit} OFFSET ${offset};
          `;

      const [{ count }] = await sql`
        SELECT COUNT(*)::int AS count
        FROM posts
        WHERE user_id = ${user.id} AND deleted_at IS NULL;
      `;

      return new Response(
        JSON.stringify({ posts: rows, total: count ?? 0 }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Fetch only if it belongs to the logged-in user
    const posts = await sql`
      SELECT * FROM posts
      WHERE id = ${id} AND user_id = ${user.id}
    `;
    const post = posts[0];

    if (!post) {
      return new Response(JSON.stringify({ error: 'Post not found or unauthorized' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return new Response(JSON.stringify({ post }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Error fetching post:', error);
    return new Response(JSON.stringify({ error: 'Failed to fetch post' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
};
