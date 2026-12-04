// A match played as key moments. The match runs around you; only your moments stop for a decision.
import { rand, randInt, pick, chance, poisson } from './shared/rng.js';
import { MOMENTS, BY_FAMILY } from './moments.js';
import { POSITIONS } from './player.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function familyOf(pos) {
  const f = POSITIONS[pos].fam;
  return f; // GK, DEF, FB, MID, WIDE, AM, ST
}

// Set up a match. role: 'start' | 'bench' | 'out'.
export function newMatch({ us, them, home, usStr, themStr, role, player, teammates, oppPlayers }) {
  const adv = home ? 0.12 : -0.06;
  const diff = usStr - themStr;
  // Your own moments make some of the goals, so the rest of the match makes a little fewer.
  const lamUs = clamp(1.3 * Math.exp(diff / 14) + adv, 0.3, 4) * (role === 'out' ? 1 : 0.8);
  const lamThem = clamp(1.3 * Math.exp(-diff / 14) - adv, 0.3, 4) * (role === 'out' ? 1 : 0.88);
  const events = [];
  for (let i = poisson(lamUs); i > 0; i--) events.push({ min: randInt(1, 90), side: 'us', who: pick(teammates) });
  for (let i = poisson(lamThem); i > 0; i--) events.push({ min: randInt(1, 90), side: 'them', who: pick(oppPlayers) });
  events.sort((a, b) => a.min - b.min);
  let on = 0, off = 91;
  if (role === 'bench') {
    // Substitute goalkeepers rarely get on.
    if (chance(familyOf(player.pos) === 'GK' ? 0.06 : 0.8)) on = randInt(55, 80); else on = 99;
  }
  if (role === 'out') on = 99;
  const minutes = [];
  if (on <= 90) {
    const span = 90 - on;
    const n = Math.max(1, Math.round(randInt(3, 6) * span / 90 + (role === 'bench' ? 0.5 : 0)));
    const used = new Set();
    while (minutes.length < n) {
      const m = randInt(on + 2, 90);
      if (![...used].some(u => Math.abs(u - m) < 3)) { used.add(m); minutes.push(m); }
      if (used.size > 40) break;
    }
    minutes.sort((a, b) => a - b);
  }
  return {
    us, them, home, usStr, themStr, role, on, off, events, minutes, mi: 0, ei: 0, minute: 0,
    score: [0, 0], log: [], fam: familyOf(player.pos), current: null, done: false,
    stats: { g: 0, ast: 0, xg: 0, xa: 0, r: 6.3, card: 0, moments: 0, good: 0 }, teammates, oppPlayers, coach: 0,
  };
}

function fill(text, m) {
  const side = pick(['left', 'right']);
  return text.replace(/\{tm\}/g, m.tmName || 'a teammate').replace(/\{side\}/g, side).replace(/\{opp\}/g, m.them);
}

function pickMoment(m) {
  const list = BY_FAMILY[m.fam].filter(([id]) => id !== 'penalty' || !m.hadPen);
  const total = list.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [id, w] of list) { if ((r -= w) < 0) return id; }
  return list[0][0];
}

function buildMoment(m, id) {
  if (id === 'penalty') m.hadPen = true;
  m.tmName = pick(m.teammates);
  const M = MOMENTS[id];
  const v = pick(M.variants);
  return {
    id, minute: m.minute,
    text: fill(`${M.text} ${v.t}`, m),
    choices: M.choices.map((c, i) => ({ label: fill(c.label, m), i, mod: v.mod[i] || 0 })),
  };
}

// Play the match on until your next moment (or the final whistle). Returns the lines of commentary on the way.
export function runToNext(m) {
  const lines = [];
  const nextMin = m.mi < m.minutes.length ? m.minutes[m.mi] : 91;
  while (m.ei < m.events.length && m.events[m.ei].min <= nextMin) {
    const e = m.events[m.ei++];
    if (m.minute < 45 && e.min > 45) lines.push(halfTime(m));
    if (m.minute < m.on && e.min >= m.on && m.on <= 90) lines.push(...comeOn(m));
    m.minute = e.min;
    if (e.side === 'us') { m.score[0]++; lines.push({ t: `${e.min}': Goal for ${m.us}! ${e.who} scores. ${scoreLine(m)}.`, sound: 'goal' }); if (onPitch(m)) m.stats.r += 0.1; }
    else { m.score[1]++; lines.push({ t: `${e.min}': ${m.them} score through ${e.who}. ${scoreLine(m)}.`, sound: 'goalThem' }); if (onPitch(m)) m.stats.r -= ['GK', 'DEF', 'FB'].includes(m.fam) ? 0.25 : 0.1; }
  }
  if (nextMin <= 90) {
    if (m.minute < 45 && nextMin > 45) lines.push(halfTime(m));
    if (m.minute < m.on && nextMin >= m.on) lines.push(...comeOn(m));
    m.minute = nextMin;
    m.mi++;
    m.current = buildMoment(m, pickMoment(m));
  } else {
    if (m.minute < 45) lines.push(halfTime(m));
    if (m.role === 'bench' && m.on > 90) lines.push({ t: 'You stay on the bench all match.' });
    m.minute = 90;
    m.current = null;
    finish(m);
    lines.push({ t: `Full time: ${scoreLine(m)}.`, sound: 'whistle3' });
  }
  return lines;
}

