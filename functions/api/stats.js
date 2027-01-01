// GET: click figures for all sites, for OpenSearch's owner: the account that has verified multiportllc.com.
import { json } from '../../lib/http.mjs';
import { apiError } from '../../lib/api.mjs';
import { whoIs } from '../../lib/account.mjs';
import { clickReport } from '../../lib/clicks.mjs';

export async function onRequestGet(context) {
  const { env } = context;
  if (!env.DB) return apiError('The dashboard is not set up here.', 503);
  const who = await whoIs(context);
  if (!who) return apiError('Sign in with Multiport first.', 401);
  const owns = await env.DB.prepare("SELECT 1 FROM sites WHERE host = 'multiportllc.com' AND verified = 1 AND owner = ?").bind(who.owner).first();
  if (!owns) return apiError('This page is for the owner of multiportllc.com.', 403);
  return json(await clickReport(env.DB));
}
