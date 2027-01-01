// Calculator and unit conversion. A small parser: user input is never evaluated as code.
const FUNCS = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, log: Math.log10, ln: Math.log, abs: Math.abs, round: Math.round };
const CONSTS = { pi: Math.PI, e: Math.E };

const format = (n) => {
  const v = Number(n.toPrecision(12));
  return Math.abs(v) >= 1e15 || (v !== 0 && Math.abs(v) < 1e-9) ? String(v) : v.toLocaleString('en-US', { maximumFractionDigits: 10 });
};

export function calculate(input) {
  const src = String(input).trim().replace(/^(what is|what's|calculate|calc)\s+/i, '').replace(/[=?]+$/, '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/(\d)\s*[x×]\s*(?=\d)/gi, '$1*').replace(/÷/g, '/')
    .replace(/(\d(?:\.\d+)?)\s*%\s*of\s+/gi, '$1/100*').toLowerCase();
  // Needs an operator or function, and must not look like a date or phone number.
  if (src.length > 120 || !/\d|pi/.test(src) || !/[+*/^(]|\d\s*-\s*\d|%/.test(src)) return null;
  if (/^\d+(-\d+){2,}$|^\d{1,4}\/\d{1,2}\/\d{1,4}$|^\d{3}-\d{4}$|^(19|20)\d\d\s*-\s*(19|20)\d\d$|^24\/7$/.test(src.trim())) return null;
  const tokens = src.match(/\d+(\.\d+)?|\.\d+|[a-z]+|[-+*/^()%]|\S/g) || [];
  let i = 0;
  const fail = () => { throw new Error('bad'); };
  const expr = () => { let v = term(); while (tokens[i] === '+' || tokens[i] === '-') v = tokens[i++] === '+' ? v + term() : v - term(); return v; };
  const term = () => { let v = unary(); while (['*', '/', '%'].includes(tokens[i])) { const op = tokens[i++]; const r = unary(); v = op === '*' ? v * r : op === '/' ? v / r : v % r; } return v; };
  const unary = () => (tokens[i] === '-' ? (i++, -unary()) : tokens[i] === '+' ? (i++, unary()) : power());
  const power = () => { const v = atom(); return tokens[i] === '^' ? (i++, v ** unary()) : v; };
  const atom = () => {
    const t = tokens[i++];
    if (t === '(') { const v = expr(); if (tokens[i++] !== ')') fail(); return v; }
    if (Object.hasOwn(FUNCS, t)) { if (tokens[i] !== '(') fail(); return FUNCS[t](atom()); }
    if (Object.hasOwn(CONSTS, t)) return CONSTS[t];
    return /^(\d|\.)/.test(t || '') ? Number(t) : fail();
  };
  try {
    const value = expr();
    return i === tokens.length && Number.isFinite(value) ? { title: src.trim(), answer: format(value) } : null;
  } catch { return null; }
}

// unit -> [kind, size in the base unit]
const UNITS = {};
const add = (kind, size, ...names) => names.forEach((n) => { UNITS[n] = [kind, size, names[0]]; });
add('length', 0.001, 'mm', 'millimeter', 'millimeters'); add('length', 0.01, 'cm', 'centimeter', 'centimeters');
add('length', 1, 'm', 'meter', 'meters'); add('length', 1000, 'km', 'kilometer', 'kilometers');
add('length', 0.0254, 'in', 'inch', 'inches'); add('length', 0.3048, 'ft', 'foot', 'feet');
add('length', 0.9144, 'yd', 'yard', 'yards'); add('length', 1609.344, 'mi', 'mile', 'miles');
add('mass', 0.001, 'g', 'gram', 'grams'); add('mass', 1, 'kg', 'kilogram', 'kilograms');
add('mass', 0.45359237, 'lb', 'lbs', 'pound', 'pounds'); add('mass', 0.028349523125, 'oz', 'ounce', 'ounces');
add('volume', 0.001, 'ml', 'milliliter', 'milliliters'); add('volume', 1, 'l', 'liter', 'liters');
add('volume', 3.785411784, 'gal', 'gallon', 'gallons'); add('volume', 0.2365882365, 'cups', 'cup');
add('speed', 1, 'km/h', 'kmh', 'kph'); add('speed', 1.609344, 'mph');
add('data', 1, 'MB', 'mb'); add('data', 1000, 'GB', 'gb'); add('data', 1e6, 'TB', 'tb');
const TEMP = { c: 'C', celsius: 'C', f: 'F', fahrenheit: 'F', k: 'K', kelvin: 'K' };

export function convert(input) {
  const m = String(input).toLowerCase().trim().match(/^(?:convert\s+)?(-?\d+(?:\.\d+)?)\s*°?\s*([a-z/]+)\s+(?:to|in|into|as)\s+°?\s*([a-z/]+)\??$/);
  if (!m) return null;
  const n = Number(m[1]); const [from, to] = [m[2], m[3]];
  if (TEMP[from] && TEMP[to]) {
    const c = TEMP[from] === 'C' ? n : TEMP[from] === 'F' ? ((n - 32) * 5) / 9 : n - 273.15;
    const out = TEMP[to] === 'C' ? c : TEMP[to] === 'F' ? (c * 9) / 5 + 32 : c + 273.15;
    return { title: `${n} °${TEMP[from]}`, answer: `${format(Number(out.toFixed(2)))} °${TEMP[to]}` };
  }
  const a = UNITS[from]; const b = UNITS[to];
  if (!a || !b || a[0] !== b[0]) return null;
  return { title: `${n} ${a[2]}`, answer: `${format(Number(((n * a[1]) / b[1]).toPrecision(7)))} ${b[2]}` };
}
