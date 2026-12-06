// The career: your club, the youth side and the first team in the real world of leagues, play-offs, cups and
// continental competitions (game.js), weekly choices, selection, the manager, loans and the season review.
import { seedRng, rand, randInt, pick, chance, normal, shuffle } from './shared/rng.js';
import { createPlayer, overall, trainWeek, growthSpurt, injure, INTENSITY, BACKGROUNDS, newSeasonStats, POSITIONS } from './player.js';
import { newMatch, quickResult } from './match.js';
import { proDecisionDue, startProDecision, applyContract, trialVerdict } from './path.js';
import { payWeek, openWindow, acceptMove, settleIn } from './transfers.js';
import { createWorld, stepDay, findMatch, contMatch, leagueMatch, postponeAround, contWatch, contStatus, cccPlace, compName, clubOf, clubName, clubView, strOf, nationalClubs, levelOf, levelList, seasonInfo, joinSeason, randomName,
  parseKey, homeOf, bind, CFG, dayOf } from './game.js';
import { applyRealNames, parseNames } from './names.js';
import { initIntl, intlDay, natMatch, awayWithNation, afterIntl, natResults, staysForClub, natName } from './intl.js';
import { randomName as rn } from './game.js';
import { initRecord, ageWeek, ageInjury, recordSenior, recordIntl, honoursWeek, seasonAwards, worldAwardDue, worldAward } from './legacy.js';
import { initLife, lifeWeek, growthMult, injuryMult, afterFirstTeamMatch, pressAfterMatch, pressAbout } from './life.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function dateText(day) { const x = new Date(day * 864e5); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; }
export { clubName, clubView, seasonInfo };

// ---------- A new world and a new career ----------

// The world on 1 July 2026, moved on (if needed) until the chosen country's next season is about to start.
export function prepareWorld(code) {
  seedRng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  const S = { world: createWorld(dayOf(2026, 7, 1)) };
  const Lx = S.world.lite.c[code];
  const first = Math.min(...Lx.divs.flatMap(d => d.fx.map(f => f[0])));
  if (first < S.world.date + 10) {
    // The season is under way (a calendar-year league): play on to the start of the next one.
    const n = Lx.history.length;
    for (let d = S.world.date + 1; Lx.history.length === n && d < S.world.date + 400; d++) stepDay(S, d);
  }
  return S.world;
}

// Clubs that fit a background: top academies at the top level, small local clubs at the bottom two league
// levels, a late developer anywhere.
export function clubChoices(world, code, bg) {
  const S = { world };
  const levels = levelList(code).filter(l => !l.feeder);
  const last = levels.length - 1;
  const idx = bg === 'top' ? [0] : bg === 'local' ? [...new Set([Math.max(0, last - 1), last])] : levels.map((_, i) => i);
  const all = nationalClubs(S, code);
  return idx.map(i => ({ name: levels[i].name, clubs: all.filter(c => c.level === i).sort((a, b) => a.name.localeCompare(b.name)) }));
}

export function newCareer(opts) {
  const world = opts.world || prepareWorld(opts.country);
  const S = {
    v: 3, world, home: opts.country, namesText: opts.namesText || '',
    player: createPlayer(opts), log: [], history: [],
    plan: { focus: 'position', intensity: 'normal', free: 'rest' },
    status: 'schoolboy', contract: null, ft: false, loan: null,
  };
  bind(S);
  initLife(S);
  if (opts.nat2 && opts.nat2 !== opts.nat) S.player.nat2 = opts.nat2;
  initIntl(S);
  if (S.namesText && !opts.namesApplied) applyRealNames(S.world, parseNames(S.namesText));
  const p = S.player;
  p.money = 0;
  // Born in the summer: fifteen now.
  p.birth = world.date - Math.round(15 * 365.25) - randInt(0, 300);
  const chosen = opts.clubId && clubOf(S, opts.clubId) ? opts.clubId : null;
  const choices = clubChoices(world, S.home, opts.bg).flatMap(L => L.clubs);
  S.clubId = chosen || pick(choices.slice(0, opts.bg === 'top' ? 8 : 999)).key;
  S.coach = randomName(S.home).last;
  S.mgr = newManager(S);
  p.startOvr = overall(p);
  S.clubChosen = true;
  startSeason(S);
  addLog(S, `You join the ${clubName(S, S.clubId)} academy as a fifteen-year-old ${POSITIONS[p.pos].name.toLowerCase()}. Your youth coach is ${S.coach}.`);
  return S;
}

function newManager(S) { return { name: randomName(S.home).last, opinion: 45 }; }
const names = (S, n) => Array.from({ length: n }, () => randomName(S.home).last);

export const age = (S, day = S.world.date) => Math.floor((day - S.player.birth) / 365.25);
export function addLog(S, text) { S.log.unshift({ d: S.world.date, t: text }); if (S.log.length > 500) S.log.length = 500; }

