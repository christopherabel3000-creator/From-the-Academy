// The path to a professional contract: schoolboy, scholarship at 16, the professional decision at 17,
// release and trials, offers from other clubs, and simple contract talks.
import { rand, randInt, pick, chance, normal, shuffle } from './shared/rng.js';
import { clubView, nationalClubs, levelList, CFG, parseKey, homeOf, joinSeason } from './game.js';
import { overall } from './player.js';
import { interest } from './market.js';
import { freeOffers } from './transfers.js';
import { seasonLabel as nmLabel } from './shared/world.js';
const seasonLabel = (S, y) => (CFG[S.home].calYear ? String(y) : nmLabel(y));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sig = x => 1 / (1 + Math.exp(-x));

const POUND = new Set(['ENG', 'SCO', 'WAL', 'NIR']);
const EURO = new Set(['ESP', 'GER', 'ITA', 'FRA', 'POR', 'BEL', 'NED', 'AUT', 'GRE', 'IRL', 'FIN', 'SVK', 'SVN', 'EST', 'LVA', 'LTU', 'LUX', 'MLT', 'CYP', 'CRO']);
export function money(S, n) {
  const sym = POUND.has(S.home) ? '£' : EURO.has(S.home) ? '€' : '$';
  return `${n < 0 ? 'minus ' : ''}${sym}${Math.abs(Math.round(n)).toLocaleString('en-GB')}`;
}
// Wages are quoted by the week, except in North America, where salaries are quoted by the year.
export const annual = S => S.home === 'USA' || S.home === 'CAN';
export function wageText(S, w) { return annual(S) ? `${money(S, w * 52)} a year` : `${money(S, w)} a week`; }

// A club's youth side strength without the noise of a season's league (for trials and offers).
export function youthLevel(c, age) { return 30 + (c.str - 40) * 0.4 + (age >= 18 ? 5 : 0); }
// The level a club judges you against: its youth side while you are young, its first team once you are older.
function bar(c, age) { return age >= 19 ? Math.max(youthLevel(c, age), c.str - 3) : youthLevel(c, age); }
const clubById = (S, id) => clubView(S, id);
const leagueClubs = S => nationalClubs(S, S.home).filter(c => !c.feeder);

// Bring a save from before Milestone 2 up to date.
export function migrate(S) {
  if (S.status) return;
  const p = S.player;
  p.money = p.money || 0;
  if (p.age <= 15) { S.status = 'schoolboy'; S.contract = null; return; }
  S.status = 'scholar';
  const start = S.year - (p.age - 16);
  S.contract = { type: 'scholar', clubId: S.clubId, wage: scholarWage(clubById(S, S.clubId)), start, end: start + 1 };
}

// Academy scholars are paid a small weekly allowance; in North America academy players are not paid.
function scholarWage(c) { if (['USA', 'USL', 'MNP', 'CAN'].includes(c.code)) return 0; return c.level === 0 ? 130 : c.level <= 1 ? 110 : 90; }

// League salary rules: the North American league's senior minimum (per year, from its roster rules).
export function minWage(c, year) {
  const C = CFG[c.code];
  const R = C && C.roster;
  if (!R || !R.seniorMin || c.t !== 0) return 0;
  const ys = Object.keys(R.seniorMin).map(Number);
  const last = Math.max(...ys);
  const v = R.seniorMin[year] || Math.round(R.seniorMin[last] * Math.pow(1 + (R.growth || 0.05), Math.max(0, year - last)));
  return Math.ceil(v / 52 / 10) * 10;
}
// Wages: what a player of this level is worth, capped by what the club can pay; young players earn less.
export function marketWage(c, ovr, age, year = 2027) {
  const worth = 300 * Math.exp((ovr - 40) / 7);
  const cap = 300 * Math.exp((c.str - 40) / 7) * 1.3;
  const young = age <= 18 ? 0.4 : age === 19 ? 0.5 : age === 20 ? 0.65 : age === 21 ? 0.8 : 1;
  return Math.max(60, minWage(c, year), Math.round(Math.min(worth, cap) * young / 10) * 10);
}
let curYear = 2027;
function proWage(c, ovr, age) { return marketWage(c, ovr, age, curYear); }
const agentStars = S => (S.agent ? S.agent.stars : 0);

