// Your player: skills (the Ninety Minutes 1-100 model), positions, creation and week-by-week growth.
import { rand, normal, chance, pick } from './shared/rng.js';

export const ATTRS = {
  pac: 'Pace', sta: 'Stamina', str: 'Strength',
  pas: 'Passing', vis: 'Vision', cro: 'Crossing', dri: 'Dribbling', fin: 'Finishing', hea: 'Heading',
  tac: 'Tackling', mar: 'Marking', pos: 'Positioning', cmp: 'Composure', wor: 'Work rate',
  ref: 'Reflexes', han: 'Handling', aer: 'Command of area', kic: 'Kicking',
};
export const OUTFIELD = ['pac', 'sta', 'str', 'pas', 'vis', 'cro', 'dri', 'fin', 'hea', 'tac', 'mar', 'pos', 'cmp', 'wor'];
export const GK_ATTRS = ['ref', 'han', 'aer', 'kic'];
export const ATTR_ORDER = [...OUTFIELD, ...GK_ATTRS];

export const POSITIONS = {
  GK: { name: 'Goalkeeper', fam: 'GK', w: { ref: 35, han: 25, aer: 15, pos: 15, cmp: 5, kic: 5 } },
  CB: { name: 'Centre-back', fam: 'DEF', w: { tac: 20, mar: 20, hea: 17, pos: 15, str: 12, pac: 8, cmp: 5, pas: 3 } },
  RB: { name: 'Right-back', fam: 'FB', side: 'right', w: { tac: 16, mar: 12, pac: 17, pos: 12, cro: 12, sta: 12, wor: 9, pas: 10 } },
  LB: { name: 'Left-back', fam: 'FB', side: 'left', w: { tac: 16, mar: 12, pac: 17, pos: 12, cro: 12, sta: 12, wor: 9, pas: 10 } },
  RWB: { name: 'Right wing-back', fam: 'FB', side: 'right', w: { pac: 17, cro: 17, sta: 15, wor: 10, tac: 12, dri: 10, mar: 7, pas: 12 } },
  LWB: { name: 'Left wing-back', fam: 'FB', side: 'left', w: { pac: 17, cro: 17, sta: 15, wor: 10, tac: 12, dri: 10, mar: 7, pas: 12 } },
  DM: { name: 'Defensive midfielder', fam: 'MID', w: { tac: 20, pos: 17, mar: 12, pas: 15, wor: 12, sta: 9, str: 8, vis: 7 } },
  CM: { name: 'Central midfielder', fam: 'MID', w: { pas: 22, vis: 15, wor: 13, sta: 12, tac: 10, dri: 8, cmp: 10, pos: 5, fin: 5 } },
  RM: { name: 'Right midfielder', fam: 'WIDE', side: 'right', w: { cro: 18, pac: 16, sta: 14, dri: 14, pas: 14, wor: 12, tac: 6, vis: 6 } },
  LM: { name: 'Left midfielder', fam: 'WIDE', side: 'left', w: { cro: 18, pac: 16, sta: 14, dri: 14, pas: 14, wor: 12, tac: 6, vis: 6 } },
  AM: { name: 'Attacking midfielder', fam: 'AM', w: { vis: 20, pas: 20, dri: 17, fin: 14, cmp: 14, pac: 7, pos: 8 } },
  RW: { name: 'Right winger', fam: 'WIDE', side: 'right', w: { pac: 20, dri: 22, cro: 16, fin: 14, cmp: 10, vis: 8, pas: 10 } },
  LW: { name: 'Left winger', fam: 'WIDE', side: 'left', w: { pac: 20, dri: 22, cro: 16, fin: 14, cmp: 10, vis: 8, pas: 10 } },
  ST: { name: 'Striker', fam: 'ST', w: { fin: 28, cmp: 15, pos: 15, hea: 12, pac: 12, str: 10, dri: 8 } },
};
export const POS_ORDER = ['GK', 'CB', 'RB', 'LB', 'RWB', 'LWB', 'DM', 'CM', 'RM', 'LM', 'AM', 'RW', 'LW', 'ST'];

