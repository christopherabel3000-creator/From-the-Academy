// The world: every country's leagues, play-offs and cups and every continental competition, run by the Ninety
// Minutes engines (lite.js and continental.js). This file connects them to your career: it finds your club's
// matches, holds them back until you play them, and hands your results back in.
import { rand, poisson } from './shared/rng.js';
import { createLite, liteStep, liteHooks, CFG, liteTable, overallDiv, isSeriesDiv, annualDiv } from './shared/lite.js';
import { createCont, contAdvance, playContDay, compName, ckey, parseKey, finishOrder, leaguesCupPause, campeonesFinalDay } from './shared/continental.js';
import { matchesOn, stageTable, onDay } from './shared/comp.js';
import { createIntl, intlAdvance } from './shared/national.js';
import { tieLeg, tieText } from './shared/ko.js';
import { dayNumber, seasonLabel } from './shared/world.js';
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
  return { id: key, key, code, name: c.name, town: c.town, str: c.str, t: c.t, size: c.size, level: levelOf(S, key), pa: !!c.pa };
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
      out.push({ id: key, key, code: cc, name: c.name, town: c.town, str: c.str, t: c.t, size: c.size, level: levelOf(S, key), pa: !!c.pa, feeder: c.t >= CFG[cc].tiers.length });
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
      return { day, kind: 'cont', label, hk: m.h, ak: m.a, neutral: !!m.neutral, ko: m.ko, comp: comp.id, compKey: comp.key, compName: compName(comp.key) };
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

// ---------- Your club's continental competitions, in words ----------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayText = day => { const x = new Date(day * 864e5); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const nth = n => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const QUAL_ROUND = ['first qualifying round', 'second qualifying round', 'third qualifying round', 'play-off round'];

// Where a club stands in a continental competition it is in: the match to come, a bye, its place in a group, how
// it went out, or the title. Null if the club is not in it.
export function contStatus(S, key, comp) {
  if (!comp.entered[key]) return null;
  const nm = k => clubName(S, k);
  const has = t => t.h === key || t.a === key;
  if (comp.done && comp.winner === key) return 'won it';
  if (comp.done && comp.runnerUp === key) return `runners-up, beaten by ${nm(comp.winner)} in the final`;
  // The last stage the club played in.
  let si = -1;
  comp.stages.forEach((st, i) => { if (st.type === 'ko' ? st.rounds.some(R => R.ties.some(has)) : (st.groups || []).some(g => g.includes(key))) si = i; });
  if (si < 0) {
    if (comp.done) return 'did not play';
    const st = comp.stages[comp.stages.length - 1];
    if (comp.data.byes && comp.data.byes.includes(key) && st && st.type === 'ko') {
      const R = st.rounds[st.rounds.length - 1];
      if (comp.key === 'ccc' && R && R.name === 'Round one') return `a bye to the round of 16, first legs on ${dayText(onDay(comp.y, [3, 3], 3))}`;
      return 'a bye to the next round';
    }
    if (comp.key === 'cpc' && comp.data.mls === key) return `the final at home on ${dayText(campeonesFinalDay(comp.y))}, against the winner of the Mexican champion of champions`;
    if (comp.data.direct && comp.data.direct.includes(key)) return 'straight into the main stage';
    if (comp.data.qEntry && comp.data.qEntry[key]) return `entering in the ${QUAL_ROUND[comp.data.qEntry[key] - 1]}`;
    return 'joining in a later round';
  }
  const st = comp.stages[si];
  const later = si < comp.stages.length - 1;
  if (st.type === 'ko') {
    let R = null, t = null;
    for (const R2 of st.rounds) for (const t2 of R2.ties) if (has(t2)) { R = R2; t = t2; }
    const opp = nm(t.h === key ? t.a : t.h);
    const round = R.name.toLowerCase();
    if (t.winner && t.winner !== key) return `out in the ${round}, beaten by ${opp}`;
    if (t.winner) return comp.done ? `went out after the ${round}` : `through from the ${round}, beating ${opp}; the next round is still to be drawn`;
    if (t.legs === 2) {
      if (!t.l1) return `${round} against ${opp}: first leg ${t.a === key ? 'at home' : 'away'} on ${dayText(R.days[0])}, second leg on ${dayText(R.days[1])}`;
      const [us, them] = t.h === key ? t.l1 : [t.l1[1], t.l1[0]];
      return `${round} against ${opp}: ${us}-${them} after the first leg, second leg ${t.h === key ? 'at home' : 'away'} on ${dayText(R.days[1])}`;
    }
    return `${round} against ${opp}${t.neutral ? ' at a neutral ground' : t.h === key ? ' at home' : ' away'} on ${dayText(R.days[0])}`;
  }
  const gi = st.groups.findIndex(g => g.includes(key));
  const rows = stageTable(st, gi);
  const r = rows.find(x => x.key === key);
  const stName = st.name.toLowerCase();
  const inWhere = st.names && st.names[gi] ? ` (${st.names[gi]})` : st.groups.length > 1 ? ` (group ${gi + 1})` : '';
  if (later || comp.done) return `out in ${/^phase /.test(stName) ? stName : `the ${stName}`}${inWhere}, ${nth(r.pos)} of ${rows.length}`;
  const f = st.fx.find(x => x[3] < 0 && (x[1] === key || x[2] === key));
  const vs = f ? `against ${nm(f[1] === key ? f[2] : f[1])}${st.neutral ? '' : f[1] === key ? ' at home' : ' away'} on ${dayText(f[0])}` : '';
  if (!r.p) return `${stName}${inWhere}${vs ? `: first match ${vs}` : ''}`;
  return `${stName}${inWhere}: ${nth(r.pos)} of ${rows.length} with ${r.pts} ${r.pts === 1 ? 'point' : 'points'} from ${r.p} ${r.p === 1 ? 'match' : 'matches'}${vs ? `; next ${vs}` : ''}`;
}

