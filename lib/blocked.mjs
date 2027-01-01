// Sites kept out of OpenSearch's results: our own picks here, and the security lists in blocklist.bin.
import { MAGIC, listed } from './blockhash.mjs';
// A domain covers its subdomains.
const DOMAINS = ['9minecraft.net', 'cursefire.com', 'met-technologies.com', 'met-technologies.net'];
const PAGES = ['youtube.com/@9minecraft']; // address prefixes, for channels on shared sites

export function isBlocked(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) return true;
    const page = `${host.replace(/^(www|m)\./, '')}${u.pathname}`.toLowerCase();
    return PAGES.some((p) => page.startsWith(p));
  } catch { return false; }
}

let loading;
/** The packed security lists, loaded once per server. Null if this build has none. */
function securityList(context) {
  if (!context.env.ASSETS) return null;
  loading ||= context.env.ASSETS.fetch(new URL('/blocklist.bin', context.request.url)).then(async (res) => {
    const table = new Uint8Array(await res.arrayBuffer());
    if (!res.ok || new TextDecoder().decode(table.subarray(0, MAGIC.length)) !== MAGIC) throw new Error('no list');
    return table;
  }).catch(() => { loading = undefined; return null; });
  return loading;
}

/** A test for "may this result be shown". */
export async function allowed(context) {
  const list = await securityList(context);
  return (url) => !isBlocked(url) && !listed(list, url);
}
