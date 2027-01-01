// GET /api/icon?host=example.com: a result's site icon, fetched by us so sites don't see who is searching.
import { publicHost, AGENT } from '../../lib/crawl.mjs';

const TYPES = /^image\/(x-icon|vnd\.microsoft\.icon|png|jpeg|gif|webp|svg\+xml)/i;
const headers = (type) => ({ 'Content-Type': type, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
const letter = (host) => new Response(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="16" fill="#e7e4fb"/><text x="16" y="22" text-anchor="middle" font-family="sans-serif" font-size="17" font-weight="700" fill="#5b3df0">${(host.replace(/^www\./, '')[0] || '?').toUpperCase()}</text></svg>`, { headers: headers('image/svg+xml') });

export async function onRequestGet(context) {
  const url = new URL(context.request.url);
  const host = publicHost(url.searchParams.get('host') || '');
  if (!host) return letter('?');
  const cache = globalThis.caches?.default;
  const key = new Request(`https://icons.opensearch.invalid/${host}`);
  const hit = await cache?.match(key);
  if (hit) return hit;
  let res = letter(host);
  try {
    const got = await fetch(`https://${host}/favicon.ico`, { headers: { 'User-Agent': AGENT }, signal: AbortSignal.timeout(2500) });
    const type = got.headers.get('Content-Type') || '';
    if (got.ok && TYPES.test(type)) {
      const bytes = await got.arrayBuffer();
      if (bytes.byteLength && bytes.byteLength < 150_000) res = new Response(bytes, { headers: headers(type) });
    }
  } catch { /* keep the letter */ }
  if (cache) context.waitUntil(cache.put(key, res.clone()));
  return res;
}
