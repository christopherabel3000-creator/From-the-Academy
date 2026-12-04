// The senior game: every league in your country, played on the country's real calendar, with tables,
// promotion and relegation (including a play-off place where the level has play-offs) and the feeder pool below.
import { rand, normal, shuffle, chance } from './shared/rng.js';
import { allClubs, assignGroups } from './world.js';
import { quickResult } from './match.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Season dates: the first Saturday on or after the start date, to the end date (the next year if it runs over New Year).
export function seasonDates(country, year) {
  const [sm, sd] = country.cal.start, [em, ed] = country.cal.end;
  const start = new Date(Date.UTC(year, sm - 1, sd));
  while (start.getUTCDay() !== 6) start.setUTCDate(start.getUTCDate() + 1);
  const end = new Date(Date.UTC(em < sm ? year + 1 : year, em - 1, ed));
  const weeks = Math.max(20, Math.floor((end - start) / (7 * 864e5)) + 1);
  return { start: start.getTime(), weeks, spans: em < sm };
}
export function spansYears(country) { return country.cal.end[0] < country.cal.start[0]; }
export function seasonLabel(country, year) { return spansYears(country) ? `${year}-${String(year + 1).slice(2)}` : `${year}`; }

// Round robin (circle method), each pair meeting rr times, home and away alternating.
export function roundRobin(ids, rr = 2) {
  const t = ids.slice();
  if (t.length % 2) t.push(null);
  const n = t.length;
  const base = [];
  for (let r = 0; r < n - 1; r++) {
    const games = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a !== null && b !== null) games.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    base.push(games);
    t.splice(1, 0, t.pop());
  }
  const out = [];
  for (let k = 0; k < rr; k++) out.push(...base.map(g => g.map(([a, b]) => (k % 2 ? [b, a] : [a, b]))));
  return out;
}

const newRow = () => ({ p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 });

const toGames = rounds => rounds.map(gs => gs.map(([h, a]) => ({ h, a, hs: null, as: null })));
// Spread the rounds over the season; when there are more rounds than weekends, some weeks have a midweek round.
const spread = (rounds, W) => rounds.map((_, r) => Math.min(W - 1, Math.floor(r * W / rounds.length)));

// Tables are kept per group; a schedule can cover a whole level (closed leagues whose divisions play each other).
export function startSenior(S) {
  const country = S.country;
  const W = S.weeks.length;
  const groups = [], scheds = [];
  const table = ids => Object.fromEntries(ids.map(id => [id, newRow()]));
  country.levels.forEach((L, li) => {
    const byGroup = L.groups.map((g, gi) => shuffle(L.clubs.filter(c => (c.group || 0) === gi).map(c => c.id)));
    byGroup.forEach((ids, gi) => { if (ids.length >= 2) groups.push({ level: li, group: gi, ids, table: table(ids) }); });
    if (L.groups.length > 1 && L.groups.some(g => g.fixed)) {
      // Divisions of a closed league: everyone plays everyone once, and the clubs in a division meet once more.
      const all = byGroup.flat();
      const inside = byGroup.map(ids => roundRobin(ids, 1));
      const extra = [];
      const depth = Math.max(...inside.map(r => r.length));
      for (let r = 0; r < depth; r++) extra.push(inside.flatMap(rs => (rs[r] || []).map(([h, a]) => [a, h])));
      const rounds = shuffle([...roundRobin(all, 1), ...extra]);
      scheds.push({ ids: all, rounds: toGames(rounds), week: spread(rounds, W) });
    } else {
      byGroup.forEach(ids => {
        if (ids.length < 2) return;
        const rounds = roundRobin(ids, L.rr || 2);
        scheds.push({ ids, rounds: toGames(rounds), week: spread(rounds, W) });
      });
    }
  });
  // The feeder clubs below the last level play in regional leagues of about twenty, north to south.
  const feed = (country.feeder || []).slice().sort((a, b) => (b.lat || 0) - (a.lat || 0));
  if (feed.length >= 4) {
    const k = Math.max(1, Math.round(feed.length / 20));
    const per = Math.ceil(feed.length / k);
    for (let gi = 0; gi < k; gi++) {
      const ids = shuffle(feed.slice(gi * per, (gi + 1) * per).map(c => c.id));
      if (ids.length < 2) continue;
      groups.push({ level: country.levels.length, group: gi, feeder: true, of: k, ids, table: table(ids) });
      const rounds = roundRobin(ids, 2);
      scheds.push({ ids, rounds: toGames(rounds), week: spread(rounds, W) });
    }
  }
  S.sen = { groups, scheds };
}

