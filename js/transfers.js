// Agents, transfer windows, bids, moves at home and abroad, transfer requests, new contracts and promises.
import { rand, chance, shuffle } from './shared/rng.js';
import { overall } from './player.js';
import { clubView, randomName, CFG, parseKey, homeOf, joinSeason } from './game.js';
import { makeOffer, playerValue, money, marketWage, wageText, standing, matchRivals } from './path.js';
import { interest, domesticBuyers, foreignBuyers, countryText } from './market.js';
import { langGroup } from './shared/data/names2.js';
import { seasonLabel } from './shared/world.js';
const labelOf = (S, y) => (CFG[S.home].calYear ? String(y) : seasonLabel(y));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clubById = (S, id) => clubView(S, id);

// ---------- Agents ----------

export function agentList(S) {
  if (S.agentList && S.agentList.year === S.year) return S.agentList.list;
  const list = [1, 2, 3, 4, 5].map(stars => {
    const nm = randomName(S.home);
    return { name: `${nm.first} ${nm.last}`, stars, fee: [3, 5, 7, 9, 10][stars - 1] };
  }).filter(a => a.stars <= 2 + Math.floor((overall(S.player) - 40) / 10) || a.stars <= 2);
  S.agentList = { year: S.year, list };
  return list;
}
export function hireAgent(S, i) { S.agent = { ...agentList(S)[i] }; return `${S.agent.name} is now your agent.`; }
export function fireAgent(S) { const n = S.agent && S.agent.name; S.agent = null; return n ? `You part ways with ${n}.` : ''; }
export function agentText(a) { return `${a.name}, ${a.stars} ${a.stars === 1 ? 'star' : 'stars'}, takes ${a.fee}% of your wages`; }

// Weekly wages, less the agent's cut.
export function payWeek(S) {
  if (!S.contract || !S.contract.wage) return;
  const cut = S.agent ? S.contract.wage * S.agent.fee / 100 : 0;
  S.player.money = (S.player.money || 0) + S.contract.wage - cut;
}

// ---------- Value ----------

// Seasons left on your contract (in the summer, the season just finished no longer counts).
export function yearsLeft(S) { return S.contract ? S.contract.end - S.year + (S.seasonOver ? 0 : 1) : 0; }
export function myValue(S) { return S.contract && S.contract.type === 'pro' ? playerValue(S, overall(S.player), S.player.age, yearsLeft(S)) : 0; }

// ---------- Windows ----------

// Can clubs buy you? A professional under contract, not out on loan and not already signed up elsewhere.
export function canMove(S) { return !!(S.contract && S.contract.type === 'pro' && !S.loan && !S.nextContract && yearsLeft(S) > 0 && !S.releasedAtEnd); }

// Open a window: clubs at home and abroad bid, your club accepts or turns them down. Returns news lines.
export function openWindow(S, summer) {
  S.bids = [];
  S.shopDone = false;
  S.stayOffer = null;
  if (!canMove(S)) return [];
  const news = [];
  const stay = clubOffer(S, summer);
  if (stay) news.push(stay);
  const n = clamp(Math.round(interest(S) / 2.2 + rand() * 1.5 - 0.5), 0, 4);
  S.pressInterest = 0;
  if (!n) return news;
  const pool = [...domesticBuyers(S).slice(0, 5).map(c => ({ c, code: c.code })), ...foreignBuyers(S).slice(0, 5)];
  for (const { c, code } of shuffle(pool).slice(0, n)) news.push(bid(S, c, code, summer));
  const m = matchBids(S);
  if (m) news.push(m);
  return news;
}

