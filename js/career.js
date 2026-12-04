// The career: your academy club, the youth league season, weekly choices, selection and the season review.
import { seedRng, rand, randInt, pick, chance, normal, shuffle } from './shared/rng.js';
import { buildCountry, applyNames, parseNames, randomName, allClubs } from './world.js';
import { createPlayer, overall, trainWeek, growthSpurt, injure, INTENSITY, BACKGROUNDS, newSeasonStats, POSITIONS } from './player.js';
import { newMatch, quickResult } from './match.js';
import { proDecisionDue, startProDecision, applyContract, trialVerdict, youthLevel } from './path.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function dateText(d) { const x = new Date(d); return `${x.getUTCDate()} ${MONTHS[x.getUTCMonth()]} ${x.getUTCFullYear()}`; }

// Youth team strength from the club's first-team level.
function youthStr(str) { return Math.round((30 + (str - 40) * 0.4 + normal() * 2) * 10) / 10; }

export function newCareer(opts) {
  if (!opts.world) seedRng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
  const country = opts.world || buildCountry(opts.country);
  const S = {
    v: 1, country, namesText: opts.namesText || '', year: 2026,
    player: createPlayer(opts), log: [], history: [],
    plan: { focus: 'position', intensity: 'normal', free: 'rest' },
    status: 'schoolboy', contract: null,
  };
  S.player.money = 0;
  if (S.namesText) applyNames(country, parseNames(S.namesText));
  const chosen = opts.clubId && allClubs(country).find(c => c.id === opts.clubId);
  const club = chosen || pick(clubChoices(country, opts.bg).flatMap(L => L.clubs).slice(0, opts.bg === 'top' ? 8 : 999));
  S.clubId = club.id;
  S.coach = randomName(opts.country).last;
  S.player.startOvr = overall(S.player);
  S.clubChosen = true;
  startSeason(S);
  addLog(S, `You join the ${club.name} academy as a fifteen-year-old ${POSITIONS[S.player.pos].name.toLowerCase()}. Your youth coach is ${S.coach}.`);
  return S;
}

// Clubs that fit a background: top academies are at the top level, small local clubs at the bottom two,
// and a late developer can be anywhere.
export function clubChoices(country, bg) {
  const L = country.levels, last = L.length - 1;
  const idx = bg === 'top' ? [0] : bg === 'local' ? [...new Set([Math.max(0, last - 1), last])] : L.map((_, i) => i);
  return idx.map(i => ({ name: L[i].name, clubs: L[i].clubs.slice().sort((a, b) => a.name.localeCompare(b.name)) }));
}

// Move to another academy (for careers started before you could choose a club). The season starts again
// at the new club; your skills stay as they are.
export function changeClub(S, id) {
  S.clubChosen = true;
  if (!id || id === S.clubId) return false;
  S.clubId = id;
  S.rival = null;
  S.seasonOver = false;
  startSeason(S);
  S.player.season.apps = 0;
  addLog(S, `You join the ${club(S).name} academy.`);
  return true;
}

export function club(S) { return allClubs(S.country).find(c => c.id === S.clubId); }

// The youth league: your club and eleven others around its level.
function buildLeague(S) {
  const me = club(S);
  const levels = S.country.levels;
  const near = allClubs(S.country).filter(c => c.id !== me.id)
    .map(c => ({ c, k: Math.abs(c.level - me.level) + rand() * 0.9 }))
    .sort((x, y) => x.k - y.k).slice(0, 11).map(x => x.c);
  const u21 = S.player.age >= 18;
  const teams = [me, ...near].map(c => ({ id: c.id, ystr: youthStr(c.str) + (u21 ? 5 : 0) }));
  const age = u21 ? 'Under-21' : 'Under-18';
  const name = me.level === 0 ? `${age} Elite League` : me.level >= levels.length - 1 ? `${age} Development League` : `${age} Professional League`;
  return { name, teams };
}

// Double round robin, circle method.
function fixtures(teamIds) {
  const t = teamIds.slice();
  const n = t.length;
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      games.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(games);
    t.splice(1, 0, t.pop());
  }
  return [...rounds, ...rounds.map(g => g.map(([a, b]) => [b, a]))];
}

