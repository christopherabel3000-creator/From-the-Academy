// Life off the pitch: money (wages, bonuses and sponsorships in; housing, lifestyle and living costs out),
// housing, lifestyle choices, reputation and the fans, the press, and a personality shaped by your choices.
import { rand, pick, chance, normal } from './shared/rng.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- Choices ----------
// cost: per week. Effects: growth (training multiplier), rest (fitness recovered each week), mood (each week),
// inj (injury risk multiplier), pro (professionalism each week), image (reputation for behaviour each week).

export const HOUSING = {
  family: { name: 'Living with family (or club digs)', cost: 0, rest: 0, mood: 0, young: true },
  shared: { name: 'A shared flat', cost: 150, rest: 0, mood: 0.2 },
  flat: { name: 'Your own flat', cost: 450, rest: 1, mood: 0.4 },
  house: { name: 'A house', cost: 1400, rest: 2, mood: 0.6 },
  luxury: { name: 'A luxury home', cost: 4500, rest: 3, mood: 0.9 },
  mansion: { name: 'A mansion with a gym and pool', cost: 14000, rest: 4, mood: 1.1, inj: 0.9 },
};
export const DIET = {
  normal: { name: 'Eat what you like', cost: 0, growth: 1, rest: 0 },
  plan: { name: 'Follow the club nutrition plan', cost: 40, growth: 1.02, rest: 1, pro: 0.1 },
  nutritionist: { name: 'A personal nutritionist', cost: 300, growth: 1.04, rest: 2, pro: 0.15 },
  chef: { name: 'A private chef', cost: 1200, growth: 1.06, rest: 3, pro: 0.2 },
};
export const TRAINER = {
  none: { name: 'No personal trainer', cost: 0, growth: 1, inj: 1 },
  part: { name: 'A part-time personal trainer', cost: 350, growth: 1.04, inj: 0.92, pro: 0.1 },
  full: { name: 'A full-time personal trainer', cost: 1600, growth: 1.08, inj: 0.85, pro: 0.2 },
};
export const SOCIAL = {
  quiet: { name: 'Quiet nights in', cost: 20, mood: -0.3, rest: 1, pro: 0.15 },
  normal: { name: 'A normal social life', cost: 60, mood: 0.3, rest: 0 },
  out: { name: 'Nights out most weekends', cost: 300, mood: 1.2, rest: -3, pro: -0.3, scandal: 0.006 },
  party: { name: 'The party lifestyle', cost: 1500, mood: 2, rest: -6, pro: -0.6, scandal: 0.02, inj: 1.15 },
};
export const HOBBY = {
  none: { name: 'No particular hobby', cost: 0, mood: 0 },
  gaming: { name: 'Video games', cost: 15, mood: 0.4, rest: -0.5 },
  golf: { name: 'Golf', cost: 120, mood: 0.6 },
  music: { name: 'Music', cost: 40, mood: 0.6, rest: 0.5 },
  study: { name: 'Studying for qualifications', cost: 30, mood: 0.1, pro: 0.1, edu: 1 },
  charity: { name: 'Charity and community work', cost: 50, mood: 0.5, image: 0.15, fans: 0.15 },
};
export const CAR = {
  none: { name: 'No car', cost: 0, mood: 0 },
  modest: { name: 'A sensible car', cost: 80, mood: 0.2 },
  sports: { name: 'A sports car', cost: 700, mood: 0.6, image: -0.05 },
  supercar: { name: 'A supercar collection', cost: 4000, mood: 0.9, image: -0.15 },
};
export const LIFE_CHOICES = { house: HOUSING, diet: DIET, trainer: TRAINER, social: SOCIAL, hobby: HOBBY, car: CAR };
export const LIFE_LABELS = { house: 'Home', diet: 'Diet', trainer: 'Personal trainer', social: 'Social life', hobby: 'Hobby', car: 'Car' };

// The basic cost of living each week, by country (food, bills, travel); 0 while living with family.
const LIVING = { ENG: 160, USA: 260, CAN: 230, SUI: 300, NOR: 260, DEN: 250, default: 150 };
export const livingCost = S => (S.life.house === 'family' ? 0 : (LIVING[S.home] || LIVING.default));

