// OpenSearch's own index of Multiport, so these pages don't compete with other meanings of the words.
// To add a page: name, address, one line, and the words people might type for it.
export const SITES = [
  ['Multiport', 'https://www.multiportllc.com/', 'Multiport’s home page: simple, privacy-respecting tools with no ads or trackers.', ['multiport llc', 'multiport website']],
  ['PortAI', 'https://portai.multiportllc.com/', 'A free, private AI chatbot on open-source models.', ['port ai', 'multiport ai', 'multiport chatbot']],
  ['OpenSearch', 'https://opensearch.multiportllc.com/', 'Private web search by Multiport.', ['multiport search', 'open search multiport']],
  ['Multiport Games', 'https://games.multiportllc.com/', 'Free browser games with no downloads.', []],
  ['Multiport Counter', 'https://counterapp.multiportllc.com/', 'A simple counter for reps, laps, scores and more.', ['multiport counter app']],
  ['Multiport Support', 'https://support.multiportllc.com/', 'Help for Multiport products, straight from the developer.', ['multiport help', 'multiport newsletter']],
  ['Multiport LunchBox AI', 'https://ai.lunchbox.multiportllc.com/', 'Meal ideas from the ingredients you already have.', ['lunchbox ai', 'multiport lunchbox']],
  ['Multiport Fonts', 'https://fontfiles.multiportllc.com/', 'Custom fonts, free to browse and download.', []],
  ['Multiport Books', 'https://mws.books.multiportllc.com/', 'Multiport Books.', []],
  ['Night Clock', 'https://nightclock.multiportllc.com/', 'Night Clock by Multiport.', ['multiport night clock', 'multiport clock']],
  ['Kings Island Thrill Finder Quiz', 'https://kicf.ps.multiportllc.com/', 'Find your Kings Island coaster.', ['kings island coaster finder', 'kings island thrill finder', 'kings island quiz']],
  ['City Scraper', 'https://csw.ps.multiportllc.com/', 'City Scraper Web, a Multiport side tool.', ['city scraper web', 'multiport city scraper']],
  ['Mac or Windows Quiz', 'https://mow.ps.multiportllc.com/', 'Which suits you, Mac or Windows?', []],
];

export const HARDWARE = /\b(usb(-c)?|hubs?|adapters?|valves?|chargers?|hdmi|docks?|docking|switch(es)?|cables?)\b/i;
const plain = (s) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** Multiport pages for a search. Generic words ("games", "fonts") only count next to "multiport". */
export function multiportResults(q) {
  const query = plain(q);
  const words = query.trim().split(' ');
  if (/ (usb|hub|adapter|valve|charger|hdmi|dock|switch|cable) /.test(query)) return []; // hardware, not us
  const hits = SITES.filter(([name, , , aliases]) => {
    const names = [name, ...aliases].map(plain);
    if (names.some((n) => query === n || (n.trim().includes(' ') && query.includes(n)))) return true;
    return words.includes('multiport') && words.some((w) => w !== 'multiport' && w.length > 2 && names.some((n) => n.includes(` ${w} `)));
  });
  const bare = query === ' multiport ' || query === ' multiport llc ';
  const list = bare || (!hits.length && words.includes('multiport') && words.length <= 4) ? SITES.slice(0, 5) : hits;
  return list.slice(0, 5).map(([title, url, content]) => ({ title, url, content, engines: ['Multiport index'], date: '', thumbnail: '' }));
}