function onPitch(m) { return m.minute >= m.on && m.minute <= m.off; }
function halfTime(m) { m.minute = 45; return { t: `Half time: ${scoreLine(m)}.`, sound: 'whistle2' }; }
function comeOn(m) { return [{ t: `${m.on}': You are coming on.`, sound: 'sub' }]; }
export function scoreLine(m) { return `${m.us} ${m.score[0]}, ${m.them} ${m.score[1]}`; }

// Your decision in a moment. Returns the lines of what happened.
export function choose(m, player, idx) {
  const cur = m.current;
  const M = MOMENTS[cur.id];
  const C = M.choices[idx];
  const mod = cur.choices[idx].mod;
  let s = 0, t = 0;
  for (const k in C.w) { s += player.a[k] * C.w[k]; t += C.w[k]; }
  let skill = s / t - Math.max(0, 85 - player.cond) / 8 + (player.mor - 60) / 25 - (player.settlePen || 0);
  // Scoring is hard: your own shots carry an extra handicap so a good young striker scores about one in two starts.
  const shot = C.ok.goal === 'you';
  // You face the other side's best players in your moments, so the bar sits a little above their overall level.
  const p = clamp(1 / (1 + Math.exp(-(skill - (m.themStr + 5) + C.base + mod - (shot ? 16 : 0)) / 6)), 0.05, shot ? Math.max(0.6, C.ok.shot) : 0.92);
  const roll = rand();
  const lines = [];
  m.stats.moments++;
  let out;
  if (roll < p) { out = C.ok; m.stats.good++; }
  else if (C.near && roll < p + 0.22) out = { t: C.near, r: 0.1, shot: C.ok.shot, ooh: true };
  else out = C.fail;
  const pre = `${cur.minute}': `;
  lines.push({ t: pre + fill(out.t, { ...m, tmName: m.tmName }), sound: out.goal ? 'goal' : out.ooh ? 'ooh' : null });
  m.stats.r += out.r || 0;
  if (out.shot) m.stats.xg += out.shot;
  m.coach += (C.coach || 0) + (out.coach || 0);
  if (out.card) {
    m.stats.card++;
    if (m.stats.card >= 2) { lines.push({ t: 'A second yellow. You are sent off!', sound: 'card' }); m.off = m.minute; m.stats.r -= 1; m.minutes.length = m.mi; m.coach -= 2; }
    else lines.push({ t: 'Yellow card.', sound: 'card' });
  }
  if (out.goal === 'you') { m.score[0]++; m.stats.g++; lines.push({ t: scoreLine(m) + '.' }); }
  if (out.tm) {
    m.stats.xa += out.tm;
    if (rand() < out.tm) { m.score[0]++; m.stats.ast++; m.stats.r += 0.6; lines.push({ t: `${m.tmName} scores! Your assist. ${scoreLine(m)}.`, sound: 'goal' }); }
    else lines.push({ t: pick([`${m.tmName}'s shot is saved.`, `${m.tmName} drags it wide.`, `${m.tmName} heads over.`]), sound: 'ooh' });
  }
  if (out.concede) {
    if (rand() < out.concede) { m.score[1]++; m.stats.r -= 0.4; lines.push({ t: `${m.them} score. ${scoreLine(m)}.`, sound: 'goalThem' }); }
    else lines.push({ t: pick(['The shot goes wide. Lucky.', 'A teammate gets back to clear it.', 'The shot is straight at the keeper.']) });
  }
  m.current = null;
  if (out.follow && m.off > 90) {
    m.current = buildMoment(m, out.follow);
  }
  return lines;
}

function finish(m) {
  m.done = true;
  if (m.on > 90) { m.stats.r = null; return; }
  const mins = Math.min(90, m.off) - m.on;
  m.stats.min = Math.max(1, mins);
  if (['GK', 'DEF', 'FB'].includes(m.fam) && m.score[1] === 0 && mins >= 60) { m.stats.r += 0.5; m.stats.cs = 1; }
  const res = Math.sign(m.score[0] - m.score[1]);
  m.stats.r += res * 0.2;
  m.stats.r = Math.round(clamp(m.stats.r, 3, 10) * 10) / 10;
}

// A match you were not part of (or a whole other fixture): just a result.
export function quickResult(hs, as) {
  const diff = hs - as;
  const h = poisson(clamp(1.3 * Math.exp(diff / 14) + 0.12, 0.3, 4));
  const a = poisson(clamp(1.3 * Math.exp(-diff / 14) - 0.06, 0.3, 4));
  return [h, a];
}
