// From the Academy: ageing, honours, season awards, the world player award, retirement and the legacy.
import { chance, normal, pick, rand } from './shared/rng.js';
import { parseKey, ckey } from './shared/continental.js';
import { compName as contName } from './shared/continental.js';
import { CFG } from './shared/lite.js';
import { natCompName, nationName } from './shared/national.js';
import { NATIONS } from './shared/data/nations.js';
import { overall, POSITIONS, newSeasonStats } from './player.js';
import { randomName } from './game.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const AWARD_NAME = 'Golden Crown';

export function initRecord(S) {
  if (!S.rec) S.rec = { clubs: {}, apps: [], year: [], peak: 0, peakAge: 0, hseen: {}, cseen: {}, crowns: [] };
  if (!S.honours) S.honours = [];
  if (!S.awards) S.awards = [];
  if (!S.player.seasonLg) S.player.seasonLg = newSeasonStats();
  const o = overall(S.player);
  if (o > S.rec.peak) { S.rec.peak = o; S.rec.peakAge = S.player.age; }
}

// ---------- Ageing ----------
// From the late twenties the body slows: pace first, then stamina, strength and, later, the touch. A professional
// with a good diet and trainer slows it down; the mind keeps sharpening into the thirties.
const DECLINE = [
  [['pac'], 27, 0.017],
  [['sta'], 28, 0.014],
  [['str'], 30, 0.011],
  [['ref'], 30, 0.012],
  [['wor'], 30, 0.008],
  [['dri', 'fin', 'cro', 'tac', 'mar', 'hea', 'pas', 'han', 'aer', 'kic'], 30, 0.006],
];
export function ageWeek(S, care = 1) {
  const p = S.player;
  if (p.age < 28) return null;
  const before = overall(p);
  const pro = p.traits ? p.traits.pro : 50;
  const mult = clamp((1.3 - pro / 200) / care, 0.6, 1.4);
  for (const [keys, from, rate] of DECLINE) {
    if (p.age <= from) continue;
    for (const k of keys) if (p.a[k] !== undefined) p.a[k] = Math.max(1, Math.round((p.a[k] - rate * (p.age - from) * mult * (0.8 + rand() * 0.4)) * 100) / 100);
  }
  const after = overall(p);
  return after < before ? `Your overall rating has slipped to ${after}.` : null;
}
// Older bodies break down more easily.
export const ageInjury = age => 1 + Math.max(0, age - 29) * 0.07;

// ---------- Every senior match ----------
export function recordSenior(S, P, st) {
  initRecord(S);
  const R = S.rec, p = S.player;
  const key = P.clubId;
  const c = R.clubs[key] = R.clubs[key] || { name: P.clubName || key, from: S.label, to: S.label, apps: 0, starts: 0, g: 0, ast: 0, xg: 0, xa: 0, rsum: 0, cs: 0, min: 0 };
  if (P.clubName) c.name = P.clubName;
  c.to = S.label;
  c.apps++; if (P.role === 'start') c.starts++;
  c.g += st.g; c.ast += st.ast; c.xg += st.xg; c.xa += st.xa; c.rsum += st.r; c.cs += st.cs || 0; c.min += st.min;
  const comp = String(P.label).split(',')[0];
  R.apps.push([P.day, key, P.kind, comp]);
  if (R.apps.length > 200) R.apps.splice(0, R.apps.length - 200);
  R.year.push([P.day, st.r, st.g, st.ast, P.kind === 'cont' || /final|semi/i.test(P.label) ? 1 : 0]);
  if (P.kind === 'league') {
    const s = p.seasonLg;
    s.apps++; if (P.role === 'start') s.starts++; else s.sub++;
    s.min += st.min; s.g += st.g; s.ast += st.ast; s.xg += st.xg; s.xa += st.xa; s.rsum += st.r; s.cs += st.cs || 0;
  }
}
export function recordIntl(S, P, st) {
  initRecord(S);
  if (!P.youth && st.r !== null) S.rec.year.push([P.day, st.r, st.g, st.ast, P.finals ? 1 : 0]);
}

// ---------- Trophies ----------
const appsFor = (S, key, days, test = () => true) => S.rec.apps.filter(a => a[1] === key && S.world.date - a[0] <= days && test(a)).length;