// How the club sees you: ability against its youth level, the coach's opinion, form and (for a scholarship) school.
function standing(S, c, kind) {
  const p = S.player;
  const avg = p.season.apps ? p.season.rsum / p.season.apps : 6.3;
  let s = overall(p) - bar(c, p.age) + (p.opinion - 50) / 6 + (avg - 6.5) * 3 + normal() * 1.5;
  if (kind === 'scholar') s += (p.edu - 50) / 15;
  return s;
}

export function makeOffer(S, c, kind, st, extra = {}) {
  const p = S.player;
  curYear = S.year + 1;
  if (kind === 'scholar') return { clubId: c.id, type: 'scholar', wage: scholarWage(c), years: 2, st, asked: false, patience: 0 };
  const wage = Math.max(minWage(c, curYear), Math.round(proWage(c, overall(p), p.age + 1) * (1 + 0.04 * agentStars(S)) * (0.9 + clamp(st, -3, 6) / 30) / 10) * 10);
  return {
    clubId: c.id, type: 'pro', wage, years: p.age >= 30 ? 1 + (st > 3 ? 1 : 0) : st > 4 ? 4 : st > 1 ? 3 : 2, st,
    bonus: Math.round(wage * (2 + rand() * 6) / 10) * 10, clause: null, promise: null, asks: 0, patience: 3, ...extra,
  };
}

// ---------- Contract talks ----------

export const PROMISES = { star: 'a star player', key: 'a key player', rotation: 'a rotation player' };
const PROMISE_UP = { null: 'rotation', rotation: 'key', key: 'star' };

// Ask for better terms. The club says yes, no, or (when its patience runs out) walks away or gives its final word.
export function negotiate(S, offer, what) {
  if (offer.type !== 'pro') return { ok: false, text: 'Scholarship terms are the same for everyone. The club will not change them.' };
  if (offer.patience <= 0) return { ok: false, text: 'The club has made its final offer.' };
  offer.asks++;
  const p = S.player;
  const need = what === 'promise' ? ({ rotation: 0, key: 2.5, star: 5 })[PROMISE_UP[offer.promise] || 'star'] : what === 'clause' ? 1 : 0;
  // Every request makes the next one harder, and a club will only stretch so far above its first offer.
  offer.base = offer.base || offer.wage;
  const over = what === 'wage' ? offer.wage / offer.base - 1 : 0;
  if (what === 'wage' && over >= 0.45) { offer.patience = 0; return { ok: false, text: 'The club will not go any higher on wages. That is its final offer.' }; }
  const pr = sig((clamp(offer.st, -4, 6) * 0.5 + agentStars(S) * 0.6 - offer.asks * 1.5 - need + 1 - over * 12) / 2);
  if (chance(pr)) {
    if (what === 'wage') offer.wage = Math.round(offer.wage * (1.08 + rand() * 0.12) / 10) * 10;
    if (what === 'years') offer.years = Math.min(5, offer.years + 1);
    if (what === 'shorter') offer.years = Math.max(1, offer.years - 1);
    if (what === 'bonus') offer.bonus = Math.round((offer.bonus || 0) * 1.5 + offer.wage * 2);
    if (what === 'clause') offer.clause = Math.round(playerValue(S, overall(p), p.age, offer.years) * (1.6 + rand() * 0.8) / 1000) * 1000;
    if (what === 'promise') offer.promise = PROMISE_UP[offer.promise] || 'star';
    return { ok: true, text: 'The club agrees.' };
  }
  offer.patience--;
  if (offer.clubId === S.clubId) {
    if (S.ft) S.mgr.opinion = clamp(S.mgr.opinion - 1, 0, 100);
    return { ok: false, text: offer.patience > 0 ? 'The club says no.' : 'The club says no, and that is its final offer.' };
  }
  if (offer.patience <= 0) { offer.gone = true; return { ok: false, text: 'The club says no, and has lost patience. They withdraw their offer.' }; }
  return { ok: false, text: 'The club says no.' };
}