export const BACKGROUNDS = {
  top: { name: 'Top academy', blurb: 'Better coaching and facilities, but tough competition for a place.', start: 41, coaching: 1.12, early: 1 },
  local: { name: 'Small local club', blurb: 'More minutes early, but a weaker pathway.', start: 38, coaching: 0.92, early: 1 },
  late: { name: 'Late developer', blurb: 'Lower starting skills, but faster growth in the early years.', start: 33, coaching: 1, early: 1.4 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function roleScore(a, pos) {
  const w = POSITIONS[pos].w;
  let s = 0, t = 0;
  for (const k in w) { s += a[k] * w[k]; t += w[k]; }
  return s / t;
}
export function overall(p) { return Math.round(roleScore(p.a, p.pos)); }

// Skill words, judged against everyone (a 1-100 scale where top-flight regulars sit around 70-80).
export function skillWord(v) {
  if (v >= 85) return 'world class';
  if (v >= 75) return 'excellent';
  if (v >= 65) return 'very good';
  if (v >= 55) return 'good';
  if (v >= 45) return 'decent';
  if (v >= 35) return 'raw';
  if (v >= 25) return 'weak';
  return 'very weak';
}

// Starting skills at 15: the position's key skills a little above the target, the rest below, plus a footed side.
export function makeAttributes(pos, target) {
  const a = {};
  const w = POSITIONS[pos].w;
  const gk = pos === 'GK';
  for (const k of ATTR_ORDER) {
    let base;
    if (gk) base = GK_ATTRS.includes(k) || k === 'pos' || k === 'cmp' ? target : ['str', 'pac', 'sta'].includes(k) ? target - 8 : target - 18;
    else if (GK_ATTRS.includes(k)) base = 8 + rand() * 8;
    else base = w[k] ? target + 2 : target - 9;
    a[k] = base + normal() * (w[k] ? 4 : 6);
  }
  // Fifteen-year-olds: quick for their size, still raw in the head.
  a.str -= 4; a.cmp -= 3; a.pos -= 2;
  const diff = target - roleScore(a, pos);
  for (const k of ATTR_ORDER) {
    if (gk || !GK_ATTRS.includes(k)) a[k] += diff;
    a[k] = Math.round(clamp(a[k], 1, 99) * 10) / 10;
  }
  return a;
}

export function createPlayer({ first, last, nat, pos, foot, bg }) {
  const B = BACKGROUNDS[bg];
  const target = B.start + normal() * 1.2;
  return {
    first, last, nat, pos, foot, bg, age: 15,
    a: makeAttributes(pos, target),
    // Hidden: a little natural aptitude, the only luck in your potential.
    apt: Math.round(clamp(1 + normal() * 0.06, 0.88, 1.12) * 100) / 100,
    cond: 100, mor: 65, opinion: 50, edu: 60, inj: 0, injName: '',
    form: [], season: newSeasonStats(), career: [], startOvr: 0,
  };
}

export function newSeasonStats() { return { apps: 0, starts: 0, sub: 0, min: 0, g: 0, ast: 0, xg: 0, xa: 0, rsum: 0, motm: 0, cs: 0 }; }

// ---------- Training ----------

export const FOCUS = {
  position: { name: 'Position work', blurb: 'Everything your position needs, in proportion.' },
  physical: { name: 'Physical', attrs: ['pac', 'sta', 'str'] },
  technique: { name: 'Technique', attrs: ['pas', 'dri', 'cro', 'vis'] },
  attacking: { name: 'Attacking', attrs: ['fin', 'dri', 'cmp', 'hea'] },
  defending: { name: 'Defending', attrs: ['tac', 'mar', 'pos', 'hea'] },
  mental: { name: 'Mental', attrs: ['vis', 'pos', 'cmp', 'wor'] },
  goalkeeping: { name: 'Goalkeeping', attrs: ['ref', 'han', 'aer', 'kic'], gkOnly: true },
};
export const INTENSITY = {
  light: { name: 'Light', growth: 0.6, cond: 12, inj: 0.002, opinion: -0.4 },
  normal: { name: 'Normal', growth: 1, cond: 4, inj: 0.006, opinion: 0.2 },
  hard: { name: 'Hard', growth: 1.35, cond: -7, inj: 0.014, opinion: 0.8 },
};
export const FREE_TIME = {
  rest: { name: 'Rest and recover', blurb: 'Fitness up.' },
  extra: { name: 'Extra session', blurb: 'More growth, less fitness, a little more injury risk.' },
  school: { name: 'Schoolwork', blurb: 'Keeps your education on track; the academy notices.' },
  friends: { name: 'Time with friends', blurb: 'Morale up.' },
  video: { name: 'Video study', blurb: 'Learn the game from footage: positioning, vision and composure.' },
};

function ageFactor(age) { return age <= 15 ? 1.1 : age === 16 ? 1.05 : age === 17 ? 1 : age === 18 ? 0.9 : age <= 21 ? 0.75 : age <= 24 ? 0.5 : age <= 29 ? 0.25 : 0.12; }
function earlyFactor(p) { const e = BACKGROUNDS[p.bg].early; return p.age <= 15 ? e : p.age === 16 ? 1 + (e - 1) * 0.7 : p.age === 17 ? 1 + (e - 1) * 0.4 : 1; }

// One week of training. Returns the skills that moved by a whole point, for the week's report.
export function trainWeek(p, plan, { coaching, playedLast }) {
  const I = INTENSITY[plan.intensity];
  const gk = p.pos === 'GK';
  let g = 0.1 * ageFactor(p.age) * earlyFactor(p) * I.growth * coaching * p.apt;
  if (plan.free === 'extra') g *= 1.18;
  if (p.cond < 60) g *= 0.75;
  g *= 0.85 + p.mor / 330;
  if (playedLast) g *= 1.08;
  g *= Math.max(0.6, 1 + normal() * 0.12);
  // Shares: what this week's focus works on.
  const keys = gk ? [...GK_ATTRS, 'pos', 'cmp', 'pas', 'str', 'pac', 'sta', 'wor', 'vis'] : OUTFIELD;
  const share = {};
  const F = FOCUS[plan.focus];
  const posW = POSITIONS[p.pos].w;
  for (const k of keys) {
    if (plan.focus === 'position') share[k] = posW[k] ? 0.6 + posW[k] / 12 : 0.35;
    else share[k] = F.attrs.includes(k) ? 2.1 : 0.45;
  }
  if (plan.free === 'video') { share.vis += 0.4; share.pos += 0.4; share.cmp += 0.4; }
  const mean = keys.reduce((s, k) => s + share[k], 0) / keys.length;
  const moved = [];
  for (const k of keys) {
    const before = p.a[k];
    // Diminishing returns as a skill climbs; no fixed ceiling.
    const room = clamp((97 - before) / 55, 0.08, 1);
    let d = g * (share[k] / mean) * room;
    // Bodies grow on their own in the teenage years.
    if ((k === 'str' || k === 'sta') && p.age <= 18) d += 0.05;
    p.a[k] = Math.min(99, Math.round((before + d) * 100) / 100);
    if (Math.floor(p.a[k]) > Math.floor(before)) moved.push(k);
  }
  return moved;
}

// A sudden growth spurt (luck): stronger and quicker, a little clumsier for a while.
export function growthSpurt(p) {
  p.a.str = Math.min(99, p.a.str + 2 + rand() * 2);
  p.a.pac = Math.min(99, p.a.pac + 1 + rand() * 1.5);
  p.a.dri = Math.max(1, p.a.dri - 0.5);
}

export const INJURIES = [
  ['a tight hamstring', 1, 2], ['a twisted ankle', 1, 3], ['a groin strain', 2, 4], ['a bruised knee', 1, 2],
  ['a calf strain', 2, 4], ['a sore back', 1, 2], ['a thigh strain', 2, 5], ['ankle ligament damage', 4, 7],
];
export function injure(p) {
  const [name, lo, hi] = pick(INJURIES);
  p.inj = lo + Math.floor(rand() * (hi - lo + 1));
  p.injName = name;
  return p.injName;
}

export function fullName(p) { return `${p.first} ${p.last}`; }
export function chanceOf(x) { return chance(x); }