// When a window opens, your club offers you a new contract if it values you: in the last season of your contract,
// so as not to lose you for nothing, or (in the summer) when you are worth far more than you earn. The offer stands
// until you sign it or the next window opens. Returns a line.
function clubOffer(S, summer) {
  const c = S.contract;
  if (!c || c.type !== 'pro' || S.request || S.loan || S.nextContract) return null;
  const p = S.player;
  const me = clubById(S, S.clubId);
  const left = yearsLeft(S);
  const worth = marketWage(S, me, overall(p), p.age + 1);
  const st = standing(S, me, 'pro');
  const ending = left === 1 && st > 2;
  const raise = summer && left >= 2 && st > 3 && worth > c.wage * 1.35;
  if (!ending && !raise) return null;
  const o = makeOffer(S, me, 'pro', st, { clubName: me.name, renewNow: true, stay: true });
  if (raise) o.wage = Math.max(o.wage, Math.round(c.wage * 1.1 / 10) * 10);
  o.base = o.wage;
  S.stayOffer = o;
  return ending ? `${me.name} want to keep you, and offer you a new contract before yours runs out: ${wageText(S, o.wage)}.`
    : `${me.name} offer you a new contract, to reward your progress: ${wageText(S, o.wage)}.`;
}
// Clubs have bid and offered you terms: your club, if it has offered you a new contract, matches the best of them as
// far as it can go. Returns a line, or null.
export function matchBids(S) {
  const rivals = (S.bids || []).filter(b => b.accepted && b.offer).map(b => b.offer);
  return S.stayOffer && rivals.length ? matchRivals(S, S.stayOffer, rivals) : null;
}

// One bid: the fee, and your club's answer.
function bid(S, c, code, summer) {
  const p = S.player;
  const value = myValue(S);
  const fee = Math.max(0, Math.round(value * (0.75 + rand() * 0.5) / 1000) * 1000);
  const me = clubById(S, S.clubId);
  const regular = p.seasonSr.apps >= 5 && p.seasonSr.starts >= p.seasonSr.apps * 0.6;
  let need = regular ? 1.05 : 0.85;
  if (S.request) need -= 0.2;
  if (S.broken) need -= 0.1;
  if (yearsLeft(S) <= 1) need -= 0.25;
  const clause = S.contract.clause && fee >= S.contract.clause;
  const accepted = clause || fee >= value * need;
  const abroad = homeOf(code) !== S.home;
  const country = CFG[homeOf(code)].name;
  const st = (overall(p) - c.str) + (S.agent ? S.agent.stars * 0.5 : 0) + 2;
  const offer = accepted ? makeOffer(S, c, 'pro', st, { fee, abroad, code, abroadName: abroad ? country : '', clubName: c.name, summer }) : null;
  if (offer && abroad) offer.wage = abroadWage(S, offer);
  const b = { clubId: c.id, code, clubName: c.name, abroadName: abroad ? country : '', fee, accepted, offer };
  S.bids.push(b);
  const where = abroad ? `${c.name} (${country})` : c.name;
  if (clause) return `${where} meet your release clause of ${money(S, S.contract.clause)}. ${me.name} cannot stop them talking to you.`;
  return accepted ? `${where} bid ${money(S, fee)} for you, and ${me.name} accept. You can talk terms.` : `${where} bid ${money(S, fee)} for you. ${me.name} turn it down.`;
}
// What a club abroad pays: its offer, give or take what the going rate is in that country this year.
function abroadWage(S, o) { return Math.min(o.max || Infinity, Math.round(o.wage * (0.92 + rand() * 0.16) / 10) * 10); }

// Where your agent can look: 'any' (at home and abroad), 'home', 'abroad' or a country's code.
function placeText(S, where) {
  if (where === 'home') return `in ${countryText(S.home)}`;
  if (where === 'abroad') return 'abroad';
  if (where === 'any') return 'at home and abroad';
  return `in ${countryText(where)}`;
}
function searchPool(S, where) {
  const home = () => domesticBuyers(S).map(c => ({ c, code: c.code }));
  if (where === 'home') return home();
  if (where === 'any') return shuffle([...home().slice(0, 3), ...foreignBuyers(S).slice(0, 5)]);
  return foreignBuyers(S, where === 'abroad' ? null : where);
}

