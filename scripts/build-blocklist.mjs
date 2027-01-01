// Downloads the security blocklists and packs them into public/blocklist.bin.
// Cloudflare runs this on every build. Set URLHAUS_AUTH_KEY (free, auth.abuse.ch) to include URLhaus.
import fs from 'node:fs';
import { pack, hostOf, urlKey } from '../lib/blockhash.mjs';

const lines = (text) => text.split('\n').map((l) => l.trim()).filter((l) => l && !/^[#!]/.test(l));
const domains = (text) => lines(text).map((l) => hostOf(l.split(/\s+/).pop())).filter((h) => h.includes('.') && h !== '0.0.0.0');
// Address feeds block the exact page only: many sit on shared sites such as github.io.
const urls = (list) => list.filter((u) => /^https?:\/\//i.test(u)).map(urlKey).filter(Boolean);

const key = process.env.URLHAUS_AUTH_KEY;
const SOURCES = [
  { name: 'HaGeZi Threat Intelligence Feeds', url: 'https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/tif-onlydomains.txt', read: domains, min: 100_000, required: true },
  { name: 'CyberHost Malware and Phishing', url: 'https://lists.cyberhost.uk/malware.txt', read: domains, min: 10_000, required: true },
  ...['aa', 'ab'].map((part) => ({ name: `romainmarcoux malicious domains (${part})`, url: `https://raw.githubusercontent.com/romainmarcoux/malicious-domains/main/full-domains-${part}.txt`, read: domains, min: 1000 })),
  { name: 'Phishing Army', url: 'https://phishing.army/download/phishing_army_blocklist.txt', read: domains, min: 10_000 },
  // Maltrail's list is left out on purpose: its licence does not allow building it into a public service.
  { name: 'OpenPhish', url: 'https://openphish.com/feed.txt', read: (t) => urls(lines(t)), min: 10 },
  { name: 'PhishTank', url: 'http://data.phishtank.com/data/online-valid.csv', read: (t) => urls(lines(t).slice(1).map((l) => (l.match(/^\d+,("?)(.*?)\1,http:\/\/www\.phishtank/) || [])[2] || '')), min: 100 },
  key && { name: 'URLhaus', url: `https://urlhaus-api.abuse.ch/v2/files/exports/${encodeURIComponent(key)}/recent.csv`, read: (t) => urls(lines(t).map((l) => l.split('","')[2] || '')), min: 100 },
].filter(Boolean);

// Some list servers are slow: wait longer the second and third time.
async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'OpenSearch-blocklist/1.0' }, signal: AbortSignal.timeout(attempt * 120_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (attempt === 3) throw e;
      console.log(`retrying ${new URL(url).host}: ${e.message}`);
    }
  }
}

const all = new Set();
for (const s of SOURCES) {
  try {
    const found = s.read(await download(s.url));
    if (found.length < s.min) throw new Error(`only ${found.length} entries`);
    for (const k of found) all.add(k);
    console.log(`${s.name}: ${found.length}`);
  } catch (e) {
    // A failed main list stops the build, so the site keeps the last good one.
    if (s.required) throw new Error(`${s.name} failed: ${e.message}`);
    console.log(`${s.name}: skipped (${e.message})`);
  }
}
if (!key) console.log('URLhaus: skipped (no URLHAUS_AUTH_KEY)');
const out = pack(all);
fs.writeFileSync(new URL('../public/blocklist.bin', import.meta.url), out);
console.log(`blocklist.bin: ${all.size} entries, ${(out.length / 1e6).toFixed(1)} MB`);
