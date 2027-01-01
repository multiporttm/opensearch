// Sites kept out of OpenSearch's results. A domain covers its subdomains.
const DOMAINS = ['9minecraft.net'];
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