export function initLife(S) {
  const p = S.player;
  if (!S.life) S.life = { house: 'family', diet: 'normal', trainer: 'none', social: 'normal', hobby: 'none', car: 'none' };
  if (p.rep === undefined) p.rep = 3;
  if (p.fans === undefined) p.fans = 50;
  if (p.image === undefined) p.image = 60;
  if (!p.traits) p.traits = { pro: 50, temper: 50, amb: 50, loyal: 50, ego: 40 };
  if (!S.sponsors) S.sponsors = [];
  if (!S.sponsorOffers) S.sponsorOffers = [];
  if (!S.money) S.money = { in: {}, out: {} };
}

// Under 18, a player lives with his family or in the club's digs, and cannot drive a supercar.
export function allowed(S, kind, key) {
  const p = S.player;
  if (kind === 'house' && p.age < 18) return key === 'family';
  if (kind === 'car' && p.age < 17) return key === 'none';
  if (kind === 'social' && p.age < 18 && key === 'party') return false;
  return true;
}

const parts = S => Object.entries(LIFE_CHOICES).map(([k, T]) => T[S.life[k]] || Object.values(T)[0]);
export const lifeCost = S => parts(S).reduce((s, x) => s + x.cost, 0) + livingCost(S);
export const familyHelp = S => (S.life.house === 'family' ? Math.min(lifeCost(S), Math.max(0, 120 - (S.contract && S.contract.wage ? S.contract.wage : 0))) : 0);
export function lifeMods(S) {
  const xs = parts(S);
  return {
    growth: xs.reduce((m, x) => m * (x.growth || 1), 1),
    rest: xs.reduce((s, x) => s + (x.rest || 0), 0),
    mood: xs.reduce((s, x) => s + (x.mood || 0), 0),
    inj: xs.reduce((m, x) => m * (x.inj || 1), 1),
    pro: xs.reduce((s, x) => s + (x.pro || 0), 0),
    image: xs.reduce((s, x) => s + (x.image || 0), 0),
    fans: xs.reduce((s, x) => s + (x.fans || 0), 0),
    edu: xs.reduce((s, x) => s + (x.edu || 0), 0),
    scandal: xs.reduce((s, x) => s + (x.scandal || 0), 0),
  };
}

// ---------- The week ----------

// Sponsors pay weekly; costs go out; reputation drifts; scandals happen. Returns report lines.
export function lifeWeek(S) {
  initLife(S);
  const p = S.player;
  const rep = [];
  const M = lifeMods(S);
  const spons = S.sponsors.reduce((s, x) => s + x.weekly, 0);
  // Living at home on little or no wage, your family covers the everyday costs.
  const wage = S.contract && S.contract.wage ? S.contract.wage : 0;
  const family = S.life.house === 'family' ? Math.max(0, 120 - wage) : 0;
  const cost = Math.max(0, lifeCost(S) - family);
  p.money = (p.money || 0) + spons - cost;
  S.money.last = { sponsors: spons, costs: cost };
  p.cond = clamp(p.cond + M.rest, 0, 100);
  p.mor = clamp(p.mor + M.mood, 0, 100);
  p.edu = clamp(p.edu + M.edu, 0, 100);
  const T = p.traits;
  T.pro = clamp(T.pro + M.pro, 0, 100);
  p.image = clamp(p.image + M.image + (60 - p.image) * 0.01, 0, 100);
  p.fans = clamp(p.fans + M.fans + (50 - p.fans) * 0.02, 0, 100);
  // Reputation fades a little without football to keep it up.
  p.rep = clamp(p.rep - 0.03, 0, 100);
  // Debt.
  if (p.money < 0) {
    p.mor = clamp(p.mor - 2, 0, 100);
    S.debtWeeks = (S.debtWeeks || 0) + 1;
    if (S.debtWeeks % 4 === 1) rep.push(`You are in debt: your savings are below zero. Cut your spending on the Life page.`);
    if (p.money < -Math.max(5000, cost * 8)) {
      S.life.house = p.age < 18 ? 'family' : 'shared';
      S.life.car = 'none';
      S.life.trainer = 'none';
      S.life.diet = 'normal';
      S.life.social = 'quiet';
      rep.push('Deep in debt, you have had to sell up: a shared flat, no car, no staff.');
    }
  }
  if (p.money >= 0) S.debtWeeks = 0;
  // A night out goes wrong.
  if (M.scandal && chance(M.scandal * (p.rep > 30 ? 1.5 : 1))) {
    const story = pick(['photographed falling out of a nightclub at four in the morning', 'in a scuffle outside a bar', 'late for training after a night out', 'filmed at a party the night before a match']);
    p.image = clamp(p.image - 12, 0, 100);
    p.fans = clamp(p.fans - 8, 0, 100);
    p.rep = clamp(p.rep - 2, 0, 100);
    if (S.mgr) S.mgr.opinion = clamp(S.mgr.opinion - 8, 0, 100);
    p.traits.pro = clamp(p.traits.pro - 3, 0, 100);
    rep.push(`The papers have a story: you were ${story}. The manager is furious and the fans are not impressed.`);
    // A sponsor with a clean image walks away.
    const gone = S.sponsors.find(x => x.clean);
    if (gone && chance(0.5)) { S.sponsors = S.sponsors.filter(x => x !== gone); rep.push(`${gone.brand} end their deal with you.`); }
    S.press = pressAbout(S, 'scandal');
  }
  // Sponsors notice a player with a growing name.
  if (p.rep >= 12 && chance(0.04 + p.rep / 1500)) {
    const o = sponsorOffer(S);
    if (o && !S.sponsorOffers.some(x => x.kind === o.kind) && !S.sponsors.some(x => x.kind === o.kind)) { S.sponsorOffers.push(o); rep.push(`${o.brand} want you for ${o.what}. See the Life page.`); }
  }
  // Deals run out.
  S.sponsors.forEach(x => { x.weeks--; });
  const ended = S.sponsors.filter(x => x.weeks <= 0);
  ended.forEach(x => rep.push(`Your deal with ${x.brand} has ended.`));
  S.sponsors = S.sponsors.filter(x => x.weeks > 0);
  return rep;
}