function addHonour(S, text, kind, extra = {}) {
  S.honours.push({ d: S.world.date, text, kind, ...extra });
  S.log.unshift({ d: S.world.date, t: `Honour: ${text}.` });
  return `${text}! It goes on your list of honours.`;
}

// Checked every week: titles, promotions, cups and continental trophies won by a club you played for.
export function honoursWeek(S) {
  initRecord(S);
  const R = S.rec, w = S.world, out = [];
  const keys = [...new Set(R.apps.filter(a => w.date - a[0] <= 400).map(a => a[1]))];
  const byCode = {};
  for (const k of keys) (byCode[parseKey(k)[0]] = byCode[parseKey(k)[0]] || []).push(k);
  for (const [code, ks] of Object.entries(byCode)) {
    const Lx = w.lite.c[code];
    if (!Lx) continue;
    if (R.hseen[code] === undefined) R.hseen[code] = Math.max(0, Lx.history.length - 1);
    for (let i = R.hseen[code]; i < Lx.history.length; i++) {
      const h = Lx.history[i];
      for (const k of ks) {
        const id = +parseKey(k)[1];
        const c = Lx.clubs[id];
        if (!c) continue;
        const league = appsFor(S, k, 330, a => a[2] === 'league' || a[2] === 'ko');
        const e = c.hist.find(x => x.s === h.s && x.n > 0);
        if (e && league >= 5) {
          let top = false;
          for (const note of (e.note || '').split('; ').filter(Boolean)) {
            if (/Relegated|feeder|B team|Moved down/i.test(note)) continue;
            if (/^Champions|League champions/.test(note)) { out.push(addHonour(S, `${e.div} champions ${h.s}`, e.t === 0 ? 'title' : 'title2', { level: e.t })); if (e.t === 0) top = true; }
            if (/Promoted|promoted/.test(note)) out.push(addHonour(S, `Promotion from the ${e.div} ${h.s}`, 'promo'));
            if (/Best regular-season record/.test(note)) out.push(addHonour(S, `Best regular-season record, ${e.div} ${h.s}`, 'shield'));
            if (/ winners$/.test(note) && !/Play-off/.test(note)) out.push(addHonour(S, `${note}, ${e.div} ${h.s}`, 'phase'));
          }
          if (h.champ === id && !top) out.push(addHonour(S, `${CFG[code].tiers[0].name} champions ${h.s}`, 'title', { level: 0 }));
        }
        (h.cups || []).forEach((winner, ci) => {
          if (winner !== id) return;
          const name = Lx.cups[ci] ? Lx.cups[ci].name : 'the cup';
          if (appsFor(S, k, 330, a => a[3] === name) >= 1) out.push(addHonour(S, `${name} ${h.s}`, 'cup'));
        });
      }
    }
    R.hseen[code] = Lx.history.length;
    for (const k of ks) {
      const c = Lx.clubs[+parseKey(k)[1]];
      if (!c) continue;
      const list = c.chon || [];
      if (R.cseen[k] === undefined) R.cseen[k] = list.length;
      for (let i = R.cseen[k]; i < list.length; i++) {
        const [label, ckeyName] = list[i];
        if (appsFor(S, k, 330, a => a[2] === 'cont') >= 1) out.push(addHonour(S, `${contName(ckeyName)} ${label}`, 'cont', { ck: ckeyName }));
      }
      R.cseen[k] = list.length;
    }
  }
  // International tournaments (kept by the international career).
  if (S.intl) for (const h of S.intl.honours) if (!h.seen) {
    h.seen = true;
    S.honours.push({ d: h.d, text: `${natCompName(h.key)} ${h.label}${h.side === 'youth' ? ' (youth side)' : ''}`, kind: h.side === 'youth' ? 'yintl' : 'intl', key: h.key });
  }
  return out;
}

// ---------- Season awards ----------
// Your league's awards, judged on your league season against the rest of the league (made-up rivals).
function leagueGames(S, key) {
  const [code, id] = parseKey(key);
  const Lx = S.world.lite.c[code];
  if (!Lx) return 30;
  for (const d of Lx.divs) { const n = d.fx.filter(f => f[1] === +id || f[2] === +id).length; if (n) return n; }
  return 30;
}
function rivalName(S, code) { const n = randomName(code); return `${n.first} ${n.last}`; }

