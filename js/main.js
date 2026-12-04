// From the Academy: screens and flow.
import { seedRng, rngState } from './shared/rng.js';
import { play as playSound, unlock, setSound, soundOn } from './shared/sound.js';
import { NATIONS, NATION, ACADEMY_COUNTRIES, hasLeagues, randomName, parseNames, applyNames, buildCountry } from './world.js';
import { POSITIONS, POS_ORDER, BACKGROUNDS, FOCUS, INTENSITY, FREE_TIME, ATTRS, overall, skillWord, fullName } from './player.js';
import { moveNow, newCareer, clubChoices, changeClub, playWeek, kickOff, afterMatch, seasonReview, verdict, nextSeason, table, clubName, myFixture, dateText, club, upgradeSave, seniorClub, groupOf, seniorTable, loanWindowOpen, askLoan, takeLoan, summerLoan, seasonLabel, clubById } from './career.js';
import { clubSchedule, groupName } from './senior.js';
import { runToNext, choose, scoreLine } from './match.js';
import { migrate, summer, negotiate, sign, declineAll, trialMatch, fallback, offerText, contractText, money, PROMISES } from './path.js';
import { agentList, hireAgent, fireAgent, agentText, myValue, yearsLeft, openWindow, shopAround, setRequest, acceptMove, askNewContract, signRenewal, checkPromise } from './transfers.js';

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
  upgradeSave(S);
  migrate(S);
  page = 'week'; weekReport = null;
}
function slotLabel(n) {
  const t = fetchKey(SLOT(n));
  if (!t) return `Slot ${n}: empty`;
  try { const d = JSON.parse(t); return `Slot ${n}: ${d.player.first} ${d.player.last}, age ${d.player.age}, ${dateText(d.weeks[Math.min(d.week, d.weeks.length - 1)].date)}`; } catch { return `Slot ${n}: unreadable`; }
}

// ---------- Navigation ----------

const PAGES = [['week', 'This week'], ['player', 'Player'], ['career', 'Career'], ['club', 'Club'], ['tables', 'Tables'], ['news', 'News'], ['menu', 'Menu']];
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
  if (talks) { showNav(false); talksScreen(); return focusHeading(); }
  if (S.phase === 'window') { showNav(false); windowScreen(); return focusHeading(); }
  if (S.phase === 'decision') { showNav(false); decisionScreen(); return focusHeading(); }
  if (S.phase === 'trials') { showNav(false); trialsScreen(); return focusHeading(); }
  if (S.phase === 'loan' || S.loanOffers) { showNav(false); loanScreen(); return focusHeading(); }
  showNav(true);
  ({ week: weekScreen, player: playerScreen, career: careerScreen, club: clubScreen, tables: tablesScreen, news: newsScreen, menu: menuScreen })[page]();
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
  <h3>The first team</h3>
  <p>Your club's first team plays in the real league system of your country, on its real calendar, against every other club, with promotion and relegation (and play-offs where the level has them). When you are close to the first team's level, the manager calls you up to the squad. From then on he picks you, puts you on the bench or leaves you out each match, judging you against your first-team rival. When you are not in the matchday squad, you drop down to the youth side to keep your sharpness. The Tables page shows every league.</p>
  <h3>Loans</h3>
  <p>In the mid-season window you can ask to go out on loan to finish the season with another club. A manager who sees you as a regular will say no. In the summer the club may suggest a season-long loan. Playing well on loan raises your own manager's opinion of you when you return.</p>
  <h3>Agents, contracts and transfers</h3>
  <p>The Career page shows your contract, your market value and your savings. An agent takes a cut of your wages; a better agent gets you better terms, more interest from clubs, and can go looking for a club for you when the window is open.</p>
  <p>Transfer windows open mid-season and in the summer. Clubs bid for you, at home and (in the summer) abroad, and your club accepts or turns each bid down. A release clause forces your club's hand. When a bid is accepted you talk terms: ask for a higher wage, a longer or shorter contract, a bigger signing bonus, a release clause, or a promised role. Every request makes the next one harder, and a club that runs out of patience walks away; your own club just gives its final word. You can ask your club for a new contract once a season, or hand in a transfer request, which makes the club more willing to sell but costs you the manager's goodwill.</p>
  <p>A promised role is checked at the end of the season against your first-team starts. If the club breaks its word you are unhappy, and other clubs know it. Moving to a country with a different language takes a few months to settle in.</p>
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