// ---------- Seasons ----------

// Where the season is: 0 at the first match day, 1 at the last.
export function seasonFraction(S, day = S.world.date) {
  const i = S.sinfo;
  return clamp((day - i.start) / Math.max(1, i.end - i.start), 0, 1);
}

export function youthEligible(S) { return S.player.age <= 21 && !S.loan; }

// The youth league: your club and eleven others around its level, played on Sundays across the season.
function buildYouth(S) {
  const me = clubView(S, S.clubId);
  const pool = nationalClubs(S, S.home).filter(c => c.key !== me.key && !c.feeder);
  const near = pool.map(c => ({ c, k: Math.abs(c.level - me.level) + rand() * 0.9 })).sort((x, y) => x.k - y.k).slice(0, 11).map(x => x.c);
  const u21 = S.player.age >= 18;
  const ystr = str => Math.round((30 + (str - 40) * 0.4 + normal() * 2 + (u21 ? 5 : 0)) * 10) / 10;
  const teams = [me, ...near].map(c => ({ id: c.key, ystr: ystr(c.str) }));
  const nl = levelList(S.home).filter(l => !l.feeder).length;
  const lvl = Math.min(me.level, nl - 1);
  const ageName = u21 ? 'Under-21' : 'Under-18';
  const name = lvl === 0 ? `${ageName} Elite League` : lvl >= nl - 1 ? `${ageName} Development League` : `${ageName} Professional League`;
  const ids = shuffle(teams.map(t => t.id));
  const n = ids.length, base = [];
  const t = ids.slice();
  for (let r = 0; r < n - 1; r++) {
    const g = [];
    for (let i = 0; i < n / 2; i++) { const a = t[i], b = t[n - 1 - i]; g.push(r % 2 ? [b, a] : [a, b]); }
    base.push(g); t.splice(1, 0, t.pop());
  }
  const rounds = [...base, ...base.map(g => g.map(([a, b]) => [b, a]))];
  const sundays = [];
  const from = Math.max(S.sinfo.start, S.world.date) + 1;
  for (let d = from; d <= S.sinfo.end; d++) if (new Date(d * 864e5).getUTCDay() === 0) sundays.push(d);
  const days = rounds.map((_, r) => sundays[Math.floor(r * sundays.length / rounds.length)] || S.sinfo.end);
  return {
    name, teams, rounds: rounds.map((g, r) => ({ day: days[r], games: g.map(([h, a]) => ({ h, a, hs: null, as: null })) })),
    table: Object.fromEntries(teams.map(x => [x.id, { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }])),
  };
}

export function startSeason(S) {
  const p = S.player;
  p.age = age(S);
  const code = parseKey(S.clubId)[0];
  S.sinfo = joinSeason(S, code);
  S.year = S.sinfo.season;
  S.label = S.sinfo.label;
  S.youth = youthEligible(S) && !S.sinfo.wait ? buildYouth(S) : null;
  p.season = newSeasonStats();
  p.seasonSr = newSeasonStats();
  p.seasonLg = newSeasonStats();
  p.seasonStartOvr = overall(p);
  p.form = []; p.formSr = [];
  if (S.youth && (!S.rival || S.rival.age >= (p.age >= 18 ? 22 : 18))) {
    const nm = randomName(S.home);
    S.rival = { first: nm.first, last: nm.last, age: p.age >= 18 ? randInt(19, 20) : randInt(16, 17), r: Math.round((S.youth.teams[0].ystr + 1 + normal() * 2.5) * 10) / 10 };
  }
  if (!S.srival || chance(0.35)) S.srival = newSeniorRival(S, S.clubId);
  S.teammates = names(S, 16);
  S.teammatesSr = names(S, 16);
  S.windowAsked = false; S.windowOpened = false; S.missedSr = 0; S.bids = [];
  S.seasonOver = false;
  S.hold = null; S.force = null; S.pending = null;
  S.midCheck = false; S.qualNote = null;
  const t = firstTeamCheck(S);
  if (t) addLog(S, t);
}

function newSeniorRival(S, key) {
  const nm = randomName(S.home);
  return { first: nm.first, last: nm.last, age: randInt(22, 30), r: Math.round(strOf(S, key) + 1 + normal() * 2.5) };
}

function firstTeamCheck(S) {
  if (S.ft || S.player.age < 16) return null;
  const gap = overall(S.player) - strOf(S, S.clubId);
  const need = S.player.age <= 16 ? -6 : S.player.age === 17 ? -9 : -12;
  if (gap >= need + (S.mgr.opinion - 50) / 10) {
    S.ft = true;
    return `Manager ${S.mgr.name} has called you up to the first-team squad at ${clubName(S, S.clubId)}.`;
  }
  return null;
}

// The club you play first-team football for: your loan club, or your own club once you are in the squad.
export function seniorClub(S) { return S.loan ? S.loan.clubId : S.ft ? S.clubId : null; }

