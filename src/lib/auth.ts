import crypto from "node:crypto";
import { neon } from "@neondatabase/serverless";

export interface User {
  id: string;
  email: string;
  created_at: string;
}

// Lazy initialization of tables
let isInitialized = false;

export async function initAuthTables() {
  if (isInitialized) return;
  const dbUrl = import.meta.env.DATABASE_URL;
  if (!dbUrl) return;

  const sql = neon(dbUrl);

  await sql`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `;

  // Helpful indexes for snappy auth/post queries at scale
  await sql`CREATE INDEX IF NOT EXISTS idx_sessions_token_expires ON sessions (token, expires_at);`;
  await sql`CREATE INDEX IF NOT EXISTS idx_posts_user_created_at ON posts (user_id, created_at DESC);`;

  // Self-creating user_id relation and metadata columns on the posts table
  try {
    await sql`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS user_id TEXT REFERENCES users(id) ON DELETE CASCADE;
    `;
    await sql`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS pinned BOOLEAN NOT NULL DEFAULT FALSE;
    `;
    await sql`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;
    `;
    await sql`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS tags TEXT[] NOT NULL DEFAULT '{}';
    `;
    await sql`
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS share_slug TEXT UNIQUE;
    `;
    await sql`
      CREATE TABLE IF NOT EXISTS post_versions (
        id TEXT PRIMARY KEY,
        post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      );
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_post_versions_post_created ON post_versions (post_id, created_at DESC);
    `;
  } catch (err) {
    console.error("Error adding columns to posts table:", err);
  }

  isInitialized = true;
}

const PBKDF2_ITERATIONS = 210_000;
const LEGACY_PBKDF2_ITERATIONS = 1_000;
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, 64, "sha512")
    .toString("hex");
  return `pbkdf2_sha512$${PBKDF2_ITERATIONS}$${salt}$${hash}`;
}

export function needsPasswordRehash(storedHash: string): boolean {
  return !storedHash.startsWith(`pbkdf2_sha512$${PBKDF2_ITERATIONS}$`);
}

export function parseCookies(
  cookieHeader: string | null,
): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;

  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    cookies[key] = value;
  }

  return cookies;
}

function wantsSecureCookie(requestUrl?: string): boolean {
  if (requestUrl) {
    try {
      return new URL(requestUrl).protocol === "https:";
    } catch {
      return import.meta.env.PROD;
    }
  }
  return import.meta.env.PROD;
}