// A transfer fee: ability, age, contract length.
export function playerValue(S, ovr, age, yearsLeft) {
  const a = age <= 21 ? 1.4 : age <= 25 ? 1.2 : age <= 28 ? 1 : age <= 30 ? 0.7 : age <= 32 ? 0.45 : 0.25;
  const y = yearsLeft <= 0 ? 0 : yearsLeft === 1 ? 0.6 : yearsLeft === 2 ? 0.85 : 1;
  return Math.round(30000 * Math.exp((ovr - 50) / 5) * a * y / 1000) * 1000;
}

// Offers: your own club (if it wants you) and any other clubs that have been watching.
export function buildOffers(S, kind, { renewal = false } = {}) {
  const p = S.player;
  const me = clubById(S, S.clubId);
  const offers = [];
  const own = standing(S, me, kind);
  const need = (kind === 'scholar' ? -2 : renewal ? 1.5 : 0) + (me.level === 0 ? 2 : 0);
  if (own > need) offers.push(makeOffer(S, me, kind, own));
  const ovr = overall(p);
  const pool = shuffle(leagueClubs(S).filter(c => c.id !== me.id && c.level <= me.level))
    .filter(c => { const y = bar(c, p.age); return y >= ovr - 9 && y <= ovr + 1; });
  for (const c of pool.slice(0, 8)) {
    if (offers.length >= 4) break;
    const st = standing(S, c, kind) - 1;
    if (st > 1 && chance(0.3 + (p.opinion > 70 ? 0.1 : 0))) offers.push(makeOffer(S, c, kind, st));
  }
  return offers;
}

// Ask a club to improve its offer. One try per offer.
export function askForMoreOld(S, offer) {
  offer.asked = true;
  if (offer.type === 'scholar') return { ok: false, text: 'Scholarship terms are the same for everyone. The club will not change them.' };
  if (chance(sig(offer.st / 3))) {
    const rise = 1.1 + rand() * 0.2;
    offer.wage = Math.round(offer.wage * rise / 10) * 10;
    if (offer.years < 3 && chance(0.4)) offer.years++;
    return { ok: true, text: 'The club improves its offer.' };
  }
  if (offer.clubId === S.clubId) S.player.opinion = clamp(S.player.opinion - 2, 0, 100);
  return { ok: false, text: 'The club holds firm. That is its final offer.' };
}

// Sign an offer. A move to another club happens when the new season starts (abroad, the new country's season).
export function sign(S, offer) {
  const js = offer.abroad ? joinSeason(S, parseKey(offer.clubId)[0]) : null;
  S.nextContract = js ? { ...offer, start: js.season, end: js.season + offer.years - 1 } : { ...offer, start: S.year + 1, end: S.year + offer.years };
  if (offer.bonus) S.player.money = (S.player.money || 0) + offer.bonus;
  S.offers = null;
  S.phase = null;
}

export function contractText(S, c) {
  if (!c) return 'No contract (schoolboy)';
  const name = clubById(S, c.clubId).name;
  if (c.type === 'scholar') return `${c.wage ? 'Scholarship' : 'Academy place (unpaid)'} at ${name}${c.wage ? `, ${wageText(S, c.wage)}` : ''}, to the end of the ${seasonLabel(S, c.end)} season`;
  if (c.type === 'amateur') return `Amateur terms at ${name}`;
  const extras = [c.promise ? `promised the role of ${PROMISES[c.promise]}` : '', c.clause ? `release clause ${money(S, c.clause)}` : ''].filter(Boolean);
  if (extras.length) return `Professional at ${name}, ${wageText(S, c.wage)}, to the end of the ${seasonLabel(S, c.end)} season; ${extras.join(', ')}`;
  return `Professional at ${name}, ${wageText(S, c.wage)}, to the end of the ${seasonLabel(S, c.end)} season`;
}