// ---------- Selection ----------

function formOf(list) { return list.length ? list.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, list.length) : 6.5; }
function youthScore(S) {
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

export function loanWindowOpen(S) { const f = seasonFraction(S); return !S.seasonOver && f >= 0.42 && f <= 0.5; }

// Train, rest and see what the week brings; the week's days are then played with runWeek.
export function playWeek(S, plan) {
  bind(S);
  const p = S.player;
  p.age = age(S);
  // School is over at 18.
  if (plan.free === 'school' && p.age >= 18) plan = { ...plan, free: 'rest' };
  S.plan = { ...plan };
  const rep = [];
  const lvl = levelOf(S, S.clubId);
  initLife(S);
  const coaching = BACKGROUNDS[p.bg].coaching * (lvl === 0 ? 1.04 : 1) * (S.ft ? 1.04 : 1) * growthMult(S);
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
    let risk = (I.inj + (p.cond < 60 ? 0.02 : 0)) * injuryMult(S) * ageInjury(p.age);
    if (plan.free === 'extra') { p.cond = clamp(p.cond - 6, 0, 100); risk += 0.006; p.opinion = clamp(p.opinion + 0.5, 0, 100); }
    if (chance(risk)) { const n = injure(p); rep.push(`Injury: you pick up ${n} in training. Out for about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'}.`); addLog(S, `Injured in training: ${n}.`); }
  }
  if (plan.free === 'rest') p.cond = clamp(p.cond + 10, 0, 100);
  if (plan.free === 'friends') p.mor = clamp(p.mor + 5, 0, 100);
  if (p.age < 18) { if (plan.free === 'school') { p.edu = clamp(p.edu + 3, 0, 100); p.opinion = clamp(p.opinion + 0.3, 0, 100); } else p.edu = clamp(p.edu - 0.6, 0, 100); }
  if (plan.free === 'video') { p.opinion = clamp(p.opinion + 0.8, 0, 100); if (S.ft) S.mgr.opinion = clamp(S.mgr.opinion + 0.4, 0, 100); }
  p.mor = clamp(p.mor + (62 - p.mor) * 0.08, 0, 100);
  if (p.age < 18 && p.edu < 30 && chance(0.15)) { p.opinion = clamp(p.opinion - 2, 0, 100); rep.push('The academy staff have spoken to you about your schoolwork.'); }
  if (p.age <= 16 && chance(0.02)) { growthSpurt(p); rep.push('A growth spurt: you are taller, stronger and quicker this week.'); addLog(S, 'A growth spurt.'); }
  else if (!S.ft && chance(0.025)) { S.mgr.opinion = clamp(S.mgr.opinion + 5, 0, 100); rep.push(`Manager ${S.mgr.name} watched training this week and asked your name.`); addLog(S, 'The first-team manager noticed you in training.'); }
  else if (chance(0.02)) { p.mor = clamp(p.mor - 6, 0, 100); rep.push('A rough week at home has knocked your mood.'); }
  if (S.rival) S.rival.r = Math.round((S.rival.r + 0.13 + normal() * 0.08) * 100) / 100;
  for (const R of [S.srival, S.loan && S.loan.srival].filter(Boolean)) R.r = Math.round((R.r + (R.age < 25 ? 0.04 : R.age > 30 ? -0.04 : 0) + normal() * 0.05) * 100) / 100;
  initRecord(S);
  const slip = ageWeek(S, growthMult(S));
  const after = overall(p);
  if (after > before) rep.push(`Your overall rating is up to ${after}.`);
  else if (slip && after < before) rep.push(slip);
  for (const t of honoursWeek(S)) rep.push(t);
  if (worldAwardDue(S)) { const t = worldAward(S, strOf(S, seniorClub(S) || S.clubId)); if (t) rep.push(t); }
  S.playedLast = false;
  payWeek(S);
  lifeWeek(S).forEach(t => { rep.push(t); addLog(S, t); });
  p.settlePen = S.settle > 1 ? 3 : 0;
  if (S.settle > 0) { S.settle--; p.mor = clamp(p.mor - 0.4, 0, 100); if (!S.settle) { rep.push('You feel settled in your new country now.'); addLog(S, 'Settled in.'); } }
  if (!S.windowOpened && loanWindowOpen(S)) { S.windowOpened = true; const news = openWindow(S, false); news.forEach(t => { rep.push(t); addLog(S, t); }); if (news.length) { rep.push('The transfer window is open. See the Career page.'); if (p.rep >= 8 && !S.press) S.press = pressAbout(S, 'rumour'); } }
  if (S.windowOpened && !loanWindowOpen(S) && S.bids && S.bids.length) { S.bids = []; rep.push('The transfer window has closed.'); }
  if (proDecisionDue(S)) { const t = startProDecision(S); rep.push(t); addLog(S, t); }
  if (!S.midCheck && seasonFraction(S) >= 0.5) { S.midCheck = true; const t = firstTeamCheck(S); if (t) { rep.push(t); addLog(S, t); } }
  S.weekEnd = S.world.date + 7;
  S.weekNotes = rep;
  return rep;
}