function fixtureText(f, us = S.clubId) {
  const home = f.h === us;
  const opp = clubName(S, home ? f.a : f.h);
  return `${opp} (${home ? 'home' : 'away'})`;
}
function nextSenior() {
  const sc = seniorClub(S);
  if (!sc) return null;
  const n = clubSchedule(S, sc).find(x => x.week >= S.week && x.g.hs === null);
  return n ? `${clubName(S, sc)} next play ${fixtureText(n.g, sc)}, ${dateText(S.weeks[n.week].date)}.` : null;
}
function nextYouth() {
  if (!S.league) return null;
  for (let i = S.week; i < S.weeks.length; i++) { const f = myFixture(S, i); if (f && f.hs === null) return `Youth side next: ${fixtureText(f)}, ${dateText(S.weeks[i].date)}.`; }
  return null;
}
function statusLine() {
  if (S.loan) return `On loan at ${clubName(S, S.loan.clubId)}. Manager ${S.loan.mgr} ${word.opinion(S.loan.opinion)}.`;
  if (S.ft) return `In the first-team squad at ${clubName(S, S.clubId)}. Manager ${S.mgr.name} ${word.opinion(S.mgr.opinion)}.`;
  return `Youth coach ${S.coach} ${word.opinion(S.player.opinion)}.`;
}

function weekScreen() {
  if (S.seasonOver) return reviewScreen();
  const p = S.player;
  const w = S.weeks[S.week];
  let html = '';
  if (weekReport) html += weekReport;
  if (S.pending) {
    const P = S.pending;
    const label = P.kind === 'senior' ? `${clubName(S, P.clubId)} first team` : `${clubName(S, P.clubId)} youth side`;
    html += `<h2>Match day, ${esc(label)}: ${esc(fixtureText(P.fix, P.clubId))}</h2><p>${esc(P.note)}</p><div class="actions"><button id="ko">Kick off</button></div>`;
    main.innerHTML = html;
    on('ko', () => { weekReport = null; kickOff(S); startMatch(); });
    return;
  }
  const opt = (obj, sel, filter = () => true) => Object.entries(obj).filter(([k, v]) => filter(k, v)).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.name}</option>`).join('');
  const gk = p.pos === 'GK';
  const focus = !gk && S.plan.focus === 'goalkeeping' ? 'position' : S.plan.focus;
  html += `<h2>Week of ${dateText(w.date)}</h2>
  <p>${[nextSenior(), nextYouth()].filter(Boolean).map(esc).join(' ') || 'No more matches this season.'}</p>
  <p>You are ${word.cond(p.cond)} and ${word.mor(p.mor)}. ${esc(statusLine())}${p.inj > 0 ? ` Injured: ${esc(p.injName)}, about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'} out.` : ''}</p>
  ${canAskLoan() ? '<div class="actions"><button type="button" id="askloan">Ask to go out on loan</button></div>' : ''}
  <form id="plan">
  ${p.inj > 0 ? '<p>Training is replaced by rehab while you are injured.</p>' : `<label for="focus">Training focus</label><select id="focus">${opt(FOCUS, focus, (k, v) => !v.gkOnly || gk)}</select>
  <label for="intensity">Training intensity</label><select id="intensity">${opt(INTENSITY, S.plan.intensity)}</select>`}
  <label for="free">Free time</label><select id="free">${opt(FREE_TIME, S.plan.free)}</select>
  <div class="actions"><button type="submit">Play the week</button></div>
  </form>`;
  main.innerHTML = html;
  on('askloan', () => { const r = askLoan(S); autosave(); weekReport = `<h2>Loan</h2><p>${esc(r.text)}</p>`; render(); });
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

function statsList(x) {
  return `<dt>Appearances</dt><dd>${x.apps} (${x.starts} starts)</dd>
  <dt>Goals</dt><dd>${x.g} (expected ${x.xg})</dd>
  <dt>Assists</dt><dd>${x.ast} (expected ${x.xa})</dd>
  ${x.cs ? `<dt>Clean sheets</dt><dd>${x.cs}</dd>` : ''}
  <dt>Average rating</dt><dd>${x.avg ?? 'none'}</dd>`;
}
function reviewScreen() {
  const r = seasonReview(S);
  const sr = r.senior;
  main.innerHTML = `<h2>End of season ${r.label}</h2>
  ${sr.apps || seniorClub(S) ? `<h3>First team${sr.loan ? ' (on loan)' : ''}</h3>
  <p>${esc(sr.club)} finished ${ordinal(sr.pos)} in the ${esc(sr.league)}.</p>
  <dl class="facts">${statsList(sr)}</dl>` : ''}
  ${r.youth && r.youth.apps ? `<h3>Youth side</h3><p>${esc(r.club)} finished ${ordinal(r.youth.pos)} in the ${esc(r.youth.league)}.</p><dl class="facts">${statsList(r.youth)}</dl>` : ''}
  <p>Overall rating: ${r.ovrFrom} to ${r.ovrTo}. ${esc(verdict(r))}</p>
  <div class="actions"><button id="next">Continue to the summer</button></div>`;
  on('next', () => {
    const pr = checkPromise(S);
    if (pr) addLogText(pr);
    const t = summer(S);
    if (t) { summerNote = t; autosave(); render(); return; }
    startNext();
  });
}

let summerNote = '';
// Into the next season, once the summer's business is done (contracts, then a possible loan).
function startNext() {
  if (!S.windowDone) {
    S.windowDone = true;
    windowNews = openWindow(S, true);
    if (S.bids && S.bids.length) { S.phase = 'window'; autosave(); render(); return; }
  }
  if (!S.summerLoanDone) {
    S.summerLoanDone = true;
    if (summerLoan(S)) { autosave(); render(); return; }
  }
  const from = club(S).name;
  const news = nextSeason(S);
  S.summerLoanDone = false;
  S.windowDone = false;
  const to = club(S).name;
  weekReport = `<h2>A new season</h2>${news.length ? `<ul>${news.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}<p>You are ${S.player.age}. ${esc(contractText(S, S.contract))}.${from !== to ? ` A fresh start at ${esc(to)}.` : ''}${S.loan ? ` This season you are on loan at ${esc(clubName(S, S.loan.clubId))}.` : ''}${S.ft && !S.loan ? ' You are in the first-team squad.' : ''}</p>`;
  summerNote = '';
  autosave();
  render();
}
function afterBusiness() { if (S.seasonOver && !S.phase) startNext(); else { autosave(); render(); } }

