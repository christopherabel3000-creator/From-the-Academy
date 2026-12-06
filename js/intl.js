// From the Academy: your international career. The competitions, windows, draws, ratings and every other nation's
// results come from the Ninety Minutes international system (shared/national.js); this file decides when you are
// called up, which of your nation's matches you play, and keeps your caps, goals and nationality ties.
import { chance, rand } from './shared/rng.js';
import { matchesOn } from './shared/comp.js';
import { natElo, eloOvr, windowsOf, YOUTH, finOf, sideForKey, youthSidesOf, youthSideName, natCompName, nationName } from './shared/national.js';
import { eligibleFor, canSwitch, noteCap } from './shared/dual.js';
import { NATION } from './shared/data/nations.js';
import { overall } from './player.js';
import { contDaysIn, clubName } from './game.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const formOf = f => (f && f.length ? f.slice(-5).reduce((t, x) => t + x, 0) / Math.min(5, f.length) : 6.5);
const logistic = x => 1 / (1 + Math.exp(-x));

export function initIntl(S) {
  const p = S.player;
  if (p.nat2 === undefined) p.nat2 = null;
  S.intl = S.intl || { rep: null, caps: 0, goals: 0, ccaps: 0, youth: {}, games: [], played: {}, honours: [], camp: null, decided: {}, histSeen: 0, form: [] };
  if (!S.intl.rep || !eligibleFor(S.world, p, S.intl.rep)) S.intl.rep = p.tied || p.nat;
  S.world.ourNation = S.intl.rep;
  if (S.intl.histSeen === 0 && S.world.intl) S.intl.histSeen = S.world.intl.hist.length;
}

export const repNation = S => S.intl.rep;
export const natName = code => nationName(code);

// The nations you could play for now.
export function nationOptions(S) {
  const p = S.player;
  return [p.nat, p.nat2].filter((c, i, a) => c && a.indexOf(c) === i && NATION[c] && eligibleFor(S.world, p, c));
}
export function chooseNation(S, code) {
  if (!nationOptions(S).includes(code) || code === S.intl.rep) return null;
  S.intl.rep = code;
  S.world.ourNation = code;
  S.intl.camp = null;
  const t = `You make yourself available for ${nationName(code)}.`;
  S.log.unshift({ d: S.world.date, t });
  return t;
}
export function tieText(S) {
  const p = S.player;
  if (!p.nat2) return `${nationName(p.nat)} only.`;
  if (!p.tied) return `You hold ${nationName(p.nat)} and ${nationName(p.nat2)} nationality and can still play for either. A competitive senior match (not a friendly) ties you to that nation for good.`;
  if (canSwitch(S.world, p)) return `You have played competitive senior football for ${nationName(p.tied)}, but you could still make a one-off switch: no more than three competitive caps, all before 21, none at a finals tournament, and three years since the last.`;
  return `You are tied to ${nationName(p.tied)}.`;
}

// The level each side picks at: the senior side from the nation's rating (as in Ninety Minutes' call-ups), the youth
// sides that level less the age group's gap.
export function seniorLevel(S, code = S.intl.rep) { return eloOvr(natElo(S.world, code)); }
function youthLevel(S, code, key) { const Y = YOUTH[finOf(key)]; return seniorLevel(S, code) - (Y ? Y.gap : 10); }
function ageLimit(key) { const Y = YOUTH[finOf(key)]; return Y ? Y.age : 21; }

function natScore(S) {
  const p = S.player;
  const club = S.ft ? 0 : -3;
  return overall(p) + (formOf(p.formSr && p.formSr.length ? p.formSr : p.form) - 6.5) * 1.2 + (formOf(S.intl.form) - 6.5) + Math.min(3, (p.rep || 0) / 25) + club + Math.min(0, (p.cond - 70) / 5);
}

