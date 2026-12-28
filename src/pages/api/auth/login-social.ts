import type { APIRoute } from 'astro';
import { buildSessionCookie, provisionSession, resolveNeonSession } from '../../../lib/auth';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const data = await request.json().catch(() => ({}));
    const sessionToken = typeof data?.sessionToken === 'string' ? data.sessionToken : null;
    const verifier = typeof data?.verifier === 'string' ? data.verifier : null;
    const cookieHeader = request.headers.get('Cookie');

    // Never trust client-supplied { id, email } directly: always verify against Neon Auth.
    const verifiedUser = await resolveNeonSession(cookieHeader, verifier, sessionToken);
    if (!verifiedUser) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized: could not verify social session.' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Register-if-missing + mint a 30-day first-party session for the verified identity.
    const { token, maxAge, userId, email: normEmail } = await provisionSession(verifiedUser);

    return new Response(
      JSON.stringify({ success: true, user: { id: userId, email: normEmail } }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': buildSessionCookie(token, maxAge, request.url)
        }
      }
    );
  } catch (err: any) {
    console.error('Error in login-social API:', err);
    return new Response(
      JSON.stringify({ error: err.message || 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};