// Play the week's days until your next match, the week's end, or the end of the season.
// Returns 'match' (S.pending is set), 'season' or 'week'.
export function runWeek(S) {
  bind(S);
  while (S.world.date < S.weekEnd) {
    const d = S.world.date + 1;
    if (!S.hold) {
      for (const t of intlDay(S, d)) S.weekNotes.push(t);
      const m = ourMatch(S, d);
      if (m) { S.pending = m; return 'match'; }
    }
    // Your club's continental matches you are not playing in (youth side, not picked, away, injured) are reported.
    const club = seniorClub(S) || S.clubId;
    const watch = S.hold && S.hold.kind === 'cont' && S.hold.day === d ? [] : contWatch(S, club, d);
    stepDay(S, d);
    moveNews(S);
    for (const w of watch) { const t = contResultText(S, w); if (t) { S.weekNotes.push(t); addLog(S, t); } }
    for (const t of contEntries(S, club)) { S.weekNotes.push(t); addLog(S, t); }
    for (const t of natResults(S, d)) { S.weekNotes.push(t); addLog(S, t); }
    if (S.force) { S.lastForced = S.force.res ? { ...S.force } : null; S.force = null; }
    S.hold = null;
    playYouthDay(S, d);
    if (S.world.lite.c[parseKey(S.clubId)[0]].history.length > S.sinfo.seasons && !S.seasonOver) {
      // You joined a club abroad as its season was ending: your first season there starts now.
      if (S.sinfo.wait) { beginWaited(S); continue; }
      S.seasonOver = true;
      const sc = seniorClub(S);
      S.endNotes = [...honoursWeek(S), ...(sc && S.player.seasonLg.apps ? seasonAwards(S, sc, finishOf(S, sc)) : [])];
      // A place in next year's North American champions' cup, when the finish guarantees one.
      S.qualNote = cccPlace(S, sc || S.clubId);
      if (S.qualNote) addLog(S, S.qualNote);
      return 'season';
    }
  }
  return 'week';
}

function beginWaited(S) {
  S.sinfo = seasonInfo(S, parseKey(S.clubId)[0]);
  S.year = S.sinfo.season;
  S.label = S.sinfo.label;
  if (!S.youth && youthEligible(S)) S.youth = buildYouth(S);
  S.windowOpened = false; S.windowAsked = false; S.midCheck = false;
}

// ---------- Your club in continental competitions ----------

// Postponed matches of your club, for the week's report and the News page.
function moveNews(S) {
  if (!S.moveNotes || !S.moveNotes.length) return;
  for (const t of S.moveNotes.splice(0)) { (S.weekNotes = S.weekNotes || []).push(t); addLog(S, t); }
}

const whereText = (home, opp) => `${home === null ? 'at a neutral ground against' : home ? 'at home to' : 'away to'} ${opp}`;
const resWord = (a, b) => (a > b ? 'won' : a < b ? 'lost' : 'drew');

// A continental match of your club that was played without you, once the day is over.
function contResultText(S, w) {
  const club = clubName(S, w.key), opp = clubName(S, w.opp);
  const head = `${club}, ${w.label}:`;
  if (w.row) {
    const f = w.row;
    if (f[3] < 0) return null;
    const us = f[1] === w.key ? f[3] : f[4], them = f[1] === w.key ? f[4] : f[3];
    const pens = us === them && f[6] ? `, ${(f[6] === 'h') === (f[1] === w.key) ? 'won' : 'lost'} on penalties` : '';
    return `${head} ${resWord(us, them)} ${us}-${them} ${whereText(w.home, opp)}${pens}.`;
  }
  const t = w.tie;
  if (!t) return null;
  const mine = pair => (w.key === t.h ? pair : [pair[1], pair[0]]);
  if (t.legs === 2 && w.leg === 0) {
    if (!t.l1) return null;
    const [us, them] = mine(t.l1);
    return `${head} ${resWord(us, them)} ${us}-${them} ${whereText(w.home, opp)}.`;
  }
  if (!t.l2) return null;
  const e = t.et || [0, 0];
  const [us, them] = mine([t.l2[0] + e[0], t.l2[1] + e[1]]);
  let text = `${head} ${resWord(us, them)} ${us}-${them} ${whereText(w.home, opp)}${t.et ? ' after extra time' : ''}`;
  if (t.legs === 2 && t.agg) { const [au, at] = mine([t.agg[0] + e[0], t.agg[1] + e[1]]); text += `, ${au}-${at} on aggregate`; }
  if (t.pens) { const [pu, pt] = mine(t.pens); text += `, ${pu > pt ? 'won' : 'lost'} ${Math.max(pu, pt)}-${Math.min(pu, pt)} on penalties`; }
  if (w.comp.done && w.comp.winner === w.key) return `${text}. ${club} win the ${compName(w.comp.key)}!`;
  if (w.comp.done && w.comp.runnerUp === w.key) return `${text}. ${opp} win the ${compName(w.comp.key)}.`;
  if (!t.winner) return `${text}.`;
  const winner = t.winner === w.key ? club : opp;
  return `${text}. ${winner} ${t.third || /third/i.test(w.label) ? 'take third place' : 'go through'}.`;
}

