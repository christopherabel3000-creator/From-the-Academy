// The career: your club, the youth and senior seasons, weekly choices, selection for the youth side and the
// first team, the manager, loans and the season review.
import { seedRng, rand, randInt, pick, chance, normal, shuffle } from './shared/rng.js';
import { buildCountry, applyNames, parseNames, randomName, allClubs, leagueClubs, upgradeCountry } from './world.js';
import { createPlayer, overall, trainWeek, growthSpurt, injure, INTENSITY, BACKGROUNDS, newSeasonStats, POSITIONS } from './player.js';
import { newMatch, quickResult } from './match.js';
import { proDecisionDue, startProDecision, applyContract, trialVerdict } from './path.js';
import { payWeek, openWindow, acceptMove, settleIn } from './transfers.js';
import { seasonDates, seasonLabel, spansYears, roundRobin, startSenior, clubGamesInWeek, recordSenior, simSeniorWeek, sortTable, rollover, groupOf, record, groupName } from './senior.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function dateText(d) { const x = new Date(d); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; }
export { seasonLabel };

// Youth team strength from the club's first-team level.
function youthStr(str) { return Math.round((30 + (str - 40) * 0.4 + normal() * 2) * 10) / 10; }

export function newCareer(opts) {
  if (!opts.world) seedRng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  const country = opts.world || buildCountry(opts.country);
  const S = {
    v: 1, country, namesText: opts.namesText || '',
    // Leagues that run over the calendar year start their first season the following year.
    year: spansYears(country) ? 2026 : 2027,
    player: createPlayer(opts), log: [], history: [],
    plan: { focus: 'position', intensity: 'normal', free: 'rest' },
    status: 'schoolboy', contract: null, ft: false, loan: null, queue: [],
  };
  S.player.money = 0;
  if (S.namesText) applyNames(country, parseNames(S.namesText));
  const chosen = opts.clubId && allClubs(country).find(c => c.id === opts.clubId);
  const club = chosen || pick(clubChoices(country, opts.bg).flatMap(L => L.clubs).slice(0, opts.bg === 'top' ? 8 : 999));
  S.clubId = club.id;
  S.coach = randomName(opts.country).last;
  S.mgr = newManager(S);
  S.player.startOvr = overall(S.player);
  S.clubChosen = true;
  startSeason(S);
  addLog(S, `You join the ${club.name} academy as a fifteen-year-old ${POSITIONS[S.player.pos].name.toLowerCase()}. Your youth coach is ${S.coach}.`);
  return S;
}

function newManager(S) { return { name: randomName(S.country.code).last, opinion: 45 }; }

// Clubs that fit a background: top academies are at the top level, small local clubs at the bottom two,
// and a late developer can be anywhere.
export function clubChoices(country, bg) {
  const L = country.levels, last = L.length - 1;
  const idx = bg === 'top' ? [0] : bg === 'local' ? [...new Set([Math.max(0, last - 1), last])] : L.map((_, i) => i);
  return idx.map(i => ({ name: L[i].name, clubs: L[i].clubs.slice().sort((a, b) => a.name.localeCompare(b.name)) }));
}

// Move to another academy (for careers started before you could choose a club). The season starts again.
export function changeClub(S, id) {
  S.clubChosen = true;
  if (!id || id === S.clubId) return false;
  S.clubId = id;
  S.rival = null; S.srival = null; S.mgr = newManager(S);
  S.seasonOver = false;
  startSeason(S);
  addLog(S, `You join the ${club(S).name} academy.`);
  return true;
}

export const clubById = (S, id) => allClubs(S.country).find(c => c.id === id);
export function club(S) { return clubById(S, S.clubId); }
export function clubName(S, id) { const c = clubById(S, id); return c ? c.name : 'Unknown'; }

