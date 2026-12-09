import type { Env } from './db';

export interface AuthUser {
  id: string;
  name: string;
  role: 'Attendance Tracker' | 'Call Centre Operator' | 'Administrator';
}

export function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

export function errorResponse(message: string, status: number): Response {
  // Generic messages only — never echo internal errors to clients.
  return json({ error: message }, status);
}

/**
 * CORS locked to the configured frontend origin (env.FRONTEND_ORIGIN).
 * Requests from any other origin get no CORS headers, so browsers block them.
 */
function corsHeaders(env: Env, request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
  if (origin && origin === env.FRONTEND_ORIGIN) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function withCors(res: Response, env: Env, request: Request): Response {
  for (const [k, v] of Object.entries(corsHeaders(env, request))) res.headers.set(k, v);
  return res;
}

export function preflight(env: Env, request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(env, request) });
}

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12h

/**
 * Issue a signed token for a user id: base64(payload).base64(hmac).
 * Payload embeds the staff member's token_version; bumping it invalidates
 * all previously issued tokens. Signed with AUTH_TOKEN_SECRET.
 */
export async function issueToken(userId: string, tokenVersion: number, secret: string): Promise<string> {
  const payload = btoa(JSON.stringify({ userId, tv: tokenVersion, exp: Date.now() + TOKEN_TTL_MS }));
  const sig = await hmac(payload, secret);
  return `${payload}.${sig}`;
}

/** PBKDF2-SHA256 password hashing: returns "pbkdf2:<iterations>:<saltB64>:<hashB64>". */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iterations = 100_000;
  const hash = await pbkdf2(password, salt, iterations);
  return `pbkdf2:${iterations}:${b64(salt)}:${b64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1) return false;
  const salt = fromB64(parts[2]);
  const expected = fromB64(parts[3]);
  const actual = await pbkdf2(password, salt, iterations, expected.length);
  return timingSafeEqual(actual, expected);
}

async function pbkdf2(password: string, salt: Uint8Array, iterations: number, length = 32): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

/**
 * Bearer-token guard. Verifies the token signature (HMAC-SHA256 of the payload)
 * using the AUTH_TOKEN_SECRET secret. Returns null when the token is missing/invalid.
 * Role checks are done by callers via `requireRole`.
 */
export async function authenticate(
  request: Request,
  env: Env
): Promise<AuthUser | null> {
  const header = request.headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7);

  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;

  const expectedSig = await hmac(payloadB64, env.AUTH_TOKEN_SECRET);
  if (!timingSafeEqual(sigB64, expectedSig)) return null;

  let payload: { userId: string; tv: number; exp: number };
  try {
    payload = JSON.parse(atob(payloadB64));
  } catch {
    return null;
  }
  if (typeof payload.userId !== 'string' || typeof payload.tv !== 'number' || typeof payload.exp !== 'number') return null;
  if (Date.now() >= payload.exp) return null;

  // Payload carries the id + token version; role and version are re-read from
  // the DB on each request, so deactivation or a password reset takes effect immediately.
  const row = await env.DB.prepare(
    'SELECT id, name, role, status, token_version FROM staff WHERE id = ?'
  ).bind(payload.userId).first<{ id: string; name: string; role: AuthUser['role']; status: string; token_version: number }>();
  if (!row || row.status !== 'active') return null;
  if (row.token_version !== payload.tv) return null;

  return { id: row.id, name: row.name, role: row.role };
}

export function requireRole(user: AuthUser, ...allowed: AuthUser['role'][]): Response | null {
  if (allowed.includes(user.role)) return null;
  return errorResponse('Forbidden', 403);
}

async function hmac(message: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

function b64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromB64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

function timingSafeEqual(a: string | Uint8Array, b: string | Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] as number) ^ (b[i] as number);
  return diff === 0;
}