// Continental competitions your club is in and has not been told about yet (just drawn, or already running when
// a career from an earlier version is loaded), with where it stands; and places your club has earned in next
// year's champions' cup (through the Leagues Cup, the open cup, the Canadian championship or a regional cup).
function contEntries(S, key) {
  const out = [];
  if (!key || !S.world.cont) return out;
  const seen = S.contSeen = S.contSeen || {};
  const cont = S.world.cont;
  for (const comp of cont.comps) {
    const id = `${comp.id}|${key}`;
    if (comp.done && !seen[`${id}|q`]) {
      const to = ['lgc', 'cac', 'cbc'].includes(comp.key) ? comp.data.toCC : ['usoc', 'cch'].includes(comp.key) && comp.winner ? [comp.winner] : null;
      seen[`${id}|q`] = 1;
      if (to && to.includes(key) && !cont.made[`ccc-${comp.y + 1}`]) out.push(`${clubName(S, key)} have earned a place in the ${compName('ccc')} ${comp.y + 1} through the ${compName(comp.key)}. It is drawn in December.`);
    }
    if (comp.done || !comp.entered[key] || seen[id]) continue;
    seen[id] = 1;
    const st = contStatus(S, key, comp);
    if (!st || /^out /.test(st)) continue;
    out.push(`${clubName(S, key)} are in the ${compName(comp.key)} ${comp.label}: ${st}.`);
  }
  // Forget competitions that are gone.
  const ids = new Set(cont.comps.map(c => c.id));
  for (const k of Object.keys(seen)) if (!ids.has(k.split('|')[0])) delete seen[k];
  return out;
}

// The national cups run with the continental competitions (not international club football).
const DOMESTIC_CUPS = new Set(['usoc', 'cch']);

// Your match on a day: first-team (league, play-offs, cups, continental) if you are picked, otherwise the youth side's.
function ourMatch(S, d) {
  const p = S.player;
  const sc = seniorClub(S);
  // A continental match for your club, while your nation has nothing but friendlies left in the window: you go
  // back to your club for it and stay there.
  const cont = sc && contMatch(S, sc, d);
  if (cont && !DOMESTIC_CUPS.has(cont.compKey) && staysForClub(S, d)) {
    const t = `${natName(S.intl.rep)} have only friendlies left in this window, so you go back to ${clubName(S, sc)} for their ${cont.compName} match.`;
    S.weekNotes.push(t); addLog(S, t);
    S.intl.camp = null;
  }
  // International duty comes first.
  const nm = natMatch(S, d);
  if (nm && !nm.skip) { S.hold = { day: d, kind: 'intl', keys: [] }; return nm; }
  if (awayWithNation(S, d)) {
    const cm = sc && findMatch(S, sc, d);
    if (cm) S.weekNotes.push(`You are away with the national team, so you miss ${clubName(S, sc)}'s ${cm.label} match.`);
    return null;
  }
  if (sc) {
    const m = findMatch(S, sc, d);
    if (m) {
      // Should a league or play-off match still fall on the day of a continental one, it is postponed; a domestic cup
      // tie that day goes ahead without you.
      const also = m.kind === 'cont' && leagueMatch(S, sc, d);
      if (also && also.kind !== 'cup') { postponeAround(S, sc, [d], m.compName); moveNews(S); }
      else if (also) S.weekNotes.push(`${clubName(S, sc)} also play today in the ${also.label}. That match goes ahead without you.`);
      const R = S.loan ? S.loan.srival : S.srival;
      // Managers rotate in the early cup rounds: a young player has a better chance there.
      const cupBoost = m.kind === 'cup' && !/final|semi/i.test(m.label) ? 3 : 0;
      const sel = p.inj > 0 ? { role: 'out', note: '' } : pickRole(seniorScore(S) + cupBoost - R.r, R, 6);
      S.benchRun = sel.role === 'start' ? 0 : (S.benchRun || 0) + 1;
      if (sel.role !== 'start' && p.traits && p.traits.ego > 55) p.mor = clamp(p.mor - (p.traits.ego - 55) / 15, 0, 100);
      if (sel.role === 'out') {
        S.missedSr = (S.missedSr || 0) + 1;
        if (p.inj === 0) S.weekNotes.push(`${clubName(S, sc)}, ${m.label}, against ${clubName(S, m.hk === sc ? m.ak : m.hk)}: you are not in the matchday squad.`);
        return null;
      }
      S.seniorDay = d;
      S.hold = { day: d, kind: m.kind, keys: [sc] };
      const oppId = m.hk === sc ? m.ak : m.hk;
      return { ...m, senior: true, clubId: sc, home: m.neutral ? null : m.hk === sc, oppId, ...sel, usBase: strOf(S, sc), themStr: strOf(S, oppId) };
    }
  }
  if (S.youth && p.inj === 0 && !(S.seniorDay && d - S.seniorDay < 6)) {
    const R = S.youth.rounds.find(r => r.day === d);
    const g = R && R.games.find(x => (x.h === S.clubId || x.a === S.clubId) && x.hs === null);
    if (g) {
      const sel = S.ft ? { role: 'start', note: 'You drop down to the youth side to keep your sharpness.' } : pickRole(youthScore(S) - S.rival.r, S.rival, 12);
      if (sel.role === 'out') { S.weekNotes.push(`You are left out of the youth side this week. ${S.rival.first} ${S.rival.last} starts.`); return null; }
      const team = id => S.youth.teams.find(t => t.id === id);
      const oppId = g.h === S.clubId ? g.a : g.h;
      return { day: d, kind: 'youth', label: S.youth.name, fix: g, clubId: S.clubId, home: g.h === S.clubId, oppId, ...sel, usBase: team(S.clubId).ystr, themStr: team(oppId).ystr };
    }
  }
  return null;
}

