// The football world: countries and their clubs, built from the Ninety Minutes data (real league structures,
// fictional clubs in real towns). Levels keep their real groups (regional groups, conferences, divisions),
// and there is a pool of feeder clubs below the last modelled level.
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

export const ACADEMY_COUNTRIES = [{ code: 'ENG', name: 'England' },
  ...COUNTRIES.filter(c => !(c.code in PART_OF)).map(c => ({ code: c.code, name: c.name }))]
  .sort((a, b) => a.name.localeCompare(b.name));

export function hasLeagues(code) { return code === 'ENG' || (CFG[code] && !(code in PART_OF)); }

export function namePool(code) {
  if (NAMES[code]) return NAMES[code];
  if (code === 'NIR') return NAMES.IRL || NAMES.ENG;
  return namesFor(code);
}
export function randomName(code) { const P = namePool(code); return { first: pick(P.first), last: pick(P.last) }; }

const ENG_SUFFIX = ['{T} Town', '{T} United', '{T} Athletic', '{T} Rovers', '{T} Wanderers', '{T} Albion', '{T} Borough', '{T} Rangers',
  '{T} Sporting', '{T} Harriers', '{T} Corinthians', '{T} Olympic', '{T} Victoria', '{T} Swifts', '{T} Park', '{T} Vale', '{T} Trinity', 'AFC {T}', 'FC {T}'];

// The season calendar: earliest start and latest finish across the country's top levels.
function calendarOf(code) {
  const tiers = code === 'ENG' ? ENGLAND.tiers : CFG[code].tiers;
  const C = code === 'ENG' ? {} : CFG[code];
  const starts = tiers.map(t => t.start || C.start).filter(Boolean);
  const ends = tiers.map(t => t.end || C.end).filter(Boolean);
  const key = ([m, d]) => ((m + 5) % 12) * 40 + d; // ordered from June
  const start = starts.sort((a, b) => key(a) - key(b))[0] || [8, 8];
  const end = ends.sort((a, b) => key(b) - key(a))[0] || [5, 20];
  return { start, end };
}

// The levels of a country, top first.
function levelSpecs(code) {
  if (code === 'ENG') return ENGLAND.tiers.map(t => ({ name: t.name, size: t.size, groups: null, quality: t.quality, spread: t.spread, up: t.up, down: t.down, po: !!t.playoff }));
  const tiers = [...CFG[code].tiers];
  if (code === 'USA' && CFG.USL) tiers.push(...CFG.USL.tiers);
  return tiers.map(t => ({
    name: t.name, size: t.size, quality: t.quality, spread: t.spread || 3, up: t.up || 0, down: t.down || 0, po: !!(t.po || t.relWith),
    closed: !!t.closed || code === 'USA', rr: t.rr || 2,
    groups: t.groups ? t.groups.map(g => ({ name: g.name, size: g.size || t.size, lat: g.lat, lon: g.lon, towns: g.towns || null })) : null,
  }));
}

function feederSpec(code) {
  if (code === 'ENG') return { size: ENGLAND.feederSize, quality: ENGLAND.feederQuality };
  return CFG[code].feeder || null;
}

function townList(code) {
  if (code === 'ENG') return ENG_TOWNS.map(t => ({ name: t.name, lat: t.lat, lon: t.lon, w: t.w || 1, city: t.city }));
  const list = [...CFG[code].towns, ...(code === 'USA' && CFG.USL ? CFG.USL.towns : [])];
  const seen = new Set();
  return list.filter(t => !seen.has(t.name) && seen.add(t.name));
}

const dist = (a, b) => Math.hypot((a.lat || 0) - (b.lat || 0), ((a.lon || 0) - (b.lon || 0)) * Math.cos(((a.lat || 0) * Math.PI) / 180));