// Bring older saves up to this version.
export function upgradeSave(S) {
  upgradeCountry(S.country);
  if (!S.mgr) S.mgr = newManager(S);
  if (S.ft === undefined) S.ft = false;
  if (S.loan === undefined) S.loan = null;
  if (!S.player.seasonSr) S.player.seasonSr = newSeasonStats();
  if (!S.player.formSr) S.player.formSr = [];
  if (!S.sen || !S.sen.scheds) {
    startSenior(S);
    S.strOf = Object.fromEntries(allClubs(S.country).map(c => [c.id, c.str]));
  }
  if (!S.srival) S.srival = newSeniorRival(S, S.clubId);
  if (!S.teammatesSr) S.teammatesSr = names(S, 16);
  if (S.pending && !S.pending.kind) Object.assign(S.pending, { kind: 'youth', clubId: S.clubId });
  if (!S.queue) S.queue = S.pending ? [S.pending] : [];
  if (S.league && S.weeks && S.weeks.some(w => w.round === undefined)) S.weeks.forEach(w => { if (w.round === undefined) w.round = null; });
}

const names = (S, n) => Array.from({ length: n }, () => randomName(S.country.code).last);

// ---------- Seasons ----------

// The youth league: your club and eleven others around its level (Under-18s to 17, Under-21s from 18 to 21).
function buildLeague(S) {
  const me = club(S);
  const near = leagueClubs(S.country).filter(c => c.id !== me.id)
    .map(c => ({ c, k: Math.abs(c.level - me.level) + rand() * 0.9 }))
    .sort((x, y) => x.k - y.k).slice(0, 11).map(x => x.c);
  const u21 = S.player.age >= 18;
  const teams = [me, ...near].map(c => ({ id: c.id, ystr: youthStr(c.str) + (u21 ? 5 : 0) }));
  const age = u21 ? 'Under-21' : 'Under-18';
  const last = S.country.levels.length - 1;
  const lvl = Math.min(me.level, last);
  const name = lvl === 0 ? `${age} Elite League` : lvl >= last ? `${age} Development League` : `${age} Professional League`;
  return { name, teams };
}

export function youthEligible(S) { return S.player.age <= 21 && !S.loan; }

