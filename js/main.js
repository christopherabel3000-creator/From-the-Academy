// From the Academy: screens and flow.
import { seedRng, rngState } from './shared/rng.js';
import { play as playSound, unlock, setSound, soundOn } from './shared/sound.js';
import { NATIONS, NATION, ACADEMY_COUNTRIES, hasLeagues, randomName, parseNames, applyNames, buildCountry } from './world.js';
import { POSITIONS, POS_ORDER, BACKGROUNDS, FOCUS, INTENSITY, FREE_TIME, ATTRS, overall, skillWord, fullName } from './player.js';
import { newCareer, clubChoices, changeClub, playWeek, kickOff, afterMatch, seasonReview, verdict, nextSeason, table, clubName, myFixture, dateText, club } from './career.js';
import { runToNext, choose, scoreLine } from './match.js';
import { migrate, summer, askForMore, sign, declineAll, trialMatch, fallback, offerText, contractText, money } from './path.js';

const main = document.getElementById('main');
const nav = document.getElementById('nav');
const statusEl = document.getElementById('status');
let S = null;
let page = 'week';
let weekReport = null;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function say(t) { statusEl.textContent = ''; setTimeout(() => { statusEl.textContent = t; }, 50); }
function focusHeading() { const h = main.querySelector('h2'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); } }
function on(id, fn) { const el = document.getElementById(id); if (el) el.addEventListener('click', e => { unlock(); fn(e); }); }

// ---------- Saving ----------

const AUTO = 'fta-auto', SLOT = n => `fta-slot-${n}`, NAMES_KEY = 'fta-names', SOUND_KEY = 'fta-sound';
function store(key, val) { try { localStorage.setItem(key, val); return true; } catch { return false; } }
function fetchKey(key) { try { return localStorage.getItem(key); } catch { return null; } }
function serialise() { S.rng = rngState(); return JSON.stringify(S); }
function autosave() { if (S && !S.match) store(AUTO, serialise()); }
function loadFrom(text) {
  const data = JSON.parse(text);
  if (!data || data.v !== 1 || !data.player) throw new Error('Not a From the Academy save.');
  S = data;
  seedRng(S.rng || 1);
  if (S.namesText) applyNames(S.country, parseNames(S.namesText));
  migrate(S);
  page = 'week'; weekReport = null;
}
function slotLabel(n) {
  const t = fetchKey(SLOT(n));
  if (!t) return `Slot ${n}: empty`;
  try { const d = JSON.parse(t); return `Slot ${n}: ${d.player.first} ${d.player.last}, age ${d.player.age}, ${dateText(d.weeks[Math.min(d.week, d.weeks.length - 1)].date)}`; } catch { return `Slot ${n}: unreadable`; }
}

// ---------- Navigation ----------

const PAGES = [['week', 'This week'], ['player', 'Player'], ['club', 'Club'], ['news', 'News'], ['menu', 'Menu']];
function showNav(show) {
  nav.hidden = !show;
  if (!show) { nav.innerHTML = ''; return; }
  nav.innerHTML = `<ul>${PAGES.map(([k, n]) => `<li><button data-page="${k}" ${page === k ? 'aria-current="page"' : ''}>${n}</button></li>`).join('')}</ul>`;
  nav.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { unlock(); page = b.dataset.page; render(); }));
}

function render() {
  if (!S) return title();
  if (S.match) { showNav(false); return matchScreen(); }
  if (!S.clubChosen) { showNav(false); clubPickScreen(); return focusHeading(); }
  if (S.phase === 'decision') { showNav(false); decisionScreen(); return focusHeading(); }
  if (S.phase === 'trials') { showNav(false); trialsScreen(); return focusHeading(); }
  showNav(true);
  ({ week: weekScreen, player: playerScreen, club: clubScreen, news: newsScreen, menu: menuScreen })[page]();
  focusHeading();
}

// ---------- Title ----------

