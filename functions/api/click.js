// POST {url}: counts a click on a result from our own index. Nothing else is recorded.
import { limited } from '../../lib/http.mjs';
import { countClick } from '../../lib/index-store.mjs';

export async function onRequestPost(context) {
  const { env, request } = context;
  const done = new Response(null, { status: 204 });
  if (!env.DB || request.headers.get('Origin') !== new URL(request.url).origin) return done;
  if (await limited(context, 'click', { perMinute: 20, perDay: 200 })) return done;
  const { url } = await request.json().catch(() => ({}));
  if (typeof url === 'string') await countClick(env.DB, url.slice(0, 2000));
  return done;
}