export function startSeason(S) {
  const p = S.player;
  S.league = buildLeague(S);
  const me = S.league.teams[0];
  // First Saturday of August, 40 weeks to early May.
  const start = new Date(Date.UTC(S.year, 7, 1));
  while (start.getUTCDay() !== 6) start.setUTCDate(start.getUTCDate() + 1);
  const weeks = [];
  for (let i = 0; i < 40; i++) weeks.push({ date: start.getTime() + i * 7 * 864e5, round: null });
  // Match weeks: not the first two (pre-season) or the Christmas break.
  const slots = weeks.map((w, i) => i).filter(i => i >= 2 && !isXmas(weeks[i].date));
  const rounds = fixtures(shuffle(S.league.teams.map(t => t.id)));
  const step = slots.length / rounds.length;
  rounds.forEach((games, r) => {
    const wi = slots[Math.floor(r * step)];
    weeks[wi].round = r;
  });
  S.rounds = rounds.map(g => g.map(([h, a]) => ({ h, a, hs: null, as: null })));
  S.weeks = weeks;
  S.week = 0;
  S.pending = null;
  S.table = Object.fromEntries(S.league.teams.map(t => [t.id, { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }]));
  p.season = newSeasonStats();
  p.seasonStartOvr = overall(p);
  p.form = [];
  if (!S.rival || S.rival.age >= 18) {
    const nm = randomName(S.country.code);
    S.rival = { first: nm.first, last: nm.last, age: randInt(16, 17), r: Math.round((me.ystr + 1 + normal() * 2.5) * 10) / 10 };
  }
  S.teammates = Array.from({ length: 16 }, () => randomName(S.country.code).last);
}

function isXmas(t) { const d = new Date(t); return (d.getUTCMonth() === 11 && d.getUTCDate() >= 20) || (d.getUTCMonth() === 0 && d.getUTCDate() <= 3); }

export function addLog(S, text) { S.log.unshift({ d: S.weeks ? S.weeks[Math.min(S.week, S.weeks.length - 1)].date : Date.UTC(S.year, 7, 1), t: text }); if (S.log.length > 300) S.log.length = 300; }

export function clubName(S, id) { return allClubs(S.country).find(c => c.id === id).name; }
export function thisWeek(S) { return S.weeks[S.week]; }
export function myFixture(S, week = S.week) {
  const w = S.weeks[week];
  if (!w || w.round === null) return null;
  return S.rounds[w.round].find(g => g.h === S.clubId || g.a === S.clubId);
}
function team(S, id) { return S.league.teams.find(t => t.id === id); }

// Your standing for selection against your rival.
export function selectionScore(S) {
  const p = S.player;
  const form = p.form.length ? p.form.slice(-3).reduce((a, b) => a + b, 0) / Math.min(3, p.form.length) : 6.5;
  return overall(p) + (p.opinion - 50) / 8 + (form - 6.5) * 1.5 + Math.min(0, (p.cond - 70) / 5) + (p.mor - 60) / 20 + (p.bg === 'local' ? 2 : 0);
}

// ---------- The week ----------

// Train, rest, and see what the week brings. Returns the week's report lines.
export function playWeek(S, plan) {
  const p = S.player;
  S.plan = { ...plan };
  const rep = [];
  const coaching = BACKGROUNDS[p.bg].coaching * (club(S).level === 0 ? 1.04 : 1);
  const before = overall(p);
  if (p.inj > 0) {
    p.inj--;
    p.cond = clamp(p.cond + 6, 0, 100);
    rep.push(p.inj > 0 ? `Rehab continues on ${p.injName}: about ${p.inj} more ${p.inj === 1 ? 'week' : 'weeks'}.` : `You are over ${p.injName} and back in full training.`);
  } else {
    const I = INTENSITY[plan.intensity];
    trainWeek(p, plan, { coaching, playedLast: !!S.playedLast });
    p.cond = clamp(p.cond + I.cond, 0, 100);
    p.opinion = clamp(p.opinion + I.opinion * (p.cond < 55 && plan.intensity === 'light' ? 0 : 1), 0, 100);
    let risk = I.inj + (p.cond < 60 ? 0.02 : 0);
    if (plan.free === 'extra') { p.cond = clamp(p.cond - 6, 0, 100); risk += 0.006; p.opinion = clamp(p.opinion + 0.5, 0, 100); }
    if (chance(risk)) { const n = injure(p); rep.push(`Injury: you pick up ${n} in training. Out for about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'}.`); addLog(S, `Injured in training: ${n}.`); }
  }
  if (plan.free === 'rest') p.cond = clamp(p.cond + 10, 0, 100);
  if (plan.free === 'friends') p.mor = clamp(p.mor + 5, 0, 100);
  if (plan.free === 'school') { p.edu = clamp(p.edu + 3, 0, 100); p.opinion = clamp(p.opinion + 0.3, 0, 100); } else p.edu = clamp(p.edu - 0.6, 0, 100);
  if (plan.free === 'video') p.opinion = clamp(p.opinion + 0.8, 0, 100);
  p.mor = clamp(p.mor + (62 - p.mor) * 0.08, 0, 100);
  if (p.edu < 30 && chance(0.15)) { p.opinion = clamp(p.opinion - 2, 0, 100); rep.push('The academy staff have spoken to you about your schoolwork.'); }
  // A little luck.
  if (p.age <= 16 && chance(0.02)) { growthSpurt(p); rep.push('A growth spurt: you are taller, stronger and quicker this week.'); addLog(S, 'A growth spurt.'); }
  else if (chance(0.025)) { p.opinion = clamp(p.opinion + 4, 0, 100); rep.push('The first-team coach watched training this week and asked your name.'); addLog(S, 'The first-team coach noticed you in training.'); }
  else if (chance(0.02)) { p.mor = clamp(p.mor - 6, 0, 100); rep.push('A rough week at home has knocked your mood.'); }
  // Your rival keeps improving too.
  S.rival.r = Math.round((S.rival.r + 0.13 + normal() * 0.08) * 100) / 100;
  const after = overall(p);
  if (after > before) rep.push(`Your overall rating is up to ${after}.`);
  S.playedLast = false;
  if (S.contract && S.contract.wage) p.money = (p.money || 0) + S.contract.wage;
  if (proDecisionDue(S)) { const t = startProDecision(S); rep.push(t); addLog(S, t); }
  // Match this week?
  const fix = myFixture(S);
  if (fix) S.pending = prepareMatch(S, fix);
  else endWeek(S);
  return rep;
}