function title() {
  showNav(false);
  const auto = fetchKey(AUTO);
  let cont = '';
  if (auto) { try { const d = JSON.parse(auto); cont = `<button id="cont">Continue: ${esc(d.player.first)} ${esc(d.player.last)}, age ${d.player.age}</button>`; } catch { /* ignore */ } }
  main.innerHTML = `<h2>One player. One career.</h2>
  <p>Start as a fifteen-year-old in an academy and fight your way into the game.</p>
  <div class="actions">${cont}<button id="new">New career</button></div>
  <h3>Load a saved career</h3>
  <div class="actions">${[1, 2, 3].map(n => `<button data-slot="${n}" ${fetchKey(SLOT(n)) ? '' : 'disabled'}>${esc(slotLabel(n))}</button>`).join('')}</div>
  <div class="actions"><button id="how">How to play</button><button id="snd">Sound: ${soundOn() ? 'on' : 'off'}</button></div>`;
  on('cont', () => { loadFrom(auto); render(); });
  on('new', createScreen);
  on('how', howScreen);
  on('snd', () => { toggleSound(); title(); focusHeading(); });
  main.querySelectorAll('[data-slot]').forEach(b => b.addEventListener('click', () => { loadFrom(fetchKey(SLOT(b.dataset.slot))); render(); }));
  focusHeading();
}

function toggleSound() { setSound(!soundOn()); store(SOUND_KEY, soundOn() ? 'on' : 'off'); }

function howScreen() {
  main.innerHTML = `<h2>How to play</h2>
  <h3>Your week</h3>
  <p>Each week you choose a training focus, how hard to train, and what to do with your free time. Hard training and extra sessions make you grow faster but tire you and raise the risk of injury. Rest brings your fitness back. Schoolwork keeps your education on track, time with friends lifts your mood, and video study sharpens your reading of the game.</p>
  <h3>Your potential</h3>
  <p>There is no hidden ceiling. How good you become depends on your choices: training, rest, playing time, mood and how you handle setbacks, with a little luck.</p>
  <h3>Getting picked</h3>
  <p>You compete with a rival for your position. The coach picks on ability, form, fitness, mood and what he thinks of you. Good decisions in matches and hard work in training raise his opinion.</p>
  <h3>Match day</h3>
  <p>The match runs around you. At your key moments it stops and you choose what to do. Read the situation: the details in each moment make some choices smarter than others. Your skills, your fitness and a little luck decide what happens. After the match you get a rating out of 10.</p>
  <h3>Scholarship and your first contract</h3>
  <p>At the end of your first season the academy decides whether to offer you a two-year scholarship. In February of your second scholarship year comes decision day: a professional contract, or release in the summer. Other clubs that have been watching can make offers too. You can ask for a better professional offer once; the club may improve it or hold firm.</p>
  <p>If you are released, clubs invite you for trials. Each trial is one match, and you have time for three. If nothing comes of them, a club at the bottom will still take you so you can prove yourself.</p>
  <h3>Real names</h3>
  <p>The game uses made-up club and league names. You can load the Ninety Minutes real names list from the Menu, or before you start a new career.</p>
  <div class="actions"><button id="back">Back</button></div>`;
  on('back', () => (S ? render() : title()));
  focusHeading();
}

// ---------- New career ----------