// Training is multiplied by this, and injury risk by this.
export const growthMult = S => (S.life ? lifeMods(S).growth : 1) * (1 + (S.player.traits ? (S.player.traits.pro - 50) / 500 : 0));
export const injuryMult = S => (S.life ? lifeMods(S).inj : 1) * (1 - (S.player.traits ? (S.player.traits.pro - 50) / 400 : 0));

// ---------- Reputation, fans and bonuses ----------

// After a first-team match: reputation, the fans, and appearance and goal bonuses (a share of your weekly wage).
export function afterFirstTeamMatch(S, st, { level, big, won }) {
  initLife(S);
  const p = S.player;
  const stage = Math.max(0.3, 1.6 - level * 0.3) * (big ? 1.5 : 1);
  p.rep = clamp(p.rep + stage * (0.25 + (st.r - 6.3) * 0.25 + st.g * 0.35 + st.ast * 0.2), 0, 100);
  p.fans = clamp(p.fans + (st.r - 6.5) * 1.2 + st.g * 0.8 + (won ? 0.3 : 0), 0, 100);
  const w = S.contract && S.contract.type === 'pro' ? S.contract.wage : 0;
  const bonus = Math.round(w * (0.05 + (won ? 0.05 : 0) + st.g * 0.1 + st.ast * 0.05));
  if (bonus > 0) p.money = (p.money || 0) + bonus;
  return bonus;
}

// ---------- Sponsors (fictional brands) ----------

const BRANDS = {
  boots: ['Stride', 'Apex Boots', 'Kinetic', 'Swiftstep', 'Northwind Sport'],
  kit: ['Apex Sportswear', 'Volta Athletic', 'Hale Sports', 'Meridian Active'],
  drink: ['Volt Energy', 'Peak Hydration', 'Surge Sports Drink'],
  watch: ['Corvan Watches', 'Halden Time'],
  car: ['Northline Motors', 'Arden Cars'],
  game: ['Pitchside Games', 'Kickoff Interactive'],
  local: ['a local car dealer', 'a local building firm', 'a high-street bakery chain'],
};
const WHAT = { boots: 'a boot deal', kit: 'a sportswear deal', drink: 'an energy drink campaign', watch: 'a watch campaign', car: 'a car campaign', game: 'the cover of a football video game', local: 'adverts in the local paper' };