function playYouthDay(S, d) {
  if (!S.youth) return;
  const R = S.youth.rounds.find(r => r.day === d);
  if (!R) return;
  const team = id => S.youth.teams.find(t => t.id === id);
  for (const g of R.games) {
    if (g.hs !== null) continue;
    [g.hs, g.as] = quickResult(team(g.h).ystr, team(g.a).ystr);
    recordYouth(S, g);
  }
}
function recordYouth(S, g) {
  const T = S.youth.table, H = T[g.h], A = T[g.a];
  H.p++; A.p++; H.gf += g.hs; H.ga += g.as; A.gf += g.as; A.ga += g.hs;
  if (g.hs > g.as) { H.w++; A.l++; H.pts += 3; } else if (g.hs < g.as) { A.w++; H.l++; A.pts += 3; } else { H.d++; A.d++; H.pts++; A.pts++; }
}

export function kickOff(S) {
  const P = S.pending;
  const p = S.player;
  const usStr = P.usBase + (P.role === 'start' ? (overall(p) - P.usBase) / 11 : 0);
  const usId = P.trial ? P.trialClub : P.clubId;
  const natNames = (code, n) => Array.from({ length: n }, () => rn(code).last);
  S.match = P.intl ? newMatch({
    us: P.usName, them: P.themName, home: P.home !== false, usStr, themStr: P.themStr,
    role: P.role, player: p, teammates: natNames(P.natCode, 16), oppPlayers: natNames(P.oppCode, 12),
  }) : newMatch({
    us: clubName(S, usId), them: clubName(S, P.oppId), home: P.home !== false, usStr, themStr: P.themStr,
    role: P.role, player: p, teammates: P.senior ? S.teammatesSr : S.teammates, oppPlayers: names(S, 12),
  });
  S.match.label = P.label;
  return S.match;
}