// The nation's matches on a day: senior competitions, an arranged friendly, then the youth sides' competitions.
function natMatchesOn(S, d) {
  const w = S.world, code = S.intl.rep;
  const out = [];
  if (!w.intl) return out;
  for (const comp of w.intl.comps) {
    if (comp.done) continue;
    for (const m of matchesOn(comp, d)) if (m.h === code || m.a === code) out.push({ comp, m, youth: !!comp.youth, key: comp.key });
  }
  const ar = w.intl.ntFriendly && w.intl.ntFriendly[d];
  if (ar && (ar.h === code || ar.a === code) && !out.some(x => !x.youth)) out.push({ comp: null, m: { h: ar.h, a: ar.a, neutral: false, ko: null }, youth: false, key: 'friendly' });
  return out;
}

// Does your nation play only friendlies (no competitive senior match) from one day to another?
function friendliesOnly(S, from, to) {
  for (let d = from; d <= to; d++) if (natMatchesOn(S, d).some(x => !x.youth && x.key !== 'friendly')) return false;
  return true;
}
// The first-team club you would leave behind (your loan club while on loan).
const myClub = S => (S.loan ? S.loan.clubId : S.ft ? S.clubId : null);
const dayText0 = day => { const x = new Date(day * 864e5); return `${x.getUTCDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][x.getUTCMonth()]}`; };

// In a window's camp with nothing but friendlies left: a continental match for your club comes first, so you go
// back to it (and stay there for the rest of the window).
export function staysForClub(S, d) {
  const I = S.intl;
  return !!(I && I.camp && I.camp.picked && I.camp.side === 'senior' && !I.camp.comp && I.camp.until !== null && friendliesOnly(S, d, I.camp.until));
}

const finalsAlive = (comp, code) => {
  const ko = comp.stages[1];
  if (!ko) return true;
  return ko.rounds[ko.rounds.length - 1].ties.some(t => t.h === code || t.a === code) && !ko.rounds.slice(0, -1).some(R => R.ties.some(t => t.loser === code));
};