function sponsorOffer(S) {
  const r = S.player.rep;
  const kinds = r < 25 ? ['local', 'boots'] : r < 45 ? ['boots', 'drink', 'local', 'kit'] : r < 65 ? ['boots', 'kit', 'drink', 'watch'] : ['boots', 'kit', 'watch', 'car', 'game'];
  const kind = pick(kinds);
  const base = { local: 60, boots: 120, kit: 200, drink: 180, watch: 400, car: 500, game: 900 }[kind];
  const weekly = Math.round(base * Math.exp(r / 14) * (0.8 + rand() * 0.4) / 10) * 10;
  return { kind, brand: pick(BRANDS[kind]), what: WHAT[kind], weekly, weeks: 52 * (1 + Math.floor(rand() * 3)), clean: kind !== 'drink' };
}
export function acceptSponsor(S, i) {
  const o = S.sponsorOffers.splice(i, 1)[0];
  S.sponsors.push(o);
  S.player.rep = clamp(S.player.rep + 1, 0, 100);
  return `You sign with ${o.brand}: ${o.what}.`;
}
export function declineSponsor(S, i) { const o = S.sponsorOffers.splice(i, 1)[0]; return `You turn down ${o.brand}.`; }

// ---------- The press ----------
// Each question has answers; each answer moves reputation, the fans, the manager, your mood and your personality.
// T: traits to move (pro, temper, amb, loyal, ego).

const Q = {
  star: [
    { q: 'You were the best player on the pitch today. Are you the best young player in the league?', a: [
      { t: '"It\'s about the team. I just try to help."', rep: 0.5, mgr: 2, T: { ego: -2, pro: 1 } },
      { t: '"I back myself. I know what I can do."', rep: 1.2, fans: 1, T: { amb: 2 } },
      { t: '"Yes. Nobody in this league can stop me."', rep: 2, fans: 2, mgr: -3, T: { ego: 4, temper: 1 } },
    ] },
    { q: 'Big clubs must be watching. Where do you see yourself in two years?', a: [
      { t: '"Here. I\'m happy at this club."', fans: 3, mgr: 2, T: { loyal: 3 } },
      { t: '"I\'m focused on the next game."', rep: 0.3, T: { pro: 1 } },
      { t: '"At the very top. I want to win everything."', rep: 1, fans: -2, interest: 1, T: { amb: 4, loyal: -2 } },
    ] },
  ],
  bad: [
    { q: 'A tough day for you. What went wrong?', a: [
      { t: '"I take responsibility. I\'ll work harder."', mgr: 2, fans: 1, T: { pro: 2, ego: -1 } },
      { t: '"We all had an off day."', T: {} },
      { t: '"Some of my teammates need to look at themselves."', mgr: -5, fans: -3, mood: -2, T: { temper: 3, ego: 3 } },
    ] },
  ],
  benched: [
    { q: 'You\'ve been on the bench a lot lately. Are you frustrated?', a: [
      { t: '"The manager picks the team. I\'ll keep working."', mgr: 3, T: { pro: 2 } },
      { t: '"Every player wants to play. I\'ll be ready."', rep: 0.2, T: {} },
      { t: '"I should be playing. I don\'t understand his decisions."', mgr: -7, fans: 2, interest: 1, mood: -2, T: { temper: 3, loyal: -2 } },
    ] },
  ],
  rumour: [
    { q: 'There are reports other clubs want to sign you. Is there anything in them?', a: [
      { t: '"I\'m happy here. Nothing to say."', fans: 2, mgr: 1, T: { loyal: 2 } },
      { t: '"That\'s for my agent and the club."', rep: 0.3, T: {} },
      { t: '"It\'s nice to be wanted. We\'ll see."', fans: -3, mgr: -3, interest: 2, T: { amb: 3, loyal: -3 } },
    ] },
  ],
  scandal: [
    { q: 'About the story in the papers. Do you have anything to say?', a: [
      { t: '"I made a mistake. I\'ve apologised to the club and the fans."', fans: 4, mgr: 3, image: 6, T: { pro: 3, ego: -2 } },
      { t: '"No comment."', image: -1, T: {} },
      { t: '"My private life is my business."', fans: -3, mgr: -3, image: -4, T: { ego: 3, temper: 2 } },
    ] },
  ],
  big: [
    { q: 'A huge game coming up. What does it mean to you?', a: [
      { t: '"Everything. We want to make the fans proud."', fans: 3, T: { loyal: 1 } },
      { t: '"It\'s just another game. Preparation is the same."', mgr: 1, T: { pro: 1 } },
      { t: '"Games like this are why I play. I\'ll decide it."', rep: 1, fans: 1, mgr: -1, T: { ego: 2, amb: 2 } },
    ] },
  ],
};

