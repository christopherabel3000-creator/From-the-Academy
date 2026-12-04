// England as a results-level country for the Ninety Minutes league engine (lite.js): the real 2026-27 structure
// from england.js, with its play-off formats and the three English cups.
import { ENGLAND, TOWNS, BLOCKED_NAMES } from './england.js';

const T = ENGLAND.tiers;
const PO = {
  // Second Division (from 2026-27): 3rd to 8th. 5th v 8th and 6th v 7th one-off at the higher-placed club, then
  // two-legged semi-finals with 3rd and 4th, and a one-off final at the national stadium.
  efl6: { seeds: [3, 4, 5, 6, 7, 8], template: 'efl6', legs: [1, 2, 1], neutralFinal: true },
  efl3: { seeds: [3, 4, 5, 6], template: 'sf4', legs: [2, 1], neutralFinal: true },
  efl4: { seeds: [4, 5, 6, 7], template: 'sf4', legs: [2, 1], neutralFinal: true },
  // National Conference: 2nd to 7th; 4th v 7th and 5th v 6th, then 2nd and 3rd join; all one-off at the higher-placed club.
  nls6: { seeds: [2, 3, 4, 5, 6, 7], template: 'qf6', legs: [1, 1, 1] },
};

export const ENGLAND_LITE = {
  code: 'ENG', name: 'England', conf: 'Europe', start: [8, 8], end: [5, 23],
  tiers: [
    { name: T[0].name, size: 20, down: 3, quality: T[0].quality, spread: T[0].spread, start: [8, 22], end: [5, 23] },
    { name: T[1].name, size: 24, up: 2, down: 3, po: PO.efl6, quality: T[1].quality, spread: T[1].spread, end: [5, 1] },
    { name: T[2].name, size: 24, up: 2, down: 4, po: PO.efl3, quality: T[2].quality, spread: T[2].spread, end: [5, 1] },
    { name: T[3].name, size: 24, up: 3, down: 2, po: PO.efl4, quality: T[3].quality, spread: T[3].spread, end: [5, 1] },
    { name: T[4].name, size: 24, up: 1, down: 4, po: PO.nls6, quality: T[4].quality, spread: T[4].spread, end: [4, 25] },
  ],
  feeder: { size: ENGLAND.feederSize, quality: ENGLAND.feederQuality },
  cups: [
    { name: 'English Cup', final: [5, 15] },
    { name: 'League Cup', final: [3, 21], levels: [0, 1, 2, 3], noET: true, twoLegSemis: true },
    { name: 'National Trophy', final: [5, 9], levels: [4, 5], noET: true },
  ],
  suffix: ['{T} Town', '{T} United', '{T} Athletic', '{T} Rovers', '{T} Wanderers', '{T} Albion', '{T} Borough', '{T} Rangers',
    '{T} Sporting', '{T} Harriers', '{T} Corinthians', '{T} Olympic', '{T} Victoria', '{T} Swifts', '{T} Park', '{T} Vale', '{T} Trinity', 'AFC {T}', 'FC {T}'],
  blocked: [...BLOCKED_NAMES].join('|'),
  towns: TOWNS.map(t => ({ name: t.name, lat: t.lat, lon: t.lon, w: t.w || 1 })),
};