// Each day: windows open (the senior squad is named), finals squads are named a week before the first match,
// camps end, and your nation's tournament wins are noted.
export function intlDay(S, d) {
  if (!S.world.intl) return [];
  initIntl(S);
  const out = [];
  const I = S.intl, p = S.player, code = I.rep, w = S.world;
  if (I.dayDone >= d) return out;
  I.dayDone = d;
  if (I.camp && I.camp.until !== null && d > I.camp.until) I.camp = null;
  if (I.camp && I.camp.comp) {
    const comp = w.intl.comps.find(c => c.id === I.camp.comp);
    if (!comp || comp.done || !finalsAlive(comp, code)) { if (I.camp.picked) out.push(`Your time with ${nationName(code)} at the ${natCompName(I.camp.key)} is over. Back to your club.`); I.camp = null; }
  }
  // Senior windows.
  const y = new Date(d * 864e5).getUTCFullYear();
  for (const win of windowsOf(y)) {
    if (d < win.from || d > win.to || I.decided[win.id]) continue;
    I.decided[win.id] = true;
    if (I.camp && I.camp.comp) continue;
    if (p.age < 16) continue;
    const thr = seniorLevel(S) - (code === 'ENG' ? 7 : 6);
    const picked = p.inj === 0 && chance(logistic((natScore(S) - thr) / 1.5));
    // Only friendlies for your nation, and a continental match for your club in the window: you stay with your club.
    const club = picked && myClub(S);
    const clash = club && friendliesOnly(S, d, win.to) && contDaysIn(S, club, d, win.to)[0];
    if (clash) {
      const t = `${nationName(code)} play only friendlies in this window, and ${clubName(S, club)} have a ${clash.name} match on ${dayText0(clash.day)}, so you stay with your club.`;
      out.push(t); S.log.unshift({ d, t });
      continue;
    }
    if (picked) {
      I.camp = { side: 'senior', picked: true, until: win.to, why: 'international window' };
      const first = !I.caps && !I.called;
      I.called = (I.called || 0) + 1;
      const t = first ? `You have been called up by ${nationName(code)} for the first time!` : `You are in the ${nationName(code)} squad for the international window.`;
      out.push(t); S.log.unshift({ d, t });
    } else if (I.called && p.inj === 0 && overall(p) >= thr - 3) out.push(`${nationName(code)} name their squad for the international window. You are left out this time.`);
  }
  // Finals tournaments.
  for (const comp of w.intl.comps) {
    if (comp.kind !== 'finals' || comp.done || comp.youth || I.decided[comp.id]) continue;
    const first = comp.stages[0] && comp.stages[0].fx && comp.stages[0].fx[0] && comp.stages[0].fx[0][0];
    if (!first || d < first - 7) continue;
    if (!comp.stages[0].groups.some(g => g.includes(code))) continue;
    I.decided[comp.id] = true;
    if (p.age < 16) continue;
    const thr = seniorLevel(S) - (code === 'ENG' ? 7 : 6);
    const picked = p.inj === 0 && chance(logistic((natScore(S) - thr) / 1.5));
    const name = natCompName(comp.key);
    if (picked) {
      I.camp = { side: 'senior', picked: true, until: null, comp: comp.id, key: comp.key, why: name };
      const t = `You are in the ${nationName(code)} squad for the ${name}!`;
      out.push(t); S.log.unshift({ d, t });
    } else if (overall(p) >= thr - 4) { const t = `${nationName(code)} name their squad for the ${name}. You miss out.`; out.push(t); S.log.unshift({ d, t }); }
  }
  // Tournaments won (and, without you, won, lost in the final, qualified for or missed).
  const hist = w.intl.hist;
  if (I.histSeen > hist.length) I.histSeen = hist.length;
  for (let i = I.histSeen; i < hist.length; i++) {
    const h = hist[i];
    let t = null;
    if (h.winner === code && I.played[h.id]) {
      t = `${I.played[h.id] === 'senior' ? nationName(code) : `${nationName(code)} ${youthSideName(code, h.key)}`} win the ${natCompName(h.key)} ${h.label}, and you played your part!`;
      I.honours.push({ d, key: h.key, label: h.label, side: I.played[h.id] });
    } else if (!YOUTH[finOf(h.key)]) {
      const fin = { wcq: 'wc', euroq: 'euro', afconq: 'afcon' }[h.key];
      if (h.winner === code) t = `${nationName(code)} win the ${natCompName(h.key)} ${h.label}.`;
      else if (h.runnerUp === code) t = `${nationName(code)} lose the final of the ${natCompName(h.key)} ${h.label}.`;
      else if (fin && h.teams && h.teams.includes(code)) t = (h.qualified || []).includes(code) ? `${nationName(code)} qualify for the ${natCompName(fin)}.` : `${nationName(code)} miss out on the ${natCompName(fin)}.`;
    }
    if (t) { out.push(t); S.log.unshift({ d, t }); }
  }
  I.histSeen = hist.length;
  // Senior competitions your nation has just been drawn into, and where it starts.
  const seen = I.compSeen = I.compSeen || {};
  // (A competition drawn again, as a World Championship drawn before the draw kept to FIFA's rules, is announced again.)
  for (const comp of w.intl.comps) {
    const key = comp.id + (comp.data && comp.data.drawNo ? `#${comp.data.drawNo}` : '');
    if (comp.youth || comp.done || seen[key] || !natIn(comp, code)) continue;
    seen[key] = 1;
    const where = natStart(comp, code);
    if (!where) continue;
    const t = key !== comp.id ? `The ${natCompName(comp.key)} ${comp.label} has been drawn again under FIFA's rules. ${nationName(code)}: ${where}.`
      : `${nationName(code)} are in the ${natCompName(comp.key)} ${comp.label}: ${where}.`;
    out.push(t); S.log.unshift({ d, t });
  }
  const ids = new Set(w.intl.comps.map(c => c.id));
  for (const k of Object.keys(seen)) if (!ids.has(k.split('#')[0])) delete seen[k];
  return out;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const dayText = day => { const x = new Date(day * 864e5); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
function natIn(comp, code) {
  return (comp.data && comp.data.seeds && comp.data.seeds.includes(code)) || comp.stages.some(st => st.groups ? st.groups.some(g => g.includes(code)) : st.rounds.some(R => R.ties.some(t => t.h === code || t.a === code)));
}
// Where a nation starts in a competition: straight into a later round as a top seed, or its group and first match
// (or, in a competition already under way, where it stands). Null if it is already out.
function natStart(comp, code) {
  if (comp.winner) return null;
  const has = t => t.h === code || t.a === code;
  let si = -1;
  comp.stages.forEach((st, i) => { if (st.groups ? st.groups.some(g => g.includes(code)) : st.rounds.some(R => R.ties.some(has))) si = i; });
  if (si < 0) return comp.data && comp.data.seeds && comp.data.seeds.includes(code) ? `as one of the top four seeds, they go straight into the quarter-finals${comp.key === 'cnl' ? ' in November' : ''}` : 'they join in a later round';
  const st = comp.stages[si];
  if (st.groups) {
    const gi = st.groups.findIndex(g => g.includes(code));
    const f = st.fx.find(x => x[3] < 0 && (x[1] === code || x[2] === code));
    const where = st.names && st.names[gi] ? st.names[gi] : st.groups.length > 1 ? `group ${gi + 1}` : st.name.toLowerCase();
    if (f) return `${where}, ${st.fx.some(x => x[3] >= 0 && (x[1] === code || x[2] === code)) ? 'next' : 'first'} match against ${nationName(f[1] === code ? f[2] : f[1])} on ${dayText(f[0])}`;
    return si < comp.stages.length - 1 ? null : where;
  }
  let R = null, t = null;
  for (const R2 of st.rounds) for (const t2 of R2.ties) if (has(t2)) { R = R2; t = t2; }
  if (t.winner && t.winner !== code) return null;
  if (t.winner) return `through from the ${R.name.toLowerCase()}`;
  return `${R.name.toLowerCase()} against ${nationName(t.h === code ? t.a : t.h)}, ${R.days.length === 2 ? 'first leg ' : ''}on ${dayText(R.days[0])}`;
}

// Your nation's senior results on a day when you were not with the squad (or not in the matchday squad), for the
// week's report: competitions and friendlies.
export function natResults(S, d) {
  const w = S.world, I = S.intl;
  if (!w.intl || !I) return [];
  const code = I.rep;
  if (I.games.some(g => g.d === d && g.side === nationName(code))) return [];
  const out = [];
  for (const r of w.intl.recent) {
    if (r[0] < d - 3) break;
    if (r[0] !== d || (r[2] !== code && r[3] !== code) || YOUTH[finOf(r[1])]) continue;
    const home = r[2] === code, opp = nationName(home ? r[3] : r[2]);
    const us = home ? r[4] : r[5], them = home ? r[5] : r[4];
    const res = us > them ? `beat ${opp} ${us}-${them}` : us < them ? `lost ${us}-${them} to ${opp}` : `drew ${us}-${them} with ${opp}`;
    const pens = r[6] ? `, ${r[6] === code ? 'and won' : 'and lost'} on penalties` : '';
    out.push(`${nationName(code)}, ${natLabel(w, r[1], d, code)}: ${res}${pens}.`);
  }
  return out;
}
function natLabel(w, key, d, code) {
  if (key === 'friendly') return 'international friendly';
  const name = natCompName(key);
  for (const comp of w.intl.comps) {
    if (comp.key !== key) continue;
    for (const st of comp.stages) {
      if (st.fx && st.fx.some(f => f[0] === d && (f[1] === code || f[2] === code))) return `${name}, ${st.name.toLowerCase()}`;
      if (st.rounds) for (const R of st.rounds) if (R.days.includes(d) && R.ties.some(t => t.h === code || t.a === code)) return `${name}, ${R.name.toLowerCase()}${R.days.length === 2 ? (R.days[0] === d ? ', first leg' : ', second leg') : ''}`;
    }
  }
  return name;
}

// Are you away with the national team on this day (so you miss your club's match)?
export function awayWithNation(S, d) {
  const I = S.intl;
  return !!(I && I.camp && I.camp.picked && (I.camp.until === null || d <= I.camp.until));
}

// Your nation's match on a day, if you are in that side's squad: the pending match for the match day screen, or
// a note if you are left out. Youth squads are named when a gathering's first match comes round.
export function natMatch(S, d) {
  if (!S.world.intl) return null;
  initIntl(S);
  const I = S.intl, p = S.player, code = I.rep;
  const ms = natMatchesOn(S, d);
  if (!ms.length) return null;
  const senior = ms.find(x => !x.youth);
  if (senior && I.camp && I.camp.side === 'senior' && I.camp.picked) return pending(S, d, senior, null);
  for (const x of ms.filter(x => x.youth)) {
    const side = sideForKey(code, x.key);
    const limit = ageLimit(x.key);
    const overAge = x.key === 'oly' && p.age > limit;
    if (!side && x.key !== 'u17' && x.key !== 'u20' && x.key !== 'oly') continue;
    if (p.age > limit && !overAge) continue;
    if (I.camp && I.camp.side === 'senior' && I.camp.picked) continue;
    const gid = `${x.comp.id}`;
    let camp = I.camp && I.camp.side === 'youth' && I.camp.gid === gid ? I.camp : null;
    if (!camp) {
      const lvl = youthLevel(S, code, x.key);
      // Up to three over-age players at the Olympics: only the best senior internationals.
      const thr = overAge ? seniorLevel(S) - 1 : lvl - 4;
      const picked = p.inj === 0 && (!overAge || chance(0.5)) && chance(logistic((natScore(S) - thr) / 1.5));
      const name = youthSideName(code, x.key);
      camp = I.camp = { side: 'youth', picked, gid, key: x.key, until: d + 12, name };
      if (picked) { const t = `You are called up by ${nationName(code)} ${name} for the ${natCompName(x.key)}.`; S.weekNotes.push(t); S.log.unshift({ d, t }); }
    }
    if (!camp.picked) continue;
    camp.until = d + 12;
    return pending(S, d, x, camp);
  }
  return null;
}

function pending(S, d, x, ycamp) {
  const p = S.player, code = S.intl.rep, m = x.m;
  const opp = m.h === code ? m.a : m.h;
  const youth = !!ycamp;
  const usLvl = youth ? youthLevel(S, code, x.key) : seniorLevel(S, code);
  const themLvl = youth ? youthLevel(S, opp, x.key) : seniorLevel(S, opp);
  const score = natScore(S);
  let role;
  if (p.inj > 0) role = 'out';
  else if (chance(logistic((score - usLvl + 1) / 2.2))) role = 'start';
  else role = chance(0.75) ? 'bench' : 'out';
  const sideName = youth ? `${nationName(code)} ${ycamp.name}` : nationName(code);
  const label = x.key === 'friendly' ? 'International friendly' : roundLabel(x);
  if (role === 'out') {
    if (p.inj === 0) S.weekNotes.push(`${sideName}, ${label}, against ${nationName(opp)}: you are not in the matchday squad.`);
    return { skip: true };
  }
  return {
    day: d, kind: 'intl', intl: true, youth, label, compId: x.comp ? x.comp.id : null, compKey: x.key, competitive: x.key !== 'friendly' && !youth,
    finals: !!(x.comp && x.comp.kind === 'finals'), natCode: code, oppCode: opp, hk: m.h, ak: m.a, ko: m.ko,
    home: m.neutral ? null : m.h === code, usName: sideName, themName: youth ? `${nationName(opp)} ${ycamp.name}` : nationName(opp),
    role, note: role === 'start' ? 'You start.' : 'You are on the bench.', usBase: usLvl, themStr: themLvl,
  };
}

function roundLabel(x) {
  const name = natCompName(x.key);
  if (x.m.round) return `${name}, ${x.m.round.name}`;
  const st = x.comp && x.comp.stages[x.comp.stages.length - 1];
  return st && st.name ? `${name}, ${st.name}` : name;
}

// After your international match: caps, goals, ties, reputation.
export function afterIntl(S, P, st, us, them) {
  const I = S.intl, p = S.player, w = S.world;
  const out = [];
  if (P.compId) I.played[P.compId] = I.played[P.compId] || (P.youth ? 'youth' : 'senior');
  const res = us > them ? 'won' : us < them ? 'lost' : 'drew';
  if (st.r !== null) {
    I.form.push(st.r); if (I.form.length > 10) I.form.shift();
    if (P.youth) {
      const k = P.usName;
      const Y = I.youth[k] = I.youth[k] || { caps: 0, goals: 0 };
      if (!Y.caps) out.push(`Your first cap for ${P.usName}!`);
      Y.caps++; Y.goals += st.g;
    } else {
      if (!I.caps) { out.push(`Your senior international debut for ${nationName(P.natCode)}!`); I.debut = { d: P.day, opp: P.oppCode }; }
      I.caps++; I.goals += st.g;
      if (st.g && I.goals === st.g) out.push(`Your first international goal!`);
      if (P.competitive) {
        I.ccaps++;
        const was = p.tied;
        noteCap(w, p, P.natCode, true, P.finals);
        if (p.nat2 && !was) out.push(`That was a competitive match: you are now tied to ${nationName(P.natCode)}.`);
        else if (was && was !== P.natCode) out.push(`You have switched to ${nationName(P.natCode)} for good.`);
      }
      for (const n of [25, 50, 100, 150]) if (I.caps === n) out.push(`That is your ${n}th cap for ${nationName(P.natCode)}.`);
    }
    const stage = (P.youth ? 0.5 : 1.4) * (P.finals ? 1.6 : 1);
    p.rep = clamp((p.rep || 0) + stage * (0.3 + (st.r - 6.3) * 0.25 + st.g * 0.4 + st.ast * 0.2), 0, 100);
    p.fans = clamp((p.fans || 0) + (st.r - 6.5) * 0.6 + st.g * 0.6, 0, 100);
    p.mor = clamp(p.mor + (P.youth ? 2 : 4) + (st.r >= 7.5 ? 3 : st.r < 5.5 ? -3 : 0), 0, 100);
    p.cond = clamp(p.cond - (st.min >= 60 ? 15 : 7), 0, 100);
  }
  I.games.unshift({ d: P.day, side: P.usName, opp: P.themName, comp: P.label, us, them, min: st.min, r: st.r, g: st.g, a: st.ast });
  if (I.games.length > 60) I.games.length = 60;
  const t = `${P.usName}, ${P.label}: ${res} ${us}-${them} ${P.home === null ? 'at a neutral ground' : P.home ? 'at home' : 'away'} against ${P.themName}.${st.r !== null ? ` You played ${st.min} minutes, rated ${st.r}${st.g ? `, ${st.g} ${st.g === 1 ? 'goal' : 'goals'}` : ''}.` : ''}`;
  S.log.unshift({ d: P.day, t });
  void rand;
  return out;
}

// For the International page.
export function nextNatMatches(S, n = 6) {
  const w = S.world, code = S.intl.rep, out = [];
  if (!w.intl) return out;
  for (const comp of w.intl.comps) {
    if (comp.done) continue;
    const youthOk = !comp.youth || (S.player.age <= ageLimit(comp.key) + 1);
    if (!youthOk) continue;
    for (const st of comp.stages) {
      if (st.fx) for (const f of st.fx) if (f[3] < 0 && (f[1] === code || f[2] === code)) out.push({ d: f[0], comp, h: f[1], a: f[2] });
      if (st.rounds) for (const R of st.rounds) if (!R.done) for (const t of R.ties) if (t.h === code || t.a === code) R.days.forEach((d, i) => { if (i >= R.leg) out.push({ d, comp, h: i ? t.h : t.a, a: i ? t.a : t.h, round: R.name }); });
    }
  }
  const fr = w.intl.ntFriendly || {};
  for (const [d, ar] of Object.entries(fr)) if (+d > w.date && (ar.h === code || ar.a === code)) out.push({ d: +d, comp: null, h: ar.h, a: ar.a });
  return out.filter(x => x.d > w.date).sort((a, b) => a.d - b.d).slice(0, n);
}
export function sideLabel(S, comp) { return comp ? (comp.youth ? youthSideName(S.intl.rep, comp.key) : 'Senior side') : 'Senior side'; }
export { youthSidesOf };