/** Build a session cookie; only mark Secure on HTTPS so local http://localhost works. */
export function buildSessionCookie(
  token: string,
  maxAgeSeconds: number,
  requestUrl?: string,
): string {
  const parts = [
    `session_token=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (wantsSecureCookie(requestUrl)) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(
  name = "session_token",
  requestUrl?: string,
): string {
  const parts = [`${name}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (wantsSecureCookie(requestUrl)) parts.push("Secure");
  return parts.join("; ");
}

export function verifyPassword(password: string, storedHash: string): boolean {
  try {
    let iterations = LEGACY_PBKDF2_ITERATIONS;
    let salt: string | undefined;
    let hash: string | undefined;

    if (storedHash.startsWith("pbkdf2_sha512$")) {
      const parts = storedHash.split("$");
      if (parts.length !== 4) return false;
      iterations = Number.parseInt(parts[1], 10);
      salt = parts[2];
      hash = parts[3];
      if (!Number.isFinite(iterations) || iterations <= 0) return false;
    } else {
      [salt, hash] = storedHash.split(":");
    }

    if (!salt || !hash) return false;
    const expected = Buffer.from(hash, "hex");
    const actual = crypto.pbkdf2Sync(password, salt, iterations, 64, "sha512");
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export async function createSession(
  sql: ReturnType<typeof neon>,
  userId: string,
): Promise<{ token: string; maxAge: number }> {
  const token = crypto.randomBytes(32).toString("hex");
  const sessionId = crypto.randomUUID();
  const maxAge = SESSION_MAX_AGE_SECONDS;
  const expiresAt = new Date(Date.now() + maxAge * 1000);

  await sql`
    INSERT INTO sessions (id, user_id, token, expires_at)
    VALUES (${sessionId}, ${userId}, ${token}, ${expiresAt});
  `;

  return { token, maxAge };
}

export async function getSessionUser(
  cookieHeader: string | null,
): Promise<User | null> {
  if (!cookieHeader) return null;

  const cookies = parseCookies(cookieHeader);

  // 1) Fast path: prefer our local app session (no cross-origin network call)
  const token = cookies["session_token"];

  if (token) {
    await initAuthTables();

    const dbUrl = import.meta.env.DATABASE_URL;
    if (!dbUrl) return null;

    const sql = neon(dbUrl);

    const result = await sql`
      SELECT u.id, u.email, u.created_at
      FROM sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token = ${token} AND s.expires_at > CURRENT_TIMESTAMP
      LIMIT 1;
    `;

    if (result.length > 0) return result[0] as User;
  }

  // 2) Fallback: check Neon Auth session when local session is missing/expired
  if (cookieHeader.includes("better-auth.session_token")) {
    const authUrl =
      import.meta.env.NEON_AUTH_BASE_URL || process.env.NEON_AUTH_BASE_URL;
    if (authUrl) {
      try {
        const res = await fetch(`${authUrl}/get-session`, {
          headers: {
            Cookie: cookieHeader,
          },
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.user) {
            return {
              id: data.user.id,
              email: data.user.email,
              created_at: data.user.createdAt || new Date().toISOString(),
            };
          }
        }
      } catch (err) {
        console.error("Error verifying Neon Auth session:", err);
      }
    }
  }

  return null;
}

/**
 * Mint a first-party session for a (possibly social) user.
 *
 * Shared by the browser flow (/api/auth/login-social) and the native app flow
 * (/api/auth/mobile-callback) so both end up with identical session semantics:
 * register-if-missing + 30-day `sessions` row + returned bearer token.
 */
export async function provisionSession(
  user: { id: string; email: string },
): Promise<{ token: string; maxAge: number; userId: string; email: string }> {
  await initAuthTables();

  const dbUrl = import.meta.env.DATABASE_URL;
  if (!dbUrl) throw new Error("DATABASE_URL is not configured");
  const sql = neon(dbUrl);

  const email = user.email.toLowerCase().trim();

  // Reuse the local record if either the id or the email already exists, so a
  // social login links to the same account the user created with a password.
  const existing = await sql`
    SELECT id FROM users WHERE id = ${user.id} OR email = ${email} LIMIT 1;
  `;

  let userId = user.id;
  if (existing.length > 0) {
    userId = existing[0].id;
  } else {
    await sql`
      INSERT INTO users (id, email, password_hash)
      VALUES (${user.id}, ${email}, 'social-login-google');
    `;
  }

  const { token, maxAge } = await createSession(sql, userId);

  return { token, maxAge, userId, email };
}

/**
 * Resolve a Neon Auth (Better Auth) session server-side by forwarding the
 * browser's cookie header and/or session bearer token, plus the one-shot
 * verifier Neon appends to the OAuth callback URL.
 */
export async function resolveNeonSession(
  cookieHeader: string | null,
  verifier: string | null,
  sessionToken?: string | null,
): Promise<{ id: string; email: string } | null> {
  const authUrl =
    import.meta.env.NEON_AUTH_BASE_URL || process.env.NEON_AUTH_BASE_URL;
  if (!authUrl) return null;

  const extractUser = async (res: Response) => {
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const user = data?.user ?? data?.data?.user;
    if (user?.email && user?.id) {
      return { id: user.id as string, email: user.email as string };
    }
    return null;
  };

  try {
    const baseUrl = `${authUrl}/get-session`;

    // 1) Try Bearer token + Better Auth session cookies (works with or without bearer plugin)
    if (sessionToken) {
      const bearerRes = await fetch(baseUrl, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${sessionToken}`,
        },
      });
      const bearerUser = await extractUser(bearerRes);
      if (bearerUser) return bearerUser;

      const cookieRes = await fetch(baseUrl, {
        headers: {
          Accept: "application/json",
          Cookie: `__Secure-better-auth.session_token=${encodeURIComponent(sessionToken)}; better-auth.session_token=${encodeURIComponent(sessionToken)}`,
        },
      });
      const cookieUser = await extractUser(cookieRes);
      if (cookieUser) return cookieUser;
    }

    // 2) Fallback: forward browser cookies + optional one-shot verifier
    const url = new URL(baseUrl);
    if (verifier) url.searchParams.set("neon_auth_session_verifier", verifier);

    const headers: Record<string, string> = { Accept: "application/json" };
    if (cookieHeader) headers.Cookie = cookieHeader;

    const res = await fetch(url.toString(), { headers });
    return await extractUser(res);
  } catch (err) {
    console.error("Error verifying Neon Auth session:", err);
  }

  return null;
}