export function offerText(S, o) {
  const c = { name: o.clubName || (clubById(S, o.clubId) || {}).name || 'A club' };
  if (o.type === 'scholar') return o.wage ? `${c.name}: a two-year scholarship, ${wageText(S, o.wage)}` : `${c.name}: a two-year academy place (unpaid, as is usual for academy players here)`;
  const bits = [`${c.name}${o.abroad ? ` (${o.abroadName})` : ''}: a ${o.years}-year contract, ${wageText(S, o.wage)}`];
  if (o.bonus) bits.push(`${money(S, o.bonus)} signing bonus`);
  if (o.promise) bits.push(`promised the role of ${PROMISES[o.promise]}`);
  if (o.clause) bits.push(`release clause ${money(S, o.clause)}`);
  if (o.fee) bits.push(`transfer fee ${money(S, o.fee)}`);
  return bits.join(', ');
}

// ---------- The professional decision (February of the last scholarship year) ----------

export function proDecisionDue(S) {
  return S.status === 'scholar' && S.contract && S.contract.end === S.year && !S.proDecided && (S.world.date - S.sinfo.start) / Math.max(1, S.sinfo.end - S.sinfo.start) >= 0.6;
}

export function startProDecision(S) {
  S.proDecided = true;
  const offers = buildOffers(S, 'pro');
  S.offers = offers;
  S.phase = 'decision';
  S.decisionKind = 'pro';
  const own = offers.find(o => o.clubId === S.clubId);
  return own ? 'Decision day. The academy offers you your first professional contract.' : 'Decision day. The academy will not offer you a professional contract. You will be released in the summer.';
}

// ---------- End of season ----------

// What happens this summer. Sets S.phase to 'decision' or 'trials', or returns null if there is nothing to decide.
export function summer(S) {
  const p = S.player;
  if (S.nextContract) return null;
  if (S.status === 'schoolboy' || S.status === 'amateur') {
    const kind = p.age >= 17 ? 'pro' : 'scholar';
    S.offers = buildOffers(S, kind);
    S.decisionKind = kind === 'pro' ? 'renewal' : 'scholar';
    S.phase = 'decision';
    if (kind === 'pro') return S.offers.some(o => o.clubId === S.clubId) ? 'The club offers you a professional contract.' : 'The club will not offer you a contract. You are released.';
    S.phase = 'decision';
    return S.offers.some(o => o.clubId === S.clubId) ? 'The academy offers you a scholarship.' : 'The academy will not offer you a scholarship. You are released.';
  }
  if (S.status === 'scholar' && S.contract.end === S.year) { startTrials(S, 'pro'); return 'Your scholarship is over and you have been released. Time to find a new club.'; }
  if (S.status === 'pro' && S.contract.end === S.year) {
    S.offers = buildOffers(S, 'pro', { renewal: true });
    // Out of contract, you are free to go anywhere: clubs abroad call too.
    const n = p.age >= 18 ? clamp(Math.round(interest(S) / 2.5 + rand() * 1.5 - 0.3), 0, 3) : 0;
    if (n) S.offers.push(...freeOffers(S, n));
    S.freeShopDone = false;
    S.decisionKind = 'renewal';
    S.phase = 'decision';
    return S.offers.some(o => o.clubId === S.clubId) ? 'Your contract is up. The club offers you a new one.' : 'Your contract is up and the club is letting you go.';
  }
  return null;
}

// Turn every offer down (or have none): released, then trials.
export function declineAll(S) {
  S.offers = null;
  if (S.decisionKind === 'pro') { S.phase = null; S.releasedAtEnd = true; return; }
  startTrials(S, S.decisionKind === 'scholar' ? 'scholar' : 'pro');
}

// ---------- Trials ----------

