// GET /api/search?q=…&category=general&page=1&time=&safe=1
import { search, CATEGORIES, TIME_RANGES } from '../../lib/searxng.mjs';
import { json, limited, query } from '../../lib/http.mjs';

const TTL = 600; // seconds

// Repeat searches are answered from Cloudflare's cache for 10 minutes. The cache key is a
// hash of the search, with nothing about who asked.
async function cached(context, options) {
  const cache = globalThis.caches?.default;
  if (!cache) return search(context.env, options);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(options)));
  const key = new Request(`https://cache.opensearch.invalid/${[...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')}`);
  const hit = await cache.match(key);
  if (hit) return hit.json();
  const found = await search(context.env, options);
  if (found.results.length) context.waitUntil(cache.put(key, new Response(JSON.stringify(found), { headers: { 'Cache-Control': `max-age=${TTL}` } })));
  return found;
}

export async function onRequestGet(context) {
  const p = new URL(context.request.url).searchParams;
  const q = query(p.get('q'));
  if (!q) return json({ error: 'Type something to search for.' }, 400);
  const over = await limited(context, 'search', { perMinute: 30, perDay: 600 });
  if (over) return over;
  try {
    return json(await cached(context, {
      q,
      category: CATEGORIES.includes(p.get('category')) ? p.get('category') : 'general',
      page: Math.min(Math.max(parseInt(p.get('page'), 10) || 1, 1), 20),
      time: TIME_RANGES.includes(p.get('time')) ? p.get('time') : '',
      safe: ['0', '1', '2'].includes(p.get('safe')) ? Number(p.get('safe')) : 1,
    }));
  } catch (e) {
    const why = e.status === 403 ? (e.keySet ? 'The search server rejected the key.' : 'The SEARXNG_KEY secret is not set.') : 'The search server did not respond.';
    return json({ error: why }, 502);
  }
}
