import type { APIRoute } from 'astro';
import { provisionSession, resolveNeonSession } from '../../../lib/auth';

export const prerender = false;

/**
 * Exchanges a verified Neon Auth social session for a first-party session
 * token that can be handed to the native app.
 *
 * The caller must pass a valid Neon Auth `sessionToken` (and/or cookies +
 * `verifier`). We verify it server-side with Neon Auth before minting a
 * first-party session and ignore any client-supplied user ID or email.
 */
export const POST: APIRoute = async ({ request }) => {
  try {
    const data = await request.json().catch(() => ({}));
    const sessionToken = typeof data?.sessionToken === 'string' ? data.sessionToken : null;
    const verifier = typeof data?.verifier === 'string' ? data.verifier : null;
    const cookieHeader = request.headers.get('Cookie');

    const verifiedUser = await resolveNeonSession(cookieHeader, verifier, sessionToken);
    if (!verifiedUser) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: could not verify social session.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    }

    const { token, maxAge, userId, email: normEmail } = await provisionSession(verifiedUser);

    return new Response(
      JSON.stringify({
        success: true,
        token,
        maxAge,
        user: { id: userId, email: normEmail },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err: any) {
    console.error('mobile-exchange failed:', err);
    return new Response(
      JSON.stringify({ error: err?.message || 'Failed to create a session.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
};