export function startTrials(S, kind) {
  const p = S.player;
  const ovr = overall(p);
  const age = p.age + 1;
  let cands = leagueClubs(S).filter(c => c.id !== S.clubId).map(c => ({ c, y: bar(c, age) }))
    .filter(x => x.y >= ovr - 12 && x.y <= ovr + 4);
  if (cands.length < 5) cands = leagueClubs(S).filter(c => c.id !== S.clubId).map(c => ({ c, y: bar(c, age) })).sort((a, b) => Math.abs(a.y - ovr) - Math.abs(b.y - ovr)).slice(0, 12);
  const invites = shuffle(cands).slice(0, 5).sort((a, b) => b.y - a.y).map(x => x.c.id);
  S.trials = { kind, invites, done: [], left: 3, offer: null };
  S.phase = 'trials';
  S.offers = null;
}

// Set up a trial match at a club: you start, against another side of about that level.
export function trialMatch(S, clubId) {
  const p = S.player;
  const c = clubById(S, clubId);
  const age = p.age + 1;
  const opp = pick(leagueClubs(S).filter(x => x.id !== clubId && x.id !== S.clubId && Math.abs(x.level - c.level) <= 1));
  S.trials.left--;
  S.trials.done.push(clubId);
  return { trial: true, kind: 'trial', trialClub: clubId, oppId: opp.id, home: true, role: 'start', usBase: bar(c, age), themStr: bar(opp, age) + normal() * 1.5, note: age >= 19 ? `A trial in a friendly for ${c.name} against ${opp.name}.` : `A trial match for ${c.name} against ${opp.name}'s youth side.` };
}

export function trialVerdict(S, clubId, rating) {
  const p = S.player;
  const c = clubById(S, clubId);
  const y = bar(c, p.age + 1);
  const pr = sig((overall(p) - y + ((rating ?? 6) - 6.5) * 3.5) / 2.5);
  if (chance(pr)) {
    const st = overall(p) - y + ((rating ?? 6) - 6.5) * 2;
    S.trials.offer = makeOffer(S, c, S.trials.kind, st);
    return { ok: true, text: `${c.name} want to sign you.` };
  }
  return { ok: false, text: `${c.name} thank you for coming, but they will not be offering you anything.` };
}

// No offers from any trial: a club at the bottom will always take you.
export function fallback(S) {
  const p = S.player;
  const all = leagueClubs(S);
  const lowest = Math.max(...all.map(c => c.level));
  const bottom = all.filter(c => c.level === lowest && c.id !== S.clubId);
  const c = pick(bottom.length ? bottom : all);
  if (S.trials.kind === 'scholar') {
    S.nextContract = { clubId: c.id, type: 'amateur', wage: 0, years: 1, start: S.year + 1, end: S.year + 1 };
    S.phase = null;
    return `No club offered you a scholarship. ${c.name} take you on amateur terms; their coaches will look at you again next summer.`;
  }
  S.nextContract = { clubId: c.id, type: 'pro', wage: proWage(c, overall(p), p.age + 1), years: 1, start: S.year + 1, end: S.year + 1 };
  S.phase = null;
  return `No club offered you a deal from your trials. ${c.name} give you a one-year contract to prove yourself.`;
}

// Start the new season under the new contract (and at the new club, if you moved).
export function applyContract(S) {
  const n = S.nextContract;
  S.nextContract = null;
  S.releasedAtEnd = false;
  S.proDecided = false;
  S.trials = null;
  if (!n) return null;
  const moved = n.clubId !== S.clubId;
  S.clubId = n.clubId;
  S.contract = { type: n.type, clubId: n.clubId, wage: n.wage, start: n.start, end: n.end, promise: n.promise || null, clause: n.clause || null };
  S.status = n.type === 'scholar' ? 'scholar' : n.type === 'amateur' ? 'amateur' : 'pro';
  if (moved) { S.rival = null; S.player.opinion = 50; }
  return moved;
}