// After the final whistle. A first-team result is handed to the world, which plays the rest of the day.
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
  if (P.intl) {
    const usHost = P.hk === P.natCode;
    S.force = { kind: 'intl', hk: P.hk, ak: P.ak, hg: usHost ? us : them, ag: usHost ? them : us, sh: usHost ? P.usBase : P.themStr, sa: usHost ? P.themStr : P.usBase, ko: P.ko,
      names: { [P.natCode]: P.usName, [P.oppCode]: P.themName } };
    if (st.r !== null) {
      report.push(`Your rating: ${st.r} out of 10. ${statLine(st)}`);
      report.push(`The ${P.youth ? 'coach' : 'national team manager'}: ${coachSays(st, m.coach, P.role)}`);
      if (chance(0.012 + (p.cond < 50 ? 0.03 : 0))) { const n = injure(p); report.push(`You come off with ${n}. Out for about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'}.`); addLog(S, `Injured on international duty: ${n}.`); if (S.intl.camp) S.intl.camp = null; }
    }
    report.push(...afterIntl(S, P, st, us, them));
    recordIntl(S, P, st);
    S.match = null; S.pending = null;
    return report;
  }
  const senior = !!P.senior;
  if (senior) {
    const usHost = P.hk === P.clubId;
    S.force = { kind: P.kind, hk: P.hk, ak: P.ak, hg: usHost ? us : them, ag: usHost ? them : us, sh: strOf(S, P.hk), sa: strOf(S, P.ak), ko: P.ko };
  } else {
    const [hs, as] = P.home ? [us, them] : [them, us];
    const g = S.youth.rounds.find(r => r.day === P.day).games.find(x => x.h === P.fix.h && x.a === P.fix.a);
    g.hs = hs; g.as = as;
    recordYouth(S, g);
  }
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
    if (senior) recordSenior(S, { ...P, clubName: clubName(S, P.clubId) }, st);
    if (senior && !S.loan && !S.debut) { S.debut = true; report.push('Your first-team debut!'); addLog(S, `First-team debut for ${clubName(S, P.clubId)}.`); }
    if (senior) {
      const big = P.kind === 'cont' || /final|semi/i.test(P.label);
      const bonus = afterFirstTeamMatch(S, st, { level: levelOf(S, P.clubId), big, won: us > them });
      if (bonus > 0) report.push(`Match bonus: ${bonusText(S, bonus)}.`);
      S.press = pressAfterMatch(S, st, { benchRun: S.benchRun || 0, bigNext: false });
    }
    if (chance((0.012 + (senior ? 0.006 : 0) + (p.cond < 50 ? 0.03 : 0)) * ageInjury(p.age))) { const n = injure(p); report.push(`You come off with ${n}. Out for about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'}.`); addLog(S, `Injured in a match: ${n}.`); }
  }
  if (Math.sign(us - them) !== 0) p.mor = clamp(p.mor + Math.sign(us - them) * 1.5, 0, 100);
  const res = us > them ? 'won' : us < them ? 'lost' : 'drew';
  const label = senior ? `${clubName(S, P.clubId)}, ${P.label}` : `${clubName(S, P.clubId)} ${S.youth.name.startsWith('Under-21') ? 'Under-21s' : 'Under-18s'}`;
  addLog(S, `${label}: ${res} ${us}-${them} ${P.home === null ? 'at a neutral ground' : P.home ? 'at home' : 'away'} against ${m.them}.${st.r !== null ? ` You played ${st.min} minutes, rated ${st.r}${st.g ? `, ${st.g} ${st.g === 1 ? 'goal' : 'goals'}` : ''}${st.ast ? `, ${st.ast} ${st.ast === 1 ? 'assist' : 'assists'}` : ''}.` : ''}`);
  S.match = null;
  S.pending = null;
  return report;
}

// What happened after ninety minutes in a knockout (extra time, penalties), once the world has played the day.
export function knockoutNote(S) {
  const F = S.lastForced;
  S.lastForced = null;
  if (!F || !F.res || (!F.res.et && !F.res.pens)) return null;
  const r = F.res;
  const n = k => (F.names && F.names[k]) || clubName(S, k);
  let t = '';
  if (r.et) t += `Extra time: ${n(F.hk)} ${r.hg + r.et[0]}, ${n(F.ak)} ${r.ag + r.et[1]}. `;
  if (r.pens) t += `${r.winner === 0 ? n(F.hk) : n(F.ak)} win ${Math.max(...r.pens)}-${Math.min(...r.pens)} on penalties.`;
  return t.trim();
}

function bonusText(S, n) { const sym = ['ENG', 'SCO', 'WAL', 'NIR'].includes(S.home) ? '£' : ['ESP', 'GER', 'ITA', 'FRA', 'POR', 'BEL', 'NED', 'AUT', 'GRE', 'IRL', 'FIN', 'SVK', 'SVN', 'EST', 'LVA', 'LTU', 'LUX', 'MLT', 'CYP', 'CRO'].includes(S.home) ? '€' : '$'; return `${sym}${Math.round(n).toLocaleString('en-GB')}`; }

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

export function youthTable(S) {
  if (!S.youth) return [];
  return Object.entries(S.youth.table).map(([id, r]) => ({ id, ...r, gd: r.gf - r.ga }))
    .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || clubName(S, a.id).localeCompare(clubName(S, b.id)));
}

// ---------- Moves in the mid-season window ----------

export function moveNow(S, b) {
  const prevHome = S.home;
  const r = acceptMove(S, b);
  if (typeof r === 'string') { addLog(S, r); return r; }
  S.home = homeOf(parseKey(S.clubId)[0]);
  S.mgr = newManager(S);
  S.srival = newSeniorRival(S, S.clubId);
  S.teammatesSr = names(S, 16);
  S.youth = null;
  S.pending = null; S.hold = null;
  addLog(S, r.text);
  if (S.home === prevHome) return r.text;
  // Abroad: you play the rest of the new country's season (or, if it is all but over, the next one), and settle in.
  S.sinfo = joinSeason(S, parseKey(S.clubId)[0]);
  S.year = S.sinfo.season;
  S.label = S.sinfo.label;
  S.teammates = names(S, 16);
  const t = settleIn(S, prevHome);
  if (t) addLog(S, t);
  return t ? `${r.text} ${t}` : r.text;
}

// ---------- Loans ----------