// Your agent hawks you around the clubs (once a window), where you ask him to look.
export function shopAround(S, summer, where = 'any') {
  if (!S.agent) return 'You need an agent to do that.';
  if (S.shopDone) return 'Your agent has already been working the phones this window.';
  S.shopDone = true;
  S.shop = true;
  const pool = searchPool(S, where).filter(x => !(S.bids || []).some(b => b.clubId === x.c.id)).slice(0, 5);
  const lines = [];
  for (const x of pool) if (chance(0.25 + S.agent.stars * 0.1)) lines.push(bid(S, x.c, x.code, summer));
  const m = lines.length ? matchBids(S) : null;
  if (m) lines.push(m);
  S.shop = false;
  const place = placeText(S, where);
  if (!pool.length) return `${S.agent.name} could not find a club ${place} at your level.`;
  return lines.length ? `${S.agent.name} found interest ${place}. ${lines.join(' ')}` : `${S.agent.name} tried clubs ${place}, but none of them is ready to bid right now.`;
}

// Out of contract: clubs abroad that want you on a free transfer (they pay no fee, so a bigger signing bonus).
export function freeOffers(S, n, where = 'abroad') {
  const p = S.player;
  const taken = new Set((S.offers || []).map(o => o.clubId));
  const out = [];
  for (const x of searchPool(S, where)) {
    if (out.length >= n) break;
    if (taken.has(x.c.id) || x.c.id === S.clubId) continue;
    const abroad = homeOf(x.code) !== S.home;
    const st = (overall(p) - x.c.str) + (S.agent ? S.agent.stars * 0.5 : 0) + 2;
    const o = makeOffer(S, x.c, 'pro', st, { abroad, code: x.code, abroadName: abroad ? CFG[homeOf(x.code)].name : '', clubName: x.c.name, free: true });
    if (abroad) o.wage = abroadWage(S, o);
    o.bonus = Math.round(o.bonus * 2 / 10) * 10;
    out.push(o);
  }
  return out;
}

// Out of contract, your agent looks for a club (once a summer).
export function shopFree(S, where = 'any') {
  if (!S.agent) return 'You need an agent to do that.';
  if (S.freeShopDone) return 'Your agent has already been working the phones this summer.';
  S.freeShopDone = true;
  const n = (chance(0.4 + S.agent.stars * 0.1) ? 1 : 0) + (chance(S.agent.stars * 0.12) ? 1 : 0);
  const got = n ? freeOffers(S, n, where) : [];
  S.offers = [...(S.offers || []), ...got];
  const place = placeText(S, where);
  if (!got.length) return n ? `${S.agent.name} could not find a club ${place} at your level.` : `${S.agent.name} tried clubs ${place}, but none of them has made an offer.`;
  return `${S.agent.name} found ${got.length === 1 ? 'a club' : 'two clubs'} ${place}: ${got.map(o => o.clubName + (o.abroad ? ` (${o.abroadName})` : '')).join(' and ')}.`;
}

// A transfer request: the club is more willing to sell, but the manager and the fans take it badly.
export function setRequest(S, on) {
  S.request = on;
  if (S.player.traits) S.player.traits.loyal = Math.max(0, Math.min(100, S.player.traits.loyal + (on ? -6 : 2)));
  if (on) {
    if (S.mgr) S.mgr.opinion = clamp(S.mgr.opinion - 12, 0, 100);
    S.player.mor = clamp(S.player.mor - 5, 0, 100);
    return 'You hand in a transfer request. The manager is not happy, but the club will listen to offers.';
  }
  if (S.mgr) S.mgr.opinion = clamp(S.mgr.opinion + 4, 0, 100);
  return 'You withdraw your transfer request.';
}

