// POST {url}: counts a click on a result link. Only the address and the day are stored.
import { limited } from '../../lib/http.mjs';
import { addClick } from '../../lib/clicks.mjs';

export async function onRequestPost(context) {
  const { env, request } = context;
  const done = new Response(null, { status: 204 });
  // Only our own pages. Some browsers send "Origin: null" under our no-referrer policy; Sec-Fetch-Site,
  // which pages cannot set, then shows the request is from this site.
  const origin = request.headers.get('Origin');
  const ours = origin === new URL(request.url).origin || (origin === 'null' && request.headers.get('Sec-Fetch-Site') === 'same-origin');
  if (!env.DB || !ours) return done;
  if (await limited(context, 'click', { perMinute: 30, perDay: 500 })) return done;
  const { url } = await request.json().catch(() => ({}));
  if (typeof url !== 'string') return done;
  await addClick(env.DB, url.slice(0, 2000));
  return done;
}