export function pressAbout(S, kind) {
  const list = Q[kind];
  if (!list) return null;
  return { kind, q: pick(list) };
}

// Pick a press moment after a first-team match (or a run on the bench), if any.
export function pressAfterMatch(S, st, { benchRun, bigNext }) {
  initLife(S);
  const p = S.player;
  if (p.rep < 6 && !(st && (st.r >= 8.5 || st.g >= 2))) return null;
  if (st && (st.r >= 8 || st.g >= 2)) return pressAbout(S, 'star');
  if (st && st.r <= 5.2) return chance(0.6) ? pressAbout(S, 'bad') : null;
  if (benchRun >= 3 && chance(0.5)) return pressAbout(S, 'benched');
  if (bigNext && chance(0.3)) return pressAbout(S, 'big');
  return null;
}

export function answerPress(S, i) {
  const P = S.press;
  S.press = null;
  if (!P) return '';
  const a = P.q.a[i];
  const p = S.player;
  p.rep = clamp(p.rep + (a.rep || 0), 0, 100);
  p.fans = clamp(p.fans + (a.fans || 0), 0, 100);
  p.image = clamp(p.image + (a.image || 0), 0, 100);
  p.mor = clamp(p.mor + (a.mood || 0), 0, 100);
  if (a.mgr) { if (S.loan) S.loan.opinion = clamp(S.loan.opinion + a.mgr, 0, 100); else if (S.mgr) S.mgr.opinion = clamp(S.mgr.opinion + a.mgr, 0, 100); }
  for (const [k, v] of Object.entries(a.T || {})) p.traits[k] = clamp(p.traits[k] + v, 0, 100);
  if (a.interest) S.pressInterest = (S.pressInterest || 0) + a.interest;
  const bits = [];
  if ((a.mgr || 0) <= -3) bits.push('The manager will not like that.');
  if ((a.mgr || 0) >= 2) bits.push('The manager likes your attitude.');
  if ((a.fans || 0) >= 2) bits.push('The fans love it.');
  if ((a.fans || 0) <= -2) bits.push('Some fans are unhappy.');
  if ((a.rep || 0) >= 1) bits.push('Your name is getting around.');
  return bits.join(' ') || 'The story moves on.';
}

// ---------- Words ----------

export function personality(p) {
  const T = p.traits || {};
  const w = [];
  w.push(T.pro >= 75 ? 'model professional' : T.pro >= 58 ? 'professional' : T.pro >= 42 ? 'fairly professional' : T.pro >= 25 ? 'easily distracted' : 'unprofessional');
  w.push(T.temper >= 70 ? 'hot-headed' : T.temper >= 55 ? 'fiery' : T.temper >= 35 ? 'even-tempered' : 'ice-cool');
  w.push(T.amb >= 70 ? 'driven to reach the very top' : T.amb >= 55 ? 'ambitious' : T.amb >= 35 ? 'content' : 'unambitious');
  w.push(T.loyal >= 70 ? 'fiercely loyal' : T.loyal >= 55 ? 'loyal' : T.loyal >= 35 ? 'open to a move' : 'always looking for the next move');
  w.push(T.ego >= 70 ? 'arrogant' : T.ego >= 55 ? 'confident' : T.ego >= 35 ? 'grounded' : 'modest');
  return w.join(', ');
}
export function repWord(r) { return r >= 85 ? 'a global star' : r >= 70 ? 'famous around the world' : r >= 55 ? 'a household name at home' : r >= 40 ? 'well known in the league' : r >= 25 ? 'known to fans across the league' : r >= 12 ? 'known to your club\'s fans' : 'unknown outside your club'; }
export function fansWord(f) { return f >= 80 ? 'adore you' : f >= 65 ? 'love you' : f >= 50 ? 'like you' : f >= 35 ? 'are lukewarm about you' : 'are turning on you'; }
export function imageWord(i) { return i >= 75 ? 'spotless' : i >= 55 ? 'good' : i >= 40 ? 'mixed' : i >= 25 ? 'poor' : 'terrible'; }