export function seasonAwards(S, clubKey, finish) {
  initRecord(S);
  const p = S.player, s = p.seasonLg;
  const out = [];
  const code = parseKey(clubKey)[0];
  const league = finish && finish.div ? finish.div : (CFG[code] ? CFG[code].tiers[0].name : 'league');
  const G = leagueGames(S, clubKey);
  const avg = s.apps ? s.rsum / s.apps : 0;
  const def = ['GK', 'CB', 'LB', 'RB'].includes(p.pos);
  const score = avg + (s.apps ? (s.g + 0.6 * s.ast) / s.apps * 1.4 : 0) + (def && s.apps ? s.cs / s.apps * 0.9 : 0) + (finish ? (finish.pos === 1 ? 0.25 : finish.pos <= 3 ? 0.1 : 0) : 0);
  const youngAge = p.age - 1;
  const add = (text, kind) => { S.awards.push({ d: S.world.date, season: S.label, text, kind, league }); out.push(text); S.log.unshift({ d: S.world.date, t: `Award: ${text}.` }); };
  // Golden boot.
  const gb = Math.max(8, Math.round(G * 0.6 + normal() * 2.5));
  if (s.g >= gb && s.g > 0) add(`${league} golden boot ${S.label}, with ${s.g} league goals`, 'boot');
  else out.push(`The ${league} golden boot goes to ${rivalName(S, code)} with ${Math.max(gb, s.g + 1)} goals.${s.g ? ` You scored ${s.g} in the league.` : ''}`);
  const regular = s.starts >= 0.45 * G;
  if (regular && score >= 7.9 + normal() * 0.15) add(`${league} player of the season ${S.label}`, 'pots');
  else if (s.apps >= 0.5 * G && youngAge <= 21 && score >= 7.35 + normal() * 0.15) add(`${league} young player of the season ${S.label}`, 'young');
  if (s.apps >= 0.5 * G && score >= 7.4 + normal() * 0.15) add(`${league} team of the season ${S.label}`, 'tots');
  if (s.apps >= 0.4 * G && score >= 7.25 + normal() * 0.2) add(`Club player of the season ${S.label}`, 'club');
  return out;
}

// ---------- The world player award (fictional) ----------
export function worldAwardDue(S) {
  const d = new Date(S.world.date * 864e5);
  return d.getUTCMonth() === 11 && d.getUTCDate() >= 10 && S.rec && S.rec.crownYear !== d.getUTCFullYear();
}
export function worldAward(S, clubStr) {
  initRecord(S);
  const R = S.rec, w = S.world, y = new Date(w.date * 864e5).getUTCFullYear();
  R.crownYear = y;
  const yr = R.year.filter(x => w.date - x[0] <= 365);
  R.year = yr;
  if (yr.length < 15) return null;
  const avg = yr.reduce((t, x) => t + x[1], 0) / yr.length;
  const g = yr.reduce((t, x) => t + x[2], 0), a = yr.reduce((t, x) => t + x[3], 0);
  const hon = S.honours.filter(h => w.date - h.d <= 365).reduce((t, h) => t + ({ title: h.level === 0 ? 6 : 2, title2: 1, shield: 2, phase: 2, cup: 2, cont: /ucl|lib|acle|cafcl|ccc/.test(h.ck || '') ? 8 : 3, intl: /^(wc|euro|copa|afcon|asian|gold)$/.test(h.key || '') ? 8 : 2, promo: 0, yintl: 0 }[h.kind] || 0), 0);
  const pts = (avg - 6.8) * 20 + (g + 0.5 * a) * 0.35 + hon + (clubStr - 70) * 0.4;
  // The rest of the field: the world's best (made-up names), the winner usually around 30 points.
  const field = Array.from({ length: 30 }, (_, i) => 31 * Math.pow(0.93, i) + normal() * 2.5).sort((x, z) => z - x);
  const rank = field.filter(x => x > pts).length + 1;
  if (rank > 30) return null;
  const top = NATIONS.filter(n => n.elo > 1850);
  const winner = rank === 1 ? null : (() => { const n = pick(top); const nm = randomName(n.code); return `${nm.first} ${nm.last} (${n.name})`; })();
  R.crowns.push({ y, rank });
  const text = rank === 1 ? `You win the ${AWARD_NAME} for ${y}, the award for the best player in the world!` : `The ${AWARD_NAME} for ${y} goes to ${winner}. You finish ${ordinal(rank)} in the voting.`;
  if (rank === 1) S.awards.push({ d: w.date, season: String(y), text: `${AWARD_NAME} ${y}`, kind: 'crown' });
  else if (rank <= 3) S.awards.push({ d: w.date, season: String(y), text: `${ordinal(rank)} in the ${AWARD_NAME} voting ${y}`, kind: 'podium' });
  S.log.unshift({ d: w.date, t: text });
  return text;
}
export function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

