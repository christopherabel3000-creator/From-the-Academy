// The few date helpers the Ninety Minutes engines need (they live in Ninety Minutes' world.js).
export function dayNumber(y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / 86400000); }
export function seasonLabel(y) { return `${y}-${String((y + 1) % 100).padStart(2, '0')}`; }
// England in this game is simulated like every other country, so there is no full-detail country.
export const COUNTRY = { tiers: [{}] };