export function askLoan(S) {
  S.windowAsked = true;
  const p = S.player;
  if (S.ft && p.seasonSr.starts >= Math.max(3, p.seasonSr.apps * 0.6) && p.seasonSr.apps >= 5) return { ok: false, text: `Manager ${S.mgr.name}: "You are part of my plans. You are staying."` };
  const offers = loanOffers(S);
  if (!offers.length) return { ok: false, text: 'No clubs are interested in taking you on loan right now.' };
  S.loanOffers = offers;
  return { ok: true, text: `The club will let you go. ${offers.length === 1 ? 'One club wants' : `${offers.length} clubs want`} you on loan.` };
}

export function loanOffers(S) {
  const ovr = overall(S.player);
  const all = nationalClubs(S, S.home).filter(x => x.key !== S.clubId && !x.feeder);
  let c = shuffle(all.filter(x => x.str >= ovr - 7 && x.str <= ovr + 1.5));
  if (c.length < 2) c = all.filter(x => x.str <= ovr + 3).sort((a, b) => b.str - a.str).slice(0, 6);
  return c.slice(0, 3).sort((a, b) => a.level - b.level || b.str - a.str).map(x => x.key);
}

export function takeLoan(S, clubId, { now }) {
  S.loanOffers = null;
  const L = { clubId, mgr: randomName(S.home).last, opinion: 55, srival: null };
  if (now) {
    L.srival = newSeniorRival(S, clubId);
    S.loan = L;
    S.pending = null; S.hold = null;
    S.youth = null;
    addLog(S, `You join ${clubName(S, clubId)} on loan until the end of the season.`);
  } else {
    S.nextLoan = L;
    addLog(S, `You will spend next season on loan at ${clubName(S, clubId)}.`);
  }
}

export function summerLoan(S) {
  const p = S.player;
  if (S.nextContract && S.nextContract.clubId !== S.clubId) return false;
  if (!['pro', 'scholar'].includes(S.status) || p.age < 17) return false;
  const regular = p.seasonSr.starts >= 12;
  const gap = overall(p) - strOf(S, S.clubId);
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

// The finished season of a club, from its history in the world.
function finishOf(S, key) {
  const c = clubOf(S, key);
  if (!c || !c.hist || !c.hist.length) return null;
  const last = c.hist[c.hist.length - 1];
  return last && last.s === S.label ? last : null;
}

export function seasonReview(S) {
  const p = S.player;
  const ovr = overall(p);
  const sc = seniorClub(S) || S.clubId;
  const f = finishOf(S, sc);
  const yt = youthTable(S);
  return {
    year: S.year, label: S.label, club: clubName(S, S.clubId), age: p.age,
    youth: S.youth ? { league: S.youth.name, pos: yt.findIndex(r => r.id === S.clubId) + 1, ...statsOut(p.season) } : null,
    senior: { club: clubName(S, sc), loan: !!S.loan, league: f ? f.div : '', pos: f ? f.pos : 0, note: f ? f.note : '', ...statsOut(p.seasonSr) },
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

// Into the next season, once the summer's business is done.
export function nextSeason(S) {
  S.endNotes = null;
  const r = seasonReview(S);
  S.history.push(r);
  S.player.career.push(r);
  const p = S.player;
  const from = clubName(S, S.clubId);
  const prevHome = S.home;
  if (S.loan) {
    const avg = p.seasonSr.apps ? p.seasonSr.rsum / p.seasonSr.apps : 6;
    S.mgr.opinion = clamp(S.mgr.opinion + clamp((avg - 6.5) * 10, -8, 15) + Math.min(6, p.seasonSr.apps / 5), 0, 100);
    addLog(S, `Back from your loan at ${clubName(S, S.loan.clubId)}.`);
    S.loan = null;
  }
  const moved = applyContract(S);
  S.home = homeOf(parseKey(S.clubId)[0]);
  if (moved) { S.ft = !!(S.contract && S.contract.type === 'pro' && p.age >= 18); S.mgr = newManager(S); S.srival = null; S.rival = null; }
  const settle = S.home !== prevHome ? settleIn(S, prevHome) : null;
  if (S.nextLoan && !moved) { S.loan = { ...S.nextLoan }; addLog(S, `You join ${clubName(S, S.loan.clubId)} on loan for the season.`); }
  S.nextLoan = null;
  p.cond = 100; p.inj = Math.max(0, p.inj - 8);
  if (S.rival) S.rival.age++;
  if (S.srival) S.srival.age++;
  startSeason(S);
  if (S.loan) S.loan.srival = newSeniorRival(S, S.loan.clubId);
  if (settle) addLog(S, settle);
  if (moved) addLog(S, `You leave ${from} and join ${clubName(S, S.clubId)}${S.home !== prevHome ? ` in ${CFG[S.home].name}` : ''}.`);
  addLog(S, `A new season begins. You are ${p.age}.`);
  const fin = r.senior;
  return fin && fin.note ? [`${fin.club}: ${fin.note}, ${fin.league}.`] : [];
}
