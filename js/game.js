// The world: every country's leagues, play-offs and cups and every continental competition, run by the Ninety
// Minutes engines (lite.js and continental.js). This file connects them to your career: it finds your club's
// matches, holds them back until you play them, and hands your results back in.
import { rand, poisson } from './shared/rng.js';
import { createLite, liteStep, liteHooks, CFG, liteTable, overallDiv, isSeriesDiv, annualDiv } from './shared/lite.js';
import { createCont, contAdvance, playContDay, compName, ckey, parseKey, finishOrder, naCupDays } from './shared/continental.js';
import { matchesOn } from './shared/comp.js';
import { createIntl, intlAdvance } from './shared/national.js';
import { tieLeg, tieText } from './shared/ko.js';
import { dayNumber } from './shared/world.js';
import { NAMES } from './shared/data/names.js';
import { namesFor } from './shared/data/names2.js';
import { pick } from './shared/rng.js';
import { NATIONS, NATION } from './shared/data/nations.js';

export { CFG, ckey, parseKey, compName, NATIONS, NATION };

const D = 0, H = 1, A = 2, HG = 3, AG = 4;

// Leagues that belong to another country's pyramid: the US second division and second teams.
export const PART_OF = { USL: 'USA', MNP: 'USA' };
const GROUP = { USA: ['USA', 'USL', 'MNP'] };
export const codesOf = code => GROUP[code] || [code];
export const homeOf = code => PART_OF[code] || code;

// Countries you can play in, alphabetical.
export const PLAY_COUNTRIES = Object.values(CFG).filter(C => !PART_OF[C.code] && C.code !== 'OPL').map(C => ({ code: C.code, name: C.name })).sort((a, b) => a.name.localeCompare(b.name));
export const hasLeagues = code => !!CFG[code] && !PART_OF[code] && code !== 'OPL';

export function namePool(code) {
  if (NAMES[code]) return NAMES[code];
  if (code === 'NIR') return NAMES.IRL || NAMES.ENG;
  return namesFor(code);
}
export function randomName(code) { const P = namePool(homeOf(code)); return { first: pick(P.first), last: pick(P.last) }; }

// ---------- Creating the world ----------

export function createWorld(date) {
  const world = { date, season: new Date(date * 864e5).getUTCFullYear(), clubs: {}, players: {}, news: [], lite: null, cont: null };
  createLite(world);
  createCont(world);
  createIntl(world);
  return world;
}

export const L = (S, code) => S.world.lite.c[code];

// A club from its key ("ENG:100042").
export function clubOf(S, key) {
  if (!key) return null;
  const [code, id] = parseKey(key);
  const Lx = S.world.lite.c[code];
  return Lx ? Lx.clubs[id] : null;
}
export function clubName(S, key) { const c = clubOf(S, key); return c ? c.name : 'Unknown club'; }
export const strOf = (S, key) => { const c = clubOf(S, key); return c ? c.str : 50; };

// National levels of a country: its own levels, then (for the US) the second division's, then the feeder leagues.
export function levelList(code) {
  const out = [];
  for (const cc of codesOf(code)) {
    if (cc === 'MNP') continue;
    CFG[cc].tiers.forEach((t, i) => out.push({ code: cc, t: i, name: t.name }));
  }
  const C = CFG[code];
  if (C.feeder) out.push({ code, t: C.tiers.length, name: 'Feeder leagues', feeder: true });
  return out;
}
export function levelOf(S, key) {
  const [code, id] = parseKey(key);
  const c = clubOf(S, key);
  if (!c) return 99;
  if (code === 'MNP') return levelList('USA').length;
  return levelList(homeOf(code)).findIndex(l => l.code === code && l.t === c.t);
}
export function levelName(S, key) {
  const [code] = parseKey(key);
  const c = clubOf(S, key);
  if (!c) return '';
  if (c.t >= CFG[code].tiers.length) return 'Feeder leagues';
  return S.world.lite.c[code].divs.find(d => d.st[c.id]) ? S.world.lite.c[code].divs.find(d => d.st[c.id]).name : CFG[code].tiers[c.t].name;
}