function createScreen() {
  const nations = NATIONS.slice().sort((a, b) => a.name.localeCompare(b.name));
  const nm = randomName('ENG');
  let names = fetchKey(NAMES_KEY);
  main.innerHTML = `<h2>Create your player</h2>
  <form id="create">
  <label for="first">First name</label><input type="text" id="first" value="${esc(nm.first)}" autocomplete="off" required>
  <label for="last">Last name</label><input type="text" id="last" value="${esc(nm.last)}" autocomplete="off" required>
  <div class="actions"><button type="button" id="rnd">Random name for my nationality</button></div>
  <label for="nat">Nationality</label><select id="nat">${nations.map(n => `<option value="${n.code}" ${n.code === 'ENG' ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select>
  <label for="country">Academy country</label><select id="country">${ACADEMY_COUNTRIES.map(c => `<option value="${c.code}" ${c.code === 'ENG' ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
  <label for="pos">Position</label><select id="pos">${POS_ORDER.map(k => `<option value="${k}" ${k === 'ST' ? 'selected' : ''}>${POSITIONS[k].name}</option>`).join('')}</select>
  <label for="foot">Preferred foot</label><select id="foot"><option value="R">Right</option><option value="L">Left</option><option value="B">Both</option></select>
  <fieldset><legend>Starting background</legend>
  ${Object.entries(BACKGROUNDS).map(([k, b], i) => `<label class="radio"><input type="radio" name="bg" value="${k}" ${i === 0 ? 'checked' : ''}>${b.name}<span class="hint">${b.blurb}</span></label>`).join('')}
  </fieldset>
  <fieldset><legend>Real names</legend>
  <div id="namesbox">${names ? `<label class="radio"><input type="checkbox" id="usenames" checked>Use the real names list you loaded</label>` : '<p>Made-up names. Load a names list to use real clubs.</p>'}</div>
  <label for="namesfile">Choose a names list file</label><input type="file" id="namesfile" accept=".txt,text/plain">
  <label for="namestext">Or paste a names list</label><textarea id="namestext" rows="2"></textarea>
  <div class="actions"><button type="button" id="loadnames">Load names list</button><button type="button" id="realnames">Use the real names list</button></div>
  </fieldset>
  <label for="club">Academy club</label><select id="club"></select>
  <div class="actions"><button type="submit">Start my career</button><button type="button" id="back">Back</button></div>
  </form>`;
  const nat = document.getElementById('nat'), country = document.getElementById('country');
  const clubSel = document.getElementById('club');
  let world = null;
  let parsedNames = names ? parseNames(names) : null;
  const useNames = () => { const u = document.getElementById('usenames'); return !!(u && u.checked); };
  // The country is built here so you can see and choose its clubs.
  const buildWorld = () => { seedRng((Date.now() ^ (Math.random() * 1e9)) >>> 0); world = buildCountry(country.value); fillClubs(); };
  const fillClubs = () => {
    applyNames(world, useNames() ? parsedNames : null);
    const bg = main.querySelector('input[name=bg]:checked').value;
    const keep = clubSel.value;
    clubSel.innerHTML = `<option value="">Pick one for me</option>` + clubChoices(world, bg).map(L => `<optgroup label="${esc(L.name)}">${L.clubs.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</optgroup>`).join('');
    if ([...clubSel.options].some(o => o.value === keep)) clubSel.value = keep;
  };
  nat.addEventListener('change', () => { if (hasLeagues(nat.value) && country.value !== nat.value) { country.value = nat.value; buildWorld(); } });
  country.addEventListener('change', buildWorld);
  main.querySelectorAll('input[name=bg]').forEach(r => r.addEventListener('change', fillClubs));
  const hookNames = () => { const u = document.getElementById('usenames'); if (u) u.addEventListener('change', fillClubs); };
  hookNames();
  const takeNames = text => {
    const parsed = parseNames(text);
    if (!Object.keys(parsed).length) { say('No names found in that list.'); return; }
    names = text; parsedNames = parsed;
    store(NAMES_KEY, text);
    document.getElementById('namesbox').innerHTML = '<label class="radio"><input type="checkbox" id="usenames" checked>Use the real names list you loaded</label>';
    hookNames();
    fillClubs();
    say('Names loaded. The club list now uses real names.');
  };
  on('loadnames', async () => {
    const f = document.getElementById('namesfile').files[0];
    takeNames(f ? await f.text() : document.getElementById('namestext').value);
  });
  on('realnames', async () => { const t = await builtInNames(); if (t) takeNames(t); });
  buildWorld();
  on('rnd', () => { const r = randomName(nat.value); document.getElementById('first').value = r.first; document.getElementById('last').value = r.last; say(`${r.first} ${r.last}`); });
  on('back', title);
  document.getElementById('create').addEventListener('submit', e => {
    e.preventDefault(); unlock();
    const first = document.getElementById('first').value.trim() || nm.first;
    const last = document.getElementById('last').value.trim() || nm.last;
    const bg = main.querySelector('input[name=bg]:checked').value;
    const use = document.getElementById('usenames');
    S = newCareer({ first, last, nat: nat.value, country: country.value, pos: document.getElementById('pos').value, foot: document.getElementById('foot').value, bg, namesText: use && use.checked ? names : '', world, clubId: clubSel.value });
    page = 'week'; weekReport = null;
    autosave();
    render();
  });
  focusHeading();
}

// ---------- Choosing a club in a career started before clubs could be chosen ----------

function clubPickScreen() {
  const cur = club(S);
  const bg = S.player.bg;
  main.innerHTML = `<h2>Choose your academy club</h2>
  <p>You can now choose your club. You are at ${esc(cur.name)}. If you move, this season starts again from August at your new club; your skills stay as they are.</p>
  <label for="club">Academy club</label><select id="club"><option value="">Stay at ${esc(cur.name)}</option>${clubChoices(S.country, bg).map(L => `<optgroup label="${esc(L.name)}">${L.clubs.filter(c => c.id !== cur.id).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</optgroup>`).join('')}</select>
  <div class="actions"><button id="pick">Confirm</button></div>`;
  on('pick', () => {
    const moved = changeClub(S, document.getElementById('club').value);
    weekReport = null; page = 'week';
    autosave();
    render();
    say(moved ? `You join ${club(S).name}.` : `You stay at ${cur.name}.`);
  });
}

// ---------- This week ----------

const word = {
  cond: v => v >= 90 ? 'fresh' : v >= 75 ? 'fit' : v >= 60 ? 'a little tired' : v >= 45 ? 'tired' : 'exhausted',
  mor: v => v >= 80 ? 'delighted' : v >= 65 ? 'happy' : v >= 50 ? 'content' : v >= 35 ? 'low' : 'miserable',
  opinion: v => v >= 80 ? 'rates you very highly' : v >= 65 ? 'likes what he sees' : v >= 45 ? 'is watching you' : v >= 30 ? 'has doubts' : 'is not impressed',
  edu: v => v >= 75 ? 'excellent' : v >= 55 ? 'on track' : v >= 35 ? 'slipping' : 'poor',
};

function fixtureText(f) {
  const home = f.h === S.clubId;
  const opp = clubName(S, home ? f.a : f.h);
  return `${opp} (${home ? 'home' : 'away'})`;
}

function weekScreen() {
  if (S.seasonOver) return reviewScreen();
  const p = S.player;
  const w = S.weeks[S.week];
  const fix = myFixture(S);
  const next = (() => { for (let i = S.week; i < S.weeks.length; i++) { const f = myFixture(S, i); if (f) return { f, i }; } return null; })();
  let html = '';
  if (weekReport) html += weekReport;
  if (S.pending) {
    const P = S.pending;
    html += `<h2>Match day: ${esc(fixtureText(P.fix))}</h2><p>${esc(P.note)}</p><div class="actions"><button id="ko">${P.role === 'out' ? 'Follow the match' : 'Kick off'}</button></div>`;
    main.innerHTML = html;
    on('ko', () => { weekReport = null; kickOff(S); startMatch(); });
    return;
  }
  const opt = (obj, sel, filter = () => true) => Object.entries(obj).filter(([k, v]) => filter(k, v)).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.name}</option>`).join('');
  const gk = p.pos === 'GK';
  const focus = !gk && S.plan.focus === 'goalkeeping' ? 'position' : S.plan.focus;
  html += `<h2>Week of ${dateText(w.date)}</h2>
  <p>${fix ? `Match this week: ${esc(fixtureText(fix))}.` : next ? `No match this week. Next: ${esc(fixtureText(next.f))}, ${dateText(S.weeks[next.i].date)}.` : 'No more matches this season.'}</p>
  <p>You are ${word.cond(p.cond)} and ${word.mor(p.mor)}. Coach ${esc(S.coach)} ${word.opinion(p.opinion)}.${p.inj > 0 ? ` Injured: ${esc(p.injName)}, about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'} out.` : ''}</p>
  <form id="plan">
  ${p.inj > 0 ? '<p>Training is replaced by rehab while you are injured.</p>' : `<label for="focus">Training focus</label><select id="focus">${opt(FOCUS, focus, (k, v) => !v.gkOnly || gk)}</select>
  <label for="intensity">Training intensity</label><select id="intensity">${opt(INTENSITY, S.plan.intensity)}</select>`}
  <label for="free">Free time</label><select id="free">${opt(FREE_TIME, S.plan.free)}</select>
  <div class="actions"><button type="submit">${fix ? 'Train, then match day' : 'Play the week'}</button></div>
  </form>`;
  main.innerHTML = html;
  document.getElementById('plan').addEventListener('submit', e => {
    e.preventDefault(); unlock();
    const get = id => { const el = document.getElementById(id); return el ? el.value : S.plan[id]; };
    const rep = playWeek(S, { focus: get('focus'), intensity: get('intensity'), free: get('free') });
    weekReport = rep.length ? `<h2>The week</h2><ul>${rep.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : `<h2>The week</h2><p>A quiet week of training.</p>`;
    autosave();
    render();
  });
}

// ---------- Match ----------

let matchLog = [];
function matchScreen() { showMatch([]); }
function startMatch() {
  matchLog = [];
  const m = S.match;
  playSound('whistle');
  const intro = [{ t: `Kick-off: ${m.us} against ${m.them}${m.home ? ', at home' : ', away'}.` }];
  if (m.role === 'bench') intro.push({ t: 'You start on the bench.' });
  if (m.role === 'out') intro.push({ t: 'You watch from the stand.' });
  const lines = [...intro, ...runToNext(m)];
  showMatch(lines);
}

function showMatch(lines) {
  const m = S.match;
  matchLog.push(...lines.map(l => l.t));
  // Sounds for the newest lines, one after another.
  lines.filter(l => l.sound).forEach((l, i) => setTimeout(() => {
    if (l.sound === 'goalThem') playSound('goal', false); else playSound(l.sound, true);
  }, i * 900));
  const cur = m.current;
  let html = `<h2>${esc(m.us)} ${m.score[0]}, ${esc(m.them)} ${m.score[1]}</h2>
  <div id="story" tabindex="-1">${lines.map(l => `<p>${esc(l.t)}</p>`).join('')}${cur ? `<p><strong>${cur.minute}': ${esc(cur.text)}</strong></p>` : ''}</div>`;
  if (cur) html += `<div class="choices" role="group" aria-label="Your choice">${cur.choices.map(c => `<button data-c="${c.i}">${esc(c.label)}</button>`).join('')}</div>`;
  else html += `<div class="actions"><button id="ft">Match report</button></div>`;
  html += `<details><summary>Match log</summary><ol>${matchLog.map(t => `<li>${esc(t)}</li>`).join('')}</ol></details>`;
  main.innerHTML = html;
  main.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => {
    unlock();
    const out = choose(m, S.player, +b.dataset.c);
    const more = m.current ? [] : runToNext(m);
    showMatch([...out, ...more]);
  }));
  on('ft', matchReport);
  document.getElementById('story').focus();
}

