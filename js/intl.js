// From the Academy: your international career. The competitions, windows, draws, ratings and every other nation's
// results come from the Ninety Minutes international system (shared/national.js); this file decides when you are
// called up, which of your nation's matches you play, and keeps your caps, goals and nationality ties.
import { chance, rand } from './shared/rng.js';
import { matchesOn } from './shared/comp.js';
import { natElo, eloOvr, windowsOf, YOUTH, finOf, sideForKey, youthSidesOf, youthSideName, natCompName, nationName } from './shared/national.js';
import { eligibleFor, canSwitch, noteCap } from './shared/dual.js';
import { NATION } from './shared/data/nations.js';
import { overall } from './player.js';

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
  // Tournaments won.
  const hist = w.intl.hist;
  if (I.histSeen > hist.length) I.histSeen = hist.length;
  for (let i = I.histSeen; i < hist.length; i++) {
    const h = hist[i];
    if (h.winner === code && I.played[h.id]) {
      const t = `${I.played[h.id] === 'senior' ? nationName(code) : `${nationName(code)} ${youthSideName(code, h.key)}`} win the ${natCompName(h.key)} ${h.label}, and you played your part!`;
      I.honours.push({ d, key: h.key, label: h.label, side: I.played[h.id] });
      out.push(t); S.log.unshift({ d, t });
    }
  }
  I.histSeen = hist.length;
  return out;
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

// Should a break stop before this day (you are with the national team, or one of your age group's sides plays)?
export function natDutyDay(S, d) {
  if (awayWithNation(S, d)) return true;
  return natMatchesOn(S, d).some(x => x.youth && S.player.age <= ageLimit(x.key) && !(S.intl.camp && S.intl.camp.gid === x.comp.id && !S.intl.camp.picked));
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
