// The path to a professional contract: schoolboy, scholarship at 16, the professional decision at 17,
// release and trials, offers from other clubs, and simple contract talks.
import { rand, randInt, pick, chance, normal, shuffle } from './shared/rng.js';
import { allClubs, leagueClubs } from './world.js';
import { overall } from './player.js';
import { seasonLabel } from './senior.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sig = x => 1 / (1 + Math.exp(-x));

const POUND = new Set(['ENG', 'SCO', 'WAL', 'NIR']);
const EURO = new Set(['ESP', 'GER', 'ITA', 'FRA', 'POR', 'BEL', 'NED', 'AUT', 'GRE', 'IRL', 'FIN', 'SVK', 'SVN', 'EST', 'LVA', 'LTU', 'LUX', 'MLT', 'CYP', 'CRO']);
export function money(S, n) {
  const sym = POUND.has(S.country.code) ? '£' : EURO.has(S.country.code) ? '€' : '$';
  return `${sym}${Math.round(n).toLocaleString('en-GB')}`;
}

// A club's youth side strength without the noise of a season's league (for trials and offers).
export function youthLevel(c, age) { return 30 + (c.str - 40) * 0.4 + (age >= 18 ? 5 : 0); }
// The level a club judges you against: its youth side while you are young, its first team once you are older.
function bar(c, age) { return age >= 19 ? Math.max(youthLevel(c, age), c.str - 3) : youthLevel(c, age); }
const clubById = (S, id) => allClubs(S.country).find(c => c.id === id);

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

function scholarWage(c) { return c.level === 0 ? 130 : c.level <= 1 ? 110 : 90; }
function proWage(c, ovr, age) {
  const y = bar(c, age);
  return Math.max(60, Math.round(60 * Math.exp((c.str - 40) / 14) * clamp(1 + (ovr - y) / 25, 0.6, 1.8) / 10) * 10);
}

// How the club sees you: ability against its youth level, the coach's opinion, form and (for a scholarship) school.
function standing(S, c, kind) {
  const p = S.player;
  const avg = p.season.apps ? p.season.rsum / p.season.apps : 6.3;
  let s = overall(p) - bar(c, p.age) + (p.opinion - 50) / 6 + (avg - 6.5) * 3 + normal() * 1.5;
  if (kind === 'scholar') s += (p.edu - 50) / 15;
  return s;
}

function makeOffer(S, c, kind, st) {
  const p = S.player;
  if (kind === 'scholar') return { clubId: c.id, type: 'scholar', wage: scholarWage(c), years: 2, st, asked: false };
  return { clubId: c.id, type: 'pro', wage: proWage(c, overall(p), p.age + 1), years: st > 4 ? 3 : 2, st, asked: false };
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
  const pool = shuffle(allClubs(S.country).filter(c => c.id !== me.id && c.level <= me.level))
    .filter(c => { const y = bar(c, p.age); return y >= ovr - 9 && y <= ovr + 1; });
  for (const c of pool.slice(0, 8)) {
    if (offers.length >= 4) break;
    const st = standing(S, c, kind) - 1;
    if (st > 1 && chance(0.3 + (p.opinion > 70 ? 0.1 : 0))) offers.push(makeOffer(S, c, kind, st));
  }
  return offers;
}

// Ask a club to improve its offer. One try per offer.
export function askForMore(S, offer) {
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

// Sign an offer. A move to another club happens when the new season starts.
export function sign(S, offer) {
  S.nextContract = { ...offer, start: S.year + 1, end: S.year + offer.years };
  S.offers = null;
  S.phase = null;
}

export function contractText(S, c) {
  if (!c) return 'No contract (schoolboy)';
  const name = clubById(S, c.clubId).name;
  if (c.type === 'scholar') return `Scholarship at ${name}, ${money(S, c.wage)} a week, to the end of the ${seasonLabel(S.country, c.end)} season`;
  if (c.type === 'amateur') return `Amateur terms at ${name}`;
  return `Professional at ${name}, ${money(S, c.wage)} a week, to the end of the ${seasonLabel(S.country, c.end)} season`;
}

export function offerText(S, o) {
  const c = clubById(S, o.clubId);
  if (o.type === 'scholar') return `${c.name}: a two-year scholarship, ${money(S, o.wage)} a week`;
  return `${c.name}: a ${o.years}-year professional contract, ${money(S, o.wage)} a week`;
}

// ---------- The professional decision (February of the last scholarship year) ----------

export function proDecisionDue(S) {
  return S.status === 'scholar' && S.contract && S.contract.end === S.year && !S.proDecided && S.week >= Math.floor(S.weeks.length * 0.6);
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
  let cands = leagueClubs(S.country).filter(c => c.id !== S.clubId).map(c => ({ c, y: bar(c, age) }))
    .filter(x => x.y >= ovr - 12 && x.y <= ovr + 4);
  if (cands.length < 5) cands = leagueClubs(S.country).filter(c => c.id !== S.clubId).map(c => ({ c, y: bar(c, age) })).sort((a, b) => Math.abs(a.y - ovr) - Math.abs(b.y - ovr)).slice(0, 12);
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
  const opp = pick(leagueClubs(S.country).filter(x => x.id !== clubId && x.id !== S.clubId && Math.abs(x.level - c.level) <= 1));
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
  const levels = S.country.levels;
  const bottom = levels[levels.length - 1].clubs.filter(c => c.id !== S.clubId && !levels[levels.length - 1].closed);
  const c = pick(bottom.length ? bottom : levels[levels.length - 1].clubs);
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
  S.contract = { type: n.type, clubId: n.clubId, wage: n.wage, start: n.start, end: n.end };
  S.status = n.type === 'scholar' ? 'scholar' : n.type === 'amateur' ? 'amateur' : 'pro';
  if (moved) { S.rival = null; S.player.opinion = 50; }
  return moved;
}
