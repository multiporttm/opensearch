// The domain lets browsers keep CSS, scripts and images for hours. Each page asks for them as
// file?v=<hash of the file>, so an update is picked up at once. Run `npm run stamp` after editing them.
import fs from 'node:fs';
import { createHash } from 'node:crypto';

const pub = new URL('../public/', import.meta.url);
const version = (file) => createHash('sha256').update(fs.readFileSync(new URL(file, pub))).digest('hex').slice(0, 10);

export function stamp(text) {
  return text.replace(/((?:href|src)="|from ')\/([\w-]+\.(?:css|js|svg))(\?v=\w+)?(["'])/g, (m, start, file, old, quote) => `${start}/${file}?v=${version(file)}${quote}`);
}

// Scripts first: a page's tag for a script depends on what that script imports.
const named = (end) => fs.readdirSync(pub).filter((f) => f.endsWith(end)).map((f) => new URL(f, pub));
export const pages = [...named('.js'), ...named('.html')];

if (process.argv[1]?.endsWith('stamp.mjs')) for (const page of pages) fs.writeFileSync(page, stamp(fs.readFileSync(page, 'utf8')));