// The continental competitions a club is in (or has just been in), newest first, with where it stands.
export function contStatusList(S, key) {
  if (!key || !S.world.cont) return [];
  return S.world.cont.comps.filter(c => c.entered[key]).sort((a, b) => (a.done - b.done) || b.y - a.y)
    .map(c => ({ comp: c, name: `${compName(c.key)} ${c.label}`, text: contStatus(S, key, c) }));
}

// After a season in a North American or Mexican top flight: a place in the next champions' cup, if the finish
// guarantees one. The league's champions and the next four in the overall table (North America), the first two
// in the overall table and the tournament finalists (Mexico), the first two (Canada) always get in; a club
// further down can still go through the Leagues Cup, the open cup, the Canadian championship or as places pass
// down. Null otherwise.
export function cccPlace(S, key) {
  const [code] = parseKey(key);
  if (!['USA', 'MEX', 'CAN'].includes(code) || !S.world.cont) return null;
  const c = clubOf(S, key);
  if (!c || c.t !== 0) return null;
  const fo = finishOrder(S.world, code);
  const i = fo.order.indexOf(key);
  const finalist = code === 'MEX' && fo.finals.some(f => f.includes(key));
  const ok = i >= 0 && (code === 'USA' ? i < 5 : code === 'MEX' ? i < 2 || finalist : i < 2);
  if (!ok) return null;
  let y = new Date(S.world.date * 864e5).getUTCFullYear();
  while (S.world.cont.made[`ccc-${y}`]) y++;
  const why = code === 'USA' ? (i === 0 ? 'As champions' : 'With a top-five finish') : finalist ? 'As a tournament finalist' : 'With a top-two finish';
  return `${why}, ${c.name} have a place in the ${compName('ccc')} ${y}, which is drawn in December ${y - 1}.`;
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

// The North American league pauses for the Leagues Cup's first phase.
const PAUSES = { USA: leaguesCupPause };
liteHooks.reserve = (code, cal, y) => {
  const fn = PAUSES[code];
  if (!fn) return [];
  return (cal.endYear === y ? [y] : [y, y + 1]).flatMap(yy => fn(yy));
};
const pauseSets = {};
function paused(code, day) {
  const fn = PAUSES[code];
  if (!fn) return false;
  const y = new Date(day * 864e5).getUTCFullYear(), k = `${code}${y}`;
  return (pauseSets[k] = pauseSets[k] || new Set(fn(y))).has(day);
}

// ---------- League matches postponed for cups and continental football ----------
// As in Ninety Minutes: a league match on, or the day before or after, one of a club's cup or continental matches
// is postponed to a free midweek, the first Tuesday or Wednesday outside the league's breaks with no other match for
// either club the day before, on the day or the day after (inside the season if there is one, otherwise just after
// it). A play-off round whose next leg clashes moves on a day or more. Clubs are checked whenever a cup or continental
// round is drawn, a play-off round is made or a league season begins; your career is told when your club's match moves.

const near = (x, y) => Math.abs(x - y) <= 1;
const weekday = day => new Date(day * 864e5).getUTCDay();
function inBreaks(C, day) {
  const d = new Date(day * 864e5), v = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
  return (C.breaks || []).some(([m1, d1, m2, d2]) => { const a = m1 * 100 + d1, b = m2 * 100 + d2; return a <= b ? v >= a && v <= b : v >= a || v <= b; });
}
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = day => { const d = new Date(day * 864e5); return `${d.getUTCDate()} ${MONTH_NAMES[d.getUTCMonth()]}`; };

// A club's coming days in a continental competition's current round or stage.
function contDaysOf(comp, key) {
  const st = comp.stages[comp.stages.length - 1];
  if (!st || st.done) return [];
  if (st.type === 'ko') {
    const R = st.rounds[st.rounds.length - 1];
    return R && !R.done && R.ties.some(t => !t.winner && (t.h === key || t.a === key)) ? R.days.slice(R.leg) : [];
  }
  return st.fx.filter(f => f[3] < 0 && (f[1] === key || f[2] === key)).map(f => f[0]);
}

// A club's international club football days (continental and intercontinental competitions, not the national cups
// that run with them) from one day to another, as far as the draws have gone, with the competition.
export function contDaysIn(S, key, from, to) {
  const out = [];
  if (!key || !S.world.cont) return out;
  for (const comp of S.world.cont.comps) {
    if (comp.done || !comp.entered[key] || comp.key === 'usoc' || comp.key === 'cch') continue;
    for (const d of contDaysOf(comp, key)) if (d >= from && d <= to) out.push({ day: d, comp, name: compName(comp.key) });
  }
  return out.sort((a, b) => a.day - b.day);
}

// A club's coming match days: its league matches, and its other matches (play-offs, cups, continental) with why.
function matchDays(S, key, { playoffs = true } = {}) {
  const [code, id] = parseKey(key);
  const L = S.world.lite.c[code], today = S.world.date;
  const league = [], other = [];
  const us = t => !t.winner && (t.h === id || t.a === id);
  if (L) {
    for (const div of L.divs) for (let i = div.ptr; i < div.fx.length; i++) { const f = div.fx[i]; if (f[HG] < 0 && (f[H] === id || f[A] === id)) league.push(f[D]); }
    if (playoffs) for (const K of L.ko) {
      if (K.done) continue;
      for (const f of K.gfx || []) if (f[HG] < 0 && (f[H] === id || f[A] === id)) other.push({ d: f[D], why: K.label });
      const R = K.rounds[K.r];
      if (R && R.ties.some(us)) R.days.slice(K.leg).forEach(d => other.push({ d, why: K.label }));
    }
    for (const cup of L.cups) {
      const R = !cup.done && cup.rounds[cup.r];
      if (R && R.drawn && R.ties.some(us)) R.days.slice(cup.leg).forEach(d => other.push({ d, why: cup.name }));
    }
  }
  if (S.world.cont) for (const comp of S.world.cont.comps) if (!comp.done) contDaysOf(comp, key).forEach(d => other.push({ d, why: compName(comp.key) }));
  return { league: league.filter(d => d > today), other: other.filter(x => x.d > today) };
}

// The first free midweek for a league match from a day.
function freeMidweek(S, L, div, f, from) {
  const C = CFG[L.code];
  const a = matchDays(S, ckey(L.code, f[H])), b = matchDays(S, ckey(L.code, f[A]));
  const busy = [...a.league, ...b.league, ...a.other.map(x => x.d), ...b.other.map(x => x.d)];
  const ok = d => (weekday(d) === 2 || weekday(d) === 3) && !inBreaks(C, d) && !paused(L.code, d) && !busy.some(x => near(x, d));
  const last = Math.max(...div.fx.map(x => x[D]));
  for (let d = from; d < last - 1; d++) if (ok(d)) return d;
  for (let d = Math.max(from, last + 2); d < last + 90; d++) if (ok(d)) return d;
  return Math.max(from, last + 3);
}

// Your career hears when one of its clubs' league matches moves.
function noteMove(S, L, div, f, nd, why) {
  const hk = ckey(L.code, f[H]), ak = ckey(L.code, f[A]);
  const me = [S.clubId, S.loan && S.loan.clubId].find(k => k && (k === hk || k === ak));
  if (!me || !S.player) return;
  const tier = CFG[L.code].tiers[div.t];
  (S.moveNotes = S.moveNotes || []).push(`${clubName(S, me)}'s ${tier ? tier.name : 'league'} match against ${clubName(S, me === hk ? ak : hk)} is postponed from ${longDate(f[D])} to ${longDate(nd)} because of the ${why}.`);
}

// Postpone a club's league matches on or next to the given days; then move on any of its league's play-off rounds
// that clash with its clubs' other matches.
export function postponeAround(S, key, days, why) {
  const [code, id] = parseKey(key);
  const L = S.world.lite.c[code];
  if (!L || !days.length) return;
  const today = S.world.date;
  for (const div of L.divs) {
    let moved = false;
    for (let i = div.ptr; i < div.fx.length; i++) {
      const f = div.fx[i];
      if (f[HG] >= 0 || f[D] <= today || (f[H] !== id && f[A] !== id)) continue;
      const hit = days.filter(d => near(f[D], d));
      if (!hit.length) continue;
      const nd = freeMidweek(S, L, div, f, Math.max(Math.max(...hit) + 2, today + 1));
      noteMove(S, L, div, f, nd, why);
      f[D] = nd;
      moved = true;
    }
    if (moved) { const rest = div.fx.slice(div.ptr).sort((p, q) => p[D] - q[D]); div.fx.splice(div.ptr, rest.length, ...rest); }
  }
  for (const K of L.ko) movePlayoff(S, L, K);
}

// A play-off round whose next legs fall on or next to a cup or continental match of one of its clubs moves on.
function movePlayoff(S, L, K) {
  if (K.done || K.wait) return;
  const R = K.rounds[K.r];
  if (!R || !R.days || K.leg >= R.days.length || R.days[K.leg] <= S.world.date) return;
  const ids = R.ties.filter(t => !t.winner).flatMap(t => [t.h, t.a]);
  const other = ids.flatMap(id => matchDays(S, ckey(L.code, id), { playoffs: false }).other);
  const legs = R.days.slice(K.leg);
  const clash = s => other.find(x => legs.some(d => near(x.d, d + s)));
  const first = clash(0);
  if (!first) return;
  let s = 1;
  while (s < 30 && clash(s)) s++;
  const mine = [S.clubId, S.loan && S.loan.clubId].filter(Boolean).map(k => parseKey(k)).find(([c, i]) => c === L.code && ids.includes(i));
  if (mine && S.player) (S.moveNotes = S.moveNotes || []).push(`${K.label}, ${R.name.toLowerCase()}: put back ${s} ${s === 1 ? 'day' : 'days'} to ${longDate(R.days[K.leg] + s)}, because of the ${first.why}.`);
  for (let j = K.leg; j < R.days.length; j++) R.days[j] += s;
}

// After each day: the rounds drawn or made that day, and the league seasons that began, are checked for clashes.
function clearClashes(S) {
  const w = S.world;
  if (!w.cont) return;
  const sig = w.clashSig = w.clashSig || {};
  const live = new Set();
  const check = (k, v) => { live.add(k); if (sig[k] === v) return false; sig[k] = v; return true; };
  const contRound = comp => {
    const st = comp.stages[comp.stages.length - 1];
    if (!st || st.done) return;
    const days = new Map();
    const add = (key, d) => { if (!days.has(key)) days.set(key, []); days.get(key).push(d); };
    if (st.type === 'ko') { const R = st.rounds[st.rounds.length - 1]; if (R && !R.done) R.ties.filter(t => !t.winner).forEach(t => R.days.slice(R.leg).forEach(d => { add(t.h, d); add(t.a, d); })); }
    else st.fx.filter(f => f[3] < 0).forEach(f => { add(f[1], f[0]); add(f[2], f[0]); });
    for (const [key, ds] of days) postponeAround(S, key, ds, compName(comp.key));
  };
  const cupRound = (L, cup) => {
    const R = !cup.done && cup.rounds[cup.r];
    if (!R || !R.drawn) return;
    R.ties.filter(t => !t.winner).forEach(t => [t.h, t.a].forEach(id => postponeAround(S, ckey(L.code, id), R.days.slice(cup.leg), cup.name)));
  };
  // A league season that has just begun, or a league that has just made more fixtures (a split into top and bottom
  // groups), is checked against the rounds already drawn.
  for (const L of Object.values(w.lite.c)) {
    if (!check(`s:${L.code}`, `${L.season}.${L.divs.reduce((n, d) => n + d.fx.length, 0)}`)) continue;
    for (const comp of w.cont.comps) if (!comp.done) {
      const st = comp.stages[comp.stages.length - 1];
      if (!st || st.done) continue;
      const keys = st.type === 'ko' ? st.rounds[st.rounds.length - 1].ties.flatMap(t => [t.h, t.a]) : st.groups.flat();
      for (const key of new Set(keys)) if (parseKey(key)[0] === L.code) { const ds = contDaysOf(comp, key); if (ds.length) postponeAround(S, key, ds, compName(comp.key)); }
    }
    L.cups.forEach(cup => cupRound(L, cup));
  }
  // Continental rounds and stages just made.
  for (const comp of w.cont.comps) {
    const st = comp.stages[comp.stages.length - 1];
    if (check(`c:${comp.id}`, `${comp.stages.length}.${st && st.type === 'ko' ? st.rounds.length : 0}`)) contRound(comp);
  }
  // Domestic cup rounds just drawn, and play-off rounds just made.
  for (const L of Object.values(w.lite.c)) {
    L.cups.forEach((cup, i) => { const R = cup.rounds[cup.r]; if (check(`u:${L.code}:${i}`, `${L.season}.${cup.r}.${R && R.drawn ? 1 : 0}`)) cupRound(L, cup); });
    L.ko.forEach(K => { if (check(`k:${L.code}:${K.key}`, `${L.season}.${K.rounds.length}`)) movePlayoff(S, L, K); });
  }
  for (const k of Object.keys(sig)) if (!live.has(k)) delete sig[k];
}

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
  clearClashes(S);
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

// The season you play in a country if you join a club there today: the one under way or about to start; when the
// one under way is all but over (its league ends within four weeks, or only its play-offs and cup finals are left),
// the next one, which starts once it is over (wait is set until then).
export function joinSeason(S, code) {
  const i = seasonInfo(S, code);
  const d = S.world.date;
  if (i.start >= d || i.end - d > 28) return i;
  const y = i.season + 1;
  return { label: CFG[code].calYear ? String(y) : seasonLabel(y), season: y, start: Math.max(i.end, d) + 1, end: Math.max(i.end, d) + 2, seasons: i.seasons, wait: true };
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
