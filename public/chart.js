const svg = (tag, attrs) => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
export const nice = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });

// One series, so no legend: thin columns with rounded tops on a single baseline.
export function chart(days, field, unit, readout) {
  const W = 840; const H = 200; const left = 36; const base = H - 22;
  const top = Math.max(4, Math.ceil(Math.max(...days.map((d) => d[field])) / 4) * 4);
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${unit} count per day for the last 28 days` });
  for (const v of [0, top / 2, top]) {
    const y = base - (v / top) * (base - 12);
    root.append(svg('line', { x1: left, x2: W, y1: y, y2: y, class: 'grid' }));
    const t = svg('text', { x: left - 6, y: y + 4, 'text-anchor': 'end' }); t.textContent = v.toLocaleString(); root.append(t);
  }
  const step = (W - left) / days.length;
  days.forEach((d, i) => {
    const n = d[field]; const x = left + i * step + 2; const w = step - 4; const h = (n / top) * (base - 12); const r = Math.min(4, h, w / 2);
    if (h > 0) root.append(svg('path', { d: `M${x} ${base}V${base - h + r}Q${x} ${base - h} ${x + r} ${base - h}H${x + w - r}Q${x + w} ${base - h} ${x + w} ${base - h + r}V${base}Z`, class: 'bar' }));
    const label = `${nice(d.day)}: ${n.toLocaleString()} ${unit}${n === 1 ? '' : 's'}`;
    const hit = svg('rect', { x: left + i * step, y: 0, width: step, height: base, class: 'hit', tabindex: 0 });
    const show = () => { readout.textContent = label; };
    hit.addEventListener('mouseenter', show); hit.addEventListener('focus', show); hit.addEventListener('click', show);
    const title = svg('title', {}); title.textContent = label; hit.append(title);
    root.append(hit);
    if (i % 7 === 6) { const t = svg('text', { x: x + w / 2, y: H - 6, 'text-anchor': 'middle' }); t.textContent = nice(d.day); root.append(t); }
  });
  return root;
}
