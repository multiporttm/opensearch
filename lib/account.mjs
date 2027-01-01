// "Sign in with Multiport" (oauth.multiportllc.com), as an alternative to an API key.
import { sha256 } from './cache.mjs';
import { keyHash } from './api.mjs';

export const PROVIDER = 'https://oauth.multiportllc.com';
export const SESSION_DAYS = 30;

const randomHex = () => [...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const newToken = randomHex;
export const readCookie = (request, name) => (request.headers.get('Cookie') || '').match(new RegExp(`(?:^|;\\s*)${name}=([0-9a-f]{48})(?:;|$)`))?.[1] || '';
// __Host- cookies cannot be set or overwritten by other subdomains.
export const cookie = (name, value, seconds) => `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;

/** True for requests made by our own pages (cookies alone are not enough to change anything). */
export function ownRequest(request) {
  const origin = request.headers.get('Origin');
  return origin === new URL(request.url).origin || ((!origin || origin === 'null') && request.headers.get('Sec-Fetch-Site') === 'same-origin');
}

/** Who is asking: an API key, or a signed-in Multiport account. */
export async function whoIs(context) {
  const { request, env } = context;
  if (request.headers.get('Authorization')) {
    const owner = await keyHash(context);
    return owner ? { owner, username: '' } : null;
  }
  const token = readCookie(request, '__Host-os_session');
  if (!token || (request.method !== 'GET' && !ownRequest(request))) return null;
  const row = await env.DB.prepare('SELECT owner, username FROM os_sessions WHERE hash = ? AND expires > ?').bind(await sha256(token), Date.now()).first();
  return row || null;
}
