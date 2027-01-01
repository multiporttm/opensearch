// GET /api/v1/search?q=…  with  Authorization: Bearer os_…
import { runSearch, searchError } from '../../../lib/cache.mjs';
import { json, query } from '../../../lib/http.mjs';
import { rateLimit, rateLimitResponse } from '../../../lib/portai/portai-ratelimit.mjs';
import { apiError, cors, keyHash, preflight, LIMITS } from '../../../lib/api.mjs';

export const onRequestOptions = preflight;

export async function onRequestGet(context) {
  const { env, request } = context;
  if (!env.DB) return apiError('The API is not set up here.', 503);
  const hash = await keyHash(context);
  if (!hash) return apiError('Missing or unknown API key. Send it as: Authorization: Bearer os_…', 401);
  const p = new URL(request.url).searchParams;
  const q = query(p.get('q'));
  if (!q) return apiError('Add a search as ?q=', 400);
  for (const [scope, id, limits] of [['os-api', hash, LIMITS.perKey], ['os-api-all', 'all', LIMITS.everyone]]) {
    const result = await rateLimit(env, scope, id, limits);
    if (!result.ok) return cors(rateLimitResponse(result));
  }
  try {
    const found = await runSearch(context, p, q);
    return cors(json({ query: q, ...found }));
  } catch (e) {
    return apiError(searchError(e), 502);
  }
}