const REGIONS = { 1: [''], 2: ['North', 'South'], 3: ['North', 'Central', 'South'], 4: ['North', 'Midlands', 'South West', 'South East'] };
export function groupName(S, G) {
  if (G.feeder) { const r = (REGIONS[G.of] || [])[G.group]; return `Regional League${G.of > 1 ? (r ? ` ${r}` : ` ${G.group + 1}`) : ''}`; }
  const L = S.country.levels[G.level];
  return L.groups.length > 1 ? `${L.name}, ${L.groups[G.group].name}` : L.name;
}

export function groupOf(S, clubId) { return S.sen.groups.find(G => G.ids.includes(clubId)); }
const schedOf = (S, clubId) => S.sen.scheds.find(X => X.ids.includes(clubId));

// Your club's senior fixtures in a week, in order.
export function clubGamesInWeek(S, clubId, week) {
  const X = schedOf(S, clubId);
  if (!X) return [];
  const out = [];
  X.rounds.forEach((games, r) => { if (X.week[r] === week) { const g = games.find(x => x.h === clubId || x.a === clubId); if (g) out.push(g); } });
  return out;
}

export function clubSchedule(S, clubId) {
  const X = schedOf(S, clubId);
  if (!X) return [];
  const out = [];
  X.rounds.forEach((games, r) => { const g = games.find(x => x.h === clubId || x.a === clubId); if (g) out.push({ g, week: X.week[r] }); });
  return out;
}

export function record(T, g) {
  const H = T[g.h], A = T[g.a];
  if (H) { H.p++; H.gf += g.hs; H.ga += g.as; if (g.hs > g.as) { H.w++; H.pts += 3; } else if (g.hs < g.as) H.l++; else { H.d++; H.pts++; } }
  if (A) { A.p++; A.gf += g.as; A.ga += g.hs; if (g.as > g.hs) { A.w++; A.pts += 3; } else if (g.as < g.hs) A.l++; else { A.d++; A.pts++; } }
}

// A senior result goes into each club's own group table (they can differ when divisions play each other).
export function recordSenior(S, g) {
  const a = groupOf(S, g.h), b = groupOf(S, g.a);
  if (a) record(a.table, g);
  if (b && b !== a) record(b.table, g);
}

// Play every senior game of the week not already played.
export function simSeniorWeek(S, week) {
  const str = id => S.strOf[id];
  for (const X of S.sen.scheds) {
    X.rounds.forEach((games, r) => {
      if (X.week[r] !== week) return;
      for (const g of games) {
        if (g.hs !== null) continue;
        [g.hs, g.as] = quickResult(str(g.h), str(g.a));
        recordSenior(S, g);
      }
    });
  }
}

export function sortTable(T, nameOf) {
  return Object.entries(T).map(([id, r]) => ({ id, ...r, gd: r.gf - r.ga }))
    .sort((a, b) => b.pts - a.pts || b.gd - a.gd || b.gf - a.gf || nameOf(a.id).localeCompare(nameOf(b.id)));
}

// ---------- End of season: promotion and relegation ----------