// ---------- Career totals and the legacy ----------
export function careerTotals(S) {
  initRecord(S);
  const t = { apps: 0, starts: 0, g: 0, ast: 0, xg: 0, xa: 0, rsum: 0, cs: 0, min: 0 };
  for (const c of Object.values(S.rec.clubs)) for (const k of Object.keys(t)) t[k] += c[k];
  t.avg = t.apps ? Math.round(t.rsum / t.apps * 100) / 100 : null;
  t.xg = Math.round(t.xg * 10) / 10; t.xa = Math.round(t.xa * 10) / 10;
  const youth = (S.player.career || []).reduce((a, c) => ({ apps: a.apps + (c.apps || 0), g: a.g + (c.g || 0) }), { apps: 0, g: 0 });
  return { senior: t, youth };
}

export function legacyScore(S) {
  const t = careerTotals(S).senior;
  const I = S.intl || { caps: 0, goals: 0 };
  let s = t.apps * 0.05 + t.g * 0.08 + I.caps * 0.25 + I.goals * 0.15 + S.rec.peak * 0.2;
  for (const h of S.honours) s += { title: h.level === 0 ? 6 : 2, title2: 1.5, shield: 2, phase: 2, cup: 2.5, cont: /ucl|lib|acle|cafcl|ccc/.test(h.ck || '') ? 8 : 3, intl: /^(wc|euro|copa|afcon|asian|gold)$/.test(h.key || '') ? 10 : 3, promo: 1, yintl: 1 }[h.kind] || 0;
  for (const a of S.awards) s += { crown: 15, podium: 5, pots: 5, young: 2, boot: 3, tots: 1.5, club: 0.5 }[a.kind] || 0;
  return Math.round(s);
}
export function legacyWord(n) {
  return n >= 300 ? 'one of the greatest players of all time' : n >= 200 ? 'a legend of the game' : n >= 120 ? 'a great of his generation' : n >= 70 ? 'a fine international footballer' : n >= 40 ? 'a respected professional' : n >= 20 ? 'a solid professional' : 'a journeyman who lived the dream';
}

export function canRetire(S) { return S.player.age >= 30 || (S.player.age >= 24 && !S.contract); }
export function mustRetire(S) { return S.player.age >= 42; }

export function retire(S, why = 'chose') {
  initRecord(S);
  const p = S.player;
  const tot = careerTotals(S);
  const clubs = Object.values(S.rec.clubs).sort((a, b) => b.apps - a.apps);
  const score = legacyScore(S);
  S.retired = {
    d: S.world.date, age: p.age, why, score, word: legacyWord(score),
    totals: tot, clubs, peak: S.rec.peak, peakAge: S.rec.peakAge,
    caps: S.intl ? S.intl.caps : 0, igoals: S.intl ? S.intl.goals : 0, nation: S.intl ? S.intl.rep : p.nat,
  };
  S.log.unshift({ d: S.world.date, t: `You retire from professional football at ${p.age}.` });
  return S.retired;
}
export function hallEntry(S) {
  const p = S.player, R = S.retired;
  return {
    id: `${p.first}-${p.last}-${p.birth}`, name: `${p.first} ${p.last}`, nation: nationName(R.nation), pos: POSITIONS[p.pos].name,
    retired: R.age, clubs: R.clubs.slice(0, 3).map(c => c.name), apps: R.totals.senior.apps, goals: R.totals.senior.g,
    caps: R.caps, igoals: R.igoals, honours: S.honours.length, crowns: S.awards.filter(a => a.kind === 'crown').length,
    score: R.score, word: R.word, peak: R.peak,
  };
}
export { ckey };
void chance;