function matchReport() {
  const m = S.match;
  const res = m.score[0] > m.score[1] ? 'won' : m.score[0] < m.score[1] ? 'lost' : 'drew';
  const head = `Full time: ${scoreLine(m)}. You ${res}.`;
  const trial = S.pending && S.pending.trial;
  const rep = afterMatch(S);
  autosave();
  if (trial) {
    main.innerHTML = `<h2>${esc(head)}</h2><ul>${rep.map(r => `<li>${esc(r)}</li>`).join('')}</ul><div class="actions"><button id="go">Continue</button></div>`;
    on('go', () => render());
    focusHeading();
    return;
  }
  weekReport = `<h2>${esc(head)}</h2>${rep.length ? `<ul>${rep.map(r => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}`;
  page = 'week';
  render();
}

// ---------- Season review ----------

function reviewScreen() {
  const r = seasonReview(S);
  main.innerHTML = `<h2>End of season ${r.year} to ${r.year + 1}</h2>
  <p>${esc(r.club)} finished ${ordinal(r.pos)} in the ${esc(r.league)}.</p>
  <dl class="facts">
  <dt>Appearances</dt><dd>${r.apps} (${r.starts} starts)</dd>
  <dt>Goals</dt><dd>${r.g} (expected ${r.xg})</dd>
  <dt>Assists</dt><dd>${r.ast} (expected ${r.xa})</dd>
  ${r.cs ? `<dt>Clean sheets</dt><dd>${r.cs}</dd>` : ''}
  <dt>Average rating</dt><dd>${r.avg ?? 'none'}</dd>
  <dt>Overall rating</dt><dd>${r.ovrFrom} to ${r.ovrTo}</dd>
  </dl>
  <p>${esc(verdict(r))}</p>
  <div class="actions"><button id="next">Continue to the summer</button></div>`;
  on('next', () => {
    const t = summer(S);
    if (t) { summerNote = t; autosave(); render(); return; }
    startNext();
  });
}

let summerNote = '';
// Into the next season, once the summer's business is done.
function startNext() {
  const from = club(S).name;
  nextSeason(S);
  const to = club(S).name;
  weekReport = `<h2>A new season</h2><p>You are ${S.player.age}. ${esc(contractText(S, S.contract))}.${from !== to ? ` A fresh start at ${esc(to)}.` : ''}</p>`;
  summerNote = '';
  autosave();
  render();
}
function afterBusiness() { if (S.seasonOver && !S.phase) startNext(); else { autosave(); render(); } }

// ---------- Offers ----------

function decisionScreen() {
  const kind = S.decisionKind;
  const title = kind === 'scholar' ? 'Scholarship decision' : kind === 'pro' ? 'Professional contract decision' : 'Contract decision';
  const offers = S.offers || [];
  const intro = summerNote || (kind === 'pro' ? '' : '');
  main.innerHTML = `<h2>${title}</h2>
  ${intro ? `<p>${esc(intro)}</p>` : ''}
  ${offers.length ? `<p>${offers.length === 1 ? 'You have one offer.' : `You have ${offers.length} offers.`}</p>
  <ul class="plain">${offers.map((o, i) => `<li><p>${esc(offerText(S, o))}${o.clubId === S.clubId ? ' (your club)' : ''}.</p>
  <div class="actions"><button data-sign="${i}">Sign</button>${o.asked || o.type === 'scholar' ? '' : `<button data-ask="${i}">Ask for more</button>`}</div></li>`).join('')}</ul>`
  : '<p>No club has made you an offer.</p>'}
  <div class="actions"><button id="decline">${offers.length ? 'Turn them all down' : 'Continue'}</button></div>`;
  main.querySelectorAll('[data-sign]').forEach(b => b.addEventListener('click', () => {
    const o = offers[+b.dataset.sign];
    const t = offerText(S, o);
    sign(S, o);
    addLogText(`Signed: ${t}.`);
    summerNote = '';
    afterBusiness();
    say(`Signed with ${club(S) && o.clubId === S.clubId ? club(S).name : t.split(':')[0]}.`);
  }));
  main.querySelectorAll('[data-ask]').forEach(b => b.addEventListener('click', () => {
    const r = askForMore(S, offers[+b.dataset.ask]);
    autosave();
    decisionScreen();
    say(r.text);
    const btn = main.querySelector(`[data-sign="${b.dataset.ask}"]`); if (btn) btn.focus();
  }));
  on('decline', () => {
    declineAll(S);
    summerNote = kind === 'pro' ? '' : 'You are released. Clubs have invited you for trials.';
    if (kind === 'pro') addLogText('You turned down a professional contract. You will be released in the summer.');
    afterBusiness();
  });
}
function addLogText(t) { S.log.unshift({ d: S.weeks[Math.min(S.week, S.weeks.length - 1)].date, t }); }

// ---------- Trials ----------

function trialsScreen() {
  const T = S.trials;
  const name = id => clubName(S, id);
  if (T.offer) {
    main.innerHTML = `<h2>Trial offer</h2><p>${esc(offerText(S, T.offer))}.</p>
    <div class="actions"><button id="acc">Sign</button>${T.left > 0 && T.invites.some(id => !T.done.includes(id)) ? '<button id="rej">Turn it down and keep trying</button>' : ''}</div>`;
    on('acc', () => { const t = offerText(S, T.offer); sign(S, T.offer); addLogText(`Signed after a trial: ${t}.`); summerNote = ''; afterBusiness(); });
    on('rej', () => { T.offer = null; autosave(); render(); });
    return;
  }
  const left = T.invites.filter(id => !T.done.includes(id));
  const what = T.kind === 'scholar' ? 'a scholarship' : 'a contract';
  if (!T.left || !left.length) {
    const t = fallback(S);
    addLogText(t);
    main.innerHTML = `<h2>Trials over</h2><p>${esc(t)}</p><div class="actions"><button id="go">Continue</button></div>`;
    on('go', () => { summerNote = ''; afterBusiness(); });
    return;
  }
  main.innerHTML = `<h2>Trials</h2>
  ${summerNote ? `<p>${esc(summerNote)}</p>` : ''}
  <p>You are looking for ${what}. You have time for ${T.left} more ${T.left === 1 ? 'trial' : 'trials'}. Each trial is one match.</p>
  <ul class="plain">${left.map(id => `<li><button data-trial="${id}">Trial at ${esc(name(id))} (${esc(S.country.levels[allLevel(id)].name)})</button></li>`).join('')}</ul>`;
  main.querySelectorAll('[data-trial]').forEach(b => b.addEventListener('click', () => {
    unlock();
    summerNote = '';
    S.pending = trialMatch(S, b.dataset.trial);
    kickOff(S);
    startMatch();
  }));
}
function allLevel(id) { return S.country.levels.findIndex(L => L.clubs.some(c => c.id === id)); }
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }

// ---------- Player ----------

function playerScreen() {
  const p = S.player;
  const o = overall(p);
  const s = p.season;
  const groups = p.pos === 'GK'
    ? [['Goalkeeping', ['ref', 'han', 'aer', 'kic']], ['Physical', ['pac', 'sta', 'str']], ['Mental', ['pos', 'cmp', 'vis', 'wor']], ['Technical', ['pas']]]
    : [['Physical', ['pac', 'sta', 'str']], ['Technical', ['pas', 'cro', 'dri', 'fin', 'hea']], ['Defending', ['tac', 'mar']], ['Mental', ['vis', 'pos', 'cmp', 'wor']]];
  const key = new Set(Object.keys(POSITIONS[p.pos].w));
  main.innerHTML = `<h2>${esc(fullName(p))}</h2>
  <dl class="facts">
  <dt>Age</dt><dd>${p.age}</dd>
  <dt>Position</dt><dd>${POSITIONS[p.pos].name}</dd>
  <dt>Foot</dt><dd>${{ R: 'Right', L: 'Left', B: 'Both' }[p.foot]}</dd>
  <dt>Nationality</dt><dd>${esc(NATION[p.nat] ? NATION[p.nat].name : p.nat)}</dd>
  <dt>Club</dt><dd>${esc(club(S).name)}</dd>
  <dt>Contract</dt><dd>${esc(contractText(S, S.contract))}</dd>
  ${S.nextContract ? `<dt>Next season</dt><dd>${esc(contractText(S, S.nextContract))}</dd>` : ''}
  ${S.releasedAtEnd ? '<dt>Next season</dt><dd>Released in the summer</dd>' : ''}
  <dt>Savings</dt><dd>${money(S, S.player.money || 0)}</dd>
  <dt>Overall</dt><dd>${o}, ${skillWord(o)} (${o - p.startOvr >= 0 ? '+' : ''}${o - p.startOvr} since you joined)</dd>
  <dt>Fitness</dt><dd>${word.cond(p.cond)}</dd>
  <dt>Mood</dt><dd>${word.mor(p.mor)}</dd>
  <dt>Coach</dt><dd>${esc(S.coach)} ${word.opinion(p.opinion)}</dd>
  <dt>Education</dt><dd>${word.edu(p.edu)}</dd>
  </dl>
  <h3>Skills</h3>
  <p>Key skills for your position are marked.</p>
  ${groups.map(([g, ks]) => `<table><caption>${g}</caption><thead><tr><th scope="col">Skill</th><th scope="col">Rating</th></tr></thead><tbody>${ks.map(k => `<tr><th scope="row">${ATTRS[k]}${key.has(k) ? ' (key)' : ''}</th><td>${Math.floor(p.a[k])}, ${skillWord(p.a[k])}</td></tr>`).join('')}</tbody></table>`).join('')}
  <h3>This season</h3>
  <p>${s.apps} appearances (${s.starts} starts), ${s.g} goals, ${s.ast} assists, expected goals ${s.xg.toFixed(1)}, expected assists ${s.xa.toFixed(1)}${s.apps ? `, average rating ${(s.rsum / s.apps).toFixed(2)}` : ''}.</p>
  ${p.career.length ? `<h3>Career</h3><table><thead><tr><th scope="col">Season</th><th scope="col">Club</th><th scope="col">Apps</th><th scope="col">Goals</th><th scope="col">Assists</th><th scope="col">Rating</th></tr></thead><tbody>${p.career.map(c => `<tr><th scope="row">${c.year}-${String(c.year + 1).slice(2)}</th><td>${esc(c.club)}</td><td>${c.apps}</td><td>${c.g}</td><td>${c.ast}</td><td>${c.avg ?? '-'}</td></tr>`).join('')}</tbody></table>` : ''}`;
}

// ---------- Club ----------

function clubScreen() {
  const rows = table(S);
  const games = [];
  S.weeks.forEach((w, i) => { const f = myFixture(S, i); if (f) games.push({ f, d: w.date }); });
  const r = S.rival;
  main.innerHTML = `<h2>${esc(club(S).name)} ${S.league.name.startsWith("Under-21") ? "Under-21s" : "Under-18s"}</h2>
  <p>Your rival for the ${POSITIONS[S.player.pos].name.toLowerCase()} spot: ${esc(r.first)} ${esc(r.last)}, ${r.age}, ${skillWord(r.r)}.</p>
  <table><caption>${esc(S.league.name)}</caption><thead><tr><th scope="col">Pos</th><th scope="col">Club</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead>
  <tbody>${rows.map((t, i) => `<tr${t.id === S.clubId ? ' class="mine"' : ''}><td>${i + 1}</td><th scope="row">${esc(clubName(S, t.id))}</th><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gd}</td><td>${t.pts}</td></tr>`).join('')}</tbody></table>
  <h3>Fixtures and results</h3>
  <ul class="plain">${games.map(({ f, d }) => { const home = f.h === S.clubId; const res = f.hs === null ? '' : `: ${home ? f.hs : f.as}-${home ? f.as : f.hs}`; return `<li>${dateText(d)}, ${esc(fixtureText(f))}${res}</li>`; }).join('')}</ul>`;
}

// ---------- News ----------

function newsScreen() {
  main.innerHTML = `<h2>News</h2><ul class="plain">${S.log.map(l => `<li>${dateText(l.d)}: ${esc(l.t)}</li>`).join('')}</ul>`;
}

// ---------- Menu ----------

function menuScreen() {
  main.innerHTML = `<h2>Menu</h2>
  <h3>Save</h3>
  <div class="actions">${[1, 2, 3].map(n => `<button data-save="${n}">Save to ${esc(slotLabel(n))}</button>`).join('')}</div>
  <h3>Save file</h3>
  <div class="actions"><button id="export">Copy save to clipboard</button></div>
  <label for="imp">Paste a save to load it</label><textarea id="imp" rows="3"></textarea>
  <div class="actions"><button id="import">Load pasted save</button></div>
  <h3>Scholarship and your first contract</h3>
  <p>At the end of your first season the academy decides whether to offer you a two-year scholarship. In February of your second scholarship year comes decision day: a professional contract, or release in the summer. Other clubs that have been watching can make offers too. You can ask for a better professional offer once; the club may improve it or hold firm.</p>
  <p>If you are released, clubs invite you for trials. Each trial is one match, and you have time for three. If nothing comes of them, a club at the bottom will still take you so you can prove yourself.</p>
  <h3>Real names</h3>
  <p>${S.namesText ? 'A real names list is in use.' : 'Made-up names are in use.'}</p>
  <label for="namesfile">Choose a names list file</label><input type="file" id="namesfile" accept=".txt,text/plain">
  <label for="namestext">Or paste a names list</label><textarea id="namestext" rows="3"></textarea>
  <div class="actions"><button id="realnames">Use the real names list</button><button id="loadnames">Load names list</button>${S.namesText ? '<button id="clearnames">Go back to made-up names</button>' : ''}</div>
  <h3>Game</h3>
  <div class="actions"><button id="snd">Sound: ${soundOn() ? 'on' : 'off'}</button><button id="how">How to play</button><button id="quit">Save and quit to title</button></div>`;
  main.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', () => { store(SLOT(b.dataset.save), serialise()); menuScreen(); say(`Saved to slot ${b.dataset.save}.`); }));
  on('export', async () => { try { await navigator.clipboard.writeText(serialise()); say('Save copied.'); } catch { say('Copying is not allowed here.'); } });
  on('import', () => { try { loadFrom(document.getElementById('imp').value); autosave(); render(); say('Save loaded.'); } catch (e) { say(e.message || 'That save could not be read.'); } });
  const takeNames = text => {
    const parsed = parseNames(text);
    if (!Object.keys(parsed).length) { say('No names found in that list.'); return; }
    S.namesText = text;
    store(NAMES_KEY, text);
    const n = applyNames(S.country, parsed);
    autosave();
    menuScreen();
    say(n ? `Names loaded: ${n} clubs renamed.` : 'Names loaded, but none are for your country.');
  };
  on('loadnames', async () => {
    const f = document.getElementById('namesfile').files[0];
    useList(f ? await f.text() : document.getElementById('namestext').value);
  });
  on('realnames', async () => { const t = await builtInNames(); if (t) useList(t); });
  on('clearnames', () => { S.namesText = ''; applyNames(S.country, null); autosave(); menuScreen(); say('Back to made-up names.'); });
  on('snd', () => { toggleSound(); menuScreen(); });
  on('how', howScreen);
  on('quit', () => { autosave(); S = null; title(); });
}

// The real names list that comes with the game (kept as a separate file, loaded only when asked for).
async function builtInNames() {
  try {
    const r = await fetch('names/real-names.txt', { cache: 'no-cache' });
    if (!r.ok) throw new Error();
    return await r.text();
  } catch { say('The real names list could not be loaded.'); return null; }
}

// ---------- Start ----------

if (fetchKey(SOUND_KEY) === 'off') setSound(false);
title();