export function startSeason(S) {
  const p = S.player;
  const { start, weeks: W } = seasonDates(S.country, S.year);
  S.weeks = Array.from({ length: W }, (_, i) => ({ date: start + i * 7 * 864e5, round: null }));
  S.week = 0;
  S.queue = [];
  S.pending = null;
  // Youth league.
  if (youthEligible(S)) {
    S.league = buildLeague(S);
    const rounds = roundRobin(shuffle(S.league.teams.map(t => t.id)), 2);
    const slots = S.weeks.map((w, i) => i).filter(i => i >= 1);
    rounds.forEach((g, r) => { S.weeks[slots[Math.floor(r * slots.length / rounds.length)]].round = r; });
    S.rounds = rounds.map(g => g.map(([h, a]) => ({ h, a, hs: null, as: null })));
    S.table = Object.fromEntries(S.league.teams.map(t => [t.id, { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  } else { S.league = null; S.rounds = []; S.table = {}; }
  // Senior leagues.
  S.strOf = Object.fromEntries(allClubs(S.country).map(c => [c.id, c.str]));
  startSenior(S);
  p.season = newSeasonStats();
  p.seasonSr = newSeasonStats();
  p.seasonStartOvr = overall(p);
  p.form = []; p.formSr = [];
  if (S.league && (!S.rival || S.rival.age >= (p.age >= 18 ? 22 : 18))) {
    const nm = randomName(S.country.code);
    const me = S.league.teams[0];
    S.rival = { first: nm.first, last: nm.last, age: p.age >= 18 ? randInt(19, 20) : randInt(16, 17), r: Math.round((me.ystr + 1 + normal() * 2.5) * 10) / 10 };
  }
  if (!S.srival || chance(0.35)) S.srival = newSeniorRival(S, S.clubId);
  S.teammates = names(S, 16);
  S.teammatesSr = names(S, 16);
  S.windowAsked = false;
  S.missedSr = 0;
  S.bids = [];
  const t = firstTeamCheck(S);
  if (t) addLog(S, t);
}

function newSeniorRival(S, clubId) {
  const nm = randomName(S.country.code);
  return { first: nm.first, last: nm.last, age: randInt(22, 30), r: Math.round((S.strOf ? S.strOf[clubId] : clubById(S, clubId).str) + 1 + normal() * 2.5) };
}

// The manager calls you up to the first-team squad when you are close to the level.
function firstTeamCheck(S) {
  if (S.ft || S.status === 'schoolboy' && S.player.age < 16) return null;
  const gap = overall(S.player) - S.strOf[S.clubId];
  const need = S.player.age <= 16 ? -6 : S.player.age === 17 ? -9 : -12;
  if (gap >= need + (S.mgr.opinion - 50) / 10) {
    S.ft = true;
    return `Manager ${S.mgr.name} has called you up to the first-team squad at ${clubName(S, S.clubId)}.`;
  }
  return null;
}

export function addLog(S, text) { S.log.unshift({ d: S.weeks ? S.weeks[Math.min(S.week, S.weeks.length - 1)].date : Date.UTC(S.year, 7, 1), t: text }); if (S.log.length > 400) S.log.length = 400; }

export function myFixture(S, week = S.week) {
  const w = S.weeks[week];
  if (!S.league || !w || w.round === null) return null;
  return S.rounds[w.round].find(g => g.h === S.clubId || g.a === S.clubId);
}
function team(S, id) { return S.league.teams.find(t => t.id === id); }

// The club you play first-team football for: your loan club, or your own club once you are in the squad.
export function seniorClub(S) { return S.loan ? S.loan.clubId : S.ft ? S.clubId : null; }

// ---------- Selection ----------

function formOf(list) { return list.length ? list.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, list.length) : 6.5; }

export function selectionScore(S) {
  const p = S.player;
  return overall(p) + (p.opinion - 50) / 8 + (formOf(p.form) - 6.5) * 1.5 + Math.min(0, (p.cond - 70) / 5) + (p.mor - 60) / 20 + (p.bg === 'local' ? 2 : 0);
}
function seniorScore(S) {
  const p = S.player;
  const op = S.loan ? S.loan.opinion : S.mgr.opinion;
  return overall(p) + (op - 50) / 8 + (formOf(p.formSr) - 6.5) * 1.5 + Math.min(0, (p.cond - 70) / 5) + (p.mor - 60) / 20 - (S.request ? 2 : 0) - (S.settle > 0 ? 2 : 0);
}
function pickRole(diff, rival, benchGap) {
  if (chance(1 / (1 + Math.exp(-diff / 2.2)))) return { role: 'start', note: diff < 0 ? `You start, ahead of ${rival.first} ${rival.last}.` : 'You start.' };
  if (diff > -benchGap || chance(0.15)) return { role: 'bench', note: `${rival.first} ${rival.last} starts; you are on the bench.` };
  return { role: 'out', note: `You are not in the squad. ${rival.first} ${rival.last} starts.` };
}

// ---------- The week ----------

export function loanWindowOpen(S) {
  const W = S.weeks.length;
  return S.week >= Math.floor(W * 0.42) && S.week <= Math.floor(W * 0.5);
}

export function playWeek(S, plan) {
  const p = S.player;
  S.plan = { ...plan };
  const rep = [];
  const lvl = clubById(S, S.clubId).level;
  const coaching = BACKGROUNDS[p.bg].coaching * (lvl === 0 ? 1.04 : 1) * (S.ft ? 1.04 : 1);
  const before = overall(p);
  if (p.inj > 0) {
    p.inj--;
    p.cond = clamp(p.cond + 6, 0, 100);
    rep.push(p.inj > 0 ? `Rehab continues on ${p.injName}: about ${p.inj} more ${p.inj === 1 ? 'week' : 'weeks'}.` : `You are over ${p.injName} and back in full training.`);
  } else {
    const I = INTENSITY[plan.intensity];
    trainWeek(p, plan, { coaching, playedLast: !!S.playedLast });
    p.cond = clamp(p.cond + I.cond, 0, 100);
    const opDelta = I.opinion * (p.cond < 55 && plan.intensity === 'light' ? 0 : 1);
    p.opinion = clamp(p.opinion + opDelta, 0, 100);
    if (S.ft) S.mgr.opinion = clamp(S.mgr.opinion + opDelta * 0.6, 0, 100);
    if (S.loan) S.loan.opinion = clamp(S.loan.opinion + opDelta * 0.6, 0, 100);
    let risk = I.inj + (p.cond < 60 ? 0.02 : 0);
    if (plan.free === 'extra') { p.cond = clamp(p.cond - 6, 0, 100); risk += 0.006; p.opinion = clamp(p.opinion + 0.5, 0, 100); }
    if (chance(risk)) { const n = injure(p); rep.push(`Injury: you pick up ${n} in training. Out for about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'}.`); addLog(S, `Injured in training: ${n}.`); }
  }
  if (plan.free === 'rest') p.cond = clamp(p.cond + 10, 0, 100);
  if (plan.free === 'friends') p.mor = clamp(p.mor + 5, 0, 100);
  if (plan.free === 'school') { p.edu = clamp(p.edu + 3, 0, 100); p.opinion = clamp(p.opinion + 0.3, 0, 100); } else p.edu = clamp(p.edu - 0.6, 0, 100);
  if (plan.free === 'video') { p.opinion = clamp(p.opinion + 0.8, 0, 100); if (S.ft) S.mgr.opinion = clamp(S.mgr.opinion + 0.4, 0, 100); }
  p.mor = clamp(p.mor + (62 - p.mor) * 0.08, 0, 100);
  if (p.age <= 18 && p.edu < 30 && chance(0.15)) { p.opinion = clamp(p.opinion - 2, 0, 100); rep.push('The academy staff have spoken to you about your schoolwork.'); }
  // A little luck.
  if (p.age <= 16 && chance(0.02)) { growthSpurt(p); rep.push('A growth spurt: you are taller, stronger and quicker this week.'); addLog(S, 'A growth spurt.'); }
  else if (!S.ft && chance(0.025)) { S.mgr.opinion = clamp(S.mgr.opinion + 5, 0, 100); rep.push(`Manager ${S.mgr.name} watched training this week and asked your name.`); addLog(S, 'The first-team manager noticed you in training.'); }
  else if (chance(0.02)) { p.mor = clamp(p.mor - 6, 0, 100); rep.push('A rough week at home has knocked your mood.'); }
  // Rivals keep moving too.
  if (S.rival) S.rival.r = Math.round((S.rival.r + 0.13 + normal() * 0.08) * 100) / 100;
  for (const R of [S.srival, S.loan && S.loan.srival].filter(Boolean)) R.r = Math.round((R.r + (R.age < 25 ? 0.04 : R.age > 30 ? -0.04 : 0) + normal() * 0.05) * 100) / 100;
  const after = overall(p);
  if (after > before) rep.push(`Your overall rating is up to ${after}.`);
  S.playedLast = false;
  payWeek(S);
  p.settlePen = S.settle > 1 ? 3 : 0;
  if (S.settle > 0) { S.settle--; p.mor = clamp(p.mor - 0.4, 0, 100); if (!S.settle) { rep.push('You feel settled in your new country now.'); addLog(S, 'Settled in.'); } }
  // The mid-season transfer window.
  const W = S.weeks.length;
  if (S.week === Math.floor(W * 0.42)) { const news = openWindow(S, false); news.forEach(t => { rep.push(t); addLog(S, t); }); if (news.length) rep.push('The transfer window is open. See the Career page.'); }
  if (S.week > Math.floor(W * 0.5) && S.bids && S.bids.length) { S.bids = []; rep.push('The transfer window has closed.'); }
  if (proDecisionDue(S)) { const t = startProDecision(S); rep.push(t); addLog(S, t); }
  // Halfway through the season the manager looks again.
  if (S.week === Math.floor(S.weeks.length / 2)) { const t = firstTeamCheck(S); if (t) { rep.push(t); addLog(S, t); } }
  // This week's matches.
  S.queue = buildQueue(S, rep);
  if (S.queue.length) S.pending = S.queue[0];
  else endWeek(S);
  return rep;
}

function buildQueue(S, rep) {
  const p = S.player;
  const q = [];
  const sc = seniorClub(S);
  let inSquad = false;
  if (sc) {
    for (const g of clubGamesInWeek(S, sc, S.week)) {
      const home = g.h === sc;
      const oppId = home ? g.a : g.h;
      const R = S.loan ? S.loan.srival : S.srival;
      const sel = p.inj > 0 ? { role: 'out', note: '' } : pickRole(seniorScore(S) - R.r, R, 6);
      if (sel.role === 'out') { S.missedSr = (S.missedSr || 0) + 1; if (p.inj === 0) rep.push(`${clubName(S, sc)} play ${clubName(S, oppId)} this week. You are not in the matchday squad; ${R.first} ${R.last} starts.`); continue; }
      inSquad = true;
      q.push({ kind: 'senior', fix: g, clubId: sc, home, oppId, ...sel, usBase: S.strOf[sc], themStr: S.strOf[oppId] });
    }
  }
  const yf = myFixture(S);
  if (yf && !inSquad && p.inj === 0) {
    const home = yf.h === S.clubId;
    const oppId = home ? yf.a : yf.h;
    const sel = S.ft ? { role: 'start', note: 'You drop down to the youth side to keep your sharpness.' } : pickRole(selectionScore(S) - S.rival.r, S.rival, 12);
    if (sel.role === 'out') rep.push(`You are left out of the youth side this week. ${S.rival.first} ${S.rival.last} starts.`);
    else q.push({ kind: 'youth', fix: yf, clubId: S.clubId, home, oppId, ...sel, usBase: team(S, S.clubId).ystr, themStr: team(S, oppId).ystr });
  }
  return q;
}

export function kickOff(S) {
  const P = S.pending;
  const p = S.player;
  const usStr = P.usBase + (P.role === 'start' ? (overall(p) - P.usBase) / 11 : 0);
  const usId = P.trial ? P.trialClub : P.clubId;
  S.match = newMatch({
    us: clubName(S, usId), them: clubName(S, P.oppId), home: P.home, usStr, themStr: P.themStr,
    role: P.role, player: p, teammates: P.kind === 'senior' ? S.teammatesSr : S.teammates, oppPlayers: names(S, 12),
  });
  return S.match;
}

// After the final whistle: your stats, the coach or manager, the table.
export function afterMatch(S) {
  const m = S.match;
  const p = S.player;
  const P = S.pending;
  const report = [];
  const [us, them] = m.score;
  const st = m.stats;
  if (P.trial) {
    p.cond = clamp(p.cond - 10, 0, 100);
    report.push(`Your rating: ${st.r} out of 10. ${statLine(st)}`);
    const v = trialVerdict(S, P.trialClub, st.r);
    report.push(v.text);
    addLog(S, `Trial at ${clubName(S, P.trialClub)}: rated ${st.r}. ${v.ok ? 'They offered you a deal.' : 'No offer.'}`);
    S.match = null; S.pending = null;
    return report;
  }
  const senior = P.kind === 'senior';
  const [hs, as] = P.home ? [us, them] : [them, us];
  // The fixture itself (after a save is reloaded the pending match holds a copy).
  const fix = senior ? clubGamesInWeek(S, P.clubId, S.week).find(g => g.h === P.fix.h && g.a === P.fix.a && g.hs === null) : myFixture(S);
  if (fix) P.fix = fix;
  P.fix.hs = hs; P.fix.as = as;
  if (senior) recordSenior(S, P.fix); else record(S.table, P.fix);
  if (st.r !== null) {
    const s = senior ? p.seasonSr : p.season;
    s.apps++; if (P.role === 'start') s.starts++; else s.sub++;
    s.min += st.min; s.g += st.g; s.ast += st.ast; s.xg += st.xg; s.xa += st.xa; s.rsum += st.r; s.cs += st.cs || 0;
    (senior ? p.formSr : p.form).push(st.r);
    p.cond = clamp(p.cond - (st.min >= 60 ? 15 : 7), 0, 100);
    p.mor = clamp(p.mor + (P.role === 'start' ? 3 : 1) + (senior ? 2 : 0) + (st.r >= 7.5 ? 3 : st.r < 5.5 ? -4 : 0), 0, 100);
    const dOp = (st.r - 6.5) * 3 + m.coach * 0.8;
    if (senior) {
      if (S.loan) S.loan.opinion = clamp(S.loan.opinion + dOp, 0, 100);
      else S.mgr.opinion = clamp(S.mgr.opinion + dOp, 0, 100);
    } else {
      p.opinion = clamp(p.opinion + dOp, 0, 100);
      if (!S.ft) S.mgr.opinion = clamp(S.mgr.opinion + dOp * 0.25, 0, 100);
    }
    S.playedLast = true;
    report.push(`Your rating: ${st.r} out of 10. ${statLine(st)}`);
    const who = senior ? `Manager ${S.loan ? S.loan.mgr : S.mgr.name}` : `Coach ${S.coach}`;
    report.push(`${who}: ${coachSays(st, m.coach, P.role)}`);
    if (senior && s.apps === 1 && !S.loan && p.career.every(c => !c.srApps)) { report.push('Your first-team debut!'); addLog(S, `First-team debut for ${clubName(S, P.clubId)}.`); }
    if (chance(0.012 + (senior ? 0.006 : 0) + (p.cond < 50 ? 0.03 : 0))) { const n = injure(p); report.push(`You come off with ${n}. Out for about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'}.`); addLog(S, `Injured in a match: ${n}.`); }
  } else if (p.inj === 0) {
    p.mor = clamp(p.mor - (senior && P.role === 'out' ? 2 : 1), 0, 100);
  }
  if (Math.sign(us - them) !== 0) p.mor = clamp(p.mor + Math.sign(us - them) * 1.5, 0, 100);
  const res = us > them ? 'won' : us < them ? 'lost' : 'drew';
  const label = senior ? clubName(S, P.clubId) : `${clubName(S, P.clubId)} ${S.league.name.startsWith('Under-21') ? 'Under-21s' : 'Under-18s'}`;
  addLog(S, `${label}, ${P.home ? 'home' : 'away'} to ${m.them}: ${res} ${us}-${them}.${st.r !== null ? ` You played ${st.min} minutes, rated ${st.r}${st.g ? `, ${st.g} ${st.g === 1 ? 'goal' : 'goals'}` : ''}${st.ast ? `, ${st.ast} ${st.ast === 1 ? 'assist' : 'assists'}` : ''}.` : ''}`);
  S.match = null;
  S.queue.shift();
  S.pending = S.queue[0] || null;
  if (!S.pending) endWeek(S);
  return report;
}

function statLine(st) {
  const bits = [`${st.min} minutes`];
  if (st.g) bits.push(`${st.g} ${st.g === 1 ? 'goal' : 'goals'}`);
  if (st.ast) bits.push(`${st.ast} ${st.ast === 1 ? 'assist' : 'assists'}`);
  if (st.cs) bits.push('a clean sheet');
  bits.push(`${st.good} of ${st.moments} key moments won`);
  return bits.join(', ') + '.';
}

function coachSays(st, c, role) {
  if (st.r >= 8) return 'Outstanding. Keep that up and people will notice.';
  if (st.r >= 7) return c < 0 ? 'Good game, but think about the team more.' : 'Good game. That is what I want.';
  if (st.r >= 6.2) return c > 1 ? 'Solid. Your decisions were good.' : role === 'bench' ? 'Decent impact off the bench.' : 'Solid enough.';
  if (st.r >= 5.5) return 'Not your day. Learn from it.';
  return 'That was poor. I expect much more.';
}

function endWeek(S) {
  const w = S.weeks[S.week];
  if (S.league && w.round !== null) {
    for (const g of S.rounds[w.round]) {
      if (g.hs !== null) continue;
      [g.hs, g.as] = quickResult(team(S, g.h).ystr, team(S, g.a).ystr);
      record(S.table, g);
    }
  }
  simSeniorWeek(S, S.week);
  S.week++;
  if (S.week >= S.weeks.length) S.seasonOver = true;
}

export function table(S) { return S.league ? sortTable(S.table, id => clubName(S, id)) : []; }
export function seniorTable(S, G) { return sortTable(G.table, id => clubName(S, id)); }
export { groupOf };

// ---------- Moving in the mid-season window ----------

export function moveNow(S, b) {
  const r = acceptMove(S, b);
  if (typeof r === 'string') { addLog(S, r); return r; }
  S.mgr = newManager(S);
  S.srival = newSeniorRival(S, S.clubId);
  S.teammatesSr = names(S, 16);
  // The youth league was built around your old club; at the new one you are a first-team player.
  S.league = null; S.rounds = []; S.table = {};
  S.queue = []; S.pending = null;
  addLog(S, r.text);
  return r.text;
}

// ---------- Loans ----------

function recentStarts(S) { return S.player.formSr.length; }

// Ask to go out on loan (in the mid-season window) or be offered one in the summer.
export function askLoan(S) {
  S.windowAsked = true;
  const p = S.player;
  if (S.ft && p.seasonSr.starts >= Math.max(3, p.seasonSr.apps * 0.6) && p.seasonSr.apps >= 5) {
    return { ok: false, text: `Manager ${S.mgr.name}: "You are part of my plans. You are staying."` };
  }
  const offers = loanOffers(S);
  if (!offers.length) return { ok: false, text: 'No clubs are interested in taking you on loan right now.' };
  S.loanOffers = offers;
  return { ok: true, text: `The club will let you go. ${offers.length === 1 ? 'One club wants' : `${offers.length} clubs want`} you on loan.` };
}

export function loanOffers(S) {
  const ovr = overall(S.player);
  const me = club(S);
  let c = shuffle(leagueClubs(S.country).filter(x => x.id !== me.id && x.str >= ovr - 7 && x.str <= ovr + 1.5));
  if (c.length < 2) c = leagueClubs(S.country).filter(x => x.id !== me.id && x.str <= ovr + 3).sort((a, b) => b.str - a.str).slice(0, 6);
  return c.slice(0, 3).sort((a, b) => a.level - b.level || b.str - a.str).map(x => x.id);
}

// Start a loan now (mid-season) or from next season (summer).
export function takeLoan(S, clubId, { now }) {
  S.loanOffers = null;
  const L = { clubId, mgr: randomName(S.country.code).last, opinion: 55, srival: null, rsum: 0, apps: 0 };
  if (now) {
    L.srival = newSeniorRival(S, clubId);
    S.loan = L;
    S.queue = []; S.pending = null;
    addLog(S, `You join ${clubName(S, clubId)} on loan until the end of the season.`);
  } else {
    S.nextLoan = L;
    addLog(S, `You will spend next season on loan at ${clubName(S, clubId)}.`);
  }
}

// The summer: the club may want you to go out on loan for a season.
export function summerLoan(S) {
  const p = S.player;
  if (S.nextContract && S.nextContract.clubId !== S.clubId) return false;
  if (!['pro', 'scholar'].includes(S.status) || p.age < 17) return false;
  const regular = p.seasonSr.starts >= 12;
  const gap = overall(p) - S.strOf[S.clubId];
  if (regular || gap > -2) return false;
  if (p.age < 18 && gap < -12) return false;
  const offers = loanOffers(S);
  if (!offers.length) return false;
  S.loanOffers = offers;
  S.phase = 'loan';
  return true;
}

// ---------- End of season ----------

function statsOut(s) {
  return { apps: s.apps, starts: s.starts, g: s.g, ast: s.ast, xg: Math.round(s.xg * 10) / 10, xa: Math.round(s.xa * 10) / 10, avg: s.apps ? Math.round(s.rsum / s.apps * 100) / 100 : null, cs: s.cs };
}

export function seasonReview(S) {
  const p = S.player;
  const ovr = overall(p);
  const sc = seniorClub(S) || S.clubId;
  const G = groupOf(S, sc);
  return {
    year: S.year, label: seasonLabel(S.country, S.year), club: clubName(S, S.clubId), age: p.age,
    youth: S.league ? { league: S.league.name, pos: table(S).findIndex(r => r.id === S.clubId) + 1, ...statsOut(p.season) } : null,
    senior: { club: clubName(S, sc), loan: !!S.loan, league: G ? groupName(S, G) : '', pos: G ? seniorTable(S, G).findIndex(r => r.id === sc) + 1 : 0, ...statsOut(p.seasonSr) },
    // Kept for the career table.
    apps: p.season.apps, g: p.season.g, ast: p.season.ast, avg: statsOut(p.season).avg,
    srApps: p.seasonSr.apps, srG: p.seasonSr.g, srAst: p.seasonSr.ast, srAvg: statsOut(p.seasonSr).avg, srClub: clubName(S, sc),
    ovrFrom: p.seasonStartOvr, ovrTo: ovr, opinion: S.ft || S.loan ? S.mgr.opinion : p.opinion,
  };
}

export function verdict(r) {
  const growth = r.ovrTo - r.ovrFrom;
  const parts = [];
  parts.push(growth >= 13 ? 'You have grown enormously this season.' : growth >= 9 ? 'You have made real progress.' : growth >= 5 ? 'Steady progress.' : growth >= 1 ? 'A little progress.' : 'Your development has stalled.');
  parts.push(r.opinion >= 70 ? 'The club rates you highly.' : r.opinion >= 50 ? 'The club thinks you have something.' : 'The club has doubts about you.');
  return parts.join(' ');
}

export function nextSeason(S) {
  const r = seasonReview(S);
  S.history.push(r);
  S.player.career.push(r);
  const p = S.player;
  const from = clubName(S, S.clubId);
  // Back from loan: how you did there shapes what your own manager thinks.
  if (S.loan) {
    const avg = p.seasonSr.apps ? p.seasonSr.rsum / p.seasonSr.apps : 6;
    S.mgr.opinion = clamp(S.mgr.opinion + clamp((avg - 6.5) * 10, -8, 15) + Math.min(6, p.seasonSr.apps / 5), 0, 100);
    addLog(S, `Back from your loan at ${clubName(S, S.loan.clubId)}.`);
    S.loan = null;
  }
  const news = rollover(S, seniorClub(S) || S.clubId, id => clubName(S, id));
  news.forEach(t => addLog(S, t));
  const prevEnd = S.weeks[S.weeks.length - 1].date;
  const prevCode = S.country.code;
  if (S.nextCountry) { S.country = S.nextCountry; S.nextCountry = null; }
  const moved = applyContract(S);
  // A club that paid a fee wants you in the first team.
  if (moved) { S.ft = !!(S.contract && S.contract.type === 'pro' && p.age >= 18); S.mgr = newManager(S); S.srival = null; S.rival = null; }
  const settle = S.country.code !== prevCode ? settleIn(S, prevCode) : null;
  if (S.nextLoan && !moved) { S.loan = { ...S.nextLoan }; addLog(S, `You join ${clubName(S, S.loan.clubId)} on loan for the season.`); }
  S.nextLoan = null;
  // A summer's rest.
  p.cond = 100; p.inj = Math.max(0, p.inj - 8);
  p.age++;
  if (S.rival) S.rival.age++;
  if (S.srival) S.srival.age++;
  S.year++;
  S.seasonOver = false;
  // A new country may run on a different calendar: the next season starts after this one ended.
  while (seasonDates(S.country, S.year).start <= prevEnd) S.year++;
  startSeason(S);
  if (settle) addLog(S, settle);
  if (S.loan) S.loan.srival = newSeniorRival(S, S.loan.clubId);
  if (moved) addLog(S, `You leave ${from} and join ${clubName(S, S.clubId)}${S.country.code !== prevCode ? ` in ${S.country.name}` : ''}.`);
  addLog(S, `A new season begins. You are now ${p.age}.`);
  return news;
}
