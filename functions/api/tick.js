// POST: moves crawling along by one step. Called by the scheduled Worker; harmless for anyone else to call,
// since it only continues crawls that a verified owner (or Multiport) already asked for.
import { json } from '../../lib/http.mjs';
import { startCrawl, stepCrawl } from '../../lib/crawler.mjs';
import { rateLimit, rateLimitResponse } from '../../lib/portai/portai-ratelimit.mjs';

const DAY = 86_400_000;

export async function onRequestPost({ env }) {
  if (!env.DB) return json({ idle: true });
  const limit = await rateLimit(env, 'os-tick', 'all', { perMinute: 6 });
  if (!limit.ok) return rateLimitResponse(limit);
  const next = await env.DB.prepare('SELECT host FROM crawls WHERE finished = 0 ORDER BY stepped LIMIT 1').first();
  if (next) return json({ host: next.host, ...(await stepCrawl(env.DB, next.host)) });
  // Nothing half-done: read the site that has waited longest, if that is more than a day.
  const stale = await env.DB.prepare('SELECT host FROM crawls WHERE finished < ? ORDER BY finished LIMIT 1').bind(Date.now() - DAY).first();
  if (!stale) return json({ idle: true });
  await startCrawl(env.DB, stale.host);
  return json({ host: stale.host, started: true });
}
