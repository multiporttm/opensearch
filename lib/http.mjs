import { rateLimit, rateLimitResponse } from './portai/portai-ratelimit.mjs';

export const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

/** Returns a 429 response when over the limit, otherwise null. */
export async function limited(context, scope, limits) {
  const ip = context.request.headers.get('CF-Connecting-IP') || 'local';
  const result = await rateLimit(context.env, `os-${scope}`, ip, limits);
  return result.ok ? null : rateLimitResponse(result);
}

export const query = (value) => String(value || '').trim().slice(0, 300);
