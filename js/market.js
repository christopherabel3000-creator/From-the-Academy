// The transfer market: which clubs, at home and abroad, might want you, and how keen they are.
import { normal, shuffle } from './shared/rng.js';
import { overall } from './player.js';
import { clubView, nationalClubs, PLAY_COUNTRIES, CFG, homeOf } from './game.js';

// The quality of each country's top level.
export const TOP = Object.fromEntries(Object.values(CFG).map(c => [c.code, c.tiers[0].quality]));

function seasonAvg(p) {
  const s = p.seasonSr.apps >= 3 ? p.seasonSr : p.season;
  return s.apps ? s.rsum / s.apps : 6.3;
}

// How much clubs want you: form, ability against your club's level, your agent, a transfer request, a broken promise,
// your agent working the phones, press talk, how restless you are and your name.
export function interest(S) {
  const p = S.player;
  const me = clubView(S, S.clubId);
  return (seasonAvg(p) - 6.4) * 2.5 + (overall(p) - me.str) / 2 + (S.agent ? S.agent.stars * 0.6 : 0) + (S.request ? 2 : 0) + (S.broken ? 1 : 0) + (S.shop ? 2 : 0) + (S.pressInterest || 0) + (p.traits ? (50 - p.traits.loyal) / 25 : 0) + (p.rep || 0) / 25;
}

// Clubs at home that might buy you: good enough for you to want to go, not so good that you would not play.
export function domesticBuyers(S) {
  const ovr = overall(S.player);
  const me = clubView(S, S.clubId);
  return shuffle(nationalClubs(S, S.home).filter(c => !c.feeder && c.id !== me.id && c.str >= Math.max(me.str - 2, ovr - 7) && c.str <= ovr + 4));
}

// Clubs abroad, in one country or anywhere: about your club's level or better (or about your own level, when your
// club is well above you), and not so good that you would never play; clubs buy young players for the future, so
// at 21 or under you can aim a little higher. A league well below yours is only a thought late in a career. Best
// first, with some luck, the stronger leagues a little keener; across all countries, no more than two clubs from
// one country come before the rest, so interest comes from all over.
const leagueQ = c => { const T = CFG[c.code].tiers[c.t]; return T ? T.quality : CFG[c.code].tiers[CFG[c.code].tiers.length - 1].quality - 6; };
export function foreignBuyers(S, only = null) {
  const p = S.player, ovr = overall(p);
  const me = clubView(S, S.clubId);
  const lo = Math.min(Math.max(me.str - 3, ovr - 8), ovr - 3), hi = ovr + (p.age <= 21 ? 6 : 4);
  const myQ = leagueQ(me);
  const out = [];
  for (const { code } of PLAY_COUNTRIES) {
    if (code === S.home || (only && code !== only)) continue;
    for (const c of nationalClubs(S, code)) {
      if (c.feeder || c.str < lo || c.str > hi) continue;
      const q = leagueQ(c);
      if (q < myQ - 5 && p.age < 30) continue;
      out.push({ c, code: c.code, k: c.str + (q - myQ) * 0.3 + normal() * 3 });
    }
  }
  out.sort((a, b) => b.k - a.k);
  if (only) return out;
  const per = {}, first = [], rest = [];
  for (const x of out) { const h = homeOf(x.code); per[h] = (per[h] || 0) + 1; (per[h] <= 2 ? first : rest).push(x); }
  return [...first, ...rest];
}

// The countries an agent can be asked to look in, for the screens: every country but your own, by name.
export function destinations(S) {
  return PLAY_COUNTRIES.filter(c => c.code !== homeOf(S.home));
}

// A country's name as it reads after "in" or "to": the Netherlands, the Czech Republic.
const THE = new Set(['Czech Republic', 'Dominican Republic', 'Faroe Islands', 'Netherlands', 'Republic of Ireland', 'United Arab Emirates', 'United States and Canada']);
export function countryText(code) { const n = CFG[homeOf(code)].name; return THE.has(n) ? `the ${n}` : n; }
