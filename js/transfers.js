// Agents, transfer windows, bids, moves at home and abroad, transfer requests, new contracts and promises.
import { rand, randInt, pick, chance, normal, shuffle } from './shared/rng.js';
import { overall } from './player.js';
import { clubView, nationalClubs, randomName, PLAY_COUNTRIES, CFG, parseKey, homeOf, L as liteOf } from './game.js';
import { makeOffer, playerValue, money, marketWage, wageText, minWage } from './path.js';
import { langGroup } from './shared/data/names2.js';
import { seasonLabel } from './shared/world.js';
const labelOf = (S, y) => (CFG[S.home].calYear ? String(y) : seasonLabel(y));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const clubById = (S, id) => clubView(S, id);
const TOP = Object.fromEntries(Object.values(CFG).map(c => [c.code, c.tiers[0].quality]));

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

// ---------- Value and interest ----------

// Seasons left on your contract (in the summer, the season just finished no longer counts).
export function yearsLeft(S) { return S.contract ? S.contract.end - S.year + (S.seasonOver ? 0 : 1) : 0; }
export function myValue(S) { return S.contract && S.contract.type === 'pro' ? playerValue(S, overall(S.player), S.player.age, yearsLeft(S)) : 0; }

function seasonAvg(p) {
  const s = p.seasonSr.apps >= 3 ? p.seasonSr : p.season;
  return s.apps ? s.rsum / s.apps : 6.3;
}

function interest(S) {
  const p = S.player;
  const me = clubById(S, S.clubId);
  return (seasonAvg(p) - 6.4) * 2.5 + (overall(p) - me.str) / 2 + (S.agent ? S.agent.stars * 0.6 : 0) + (S.request ? 2 : 0) + (S.broken ? 1 : 0) + (S.shop ? 2 : 0) + (S.pressInterest || 0) + (p.traits ? (50 - p.traits.loyal) / 25 : 0) + (p.rep || 0) / 25;
}

// Clubs at home that might buy you: good enough for you to want to go, not so good that you would not play.
function domesticBuyers(S) {
  const ovr = overall(S.player);
  const me = clubById(S, S.clubId);
  return shuffle(nationalClubs(S, S.home).filter(c => !c.feeder && c.id !== me.id && c.str >= Math.max(me.str - 2, ovr - 7) && c.str <= ovr + 4));
}

// Abroad: clubs in up to two countries whose top level suits you.
function foreignBuyers(S) {
  const ovr = overall(S.player);
  const me = clubById(S, S.clubId);
  const codes = shuffle(PLAY_COUNTRIES.map(c => c.code).filter(c => c !== S.home && TOP[c] >= ovr - 6 && TOP[c] <= ovr + 12));
  const out = [];
  for (const code of codes.slice(0, 2)) {
    nationalClubs(S, code).filter(c => !c.feeder && c.str >= Math.max(me.str - 2, ovr - 7) && c.str <= ovr + 4).forEach(c => out.push({ c, code }));
  }
  return shuffle(out);
}

// ---------- Windows ----------

