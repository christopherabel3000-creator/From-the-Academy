// Real names: the Ninety Minutes names list (names/real-names.txt) applied to the world.
// Lines: "country XXX", "league 2: Name", "group 3.1: Name", "cup cup: Name" (England: cup, lc, trophy; elsewhere
// cup, cup2), "club 1: Name / Town", "club 3.1: ..." (group 1 of level 3), "club feeder: ...", "competition ucl: Name".
// Club lines rename clubs strongest first within each level and group; in closed leagues with clubs in fixed towns,
// a real club goes to the club in its own town first.
import { CFG } from './shared/lite.js';
import { COMP_NAMES, COMP_DEFAULTS } from './shared/continental.js';
import { NAT_COMP_NAMES, NAT_COMP_DEFAULTS } from './shared/national.js';

// The game's own labels, so a list can be taken back out.
const DEF = Object.fromEntries(Object.values(CFG).map(C => [C.code, {
  tiers: C.tiers.map(t => t.name),
  groups: C.tiers.map(t => (t.groups || []).map(g => g.name)),
  cups: (C.cups || []).map(c => c.name),
}]));
const CUP_KEYS = { ENG: ['cup', 'lc', 'trophy'] };
const cupKey = (code, i) => (CUP_KEYS[code] ? CUP_KEYS[code][i] : i === 0 ? 'cup' : `cup${i + 1}`);

export function parseNames(text) {
  const out = { comps: {} };
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    let m;
    if ((m = line.match(/^competition\s+(\w+):\s*(.+)$/))) { out.comps[m[1]] = m[2].trim(); continue; }
    if ((m = line.match(/^country\s+([A-Z]{3})$/))) { cur = out[m[1]] = out[m[1]] || { leagues: {}, groups: {}, cups: {}, clubs: {}, feeder: [] }; continue; }
    if (!cur) continue;
    if ((m = line.match(/^league\s+(\d+):\s*(.+)$/))) { cur.leagues[+m[1]] = m[2].trim(); continue; }
    if ((m = line.match(/^group\s+(\d+)\.(\d+):\s*(.+)$/))) { cur.groups[`${m[1]}.${m[2]}`] = m[3].trim(); continue; }
    if ((m = line.match(/^cup\s+(\w+):\s*(.+)$/))) { cur.cups[m[1]] = m[2].trim(); continue; }
    if ((m = line.match(/^club\s+feeder:\s*(.+)$/))) { const [name, town] = m[1].split(' / ').map(s => s && s.trim()); cur.feeder.push({ name, town }); continue; }
    if ((m = line.match(/^club\s+(\d+)(?:\.(\d+))?:\s*(.+)$/))) {
      const [name, town] = m[3].split(' / ').map(s => s && s.trim());
      const key = `${m[1]}.${m[2] || 1}`;
      (cur.clubs[key] = cur.clubs[key] || []).push({ name, town });
    }
  }
  return out;
}

// League, group, cup and competition names (kept in the game's settings, so they are applied again on every load).
export function applyLabels(world, parsed) {
  for (const k of Object.keys(COMP_DEFAULTS)) COMP_NAMES[k] = (parsed && parsed.comps && parsed.comps[k]) || COMP_DEFAULTS[k];
  for (const k of Object.keys(NAT_COMP_DEFAULTS)) NAT_COMP_NAMES[k] = (parsed && parsed.comps && parsed.comps[k]) || NAT_COMP_DEFAULTS[k];
  for (const C of Object.values(CFG)) {
    const src = parsed && parsed[C.code], D = DEF[C.code];
    const old = C.tiers.map(t => t.name);
    C.tiers.forEach((t, i) => {
      t.name = (src && src.leagues[i + 1]) || D.tiers[i];
      (t.groups || []).forEach((g, gi) => { g.name = (src && src.groups[`${i + 1}.${gi + 1}`]) || D.groups[i][gi]; });
    });
    (C.cups || []).forEach((c, i) => { c.name = (src && src.cups[cupKey(C.code, i)]) || D.cups[i]; });
    const L = world && world.lite && world.lite.c[C.code];
    if (!L) continue;
    for (const d of L.divs) {
      const t = C.tiers[d.t];
      if (!t) continue;
      const rest = d.name.startsWith(old[d.t]) ? d.name.slice(old[d.t].length) : '';
      d.name = t.groups && d.g >= 0 && t.groups[d.g] && rest.startsWith(', ') && d.phase === undefined ? `${t.name}, ${t.groups[d.g].name}` : `${t.name}${rest}`;
    }
    L.cups.forEach((cup, i) => { if (C.cups && C.cups[i]) cup.name = C.cups[i].name; });
    for (const K of L.ko) K.label = K.label.replace(old[K.t] || '\u0000', C.tiers[K.t] ? C.tiers[K.t].name : old[K.t]);
  }
}

// Club names: rename (or, with no list, restore) every club in the world. Returns how many clubs got a real name.
export function applyRealNames(world, parsed) {
  applyLabels(world, parsed);
  let n = 0;
  for (const C of Object.values(CFG)) {
    const L = world.lite.c[C.code];
    if (!L) continue;
    const src = parsed && parsed[C.code];
    const clubs = Object.values(L.clubs);
    clubs.forEach(c => { c.def = c.def || c.name; c.name = c.def; });
    if (!src) continue;
    C.tiers.forEach((tier, t) => {
      const groups = tier.groups ? tier.groups.length : 1;
      for (let g = 0; g < groups; g++) {
        const real = (src.clubs[`${t + 1}.${g + 1}`] || []).slice();
        const here = clubs.filter(c => c.t === t && (groups === 1 || c.g === g) && !c.pa).sort((a, b) => b.str - a.str);
        const done = new Set();
        if (tier.closed || C.fixedTiers) {
          for (const r of real.slice()) {
            const c = here.find(x => !done.has(x) && r.town && x.town === r.town);
            if (c) { c.name = r.name; done.add(c); real.splice(real.indexOf(r), 1); n++; }
          }
        }
        here.filter(c => !done.has(c)).forEach((c, j) => { const r = real[j]; if (r) { c.name = r.name; n++; } });
      }
    });
    const feed = clubs.filter(c => c.t === C.tiers.length).sort((a, b) => b.str - a.str);
    feed.forEach((c, j) => { const r = src.feeder[j]; if (r) c.name = r.name; });
    // Second teams carry their first team's name.
    clubs.filter(c => c.pa).forEach(c => {
      const pa = L.clubs[c.pa] || Object.values(world.lite.c).map(x => x.clubs[c.pa]).find(Boolean);
      if (pa && C.bteams && C.bteams.name) c.name = C.bteams.name.replace('{P}', pa.name);
    });
  }
  return n;
}
