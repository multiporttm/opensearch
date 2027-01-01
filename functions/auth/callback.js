// GET /auth/callback?state=…&multiport_code=…  The code is traded for the username here, on the server.
import { PROVIDER, SESSION_DAYS, newToken, readCookie, cookie } from '../../lib/account.mjs';
import { sha256 } from '../../lib/cache.mjs';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const go = (result, cookies = []) => {
    const headers = new Headers({ Location: `/console${result}`, 'Cache-Control': 'no-store' });
    for (const c of [cookie('__Host-os_state', '', 0), ...cookies]) headers.append('Set-Cookie', c);
    return new Response(null, { status: 302, headers });
  };
  const state = url.searchParams.get('state') || '';
  const code = url.searchParams.get('multiport_code') || '';
  // Someone else's sign-in link cannot log this browser in: the state must be the one we gave it.
  if (!env.DB || !code || !state || state !== readCookie(request, '__Host-os_state')) return go('?signin=failed');
  const res = await fetch(`${PROVIDER}/connect/verify?${new URLSearchParams({ site: url.origin, code })}`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  const who = res?.ok ? await res.json().catch(() => null) : null;
  if (!who?.sub) return go('?signin=failed');
  const token = newToken();
  await env.DB.prepare('DELETE FROM os_sessions WHERE expires < ?').bind(Date.now()).run();
  await env.DB.prepare('INSERT INTO os_sessions (hash, owner, username, expires) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), `mp:${who.sub}`, String(who.username || '').slice(0, 60), Date.now() + SESSION_DAYS * 86_400_000).run();
  return go('', [cookie('__Host-os_session', token, SESSION_DAYS * 86_400)]);
}
