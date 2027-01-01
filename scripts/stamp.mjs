// The domain lets browsers keep CSS, scripts and images for hours. Each page asks for them as
// file?v=<hash of the file>, so an update is picked up at once. Run `npm run stamp` after editing them.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const pub = new URL('../public/', import.meta.url);
const version = (file) => createHash('sha256').update(fs.readFileSync(new URL(file, pub))).digest('hex').slice(0, 10);

export function stamp(html) {
  return html.replace(/(href|src)="\/([\w-]+\.(?:css|js|svg))(\?v=\w+)?"/g, (m, attr, file) => `${attr}="/${file}?v=${version(file)}"`);
}

export const pages = fs.readdirSync(pub).filter((f) => f.endsWith('.html')).map((f) => new URL(f, pub));

if (process.argv[1]?.endsWith('stamp.mjs')) for (const page of pages) fs.writeFileSync(page, stamp(fs.readFileSync(page, 'utf8')));
