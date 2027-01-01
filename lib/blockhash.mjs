// The compact blocklist: a header, then sorted 5-byte hashes. Used by the build and at search time.
export const MAGIC = 'OSBL1';

export function hash(text) {
  let a = 0x811c9dc5; let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
    b ^= b >>> 15;
  }
  return (a >>> 0) * 256 + ((b >>> 0) & 255); // 40 bits
}

const parse = (u) => { try { return new URL(/^[a-z]+:\/\//i.test(u) ? u : `http://${u}`); } catch { return null; } };
export const hostOf = (u) => parse(u)?.hostname.toLowerCase().replace(/\.$/, '') || '';
/** One exact address, ignoring http/https. */
export const urlKey = (u) => { const p = parse(u); return p ? `u:${hostOf(u)}${p.pathname}${p.search}` : ''; };

export function pack(keys) {
  const sorted = Float64Array.from(keys, hash).sort();
  const out = new Uint8Array(MAGIC.length + sorted.length * 5);
  out.set([...MAGIC].map((c) => c.charCodeAt(0)));
  let at = MAGIC.length; let last = -1;
  for (const h of sorted) {
    if (h === last) continue;
    last = h;
    let v = h;
    for (let i = 4; i >= 0; i--) { out[at + i] = v % 256; v = Math.floor(v / 256); }
    at += 5;
  }
  return out.subarray(0, at);
}

function has(table, key) {
  const want = hash(key);
  let low = 0; let high = (table.length - MAGIC.length) / 5 - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const o = MAGIC.length + mid * 5;
    const v = table[o] * 4294967296 + table[o + 1] * 16777216 + table[o + 2] * 65536 + table[o + 3] * 256 + table[o + 4];
    if (v === want) return true;
    if (v < want) low = mid + 1; else high = mid - 1;
  }
  return false;
}

/** Whether a result's domain (or a parent of it) or its exact address is on the list. */
export function listed(table, url) {
  if (!table || !url) return false;
  const labels = hostOf(url).split('.');
  for (let i = 0; i < labels.length - 1; i++) if (has(table, labels.slice(i).join('.'))) return true;
  return has(table, urlKey(url));
}
