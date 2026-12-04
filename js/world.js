// The football world: countries and their clubs, built from the Ninety Minutes data (real league structures,
// fictional clubs in real towns). Milestone 1 uses it for your academy league; Milestone 3 brings it fully to life.
import { rand, normal, shuffle, pick } from './shared/rng.js';
import { COUNTRIES } from './shared/data/countries.js';
import { ENGLAND, TOWNS as ENG_TOWNS, BLOCKED_NAMES as ENG_BLOCKED } from './shared/data/england.js';
import { NATIONS, NATION } from './shared/data/nations.js';
import { NAMES } from './shared/data/names.js';
import { namesFor } from './shared/data/names2.js';

export { NATIONS, NATION };

// League configs that are part of another country (the US second teams and second division) or a regional league.
const PART_OF = { MNP: 'USA', USL: 'USA', OPL: null };
const CFG = Object.fromEntries(COUNTRIES.map(c => [c.code, c]));

// Countries you can start your academy career in, alphabetical.
export const ACADEMY_COUNTRIES = [{ code: 'ENG', name: 'England' },
  ...COUNTRIES.filter(c => !(c.code in PART_OF)).map(c => ({ code: c.code, name: c.name }))]
  .sort((a, b) => a.name.localeCompare(b.name));

export function hasLeagues(code) { return code === 'ENG' || (CFG[code] && !(code in PART_OF)); }

// Name pools: the British and Irish pools for the home nations, the language pools for everyone else.
export function namePool(code) {
  if (NAMES[code]) return NAMES[code];
  if (code === 'NIR') return NAMES.IRL || NAMES.ENG;
  return namesFor(code);
}
export function randomName(code) { const P = namePool(code); return { first: pick(P.first), last: pick(P.last) }; }

const ENG_SUFFIX = ['{T} Town', '{T} United', '{T} Athletic', '{T} Rovers', '{T} Wanderers', '{T} Albion', '{T} Borough', '{T} Rangers',
  '{T} Sporting', '{T} Harriers', '{T} Corinthians', '{T} Olympic', '{T} Victoria', '{T} Swifts', '{T} Park', '{T} Vale', '{T} Trinity', 'AFC {T}', 'FC {T}'];

function tierCount(t) { return (t.size || 0) * (t.groups ? t.groups.length : 1); }

// The levels of a country: [{name, size, quality, spread}] in order, top first.
function levelsOf(code) {
  if (code === 'ENG') return ENGLAND.tiers.map(t => ({ name: t.name, n: t.size, quality: t.quality, spread: t.spread }));
  const tiers = [...CFG[code].tiers];
  if (code === 'USA' && CFG.USL) tiers.push(...CFG.USL.tiers);
  return tiers.map(t => ({ name: t.name, n: tierCount(t), quality: t.quality, spread: t.spread || 3 }));
}

// Build a country's clubs: fictional names in real towns, strongest first at each level.
export function buildCountry(code) {
  const levels = levelsOf(code);
  const C = CFG[code];
  const towns = code === 'ENG' ? ENG_TOWNS.map(t => ({ name: t.name, w: t.w || 1, city: t.city })) : [...C.towns, ...(code === 'USA' && CFG.USL ? CFG.USL.towns : [])];
  const suffix = code === 'ENG' ? ENG_SUFFIX : C.suffix;
  const blocked = code === 'ENG' ? ENG_BLOCKED : new Set((C.blocked || '').toLowerCase().split('|'));
  const needed = levels.reduce((s, l) => s + l.n, 0);
  const copies = [];
  towns.forEach(t => { for (let k = 0; k < (t.w || 1); k++) copies.push({ town: t, k }); });
  while (copies.length < needed) {
    const t = towns[Math.floor(Math.pow(rand(), 1.6) * towns.length)];
    copies.push({ town: t, k: copies.filter(c => c.town === t).length });
  }
  shuffle(copies);
  copies.sort((x, y) => x.k - y.k);
  copies.length = needed;
  const used = new Set();
  const clubs = copies.map(({ town, k }) => {
    let name = null;
    const pats = shuffle(suffix.slice());
    if (town.city) pats.unshift('{T} City');
    for (const pat of pats) {
      const n = pat.replace('{T}', town.name);
      if (!used.has(n) && !blocked.has(n.toLowerCase())) { name = n; break; }
    }
    if (!name) name = `${town.name} ${used.size + 1}`;
    used.add(name);
    return { name, town: town.name, size: (town.w || 1) * (k === 0 ? 10 : 4) + rand() * 34 - k * 6 };
  }).sort((a, b) => (b.size + normal() * 8) - (a.size + normal() * 8));
  let i = 0, id = 1;
  const out = { code, name: code === 'ENG' ? 'England' : C.name, levels: [] };
  levels.forEach((L, li) => {
    const list = clubs.slice(i, i + L.n).map(c => ({
      id: `${code}-${id++}`, name: c.name, def: c.name, town: c.town, level: li,
      str: Math.round((L.quality + Math.max(-1.8, Math.min(1.8, normal())) * L.spread) * 10) / 10,
    })).sort((a, b) => b.str - a.str);
    i += L.n;
    out.levels.push({ name: L.name, def: L.name, clubs: list });
  });
  return out;
}

// ---------- Real names (the Ninety Minutes names list) ----------
// Lines: "country XXX", "league 2: Name", "club 1: Name / Town", "club 3.1: ..." (groups), "club feeder: ...".

export function parseNames(text) {
  const out = {};
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let m;
    if ((m = line.match(/^country\s+([A-Z]{3})$/))) { cur = out[m[1]] = out[m[1]] || { leagues: {}, clubs: {} }; continue; }
    if (!cur) continue;
    if ((m = line.match(/^league\s+(\d+):\s*(.+)$/))) { cur.leagues[+m[1]] = m[2].trim(); continue; }
    if ((m = line.match(/^club\s+(\d+)(?:\.\d+)?:\s*(.+)$/))) {
      const [name, town] = m[2].split(' / ').map(s => s && s.trim());
      (cur.clubs[+m[1]] = cur.clubs[+m[1]] || []).push({ name, town });
    }
  }
  return out;
}

// Put a names list into effect for a country (or take it back out with no list).
export function applyNames(country, parsed) {
  const own = parsed && parsed[country.code];
  // The US second division is listed under its own code in the names list.
  const extra = country.code === 'USA' && parsed ? parsed.USL : null;
  const usaLevels = country.code === 'USA' && own ? Object.keys(own.leagues).length || 1 : 0;
  let renamed = 0;
  country.levels.forEach((L, li) => {
    let src = own;
    let lv = li + 1;
    if (extra && li >= usaLevels) { src = extra; lv = li - usaLevels + 1; }
    L.name = (src && src.leagues[lv]) || L.def;
    const real = (src && src.clubs[lv]) || [];
    L.clubs.forEach((c, j) => {
      const r = real[j];
      c.name = r ? r.name : c.def;
      if (r) renamed++;
    });
  });
  return renamed;
}

export function allClubs(country) { return country.levels.flatMap(L => L.clubs); }
export function findClub(country, id) { return allClubs(country).find(c => c.id === id); }