function prepareMatch(S, fix) {
  const p = S.player;
  const home = fix.h === S.clubId;
  const oppId = home ? fix.a : fix.h;
  let role;
  let note;
  if (p.inj > 0) { role = 'out'; note = `You miss the match injured.`; }
  else {
    const diff = selectionScore(S) - S.rival.r;
    const pStart = 1 / (1 + Math.exp(-diff / 2.2));
    if (chance(pStart)) { role = 'start'; note = diff < 0 ? `You start, ahead of ${S.rival.first} ${S.rival.last}.` : 'You start.'; }
    else if (diff > -12 || chance(0.2)) { role = 'bench'; note = `${S.rival.first} ${S.rival.last} starts; you are on the bench.`; }
    else { role = 'out'; note = `You are left out of the squad. ${S.rival.first} ${S.rival.last} starts.`; }
  }
  return { fix, home, oppId, role, note, usBase: team(S, S.clubId).ystr, themStr: team(S, oppId).ystr };
}

// Kick off the pending match.
export function kickOff(S) {
  const P = S.pending;
  const p = S.player;
  const usStr = P.usBase + (P.role === 'start' ? (overall(p) - P.usBase) / 11 : 0);
  S.match = newMatch({
    us: clubName(S, P.trial ? P.trialClub : S.clubId), them: clubName(S, P.oppId), home: P.home, usStr, themStr: P.themStr,
    role: P.role, player: p, teammates: S.teammates, oppPlayers: Array.from({ length: 12 }, () => randomName(S.country.code).last),
  });
  return S.match;
}