// ---------- Transfers and contract talks ----------

let windowNews = [];
let talks = null; // { offer, sign(), back(), then() }

function bidsHtml() {
  const bids = S.bids || [];
  return bids.length ? `<ul class="plain">${bids.map((b, i) => `<li>${esc(b.clubName)}${b.abroadName ? ` (${esc(b.abroadName)})` : ''}: bid ${esc(money(S, b.fee))}, ${b.accepted ? (b.offer && !b.offer.gone ? `accepted. <button data-terms="${i}">Talk terms with ${esc(b.clubName)}</button>` : 'accepted, but they have walked away.') : 'turned down by your club.'}</li>`).join('')}</ul>` : '<p>No bids so far.</p>';
}
function hookBids(summerTime) {
  main.querySelectorAll('[data-terms]').forEach(btn => btn.addEventListener('click', () => {
    const b = S.bids[+btn.dataset.terms];
    talks = {
      offer: b.offer,
      sign: () => {
        if (summerTime) { const t = acceptMove(S, b); addLogText(t); S.phase = null; say(t); }
        else { const t = moveNow(S, b); say(t); weekReport = `<h2>Transfer</h2><p>${esc(t)}</p>`; page = 'week'; }
      },
      back: () => {},
      then: summerTime ? afterBusiness : () => { autosave(); render(); },
    };
    render();
  }));
}

