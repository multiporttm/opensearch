// POST {host}: (re)indexes one of Multiport's own sites. Only those hosts, at most once an hour each.
import { json, query } from '../../lib/http.mjs';
import { apiError } from '../../lib/api.mjs';
import { crawl } from '../../lib/crawl.mjs';
import { saveSite } from '../../lib/index-store.mjs';
import { SITES } from '../../lib/site-index.mjs';
import { rateLimit, rateLimitResponse } from '../../lib/portai/portai-ratelimit.mjs';

export async function onRequestPost({ env, request }) {
  const host = query((await request.json().catch(() => ({}))).host);
  if (!env.DB || !SITES.some(([, url]) => new URL(url).hostname === host)) return apiError('Not a Multiport site.', 400);
  // Counted per host for everyone (the limiter's day window is the coarsest, so key it by the hour).
  const limit = await rateLimit(env, `os-seed-${new Date().toISOString().slice(0, 13)}`, host, { perDay: 1 });
  if (!limit.ok) return rateLimitResponse(limit);
  return json({ host, indexed: await saveSite(env.DB, host, await crawl(host, { max: 15 })) });
}
