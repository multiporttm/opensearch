// How often each result link is clicked: a number per address per day, and nothing about who or what was searched.
const today = (back = 0) => new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);

/** The address without query or fragment (they can carry search words or tokens). YouTube keeps its video id. */
export function countable(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return '';
    const video = /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === '/watch' ? u.searchParams.get('v') : '';
    return `${u.origin}${u.pathname}${video ? `?v=${encodeURIComponent(video)}` : ''}`.slice(0, 500);
  } catch { return ''; }
}

export async function addClick(db, url) {
  const address = countable(url);
  if (address) await db.prepare('INSERT INTO clicks (url, day, n) VALUES (?, ?, 1) ON CONFLICT (url, day) DO UPDATE SET n = n + 1').bind(address, today()).run();
}

export async function clickReport(db) {
  const since = today(27);
  const all = async (sql) => (await db.prepare(sql).bind(since).all()).results;
  const found = new Map((await all('SELECT day, SUM(n) AS n FROM clicks WHERE day >= ? GROUP BY day')).map((r) => [r.day, r.n]));
  const days = Array.from({ length: 28 }, (_, i) => ({ day: today(27 - i), n: found.get(today(27 - i)) || 0 }));
  const links = await all('SELECT url, SUM(n) AS n FROM clicks WHERE day >= ? GROUP BY url ORDER BY n DESC, url LIMIT 100');
  const sites = await all("SELECT substr(url, instr(url, '//') + 2, instr(substr(url, instr(url, '//') + 2) || '/', '/') - 1) AS site, SUM(n) AS n FROM clicks WHERE day >= ? GROUP BY site ORDER BY n DESC, site LIMIT 20");
  return { days, links, sites };
}

/** Clicks on any result that led to this website (with or without www), whether or not we indexed the page. */
export async function siteClicks(db, host) {
  const bare = host.replace(/^www\./, '');
  const prefixes = [bare, `www.${bare}`].flatMap((h) => [`https://${h}/`, `http://${h}/`]);
  const where = prefixes.map(() => '(url >= ? AND url < ?)').join(' OR ');
  const ranges = prefixes.flatMap((p) => [p, `${p}\uffff`]);
  const { results } = await db.prepare(`SELECT url, SUM(n) AS n FROM clicks WHERE day >= ? AND (${where}) GROUP BY url ORDER BY n DESC, url`).bind(today(27), ...ranges).all();
  return { total: results.reduce((a, r) => a + r.n, 0), links: results.slice(0, 100) };
}