// Open a window: clubs bid, your club accepts or turns them down. Returns news lines.
export function openWindow(S, summer) {
  S.bids = [];
  S.shopDone = false;
  const p = S.player;
  if (!S.contract || S.contract.type !== 'pro' || S.loan || S.nextContract || yearsLeft(S) <= 0 || S.releasedAtEnd) return [];
  const news = [];
  const n = clamp(Math.round(interest(S) / 2.2 + rand() * 1.5 - 0.5), 0, 4);
  S.pressInterest = 0;
  if (!n) return news;
  const dom = domesticBuyers(S);
  const abroad = summer ? foreignBuyers(S) : [];
  const pool = [...dom.slice(0, 6).map(c => ({ c, code: S.home })), ...abroad.slice(0, 4)];
  for (const { c, code } of shuffle(pool).slice(0, n)) news.push(bid(S, c, code, summer));
  return news;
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
  const country = { name: CFG[homeOf(code)].name };
  const st = (overall(p) - c.str) + (S.agent ? S.agent.stars * 0.5 : 0) + 2;
  const offer = accepted ? makeOffer(S, c, 'pro', st, { fee, abroad, code, abroadName: abroad ? country.name : '', clubName: c.name, summer }) : null;
  if (offer && abroad) offer.wage = Math.round(marketWage(c, overall(p), p.age + 1, S.year + 1) * (1 + 0.04 * (S.agent ? S.agent.stars : 0)) / 10) * 10;
  const b = { clubId: c.id, code, clubName: c.name, abroadName: abroad ? country.name : '', fee, accepted, offer };
  S.bids.push(b);
  const where = abroad ? `${c.name} (${country.name})` : c.name;
  if (clause) return `${where} meet your release clause of ${money(S, S.contract.clause)}. ${me.name} cannot stop them talking to you.`;
  return accepted ? `${where} bid ${money(S, fee)} for you, and ${me.name} accept. You can talk terms.` : `${where} bid ${money(S, fee)} for you. ${me.name} turn it down.`;
}

// Your agent hawks you around the clubs (once a window).
export function shopAround(S, summer) {
  if (!S.agent) return 'You need an agent to do that.';
  if (S.shopDone) return 'Your agent has already been working the phones this window.';
  S.shopDone = true;
  S.shop = true;
  const before = (S.bids || []).length;
  const pool = shuffle(domesticBuyers(S)).filter(c => !(S.bids || []).some(b => b.clubId === c.id)).slice(0, 4);
  const lines = [];
  for (const c of pool) if (chance(0.25 + S.agent.stars * 0.1)) lines.push(bid(S, c, S.home, summer));
  S.shop = false;
  return lines.length ? `${S.agent.name} found interest. ${lines.join(' ')}` : `${S.agent.name} could not find a club willing to bid right now.`;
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

// Sign for a club that bid for you: in the summer from next season, in the mid-season window straight away.
export function acceptMove(S, b) {
  const o = b.offer;
  S.bids = [];
  S.request = false; S.broken = false;
  S.player.money = (S.player.money || 0) + (o.bonus || 0);
  if (o.summer) {
    // A move abroad runs on the new country's seasons.
    const BL = liteOf(S, parseKey(o.clubId)[0]);
    S.nextContract = o.abroad ? { ...o, start: BL.season, end: BL.season + o.years - 1 } : { ...o, start: S.year + 1, end: S.year + o.years };
    
        return `You agree to join ${o.clubName}${o.abroad ? ` in ${o.abroadName}` : ''} for next season, for a fee of ${money(S, o.fee)}.`;
  }
  // Mid-season, at home: you move now.
  const from = clubById(S, S.clubId).name;
  S.clubId = o.clubId;
  S.contract = { type: 'pro', clubId: o.clubId, wage: o.wage, start: S.year, end: S.year + o.years - 1, promise: o.promise || null, clause: o.clause || null };
  S.ft = true;
  return { from, text: `You join ${o.clubName} from ${from} for ${money(S, o.fee)}.` };
}

// ---------- Your own club ----------

// Ask for a new contract (once a season): the club improves your deal if you are worth more than you earn.
export function askNewContract(S) {
  if (S.askedContract === S.year) return { text: 'You have already asked this season.' };
  S.askedContract = S.year;
  const p = S.player;
  const me = clubById(S, S.clubId);
  const worth = marketWage(me, overall(p), p.age, S.year);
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

// A new deal with your own club, starting now.
export function signRenewal(S, o) {
  S.player.money = (S.player.money || 0) + (o.bonus || 0);
  S.contract = { type: 'pro', clubId: S.clubId, wage: o.wage, start: S.year, end: S.year + o.years - 1, promise: o.promise || null, clause: o.clause || null };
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
