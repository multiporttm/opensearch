// GET: click figures, for the owner only. Sign in with an API key whose ID is in ADMIN_KEY_HASH.
import { json } from '../../lib/http.mjs';
import { apiError, keyHash } from '../../lib/api.mjs';
import { clickReport } from '../../lib/clicks.mjs';

export async function onRequestGet(context) {
  const { env } = context;
  if (!env.DB) return apiError('The dashboard is not set up here.', 503);
  const id = await keyHash(context);
  if (!id) return apiError('Unknown API key.', 401);
  // The ID is a one-way hash of the key, so it is safe to show and to paste into settings.
  const admins = String(env.ADMIN_KEY_HASH || '').split(',').map((s) => s.trim());
  if (!admins.includes(id)) return json({ error: 'This key is not the dashboard owner.', id }, 403);
  return json(await clickReport(env.DB));
}
