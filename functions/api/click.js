// POST {url}: counts a click on a result link. Only the address and the day are stored.
import { limited } from '../../lib/http.mjs';
import { countClick } from '../../lib/index-store.mjs';
import { addClick } from '../../lib/clicks.mjs';

export async function onRequestPost(context) {
  const { env, request } = context;
  const done = new Response(null, { status: 204 });
  if (!env.DB || request.headers.get('Origin') !== new URL(request.url).origin) return done;
  if (await limited(context, 'click', { perMinute: 30, perDay: 500 })) return done;
  const { url } = await request.json().catch(() => ({}));
  if (typeof url !== 'string') return done;
  await countClick(env.DB, url.slice(0, 2000)); // per-site figures in the Console
  await addClick(env.DB, url.slice(0, 2000));
  return done;
}