// Build a country's clubs: fictional names in real towns, strongest first within each level.
export function buildCountry(code) {
  const C = CFG[code];
  const specs = levelSpecs(code);
  const towns = townList(code);
  const townByName = Object.fromEntries(towns.map(t => [t.name, t]));
  const suffix = code === 'ENG' ? ENG_SUFFIX : C.suffix;
  const blocked = code === 'ENG' ? ENG_BLOCKED : new Set((C.blocked || '').toLowerCase().split('|'));
  const used = new Set();
  const nameFor = town => {
    const pats = shuffle(suffix.slice());
    if (town.city) pats.unshift('{T} City');
    for (const pat of pats) {
      const n = pat.replace('{T}', town.name);
      if (!used.has(n) && !blocked.has(n.toLowerCase())) { used.add(n); return n; }
    }
    const n = `${town.name} ${used.size + 1}`; used.add(n); return n;
  };
  let id = 1;
  const make = (town, k) => ({
    id: `${code}-${id++}`, name: null, def: null, town: town.name, lat: town.lat, lon: town.lon,
    size: (town.w || 1) * (k === 0 ? 10 : 4) + rand() * 34 - k * 6, level: -1, group: 0, str: 0,
  });
  const out = { code, name: code === 'ENG' ? 'England' : C.name, levels: [], feeder: [], cal: calendarOf(code) };
  // Groups tied to listed towns (closed leagues): their clubs are made first, in those towns.
  const fixed = specs.map(() => []);
  specs.forEach((L, li) => (L.groups || []).forEach((g, gi) => {
    if (!g.towns) return;
    for (let k = 0; k < g.size; k++) {
      const name = g.towns[k % g.towns.length];
      const t = townByName[name] || { name, lat: g.lat, lon: g.lon, w: 1 };
      const c = make(t, Math.floor(k / g.towns.length));
      c.level = li; c.group = gi;
      fixed[li].push(c);
    }
  }));
  const openSize = L => (L.groups ? L.groups.reduce((a, g) => a + g.size, 0) : L.size);
  const openCount = specs.reduce((s, L, li) => s + (fixed[li].length ? 0 : openSize(L)), 0);
  const feed = feederSpec(code);
  const needed = openCount + (feed ? feed.size : 0);
  const copies = [];
  towns.forEach(t => { for (let k = 0; k < (t.w || 1); k++) copies.push({ town: t, k }); });
  while (copies.length < needed) {
    const t = towns[Math.floor(Math.pow(rand(), 1.6) * towns.length)];
    copies.push({ town: t, k: copies.filter(c => c.town === t).length });
  }
  shuffle(copies);
  copies.sort((x, y) => x.k - y.k);
  copies.length = needed;
  const pool = copies.map(({ town, k }) => make(town, k)).sort((a, b) => (b.size + normal() * 8) - (a.size + normal() * 8));
  let i = 0;
  specs.forEach((L, li) => {
    let clubs;
    if (fixed[li].length) clubs = fixed[li];
    else {
      clubs = pool.slice(i, i + openSize(L)); i += openSize(L);
      clubs.forEach(c => { c.level = li; });
      if (L.groups) assignGroups(clubs, L.groups);
    }
    clubs.forEach(c => {
      c.name = c.def = nameFor({ name: c.town, city: (townByName[c.town] || {}).city });
      c.str = Math.round((L.quality + Math.max(-1.8, Math.min(1.8, normal())) * L.spread) * 10) / 10;
    });
    clubs.sort((a, b) => b.str - a.str);
    out.levels.push({
      name: L.name, def: L.name, quality: L.quality, spread: L.spread, up: L.up, down: L.down, po: L.po, closed: !!L.closed, rr: L.rr || 2,
      groups: (L.groups || [{ name: L.name }]).map(g => ({ name: g.name, def: g.name, lat: g.lat, lon: g.lon, size: g.size || L.size, fixed: !!g.towns })), clubs,
    });
  });
  if (feed) {
    out.feeder = pool.slice(i, i + feed.size).map(c => {
      c.level = out.levels.length; c.group = 0;
      c.name = c.def = nameFor({ name: c.town });
      c.str = Math.round((feed.quality + normal() * 2.5) * 10) / 10;
      return c;
    }).sort((a, b) => b.str - a.str);
  }
  out.feederQuality = feed ? feed.quality : null;
  for (const c of allClubs(out)) delete c.size;
  return out;
}

// Regional groups: each club to the nearest group centre that still has room.
export function assignGroups(clubs, groups) {
  const room = groups.map(g => g.size);
  const order = clubs.map(c => ({ c, d: groups.map(g => dist(c, g)) }))
    .sort((a, b) => Math.min(...a.d) - Math.min(...b.d));
  for (const { c, d } of order) {
    const pref = d.map((v, gi) => [v, gi]).sort((a, b) => a[0] - b[0]);
    const gi = (pref.find(([, g]) => room[g] > 0) || pref[0])[1];
    room[gi]--; c.group = gi;
  }
}

