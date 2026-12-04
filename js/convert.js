// A career saved before the real world of leagues and cups: the player, his contract, money, agent and history
// carry on in a newly built world, at the club of the same name (with real names) or a club of the same level.
import { prepareWorld, startSeason, addLog } from './career.js';
import { nationalClubs, bind, hasLeagues, CFG } from './game.js';
import { applyRealNames, parseNames } from './names.js';
import { overall } from './player.js';
import { newSeasonStats } from './player.js';

export function convertOldSave(old) {
  const code = old.country && hasLeagues(old.country.code) ? old.country.code : 'ENG';
  const world = prepareWorld(code);
  const S = { v: 3, world, home: code, namesText: old.namesText || '', log: [], history: old.history || [] };
  bind(S);
  if (S.namesText) applyRealNames(world, parseNames(S.namesText));
  const p = old.player;
  S.player = p;
  // The old club: by name, or a club at the same level of about the same strength.
  const oldClubs = old.country ? [...old.country.levels.flatMap(L => L.clubs), ...(old.country.feeder || [])] : [];
  const oc = oldClubs.find(c => c.id === old.clubId) || {};
  const all = nationalClubs(S, code).filter(c => !c.feeder);
  const byName = all.find(c => c.name === oc.name);
  const lvl = Math.max(0, Math.min(oc.level ?? 0, Math.max(...all.map(c => c.level))));
  const same = all.filter(c => c.level === lvl).sort((a, b) => Math.abs(a.str - (oc.str || 0)) - Math.abs(b.str - (oc.str || 0)));
  const club = byName || same[0] || all[0];
  S.clubId = club.key;
  p.birth = world.date - Math.round(p.age * 365.25) - 120;
  p.season = newSeasonStats(); p.seasonSr = newSeasonStats();
  p.money = p.money || 0;
  p.career = p.career || [];
  S.coach = old.coach || 'Smith';
  S.mgr = old.mgr || { name: 'Jones', opinion: 50 };
  S.ft = !!old.ft;
  S.loan = null;
  S.agent = old.agent || null;
  S.status = old.status || (p.age <= 15 ? 'schoolboy' : 'scholar');
  S.plan = old.plan || { focus: 'position', intensity: 'normal', free: 'rest' };
  S.clubChosen = true;
  startSeason(S);
  if (old.contract) {
    // Seasons left on the old contract carry over.
    const left = Math.max(1, (old.contract.end || old.year) - (old.year || 0) + 1);
    S.contract = { ...old.contract, clubId: S.clubId, start: S.year, end: S.year + left - 1 };
  } else S.contract = null;
  S.log = (old.log || []).slice(0, 100).map(l => ({ d: l.d > 1e7 ? Math.floor(l.d / 864e5) : world.date, t: l.t }));
  addLog(S, `Your career moves into the new world of real leagues, cups and continental competitions. You are at ${club.name}${CFG[code] ? ` in ${CFG[code].name}` : ''}. Your skills, contract, money and history come with you.`);
  void overall;
  return S;
}
