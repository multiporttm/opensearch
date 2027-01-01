// GET /auth/login: off to Multiport to sign in. A one-time value ties the answer to this browser.
import { PROVIDER, newToken, cookie } from '../../lib/account.mjs';

export function onRequestGet({ request }) {
  const state = newToken();
  const back = `${new URL(request.url).origin}/auth/callback?state=${state}`;
  return new Response(null, { status: 302, headers: { Location: `${PROVIDER}/connect?${new URLSearchParams({ url: back })}`, 'Set-Cookie': cookie('__Host-os_state', state, 900), 'Cache-Control': 'no-store' } });
}