// Older saves: add groups, the calendar and feeder clubs without changing any existing club.
export function upgradeCountry(country) {
  if (country.cal && country.levels.every(L => L.groups) && country.feeder) return;
  const specs = levelSpecs(country.code);
  const towns = townList(country.code);
  const tb = Object.fromEntries(towns.map(t => [t.name, t]));
  country.cal = calendarOf(country.code);
  country.levels.forEach((L, li) => {
    const sp = specs[li];
    Object.assign(L, { quality: sp.quality, spread: sp.spread, up: sp.up, down: sp.down, po: sp.po, closed: !!sp.closed, rr: sp.rr || 2 });
    L.clubs.forEach(c => { const t = tb[c.town]; if (t) { c.lat = t.lat; c.lon = t.lon; } c.group = 0; });
    if (sp.groups) {
      if (sp.groups.some(g => g.towns)) {
        const inList = c => sp.groups.findIndex(g => g.towns && g.towns.includes(c.town));
        L.clubs.forEach(c => { c.group = Math.max(0, inList(c)); });
        const count = sp.groups.map((g, gi) => L.clubs.filter(c => inList(c) === gi).length);
        L.clubs.filter(c => inList(c) < 0).forEach(c => { const gi = count.indexOf(Math.min(...count)); c.group = gi; count[gi]++; });
      } else assignGroups(L.clubs, sp.groups);
    }
    L.groups = (sp.groups || [{ name: L.def }]).map(g => ({ name: g.name, def: g.name, lat: g.lat, lon: g.lon, size: g.size || sp.size, fixed: !!g.towns }));
  });
  if (!country.feeder) {
    const feed = feederSpec(country.code);
    country.feeder = [];
    country.feederQuality = feed ? feed.quality : null;
    if (feed) {
      const used = new Set(allClubs(country).map(c => c.name));
      for (let k = 0; k < feed.size; k++) {
        const t = pick(towns);
        let name = `${t.name} ${pick(['Athletic', 'Town', 'United', 'Rovers', 'Sporting', 'Wanderers'])}`;
        if (used.has(name)) name = `${t.name} ${k + 2}`;
        used.add(name);
        country.feeder.push({ id: `${country.code}-f${k + 1}`, name, def: name, town: t.name, lat: t.lat, lon: t.lon, level: country.levels.length, group: 0, str: Math.round((feed.quality + normal() * 2.5) * 10) / 10 });
      }
    }
  }
}

// ---------- Real names (the Ninety Minutes names list) ----------
// Lines: "country XXX", "league 2: Name", "group 3.1: Name", "club 1: Name / Town", "club 3.1: ..." (group 1 of
// level 3), "club feeder: ...". Club lines rename clubs strongest first within each level and group.

export function parseNames(text) {
  const out = {};
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let m;
    if ((m = line.match(/^country\s+([A-Z]{3})$/))) { cur = out[m[1]] = out[m[1]] || { leagues: {}, groups: {}, clubs: {}, feeder: [] }; continue; }
    if (!cur) continue;
    if ((m = line.match(/^league\s+(\d+):\s*(.+)$/))) { cur.leagues[+m[1]] = m[2].trim(); continue; }
    if ((m = line.match(/^group\s+(\d+)\.(\d+):\s*(.+)$/))) { cur.groups[`${m[1]}.${m[2]}`] = m[3].trim(); continue; }
    if ((m = line.match(/^club\s+feeder:\s*(.+)$/))) { const [name, town] = m[1].split(' / ').map(s => s && s.trim()); cur.feeder.push({ name, town }); continue; }
    if ((m = line.match(/^club\s+(\d+)(?:\.(\d+))?:\s*(.+)$/))) {
      const [name, town] = m[3].split(' / ').map(s => s && s.trim());
      const key = `${m[1]}.${m[2] || 1}`;
      (cur.clubs[key] = cur.clubs[key] || []).push({ name, town });
    }
  }
  return out;
}

// Put a names list into effect for a country (or take it back out with no list). Returns the clubs renamed.
export function applyNames(country, parsed) {
  const own = parsed && parsed[country.code];
  const extra = country.code === 'USA' && parsed ? parsed.USL : null;
  const usaLevels = country.code === 'USA' ? CFG.USA.tiers.length : 0;
  let renamed = 0;
  country.levels.forEach((L, li) => {
    let src = own, lv = li + 1;
    if (country.code === 'USA' && li >= usaLevels) { src = extra; lv = li - usaLevels + 1; }
    L.name = (src && src.leagues[lv]) || L.def;
    (L.groups || [{ def: L.def }]).forEach((g, gi) => {
      g.name = (src && src.groups[`${lv}.${gi + 1}`]) || (L.groups.length === 1 ? L.name : g.def);
      const real = ((src && src.clubs[`${lv}.${gi + 1}`]) || []).slice();
      const clubs = L.clubs.filter(c => (c.group || 0) === gi).sort((a, b) => b.str - a.str);
      clubs.forEach(c => { c.name = c.def; });
      // Closed leagues have their clubs in fixed towns: match real clubs to their own towns first.
      const done = new Set();
      if (L.closed) {
        for (const r of real.slice()) {
          const c = clubs.find(x => !done.has(x) && r.town && x.town === r.town);
          if (c) { c.name = r.name; done.add(c); real.splice(real.indexOf(r), 1); renamed++; }
        }
      }
      clubs.filter(c => !done.has(c)).forEach((c, j) => { const r = real[j]; if (r) { c.name = r.name; renamed++; } });
    });
  });
  const feed = (own && own.feeder) || [];
  (country.feeder || []).slice().sort((a, b) => b.str - a.str).forEach((c, j) => { const r = feed[j]; c.name = r ? r.name : c.def; });
  return renamed;
}

export function allClubs(country) { return [...country.levels.flatMap(L => L.clubs), ...(country.feeder || [])]; }
export function leagueClubs(country) { return country.levels.flatMap(L => L.clubs); }
export function findClub(country, id) { return allClubs(country).find(c => c.id === id); }