function windowScreen() {
  main.innerHTML = `<h2>The summer transfer window</h2>
  ${windowNews.length ? `<ul>${windowNews.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
  <h3>Bids</h3>${bidsHtml()}
  <div class="actions">${S.agent && !S.shopDone ? '<button id="shop">Ask your agent to find a club</button>' : ''}<button id="done">Close the window and stay</button></div>`;
  hookBids(true);
  on('shop', () => { const t = shopAround(S, true); windowNews = [t]; autosave(); windowScreen(); focusHeading(); });
  on('done', () => { S.phase = null; S.bids = []; S.foreign = null; startNext(); });
}

function talksScreen() {
  const o = talks.offer;
  const done = o.gone;
  main.innerHTML = `<h2>Contract talks</h2>
  <p>${esc(offerText(S, o))}.</p>
  ${S.agent ? `<p>Your agent, ${esc(S.agent.name)}, is in the room.</p>` : ''}
  ${done ? '<p>They have withdrawn the offer.</p>' : `<div class="actions"><button id="tsign">Sign</button></div>
  ${o.patience > 0 && o.type === 'pro' ? `<div class="actions">
  <button data-n="wage">Ask for a higher wage</button>
  <button data-n="years">Ask for a longer contract</button>
  ${o.years > 1 ? '<button data-n="shorter">Ask for a shorter contract</button>' : ''}
  <button data-n="bonus">Ask for a bigger signing bonus</button>
  ${o.clause ? '' : '<button data-n="clause">Ask for a release clause</button>'}
  ${o.promise === 'star' ? '' : `<button data-n="promise">Ask to be promised the role of ${PROMISES[{ null: 'rotation', rotation: 'key', key: 'star' }[o.promise] || 'star']}</button>`}
  </div>` : o.type === 'pro' ? '<p>This is their final offer.</p>' : ''}`}
  <div class="actions"><button id="tback">${done ? 'Back' : 'Walk away for now'}</button></div>`;
  on('tsign', () => { const T = talks; talks = null; T.sign(); T.then(); });
  on('tback', () => { const T = talks; talks = null; T.back(); autosave(); render(); });
  main.querySelectorAll('[data-n]').forEach(b => b.addEventListener('click', () => {
    const r = negotiate(S, o, b.dataset.n);
    autosave();
    talksScreen();
    say(r.text);
    const sgn = document.getElementById('tsign'); if (sgn) sgn.focus(); else focusHeading();
  }));
}

function careerScreen() {
  const p = S.player;
  const pro = S.contract && S.contract.type === 'pro';
  const windowOpen = !S.seasonOver && loanWindowOpen(S);
  const agents = agentList(S);
  main.innerHTML = `<h2>Career</h2>
  <dl class="facts">
  <dt>Contract</dt><dd>${esc(contractText(S, S.contract))}</dd>
  ${pro ? `<dt>Seasons left</dt><dd>${yearsLeft(S)}</dd><dt>Market value</dt><dd>${esc(money(S, myValue(S)))}</dd>` : ''}
  <dt>Savings</dt><dd>${esc(money(S, p.money || 0))}</dd>
  <dt>Agent</dt><dd>${S.agent ? esc(agentText(S.agent)) : 'None'}</dd>
  ${S.request ? '<dt>Transfer request</dt><dd>In</dd>' : ''}
  ${S.broken ? '<dt>Promise</dt><dd>Broken by the club</dd>' : ''}
  ${S.settle > 0 ? '<dt>Settling in</dt><dd>Still adjusting to the new country</dd>' : ''}
  </dl>
  ${pro ? `<h3>Transfer window</h3>
  ${windowOpen ? `<p>The mid-season window is open.</p>${bidsHtml()}${S.agent && !S.shopDone && !S.loan ? '<div class="actions"><button id="shop">Ask your agent to find a club</button></div>' : ''}` : '<p>The window is shut. It opens mid-season and in the summer.</p>'}
  <h3>Your club</h3>
  <div class="actions"><button id="newdeal">Ask for a new contract</button><button id="req">${S.request ? 'Withdraw your transfer request' : 'Hand in a transfer request'}</button></div>` : ''}
  <h3>Agents</h3>
  ${S.agent ? '<div class="actions"><button id="fire">Part ways with your agent</button></div>' : ''}
  <p>An agent takes a cut of your wages. Better agents get you better terms, more interest from clubs, and can find you a club when the window is open.</p>
  <ul class="plain">${agents.map((a, i) => `<li><button data-agent="${i}">Hire ${esc(agentText(a))}</button></li>`).join('')}</ul>`;
  hookBids(false);
  on('shop', () => { const t = shopAround(S, false); autosave(); careerScreen(); focusHeading(); say(t); });
  on('newdeal', () => {
    const r = askNewContract(S);
    if (r.offer) { talks = { offer: r.offer, sign: () => { const t = signRenewal(S, r.offer); addLogText(t); say(t); }, back: () => {}, then: () => { autosave(); render(); } }; autosave(); render(); say(r.text); return; }
    autosave(); careerScreen(); focusHeading(); say(r.text);
  });
  on('req', () => { const t = setRequest(S, !S.request); addLogText(t); autosave(); careerScreen(); focusHeading(); say(t); });
  on('fire', () => { const t = fireAgent(S); addLogText(t); autosave(); careerScreen(); focusHeading(); say(t); });
  main.querySelectorAll('[data-agent]').forEach(b => b.addEventListener('click', () => { const t = hireAgent(S, +b.dataset.agent); addLogText(t); autosave(); careerScreen(); focusHeading(); say(t); }));
}

// ---------- Loans ----------

function canAskLoan() {
  return !S.loan && !S.windowAsked && loanWindowOpen(S) && (S.status === 'pro' || (S.status === 'scholar' && S.player.age >= 17));
}

function loanScreen() {
  const summerTime = S.phase === 'loan';
  const offers = S.loanOffers || [];
  const lvl = id => { const G = groupOf(S, id); return G ? groupName(S, G) : ''; };
  main.innerHTML = `<h2>${summerTime ? 'A loan for next season' : 'Loan offers'}</h2>
  <p>${summerTime ? `Manager ${esc(S.mgr.name)} thinks a season of regular first-team football elsewhere would do you good.` : 'Pick a club to finish the season with, or stay where you are.'}</p>
  <ul class="plain">${offers.map(id => `<li><button data-loan="${id}">${esc(clubName(S, id))} (${esc(lvl(id))})</button></li>`).join('')}</ul>
  <div class="actions"><button id="stay">Stay and fight for a place</button></div>`;
  main.querySelectorAll('[data-loan]').forEach(b => b.addEventListener('click', () => {
    takeLoan(S, b.dataset.loan, { now: !summerTime });
    S.phase = null;
    say(`Loan agreed with ${clubName(S, b.dataset.loan)}.`);
    if (summerTime) startNext(); else { weekReport = null; autosave(); render(); }
  }));
  on('stay', () => {
    S.loanOffers = null; S.phase = null;
    if (summerTime) startNext(); else { autosave(); render(); }
  });
}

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
  <div class="actions"><button data-sign="${i}">Sign</button>${o.type === 'scholar' ? '' : `<button data-ask="${i}">Negotiate</button>`}</div></li>`).join('')}</ul>`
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
    const o = offers[+b.dataset.ask];
    talks = { offer: o, sign: () => { const t = offerText(S, o); sign(S, o); addLogText(`Signed: ${t}.`); summerNote = ''; }, back: () => {}, then: afterBusiness };
    render();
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
  <dt>Squad</dt><dd>${esc(statusLine())}</dd>
  <dt>Education</dt><dd>${word.edu(p.edu)}</dd>
  </dl>
  <h3>Skills</h3>
  <p>Key skills for your position are marked.</p>
  ${groups.map(([g, ks]) => `<table><caption>${g}</caption><thead><tr><th scope="col">Skill</th><th scope="col">Rating</th></tr></thead><tbody>${ks.map(k => `<tr><th scope="row">${ATTRS[k]}${key.has(k) ? ' (key)' : ''}</th><td>${Math.floor(p.a[k])}, ${skillWord(p.a[k])}</td></tr>`).join('')}</tbody></table>`).join('')}
  <h3>This season</h3>
  ${p.seasonSr.apps || seniorClub(S) ? `<p>First team: ${seasonLine(p.seasonSr)}</p>` : ''}
  ${S.league ? `<p>Youth side: ${seasonLine(s)}</p>` : ''}
  ${p.career.length ? `<h3>Career</h3><table><thead><tr><th scope="col">Season</th><th scope="col">First team</th><th scope="col">Apps</th><th scope="col">Goals</th><th scope="col">Assists</th><th scope="col">Rating</th><th scope="col">Youth apps</th><th scope="col">Youth goals</th></tr></thead><tbody>${p.career.map(c => `<tr><th scope="row">${esc(c.label || `${c.year}-${String(c.year + 1).slice(2)}`)}</th><td>${esc(c.srClub || c.club)}</td><td>${c.srApps || 0}</td><td>${c.srG || 0}</td><td>${c.srAst || 0}</td><td>${c.srAvg ?? '-'}</td><td>${c.apps}</td><td>${c.g}</td></tr>`).join('')}</tbody></table>` : ''}`;
}
function seasonLine(s) {
  return `${s.apps} appearances (${s.starts} starts), ${s.g} goals, ${s.ast} assists, expected goals ${s.xg.toFixed(1)}, expected assists ${s.xa.toFixed(1)}${s.apps ? `, average rating ${(s.rsum / s.apps).toFixed(2)}` : ''}.`;
}

