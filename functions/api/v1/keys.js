// POST makes a key (shown once). DELETE, with the key, revokes it.
import { json, limited } from '../../../lib/http.mjs';
import { sha256 } from '../../../lib/cache.mjs';
import { apiError, cors, keyHash, newKey, preflight, LIMITS } from '../../../lib/api.mjs';

export const onRequestOptions = preflight;

export async function onRequestPost(context) {
  const { env, request } = context;
  if (!env.DB) return apiError('The API is not set up here.', 503);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return apiError('Make keys on the OpenSearch website.', 403);
  const over = await limited(context, 'newkey', LIMITS.newKeys);
  if (over) return cors(over);
  const key = newKey();
  await env.DB.prepare('INSERT INTO api_keys (hash, created) VALUES (?, ?)').bind(await sha256(key), Date.now()).run();
  return cors(json({ key }, 201));
}

export async function onRequestDelete(context) {
  if (!context.env.DB) return apiError('The API is not set up here.', 503);
  const hash = await keyHash(context);
  if (!hash) return apiError('Unknown API key.', 401);
  await context.env.DB.prepare('DELETE FROM api_keys WHERE hash = ?').bind(hash).run();
  return cors(json({ revoked: true }));
}