// A club as the career code sees it: id is its key.
export function clubView(S, key) {
  const c = clubOf(S, key);
  if (!c) return null;
  const [code] = parseKey(key);
  return { id: key, key, code, name: c.name, town: c.town, str: c.str, t: c.t, level: levelOf(S, key), pa: !!c.pa };
}

// Every club of a country (the US with its second division and second teams), with keys and national levels.
export function nationalClubs(S, code, { reserves = false } = {}) {
  const out = [];
  for (const cc of codesOf(code)) {
    const Lx = S.world.lite.c[cc];
    if (!Lx || (cc === 'MNP' && !reserves)) continue;
    for (const c of Object.values(Lx.clubs)) {
      if (c.pa && !reserves) continue;
      const key = ckey(cc, c.id);
      out.push({ id: key, key, code: cc, name: c.name, town: c.town, str: c.str, t: c.t, level: levelOf(S, key), pa: !!c.pa, feeder: c.t >= CFG[cc].tiers.length });
    }
  }
  return out;
}

// ---------- Your club's matches ----------

const roundRule = K => (K.ruleByRound && K.ruleByRound[K.r]) || K.rule || {};

// Your club's match on a day, if it has one: continental first (should a league or cup match fall on the same day,
// it goes ahead without you), then play-off, cup or league.
export function findMatch(S, key, day) {
  return contMatch(S, key, day) || leagueMatch(S, key, day);
}

// Your club's league, play-off or domestic cup match on a day.
export function leagueMatch(S, key, day) {
  if (!key) return null;
  const [code, id] = parseKey(key);
  const Lx = S.world.lite.c[code];
  if (!Lx) return null;
  for (const div of Lx.divs) {
    for (let i = div.ptr; i < div.fx.length; i++) {
      const f = div.fx[i];
      if (f[D] > day) break;
      if (f[D] === day && f[HG] < 0 && (f[H] === id || f[A] === id)) {
        const label = isSeriesDiv(Lx, div) || CFG[code].mls ? CFG[code].tiers[div.t].name : div.name;
        return { day, kind: 'league', label, hk: ckey(code, f[H]), ak: ckey(code, f[A]), neutral: false, ko: null };
      }
    }
  }
  for (const K of Lx.ko) {
    if (K.done || K.wait) continue;
    const R = K.rounds[K.r];
    if (!R || R.days[K.leg] !== day) continue;
    const t = R.ties.find(x => x.h === id || x.a === id);
    if (!t) continue;
    const lg = tieLeg(t, K.leg, roundRule(K));
    if (!lg) continue;
    return { day, kind: 'ko', label: `${K.label}, ${R.name.toLowerCase()}${t.legs === 2 ? (K.leg ? ', second leg' : ', first leg') : ''}`, hk: ckey(code, lg.host), ak: ckey(code, lg.away), neutral: !!lg.neutral, ko: lg.ko };
  }
  for (const cup of Lx.cups) {
    if (cup.done) continue;
    const R = cup.rounds[cup.r];
    if (!R || R.days[cup.leg] !== day) continue;
    const t = R.ties.find(x => x.h === id || x.a === id);
    if (!t) continue;
    const rule = cup.noET && R.name !== 'Final' ? { noET: true } : {};
    const lg = tieLeg(t, cup.leg, rule);
    if (!lg) continue;
    return { day, kind: 'cup', label: `${cup.name}, ${R.name.toLowerCase()}${t.legs === 2 ? (cup.leg ? ', second leg' : ', first leg') : ''}`, hk: ckey(code, lg.host), ak: ckey(code, lg.away), neutral: !!lg.neutral, ko: lg.ko };
  }
  return null;
}