// After the final whistle: your stats, the coach, the table, the other results.
export function afterMatch(S) {
  const m = S.match;
  const p = S.player;
  const P = S.pending;
  const report = [];
  const [us, them] = m.score;
  if (P.trial) {
    const st = m.stats;
    p.cond = clamp(p.cond - 10, 0, 100);
    report.push(`Your rating: ${st.r} out of 10. ${statLine(st)}`);
    const v = trialVerdict(S, P.trialClub, st.r);
    report.push(v.text);
    addLog(S, `Trial at ${clubName(S, P.trialClub)}: rated ${st.r}. ${v.ok ? 'They offered you a deal.' : 'No offer.'}`);
    S.match = null; S.pending = null;
    return report;
  }
  const [hs, as] = P.home ? [us, them] : [them, us];
  P.fix.hs = hs; P.fix.as = as;
  recordResult(S, P.fix);
  const st = m.stats;
  if (st.r !== null) {
    const s = p.season;
    s.apps++; if (P.role === 'start') s.starts++; else s.sub++;
    s.min += st.min; s.g += st.g; s.ast += st.ast; s.xg += st.xg; s.xa += st.xa; s.rsum += st.r; s.cs += st.cs || 0;
    p.form.push(st.r);
    p.cond = clamp(p.cond - (st.min >= 60 ? 15 : 7), 0, 100);
    p.mor = clamp(p.mor + (P.role === 'start' ? 3 : 1) + (st.r >= 7.5 ? 3 : st.r < 5.5 ? -4 : 0), 0, 100);
    const dOp = (st.r - 6.5) * 3 + m.coach * 0.8;
    p.opinion = clamp(p.opinion + dOp, 0, 100);
    S.playedLast = true;
    report.push(`Your rating: ${st.r} out of 10. ${statLine(st)}`);
    report.push(`Coach ${S.coach}: ${coachSays(st, m.coach, P.role)}`);
    if (chance(0.012 + (p.cond < 50 ? 0.03 : 0))) { const n = injure(p); report.push(`You come off with ${n}. Out for about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'}.`); addLog(S, `Injured in a match: ${n}.`); }
  } else {
    p.mor = clamp(p.mor - (p.inj > 0 ? 0 : 3), 0, 100);
    if (P.role !== 'out' || p.inj === 0) p.form.push(6);
  }
  if (Math.sign(us - them) !== 0) p.mor = clamp(p.mor + Math.sign(us - them) * 1.5, 0, 100);
  const res = us > them ? 'won' : us < them ? 'lost' : 'drew';
  addLog(S, `${P.home ? 'Home' : 'Away'} to ${m.them}: ${res} ${us}-${them}.${st.r !== null ? ` You played ${st.min} minutes, rated ${st.r}${st.g ? `, ${st.g} ${st.g === 1 ? 'goal' : 'goals'}` : ''}${st.ast ? `, ${st.ast} ${st.ast === 1 ? 'assist' : 'assists'}` : ''}.` : ''}`);
  S.match = null;
  S.pending = null;
  endWeek(S);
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

function recordResult(S, g) {
  const H = S.table[g.h], A = S.table[g.a];
  H.p++; A.p++; H.gf += g.hs; H.ga += g.as; A.gf += g.as; A.ga += g.hs;
  if (g.hs > g.as) { H.w++; A.l++; H.pts += 3; } else if (g.hs < g.as) { A.w++; H.l++; A.pts += 3; } else { H.d++; A.d++; H.pts++; A.pts++; }
}

function endWeek(S) {
  const w = S.weeks[S.week];
  if (w.round !== null) {
    for (const g of S.rounds[w.round]) {
      if (g.hs !== null) continue;
      [g.hs, g.as] = quickResult(team(S, g.h).ystr, team(S, g.a).ystr);
      recordResult(S, g);
    }
  }
  S.week++;
  if (S.week >= S.weeks.length) S.seasonOver = true;
}

export function table(S) {
  return Object.entries(S.table).map(([id, r]) => ({ id, ...r, gd: r.gf - r.ga }))
    .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || clubName(S, a.id).localeCompare(clubName(S, b.id)));
}

// ---------- End of season ----------

export function seasonReview(S) {
  const p = S.player;
  const s = p.season;
  const pos = table(S).findIndex(r => r.id === S.clubId) + 1;
  const ovr = overall(p);
  return {
    year: S.year, club: clubName(S, S.clubId), league: S.league.name, pos, age: p.age,
    apps: s.apps, starts: s.starts, g: s.g, ast: s.ast, xg: Math.round(s.xg * 10) / 10, xa: Math.round(s.xa * 10) / 10,
    avg: s.apps ? Math.round(s.rsum / s.apps * 100) / 100 : null, cs: s.cs, ovrFrom: p.seasonStartOvr, ovrTo: ovr,
    opinion: p.opinion,
  };
}

export function verdict(r) {
  const growth = r.ovrTo - r.ovrFrom;
  const parts = [];
  parts.push(growth >= 13 ? 'You have grown enormously this season.' : growth >= 9 ? 'You have made real progress.' : growth >= 5 ? 'Steady progress.' : 'Your development has stalled.');
  parts.push(r.opinion >= 70 ? 'The coaches rate you highly.' : r.opinion >= 50 ? 'The coaches think you have something.' : 'The coaches have doubts about you.');
  return parts.join(' ');
}

export function nextSeason(S) {
  const r = seasonReview(S);
  S.history.push(r);
  S.player.career.push(r);
  const from = clubName(S, S.clubId);
  const moved = applyContract(S);
  S.player.age++;
  if (S.rival) S.rival.age++;
  S.year++;
  S.seasonOver = false;
  startSeason(S);
  if (moved) addLog(S, `You leave ${from} and join ${clubName(S, S.clubId)}.`);
  addLog(S, `A new season begins. You are now ${S.player.age}.`);
}