// ---------- Club ----------

const TH = '<thead><tr><th scope="col">Pos</th><th scope="col">Club</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">GD</th><th scope="col">Pts</th></tr></thead>';
function tableHtml(caption, rows, mine) {
  return `<table><caption>${esc(caption)}</caption>${TH}<tbody>${rows.map((t, i) => `<tr${t.id === mine ? ' class="mine"' : ''}><td>${i + 1}</td><th scope="row">${esc(clubName(S, t.id))}</th><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gd}</td><td>${t.pts}</td></tr>`).join('')}</tbody></table>`;
}
function groupCaption(G) { return groupName(S, G); }

function clubScreen() {
  const sc = seniorClub(S) || S.clubId;
  const G = groupOf(S, sc);
  const sched = clubSchedule(S, sc);
  const R = S.loan ? S.loan.srival : S.srival;
  let html = `<h2>${esc(clubName(S, sc))}${S.loan ? ' (on loan)' : ''}</h2>
  <p>${esc(statusLine())}</p>
  ${R && seniorClub(S) ? `<p>First-team rival for your position: ${esc(R.first)} ${esc(R.last)}, ${R.age}, ${skillWord(R.r)}.</p>` : ''}
  ${G ? tableHtml(groupCaption(G), seniorTable(S, G), sc) : '<p>This club is outside the league system.</p>'}
  <h3>First-team fixtures and results</h3>
  <ul class="plain">${sched.map(({ g, week }) => { const home = g.h === sc; const res = g.hs === null ? '' : `: ${home ? g.hs : g.as}-${home ? g.as : g.hs}`; return `<li>${dateText(S.weeks[week].date)}, ${esc(fixtureText(g, sc))}${res}</li>`; }).join('')}</ul>`;
  if (S.league) {
    const games = [];
    S.weeks.forEach((w, i) => { const f = myFixture(S, i); if (f) games.push({ f, d: w.date }); });
    const r = S.rival;
    html += `<h3>${esc(clubName(S, S.clubId))} ${S.league.name.startsWith('Under-21') ? 'Under-21s' : 'Under-18s'}</h3>
    ${r && !S.ft ? `<p>Your rival in the youth side: ${esc(r.first)} ${esc(r.last)}, ${r.age}, ${skillWord(r.r)}.</p>` : ''}
    ${tableHtml(S.league.name, table(S), S.clubId)}
    <h4>Youth fixtures and results</h4>
    <ul class="plain">${games.map(({ f, d }) => { const home = f.h === S.clubId; const res = f.hs === null ? '' : `: ${home ? f.hs : f.as}-${home ? f.as : f.hs}`; return `<li>${dateText(d)}, ${esc(fixtureText(f))}${res}</li>`; }).join('')}</ul>`;
  }
  main.innerHTML = html;
}

// ---------- Tables ----------

let tableSel = null;
function tablesScreen() {
  const groups = S.sen.groups;
  const mine = groupOf(S, seniorClub(S) || S.clubId);
  if (tableSel === null || !groups[tableSel]) tableSel = Math.max(0, groups.indexOf(mine));
  const G = groups[tableSel];
  main.innerHTML = `<h2>League tables, ${esc(seasonLabel(S.country, S.year))}</h2>
  <label for="tsel">League</label><select id="tsel">${groups.map((g, i) => `<option value="${i}" ${i === tableSel ? 'selected' : ''}>${esc(groupCaption(g))}</option>`).join('')}</select>
  ${tableHtml(groupCaption(G), seniorTable(S, G), seniorClub(S) || S.clubId)}`;
  document.getElementById('tsel').addEventListener('change', e => { tableSel = +e.target.value; tablesScreen(); document.getElementById('tsel').focus(); });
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
  const useList = text => {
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