// Your club's continental match on a day.
export function contMatch(S, key, day) {
  if (!key) return null;
  if (S.world.cont) {
    for (const comp of S.world.cont.comps) {
      if (comp.done) continue;
      const m = matchesOn(comp, day).find(x => x.h === key || x.a === key);
      if (!m) continue;
      const st = comp.stages[comp.stages.length - 1];
      let label = `${compName(comp.key)}, ${st.type === 'ko' ? m.round.name.toLowerCase() : st.name.toLowerCase()}`;
      if (st.type === 'ko' && m.tie && m.tie.legs === 2) label += m.round.leg ? ', second leg' : ', first leg';
      return { day, kind: 'cont', label, hk: m.h, ak: m.a, neutral: !!m.neutral, ko: m.ko, comp: comp.id };
    }
  }
  return null;
}

// Your club's continental matches on a day, to report once the day is played (when you are not in them):
// the label, where, the opponent, and what to read the result from.
export function contWatch(S, key, day) {
  const out = [];
  if (!key || !S.world.cont) return out;
  for (const comp of S.world.cont.comps) {
    if (comp.done) continue;
    const st = comp.stages[comp.stages.length - 1];
    for (const m of matchesOn(comp, day)) {
      if (m.h !== key && m.a !== key) continue;
      let label = `${compName(comp.key)}, ${st.type === 'ko' ? m.round.name.toLowerCase() : st.name.toLowerCase()}`;
      if (st.type === 'ko' && m.tie && m.tie.legs === 2) label += m.round.leg ? ', second leg' : ', first leg';
      const row = st.type === 'ko' ? null : st.fx.find(f => f[0] === day && f[1] === m.h && f[2] === m.a && f[3] < 0);
      out.push({ comp, key, label, home: m.neutral ? null : m.h === key, opp: m.h === key ? m.a : m.h, tie: m.tie || null, leg: m.round ? m.round.leg : 0, row });
    }
  }
  return out;
}

