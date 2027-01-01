import { ownRequest, readCookie, cookie } from '../../lib/account.mjs';
import { sha256 } from '../../lib/cache.mjs';

export async function onRequestPost({ request, env }) {
  if (!ownRequest(request)) return new Response(null, { status: 403 });
  const token = readCookie(request, '__Host-os_session');
  if (token && env.DB) await env.DB.prepare('DELETE FROM os_sessions WHERE hash = ?').bind(await sha256(token)).run();
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cookie('__Host-os_session', '', 0) } });
}