// Returns news lines (champions, and anything about your club).
export function rollover(S, myId, nameOf) {
  const country = S.country;
  const L = country.levels;
  const news = [];
  const ranked = li => S.sen.groups.filter(G => G.level === li).map(G => sortTable(G.table, nameOf));
  // Champions of each level (or each group).
  L.forEach((lv, li) => ranked(li).forEach((rows, gi) => {
    if (!rows.length) return;
    const where = lv.groups.length > 1 ? `${lv.name}, ${lv.groups[gi].name}` : lv.name;
    if (li === 0 || rows[0].id === myId) news.push(`${nameOf(rows[0].id)} are champions of the ${where}.`);
  }));
  const club = id => allClubs(country).find(c => c.id === id);
  const moves = [];
  for (let li = 0; li < L.length; li++) {
    const lv = L[li];
    if (lv.closed) continue;
    const below = li + 1 < L.length ? L[li + 1] : null;
    if (below && below.closed) continue;
    const tables = ranked(li);
    const nGroups = tables.length || 1;
    const down = (lv.down || 0) * (nGroups > 1 ? nGroups : 1);
    if (!down) continue;
    // Relegated: the bottom places (per group when the level has groups).
    const relegated = [];
    tables.forEach(rows => rows.slice(rows.length - (nGroups > 1 ? lv.down : down)).forEach(r => relegated.push(r.id)));
    let promoted = [];
    if (below) {
      const bt = ranked(li + 1);
      // Candidates in order: group winners, then second places, and so on (points per game between groups).
      const cands = [];
      const depth = Math.max(...bt.map(r => r.length));
      for (let pos = 0; pos < depth; pos++) {
        bt.map(rows => rows[pos]).filter(Boolean).sort((a, b) => b.pts / Math.max(1, b.p) - a.pts / Math.max(1, a.p)).forEach(r => cands.push(r.id));
      }
      promoted = cands.slice(0, relegated.length);
      // A play-off decides the last place: the next clubs fight it out.
      if (below.po && relegated.length >= 1) {
        const pool = cands.slice(relegated.length - 1, relegated.length + 3);
        const w = pool.map(id => Math.exp(S.strOf[id] / 6) * (0.6 + rand()));
        const win = pool[w.indexOf(Math.max(...w))];
        promoted = [...promoted.slice(0, relegated.length - 1), win];
        if (pool.includes(myId)) news.push(win === myId ? `${nameOf(myId)} win the play-offs!` : `${nameOf(myId)} lose in the play-offs.`);
      }
    } else if (country.feeder && country.feeder.length) {
      // Up from the regional leagues: the winners first, then the best runners-up.
      const ft = S.sen.groups.filter(G => G.feeder).map(G => sortTable(G.table, nameOf));
      const cands = [];
      for (let pos = 0; pos < 25; pos++) ft.map(rows => rows[pos]).filter(Boolean).sort((a, b) => b.pts / Math.max(1, b.p) - a.pts / Math.max(1, a.p)).forEach(r => cands.push(r.id));
      promoted = cands.length ? cands.slice(0, relegated.length) : country.feeder.slice().sort((a, b) => (b.str + normal() * 2) - (a.str + normal() * 2)).slice(0, relegated.length).map(c => c.id);
    }
    moves.push({ li, relegated, promoted });
  }
  for (const { li, relegated, promoted } of moves) {
    for (const id of relegated) {
      const c = club(id);
      c.level = li + 1;
      if (id === myId) news.push(`${nameOf(id)} are relegated.`);
    }
    for (const id of promoted) {
      const c = club(id);
      c.level = li;
      c.str += 1.5;
      if (id === myId) news.push(`${nameOf(id)} are promoted!`);
    }
  }
  // Rebuild the level lists (and the feeder pool).
  const every = allClubs(country);
  L.forEach((lv, li) => { lv.clubs = every.filter(c => c.level === li); });
  country.feeder = every.filter(c => c.level >= L.length);
  // Strengths drift towards their new level; regional groups are redrawn.
  L.forEach(lv => {
    lv.clubs.forEach(c => { c.str = Math.round(clamp(c.str + (lv.quality - c.str) * 0.2 + normal() * 1.2, lv.quality - 2.5 * lv.spread, lv.quality + 2.5 * lv.spread) * 10) / 10; });
    if (lv.groups.length > 1 && !lv.groups.some(g => g.fixed)) assignGroups(lv.clubs, lv.groups);
    else if (lv.groups.length === 1) lv.clubs.forEach(c => { c.group = 0; });
    lv.clubs.sort((a, b) => b.str - a.str);
  });
  if (country.feederQuality) country.feeder.forEach(c => { c.str = Math.round((c.str + (country.feederQuality - c.str) * 0.3 + normal()) * 10) / 10; });
  return news;
}
