// Sites kept out of OpenSearch's results: our own picks here, and the security lists in blocklist.bin.
import { MAGIC, listed } from './blockhash.mjs';
// A domain covers its subdomains.
const DOMAINS = ['9minecraft.net', 'cursefire.com', 'met-technologies.com', 'met-technologies.net',
  // Reported malware and look-alike domains (Zscaler, Check Point, CircleID, Wikipedia).
  'acrobatbrowser.com', 'offlice365.com', 'onedrivesync.com', 'me.baikal.club', 'goggle.com',
  'alltopposts.com', 'garagedoorrepairchicopeema.com', 'extremetowingservice.com', 'boogadelic.com', 'cialisfirst.com',
  'books.ttc.edu.sg', // only this subdomain: the college's own site is fine
];
// Downloads known by name, wherever they are hosted.
const FILES = ['farmutils-loader.jar'];
// Toll-payment scams borrow an agency's name. Names plus a money word are only allowed on the real sites.
const TOLL_NAME = /e-?z-?pass|sun-?pass|fas-?trak|tx-?tag/;
const TOLL_WORD = /toll|pay|invoice/;
const TOLL_OFFICIAL = ['e-zpassiag.com', 'e-zpassny.com', 'ezpassnj.com', 'e-zpassnj.com', 'paturnpike.com', 'sunpass.com', 'thetollroads.com', 'bayareafastrak.org', 'txtag.org', 'ezpassva.com', 'ezdrivema.com'];
const on = (host, domains) => domains.some((d) => host === d || host.endsWith(`.${d}`));
const PAGES = ['youtube.com/@9minecraft']; // address prefixes, for channels on shared sites

export function isBlocked(url) {
  try {
    const u = new URL(url); // lower-cases the host and decodes look-alike spellings of it
    if (u.username || u.password) return true; // "https://paypal.com@evil.example" tricks
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (on(host, DOMAINS)) return true;
    if (FILES.some((f) => u.href.replace(/%([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16))).toLowerCase().includes(f))) return true;
    if (TOLL_NAME.test(host) && TOLL_WORD.test(host.replace(TOLL_NAME, '')) && !host.endsWith('.gov') && !on(host, TOLL_OFFICIAL)) return true;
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

/** A test for "may this result be shown". Call it early: the list loads while the search runs. */
export async function allowed(context) {
  const list = await securityList(context);
  return (url) => !isBlocked(url) && !listed(list, url);
}