// Every senior fixture of your club this season (league, play-offs, cups, continental), for the club page.
export function clubFixtures(S, key) {
  const [code, id] = parseKey(key);
  const Lx = S.world.lite.c[code];
  const out = [];
  if (!Lx) return out;
  const name = k => clubName(S, k);
  for (const div of Lx.divs) for (const f of div.fx) if (f[H] === id || f[A] === id) {
    const home = f[H] === id;
    out.push({ d: f[D], comp: CFG[code].mls ? CFG[code].tiers[div.t].name : div.name, opp: name(ckey(code, home ? f[A] : f[H])), home, score: f[HG] >= 0 ? (home ? [f[HG], f[AG]] : [f[AG], f[HG]]) : null });
  }
  const koRounds = (label, rounds) => rounds.forEach(R => R.ties.forEach(t => {
    if (t.h !== id && t.a !== id) return;
    const opp = t.h === id ? t.a : t.h;
    out.push({ d: R.days[0], comp: `${label}, ${R.name.toLowerCase()}`, opp: name(ckey(code, opp)), home: t.neutral ? null : t.legs === 2 ? null : t.h === id, text: t.winner ? tieText(i => name(ckey(code, i)), t) : null });
  }));
  for (const K of Lx.ko) koRounds(K.label, K.rounds);
  for (const cup of Lx.cups) koRounds(cup.name, cup.rounds.filter(R => R.drawn));
  if (S.world.cont) for (const comp of S.world.cont.comps) for (const st of comp.stages) {
    if (st.type === 'ko') st.rounds.forEach(R => R.ties.forEach(t => {
      if (t.h !== key && t.a !== key) return;
      out.push({ d: R.days[0], comp: `${compName(comp.key)}, ${R.name.toLowerCase()}`, opp: name(t.h === key ? t.a : t.h), home: t.legs === 2 ? null : t.h === key, text: t.winner ? tieText(name, t) : null });
    }));
    else for (const f of st.fx) if (f[1] === key || f[2] === key) {
      const home = f[1] === key;
      out.push({ d: f[0], comp: `${compName(comp.key)}, ${st.name.toLowerCase()}`, opp: name(home ? f[2] : f[1]), home: st.neutral ? null : home, score: f[3] >= 0 ? (home ? [f[3], f[4]] : [f[4], f[3]]) : null });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

// ---------- Holding and forcing your matches ----------

let cur = null; // the career being played
export function bind(S) { cur = S; }

const isOurs = (code, id) => cur && cur.hold && cur.hold.keys.includes(ckey(code, id));

liteHooks.held = (Lx, h, a, day) => {
  if (!cur || !cur.hold || cur.hold.day !== day) return false;
  if (!isOurs(Lx.code, h) && !isOurs(Lx.code, a)) return false;
  return !cur.force;
};
liteHooks.play = (Lx, host, away, neutral, ko) => {
  if (!cur || !cur.force) return null;
  const F = cur.force;
  const hk = ckey(Lx.code, host), ak = ckey(Lx.code, away);
  if (!(hk === F.hk && ak === F.ak) && !(hk === F.ak && ak === F.hk)) return null;
  F.used = true;
  return forced(F, hk, ko);
};

// League calendars keep their clubs' cup and continental days free, so no club has two matches on one day: the
// North American league pauses for the Leagues Cup's first phase and plays its midweek rounds away from the
// Champions Cup, open cup, Canadian championship and derby of the Americas; the second division and the second
// teams keep the open cup's days free, and the Canadian league the Champions Cup's and Canadian championship's.
const RESERVE = { USA: ['ccc', 'usoc', 'cch', 'lgc', 'ic'], USL: ['usoc'], MNP: ['usoc'], CAN: ['ccc', 'cch'] };
liteHooks.reserve = (code, cal, y) => {
  const comps = RESERVE[code];
  if (!comps) return [];
  const years = cal.endYear === y ? [y] : [y, y + 1];
  return years.flatMap(yy => naCupDays(yy, comps));
};

// Your result (ninety minutes), then extra time and penalties if a knockout needs them.
export function forced(F, hk, ko) {
  const flip = hk !== F.hk;
  const hg = flip ? F.ag : F.hg, ag = flip ? F.hg : F.ag;
  const res = { hg, ag, et: null, pens: null, winner: hg > ag ? 0 : ag > hg ? 1 : null };
  if (!ko) return res;
  const sh = flip ? F.sa : F.sh, sa = flip ? F.sh : F.sa;
  const d = sh - sa;
  const lh = 1.31 * Math.exp(0.07 * d), la = 1.31 * Math.exp(-0.07 * d);
  const tot = () => [hg + ko.agg[0] + (res.et ? res.et[0] : 0), ag + ko.agg[1] + (res.et ? res.et[1] : 0)];
  let t = tot();
  if (t[0] === t[1] && !ko.noET) {
    res.et = F.et ? (flip ? [F.et[1], F.et[0]] : F.et.slice()) : [poisson(lh / 3), poisson(la / 3)];
    t = tot();
  }
  if (t[0] !== t[1]) res.winner = t[0] > t[1] ? 0 : 1;
  else if (!ko.noPens) {
    const p = [0, 0];
    for (let i = 0; i < 5; i++) { if (rand() < 0.76) p[0]++; if (rand() < 0.75) p[1]++; }
    while (p[0] === p[1]) { if (rand() < 0.76) p[0]++; if (rand() < 0.75) p[1]++; }
    res.pens = p; res.winner = p[0] > p[1] ? 0 : 1;
  } else res.winner = null;
  F.res = flip ? { ...res, hg: res.ag, ag: res.hg, et: res.et && [res.et[1], res.et[0]], pens: res.pens && [res.pens[1], res.pens[0]], winner: res.winner === null ? null : 1 - res.winner } : res;
  return res;
}

// Play one day of the world. With a hold set for this day, your club's match waits unless a result is forced.
export function stepDay(S, day) {
  bind(S);
  const w = S.world;
  w.date = day;
  w.season = new Date(day * 864e5).getUTCFullYear();
  contAdvance(w, day);
  for (const Lx of Object.values(w.lite.c)) liteStep(w, Lx, day);
  let override = null;
  if (S.force && S.force.kind === 'cont') {
    override = { hk: S.force.hk, ak: S.force.ak, result: forced(S.force, S.force.hk, S.force.ko) };
    S.force.used = true;
  }
  if (!S.hold || S.hold.kind !== 'cont' || override) playContDay(w, day, override, null);
  // International football (the Ninety Minutes international system). Your nation's match, once played, is handed in.
  if (!w.intl) { w.players = w.players || {}; w.news = []; createIntl(w); w.intl.cursor = day - 1; }
  if (S.force && S.force.kind === 'intl') {
    w.intl.ntOverride = { h: S.force.hk, a: S.force.ak, res: forced(S.force, S.force.hk, S.force.ko) };
    S.force.used = true;
  }
  intlAdvance(w, day);
  w.intl.ntOverride = null;
}

// The day after the last day played.
export const today = S => S.world.date;

// ---------- Seasons ----------

// The home league's season: its label, first and last match days, and whether it is over.
export function seasonInfo(S, code) {
  const Lx = S.world.lite.c[code];
  const fx = Lx.divs.flatMap(d => d.fx);
  const days = fx.map(f => f[D]);
  return { label: Lx.label, season: Lx.season, start: Math.min(...days), end: Math.max(...days), seasons: Lx.history.length };
}

// Tables for the screens: every division of a country (and its US partners), with zones.
export function divisionsOf(S, code) {
  const out = [];
  for (const cc of codesOf(code)) {
    const Lx = S.world.lite.c[cc];
    if (!Lx) continue;
    const C = CFG[cc];
    if (C.mls) out.push({ code: cc, name: `${C.tiers[0].name}, overall`, div: overallDiv(Lx) });
    for (const d of Lx.divs) out.push({ code: cc, name: C.mls ? `${d.name.split(', ').pop()} (Division Series)` : d.name, div: d, series: C.mls });
    C.tiers.forEach((tier, t) => { if (tier.apcl) out.push({ code: cc, name: `${tier.name} overall`, div: annualDiv(Lx, t) }); });
  }
  return out;
}
export function tableRows(S, entry) {
  const Lx = S.world.lite.c[entry.code];
  return liteTable(Lx, entry.div, !!entry.series).map(r => ({ ...r, key: ckey(entry.code, r.id), name: Lx.clubs[r.id].name }));
}

// Knockouts and cups of a country this season, as lines of results.
export function knockoutsOf(S, code) {
  const out = [];
  for (const cc of codesOf(code)) {
    const Lx = S.world.lite.c[cc];
    if (!Lx) continue;
    for (const K of Lx.ko) out.push({ name: K.label, log: K.log.slice(), done: K.done });
    for (const cup of Lx.cups) out.push({ name: cup.name, log: cup.rounds.filter(R => R.ties.some(t => t.winner)).map(R => `${R.name}: ${R.ties.filter(t => t.winner).length} ties played`).concat(cup.log), done: cup.done });
  }
  return out;
}

// Continental competitions running now that involve this country's clubs (or all of them).
export function contSummary(S, conf) {
  if (!S.world.cont) return [];
  return S.world.cont.comps.filter(c => !conf || c.conf === conf).map(c => ({ id: c.id, name: `${compName(c.key)} ${c.label}`, log: c.log.slice(-12), done: c.done, winner: c.winner ? clubName(S, c.winner) : null }));
}

export function lastFinish(S, code) { return finishOrder(S.world, code); }

export function dayOf(y, m, d) { return dayNumber(y, m, d); }