// Sign for a club that bid for you: in the summer from next season, in the mid-season window straight away. A move
// abroad runs on the new country's seasons.
export function acceptMove(S, b) {
  const o = b.offer;
  S.bids = [];
  S.stayOffer = null;
  S.request = false; S.broken = false;
  S.player.money = (S.player.money || 0) + (o.bonus || 0);
  const js = o.abroad ? joinSeason(S, parseKey(o.clubId)[0]) : null;
  const where = o.abroad ? ` in ${countryText(o.code)}` : '';
  if (o.summer) {
    S.nextContract = js ? { ...o, start: js.season, end: js.season + o.years - 1 } : { ...o, start: S.year + 1, end: S.year + o.years };
    const when = !js ? ' for next season' : js.start < S.world.date && !js.wait ? `, where the ${js.label} season is under way,` : ` for the ${js.label} season`;
    return `You agree to join ${o.clubName}${where}${when} for a fee of ${money(S, o.fee)}.`;
  }
  const from = clubById(S, S.clubId).name;
  const start = js ? js.season : S.year;
  S.clubId = o.clubId;
  S.contract = { type: 'pro', clubId: o.clubId, wage: o.wage, start, end: start + o.years - 1, promise: o.promise || null, clause: o.clause || null };
  S.ft = true;
  return { from, text: `You join ${o.clubName}${where} from ${from} for ${money(S, o.fee)}.` };
}

// ---------- Your own club ----------

// Ask for a new contract (once a season): the club improves your deal if you are worth more than you earn.
export function askNewContract(S) {
  if (S.askedContract === S.year) return { text: 'You have already asked this season.' };
  S.askedContract = S.year;
  const p = S.player;
  const me = clubById(S, S.clubId);
  const worth = marketWage(S, me, overall(p), p.age, S.year);
  const op = S.ft ? S.mgr.opinion : p.opinion;
  if (!S.contract || S.contract.type !== 'pro') return { text: 'You are not on a professional contract.' };
  if (worth < S.contract.wage * 1.15 || op < 50) {
    if (S.mgr) S.mgr.opinion = clamp(S.mgr.opinion - 2, 0, 100);
    return { text: 'The club says your current contract is fair. Prove yourself first.' };
  }
  const offer = makeOffer(S, me, 'pro', (op - 50) / 8 + 1, { clubName: me.name, renewNow: true });
  offer.wage = Math.max(offer.wage, Math.round(S.contract.wage * 1.1 / 10) * 10);
  return { offer, text: 'The club agrees to talk about a new contract.' };
}

// A new deal with your own club: in the season, starting now; in the summer, from next season. Any club that had
// agreed a fee for you has to start again.
export function signRenewal(S, o) {
  S.player.money = (S.player.money || 0) + (o.bonus || 0);
  const start = S.seasonOver ? S.year + 1 : S.year;
  S.contract = { type: 'pro', clubId: S.clubId, wage: o.wage, start, end: start + o.years - 1, promise: o.promise || null, clause: o.clause || null };
  S.stayOffer = null;
  S.broken = false;
  for (const b of S.bids || []) if (b.accepted && b.offer) { b.offer.gone = true; b.renewed = true; }
  return `You sign a new contract: ${wageText(S, o.wage)} to the end of the ${labelOf(S, S.contract.end)} season.`;
}

// Promises: checked at the end of the season against your first-team starts.
export function checkPromise(S) {
  const c = S.contract;
  if (!c || !c.promise || S.loan) return null;
  const sr = S.player.seasonSr;
  const games = Math.max(1, sr.apps + (S.missedSr || 0));
  const share = sr.starts / Math.max(games, 20);
  const need = { star: 0.7, key: 0.5, rotation: 0.25 }[c.promise];
  if (share >= need || S.player.inj > 4) return null;
  S.broken = true;
  S.player.mor = clamp(S.player.mor - 15, 0, 100);
  return `The club promised you the role of ${{ star: 'a star player', key: 'a key player', rotation: 'a rotation player' }[c.promise]} and has not kept its word. You are unhappy, and clubs know it.`;
}

// Moving abroad: a new language takes time.
export function settleIn(S, prevCode) {
  const p = S.player;
  if (langGroup(prevCode) === langGroup(S.home)) { S.settle = 0; return null; }
  S.settle = 16;
  return `A new country and a new language. It will take a few months to settle in.`;
}
