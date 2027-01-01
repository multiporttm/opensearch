// The public API: anyone can make a key. Only a hash of each key is stored.
import { sha256 } from './cache.mjs';
import { json } from './http.mjs';

export const LIMITS = { perKey: { perMinute: 20, perDay: 300 }, everyone: { perMinute: 60, perDay: 3000 }, newKeys: { perMinute: 2, perDay: 3 } };

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400' };
export function cors(res) {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
  return out;
}
export const preflight = () => new Response(null, { status: 204, headers: CORS });
export const apiError = (message, status) => cors(json({ error: message }, status));

export const newKey = () => `os_${[...crypto.getRandomValues(new Uint8Array(24))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

/** The hash of the request's key if it is a real one, otherwise null. */
export async function keyHash({ request, env }) {
  const key = (request.headers.get('Authorization') || '').match(/^Bearer (os_[0-9a-f]{48})$/)?.[1];
  if (!key) return null;
  const hash = await sha256(key);
  return (await env.DB.prepare('SELECT 1 FROM api_keys WHERE hash = ?').bind(hash).first()) ? hash : null;
}
