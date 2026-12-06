// From the Academy: screens and flow.
import { seedRng, rngState } from './shared/rng.js';
import { play as playSound, unlock, setSound, soundOn } from './shared/sound.js';
import { NATIONS, NATION, PLAY_COUNTRIES, hasLeagues, randomName, clubView, levelName, levelList, nationalClubs, divisionsOf, tableRows, knockoutsOf, clubFixtures, contStatus, contStatusList, cccPlace, compName, bind, CFG, parseKey, ckey, homeOf } from './game.js';
import { POSITIONS, POS_ORDER, BACKGROUNDS, FOCUS, INTENSITY, FREE_TIME, ATTRS, overall, skillWord, fullName } from './player.js';
import { moveNow, newCareer, prepareWorld, clubChoices, playWeek, runWeek, kickOff, afterMatch, knockoutNote, seasonReview, verdict, nextSeason, youthTable, clubName, dateText, seniorClub, loanWindowOpen, askLoan, takeLoan, summerLoan, age as ageOf } from './career.js';
import { parseNames, applyRealNames, applyLabels } from './names.js';
import { convertOldSave } from './convert.js';
import { initRecord, careerTotals, canRetire, mustRetire, retire, hallEntry, legacyScore, legacyWord, ordinal as ord, AWARD_NAME } from './legacy.js';
import { initIntl, nationOptions, chooseNation, tieText as natTieText, seniorLevel, nextNatMatches, sideLabel } from './intl.js';
import { natCompName, nationName, natRanking } from './shared/national.js';
import { stageTable, compDays } from './shared/comp.js';
import { tieText as koTieText } from './shared/ko.js';
import * as store from './storage.js';
import { initLife, LIFE_CHOICES, LIFE_LABELS, allowed, lifeCost, livingCost, familyHelp, acceptSponsor, declineSponsor, answerPress, personality, repWord, fansWord, imageWord } from './life.js';
import { runToNext, choose, scoreLine } from './match.js';
import { migrate, summer, negotiate, sign, declineAll, trialMatch, fallback, offerText, contractText, money, PROMISES, keepUp } from './path.js';
import { agentList, hireAgent, fireAgent, agentText, myValue, yearsLeft, openWindow, canMove, shopAround, shopFree, setRequest, acceptMove, askNewContract, signRenewal, checkPromise } from './transfers.js';
import { destinations, countryText } from './market.js';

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

const NAMES_KEY = 'fta-names', SOUND_KEY = 'fta-sound';
function setKey(key, val) { try { localStorage.setItem(key, val); return true; } catch { return false; } }
function fetchKey(key) { try { return localStorage.getItem(key); } catch { return null; } }
function meta() { return { name: `${S.player.first} ${S.player.last}`, age: S.player.age, club: S.retired ? 'retired' : clubName(S, S.clubId), date: dateText(S.world.date) }; }
function serialise() { S.rng = rngState(); return JSON.stringify(S); }
let saving = Promise.resolve();
function autosave() { if (S && !S.match) { const text = serialise(), m = meta(); saving = saving.then(() => store.save('auto', text, m)).catch(() => say('The game could not be saved on this device.')); } }
function loadFrom(text) {
  const data = typeof text === 'string' ? JSON.parse(text) : text;
  if (!data || !data.player) throw new Error('Not a From the Academy save.');
  if (data.v !== 3) {
    // A save from before the real world: the player carries on in a new world.
    S = convertOldSave(data);
  } else S = data;
  bind(S);
  initLife(S);
  initIntl(S);
  initRecord(S);
  seedRng(S.rng || 1);
  applyLabels(S.world, S.namesText ? parseNames(S.namesText) : null);
  migrate(S);
  page = 'week'; weekReport = null;
}
const metaText = m => `${m.name}, ${m.age}, ${m.club}, ${m.date}`;

// ---------- Navigation ----------

const PAGES = [['week', 'This week'], ['player', 'Player'], ['career', 'Career'], ['life', 'Life'], ['club', 'Club'], ['intl', 'International'], ['tables', 'Tables'], ['news', 'News'], ['menu', 'Menu']];
function showNav(show) {
  nav.hidden = !show;
  if (!show) { nav.innerHTML = ''; return; }
  nav.innerHTML = `<ul>${PAGES.map(([k, n]) => `<li><button data-page="${k}" ${page === k ? 'aria-current="page"' : ''}>${n}</button></li>`).join('')}</ul>`;
  nav.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { unlock(); page = b.dataset.page; render(); }));
}

function render() {
  if (!S) return title();
  if (S.retired) { showNav(false); legacyScreen(); return focusHeading(); }
  if (S.match) { showNav(false); return matchScreen(); }
  if (S.press) { showNav(false); pressScreen(); return focusHeading(); }
  if (talks) { showNav(false); talksScreen(); return focusHeading(); }
  if (S.phase === 'window') { showNav(false); windowScreen(); return focusHeading(); }
  if (S.phase === 'decision') { showNav(false); decisionScreen(); return focusHeading(); }
  if (S.phase === 'trials') { showNav(false); trialsScreen(); return focusHeading(); }
  if (S.phase === 'loan' || S.loanOffers) { showNav(false); loanScreen(); return focusHeading(); }
  showNav(true);
  ({ week: weekScreen, player: playerScreen, career: careerScreen, life: lifeScreen, club: clubScreen, tables: tablesScreen, intl: intlScreen, news: newsScreen, menu: menuScreen })[page]();
  focusHeading();
}

// ---------- Title ----------

// A career in progress is the only thing on the title screen: one button to carry it on, so a stray tap can never
// replace it. New careers, saved slots and the hall of fame are on the Menu page inside the game (with a warning
// before anything replaces the career). With no career in progress (or a finished one), everything is here.
async function title({ all = false } = {}) {
  showNav(false);
  main.innerHTML = '<h2>One player. One career.</h2><p>Loading.</p>';
  const metas = await store.metas();
  // Saves from before the move to IndexedDB are still in this browser's local storage.
  const oldAuto = fetchKey('fta-auto');
  const live = metas.auto && metas.auto.club !== 'retired';
  const cont = metas.auto ? `<button id="cont">Continue: ${esc(metaText(metas.auto))}</button>` : oldAuto ? '<button id="contold">Continue your career (moves your player into the new world of leagues and cups)</button>' : '';
  if (!all && (live || (!metas.auto && oldAuto))) {
    main.innerHTML = `<h2>One player. One career.</h2><div class="actions">${cont}</div>`;
  } else {
    main.innerHTML = `<h2>One player. One career.</h2>
    <p>Start as a fifteen-year-old in an academy and fight your way into the game.</p>
    <div class="actions">${cont}<button id="new">New career</button></div>
    <h3>Load a saved career</h3>
    <div class="actions">${[1, 2, 3].map(n => `<button data-slot="${n}" ${metas[`slot${n}`] ? '' : 'disabled'}>Slot ${n}: ${metas[`slot${n}`] ? esc(metaText(metas[`slot${n}`])) : 'empty'}</button>`).join('')}</div>
    <div class="actions"><button id="how">How to play</button><button id="hall">Hall of fame</button><button id="snd">Sound: ${soundOn() ? 'on' : 'off'}</button></div>`;
  }
  on('hall', hallScreen);
  on('cont', async () => { main.innerHTML = '<h2>Loading</h2>'; focusHeading(); await openSave('auto'); });
  on('contold', () => { main.innerHTML = '<h2>Building the new world</h2><p>This takes a moment.</p>'; focusHeading(); setTimeout(() => { loadFrom(oldAuto); setKey('fta-auto-old', oldAuto); try { localStorage.removeItem('fta-auto'); } catch { /* ignore */ } autosave(); render(); }, 30); });
  on('new', createScreen);
  on('how', howScreen);
  on('snd', () => { toggleSound(); title({ all }); });
  main.querySelectorAll('[data-slot]').forEach(b => b.addEventListener('click', () => openSave(`slot${b.dataset.slot}`)));
  focusHeading();
}

// Load a save (the career in progress or a slot) and play on; if it cannot be read, say so and offer the rest.
async function openSave(slot) {
  try {
    loadFrom(await store.load(slot));
    if (slot !== 'auto') autosave();
    render();
    if (slot !== 'auto') say(`Slot ${slot.slice(4)} loaded.`);
  } catch (e) {
    S = null;
    showNav(false);
    main.innerHTML = `<h2>The career could not be loaded</h2><p>${esc((e && e.message) || 'The save could not be read.')}</p>
    <div class="actions"><button id="again">Try again</button><button id="all">Show every option</button></div>`;
    on('again', () => title());
    on('all', () => title({ all: true }));
    focusHeading();
  }
}

function toggleSound() { setSound(!soundOn()); setKey(SOUND_KEY, soundOn() ? 'on' : 'off'); }

function howScreen() {
  main.innerHTML = `<h2>How to play</h2>
  <h3>Your week</h3>
  <p>Each week you choose a training focus, how hard to train, and what to do with your free time. Hard training and extra sessions make you grow faster but tire you and raise the risk of injury. Rest brings your fitness back. Schoolwork (until you turn 18) keeps your education on track, time with friends lifts your mood, and video study sharpens your reading of the game.</p>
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
  <p>The whole football world is simulated with the Ninety Minutes engine: every country's leagues in their real formats and calendars (play-offs, split seasons, Apertura and Clausura, closed leagues, promotion and relegation play-offs), every domestic cup, and every continental club competition (the US Open Cup, the Leagues Cup, the Campeones Cup and the Champions Cup in North America, the European cups, the Libertadores and the rest). Every match your club plays, in any competition, is played as key moments when you are picked; extra time and penalties follow when a knockout needs them.</p>
  <p>Your club's first team plays in that world. When you are close to the first team's level, the manager calls you up to the squad. From then on he picks you, puts you on the bench or leaves you out each match, judging you against your first-team rival. When you are not in the matchday squad, you drop down to the youth side to keep your sharpness. The Tables page shows every country's leagues, play-offs and cups, and every continental competition: pick one to see where your club stands, its rounds and ties or its group tables, the clubs with a bye, and every club in it. The Club page lists your club's continental competitions and where it stands in each. A league match that clashes with one of your club's cup or continental matches (on the same day, or the day before or after) is postponed to a free midweek, and a play-off round that clashes is put back a few days; the week's report tells you when your club's match moves. When your club gets into a continental competition, the week's report says so (with any bye to a later round), and it gives the result of every continental match your club plays without you (when you are in the youth side, left out, injured or away with your country). The North American Champions Cup is drawn in December and played from February to the end of May. Your club's places come from the season before: the league's champions and the next four in the overall table, the top three in the Leagues Cup, and the open cup and Canadian championship winners. The end-of-season review and the week's report say when your club has earned one. Every week is played one at a time, breaks included, so you can keep training through the summer and the winter break.</p>
  <p>What a club offers you follows your ability, your age and what the club can afford. Leagues pay very differently: the biggest clubs in England, Spain, Germany, Italy, France and Saudi Arabia pay far more than the smallest, and the bigger the club, the more it can pay. Clubs in some leagues (England, Saudi Arabia, Qatar, the Emirates, Turkey and China) pay above the going rate to bring players in. League salary rules apply: in the North American league a first-team contract is never below the league's senior minimum; a player worth more than the allocation money ceiling becomes a designated player, paid as much as his club can afford, from about three million dollars a year at the smallest clubs to twenty-five million at the biggest. Salaries there are shown by the year. Academy players in North America are not paid.</p>
  <h3>Loans</h3>
  <p>In the mid-season window you can ask to go out on loan to finish the season with another club. A manager who sees you as a regular will say no. In the summer the club may suggest a season-long loan. Playing well on loan raises your own manager's opinion of you when you return.</p>
  <h3>Agents, contracts and transfers</h3>
  <p>The Career page shows your contract, your market value and your savings. An agent takes a cut of your wages; a better agent gets you better terms, more interest from clubs, and can go looking for a club for you when the window is open.</p>
  <p>Transfer windows open mid-season and in the summer. Clubs bid for you, at home and abroad, and your club accepts or turns each bid down. In either window you can ask your agent to look for a club anywhere, at home, anywhere abroad or in one country you choose. A mid-season move takes effect straight away; abroad, you join the new country's season where it is (if it is about to end, your first season there is the next one). When your contract runs out you are free to go: clubs abroad make offers too, and your agent can look for a club for you. A release clause forces your club's hand. When a bid is accepted you talk terms: ask for a higher wage, a longer or shorter contract, a bigger signing bonus, a release clause, or a promised role. Every request makes the next one harder, and a club that runs out of patience walks away; your own club just gives its final word. You can ask your club for a new contract once a season, or hand in a transfer request, which makes the club more willing to sell but costs you the manager's goodwill. A club that values you pays to keep you, as far as it can afford: when a window opens in the last season of your contract, it offers you a new one, and in the summer it offers a raise when you are worth far more than you earn. Its offer is on the Career page until you sign it or the next window opens. When other clubs offer you more, in a window or when your contract runs out, your club matches the best wage as far as it can go, and says when it can go no higher. Signing a new contract with your club ends any bid it had accepted.</p>
  <p>A promised role is checked at the end of the season against your first-team starts. If the club breaks its word you are unhappy, and other clubs know it. Moving to a country with a different language takes a few months to settle in.</p>
  <h3>Life off the pitch</h3>
  <p>The Life page shows your money each week (wages, your agent's cut, sponsors, and your living costs and lifestyle), your reputation, what the fans think of you, your public image and your personality. Choose your home, diet, personal trainer, social life, hobby and car: a better home, diet and trainer help you recover and grow; a lively social life lifts your mood but costs fitness and can land you in the papers. Under 18 you live with your family or in the club's digs. Run out of money and you will have to sell up.</p>
  <p>First-team appearances, wins, goals and assists earn match bonuses. As your name grows, sponsors (fictional brands) offer deals. After big performances, bad days, runs on the bench, transfer rumours or a scandal, the press wants a word: your answers move your reputation, the fans, the manager and your personality. Your personality grows from your choices: professional or easily distracted, calm or hot-headed, ambitious, loyal or not, modest or arrogant. A professional grows a little faster and gets injured a little less; an arrogant player takes being dropped harder; a disloyal one draws more interest from other clubs.</p>
  <h3>International football</h3>
  <p>International football is simulated with the Ninety Minutes international system: the windows, the Nations Leagues, qualifying and finals for every confederation, and the youth championships from Under-17 to the Olympics. Your nation's youth sides call you up when you are good enough for your age group; the senior side names its squad when each window opens and a week before a finals tournament. Playing first-team football, good form and a growing reputation all help. While you are away you miss your club's matches. The one exception: when your nation has only friendlies in a window and your club has a continental or intercontinental match during it, you stay with your club (and if you are already with the squad, you go back to your club for that match).</p>
  <p>The world ranking works as FIFA's does. It starts from FIFA's ranking of 25 November 2026, and after every full international between FIFA members each side gains or loses points: how much the match counts (a friendly least, a Nations League group match more, then qualifiers, continental finals and the World Cup finals most) times the result against what the points gap expected, with no home advantage. A shoot-out win counts as three quarters of a win and a shoot-out defeat as half, and nobody loses points in the knockout rounds of a finals tournament. How strong a nation plays is its own rating, which starts in the order of that ranking and moves with its results.</p>
  <p>The week's report follows your nation's senior side: when it is drawn into a competition (in the North American Nations League, which runs from September to March in even years, the top four seeds go straight into the November quarter-finals), its results when you are not in the matchday squad, and whether it wins a trophy or qualifies for a finals tournament. The International page shows every competition, its groups and its rounds.</p>
  <p>If you have a second nationality, choose on the International page which nation to make yourself available for. Youth matches and friendlies do not tie you; your first competitive senior match does. A one-off switch is possible only if you had no more than three competitive caps, all before 21, none at a finals tournament, and three years have passed since the last.</p>
  <h3>Honours, awards and ageing</h3>
  <p>Trophies won by a club you played for go on your list of honours: league titles (five league appearances needed), promotions, cups and continental trophies (an appearance in the competition needed), and international tournaments. At the end of each season your league hands out its awards: player of the season, young player of the season, the golden boot, the team of the season, and your club's player of the season. Every December the Golden Crown, a made-up award for the world's best player, is voted on from the past twelve months.</p>
  <p>From your late twenties your body starts to slow: pace goes first, then stamina and strength, and later your touch. Being professional, eating well and a personal trainer slow it down. Older players get injured more often.</p>
  <h3>Retirement and your legacy</h3>
  <p>From 30 (or earlier if you have no contract) you can retire from the Career page or at the end of a season. At 42 you must. Your legacy page records your clubs, statistics, caps, honours and awards, and every retired player goes into the hall of fame on this device, which you can open from the Menu page.</p>
  <h3>Saving</h3>
  <p>The game saves as you play. While a career is in progress, the title screen shows only the button to carry it on, so nothing can replace it by mistake. To keep a copy, save it to one of three slots on the Menu page. The Menu page is also where you load a slot or start a new career; both replace the career you are playing, and the game asks first.</p>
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
  <label for="nat2">Second nationality, through a parent or grandparent</label><select id="nat2"><option value="">None</option>${nations.map(n => `<option value="${n.code}">${esc(n.name)}</option>`).join('')}</select>
  <label for="country">Academy country</label><select id="country">${PLAY_COUNTRIES.map(c => `<option value="${c.code}" ${c.code === 'ENG' ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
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
  // The world is built here so you can see and choose your country's clubs.
  const buildWorld = () => { clubSel.innerHTML = '<option value="">Building the world</option>'; world = prepareWorld(country.value); fillClubs(); };
  const fillClubs = () => {
    applyRealNames(world, useNames() ? parsedNames : null);
    const bg = main.querySelector('input[name=bg]:checked').value;
    const keep = clubSel.value;
    clubSel.innerHTML = `<option value="">Pick one for me</option>` + clubChoices(world, country.value, bg).map(L => `<optgroup label="${esc(L.name)}">${L.clubs.map(c => `<option value="${c.key}">${esc(c.name)}</option>`).join('')}</optgroup>`).join('');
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
    setKey(NAMES_KEY, text);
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
    S = newCareer({ first, last, nat: nat.value, nat2: document.getElementById('nat2').value || null, country: country.value, pos: document.getElementById('pos').value, foot: document.getElementById('foot').value, bg, namesText: use && use.checked ? names : '', namesApplied: true, world, clubId: clubSel.value });
    page = 'week'; weekReport = null;
    autosave();
    render();
  });
  focusHeading();
}

// ---------- This week ----------

const word = {
  cond: v => v >= 90 ? 'fresh' : v >= 75 ? 'fit' : v >= 60 ? 'a little tired' : v >= 45 ? 'tired' : 'exhausted',
  mor: v => v >= 80 ? 'delighted' : v >= 65 ? 'happy' : v >= 50 ? 'content' : v >= 35 ? 'low' : 'miserable',
  opinion: v => v >= 80 ? 'rates you very highly' : v >= 65 ? 'likes what he sees' : v >= 45 ? 'is watching you' : v >= 30 ? 'has doubts' : 'is not impressed',
  edu: v => v >= 75 ? 'excellent' : v >= 55 ? 'on track' : v >= 35 ? 'slipping' : 'poor',
};

function nextFixtures() {
  const out = [];
  const sc = seniorClub(S);
  if (sc) {
    const n = clubFixtures(S, sc).find(f => f.d > S.world.date && !f.score && !f.text);
    if (n) out.push(`${clubName(S, sc)} next: ${n.comp}, ${n.opp}${n.home === null ? '' : n.home ? ' at home' : ' away'}, ${dateText(n.d)}.`);
  }
  if (S.youth) {
    const R = S.youth.rounds.find(r => r.day > S.world.date && r.games.some(g => (g.h === S.clubId || g.a === S.clubId) && g.hs === null));
    if (R) { const g = R.games.find(x => x.h === S.clubId || x.a === S.clubId); out.push(`Youth side next: ${clubName(S, g.h === S.clubId ? g.a : g.h)}${g.h === S.clubId ? ' at home' : ' away'}, ${dateText(R.day)}.`); }
  }
  return out;
}
function statusLine() {
  if (S.loan) return `On loan at ${clubName(S, S.loan.clubId)}. Manager ${S.loan.mgr} ${word.opinion(S.loan.opinion)}.`;
  if (S.ft) return `In the first-team squad at ${clubName(S, S.clubId)}. Manager ${S.mgr.name} ${word.opinion(S.mgr.opinion)}.`;
  return `Youth coach ${S.coach} ${word.opinion(S.player.opinion)}.`;
}
const listHtml = items => `<ul>${items.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`;

// Play on through the week's days; stop at your next match or the end of the season.
function advance(extra = []) {
  const r = runWeek(S);
  const notes = S.weekNotes.splice(0);
  const lines = [...extra, ...notes];
  if (lines.length) weekReport = (weekReport || '') + listHtml(lines);
  autosave();
  render();
  return r;
}

function weekScreen() {
  if (S.seasonOver) return reviewScreen();
  const p = S.player;
  let html = weekReport || '';
  if (S.pending) {
    const P = S.pending;
    const where = P.home === null ? 'at a neutral ground' : P.home ? 'at home' : 'away';
    const side = P.intl ? P.usName : P.senior ? clubName(S, P.clubId) : `${clubName(S, P.clubId)} ${S.youth && S.youth.name.startsWith('Under-21') ? 'Under-21s' : 'Under-18s'}`;
    html += `<h2>Match day, ${esc(dateText(P.day))}: ${esc(side)} against ${esc(P.intl ? P.themName : clubName(S, P.oppId))}, ${where}</h2><p>${esc(P.label)}. ${esc(P.note)}</p><div class="actions"><button id="ko">Kick off</button></div>`;
    main.innerHTML = html;
    on('ko', () => { weekReport = null; kickOff(S); startMatch(); });
    return;
  }
  if (S.weekEnd && S.world.date < S.weekEnd) {
    // (A save loaded in the middle of a week has no report yet: give the page its heading.)
    if (!html) html = `<h2>Week of ${dateText(S.weekEnd - 6)}</h2>`;
    html += `<div class="actions"><button id="goon">Continue the week</button></div>`;
    main.innerHTML = html;
    on('goon', () => { weekReport = null; advance(); });
    return;
  }
  const opt = (obj, sel, filter = () => true) => Object.entries(obj).filter(([k, v]) => filter(k, v)).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${v.name}</option>`).join('');
  const gk = p.pos === 'GK';
  const focus = !gk && S.plan.focus === 'goalkeeping' ? 'position' : S.plan.focus;
  html += `<h2>Week of ${dateText(S.world.date + 1)}</h2>
  <p>${nextFixtures().map(esc).join(' ') || 'No matches coming up.'}</p>
  <p>You are ${word.cond(p.cond)} and ${word.mor(p.mor)}. ${esc(statusLine())}${p.inj > 0 ? ` Injured: ${esc(p.injName)}, about ${p.inj} ${p.inj === 1 ? 'week' : 'weeks'} out.` : ''}</p>
  ${canAskLoan() ? '<div class="actions"><button type="button" id="askloan">Ask to go out on loan</button></div>' : ''}
  <form id="plan">
  ${p.inj > 0 ? '<p>Training is replaced by rehab while you are injured.</p>' : `<label for="focus">Training focus</label><select id="focus">${opt(FOCUS, focus, (k, v) => !v.gkOnly || gk)}</select>
  <label for="intensity">Training intensity</label><select id="intensity">${opt(INTENSITY, S.plan.intensity)}</select>`}
  <label for="free">Free time</label><select id="free">${opt(FREE_TIME, p.age >= 18 && S.plan.free === 'school' ? 'rest' : S.plan.free, k => k !== 'school' || p.age < 18)}</select>
  <div class="actions"><button type="submit">Play the week</button></div>
  </form>`;
  main.innerHTML = html;
  on('askloan', () => { const r = askLoan(S); autosave(); weekReport = `<h2>Loan</h2><p>${esc(r.text)}</p>`; render(); });
  document.getElementById('plan').addEventListener('submit', e => {
    e.preventDefault(); unlock();
    const get = id => { const el = document.getElementById(id); return el ? el.value : S.plan[id]; };
    playWeek(S, { focus: get('focus'), intensity: get('intensity'), free: get('free') });
    weekReport = '<h2>The week</h2>';
    const r = advance();
    if (r === 'week' && weekReport === '<h2>The week</h2>') { weekReport += '<p>A quiet week of training.</p>'; render(); }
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
  weekReport = `<h2>${esc(head)}</h2>`;
  page = 'week';
  // The world plays the rest of the day (and any extra time and penalties), then the week goes on.
  const r = runWeek(S);
  const ko = knockoutNote(S);
  const lines = [...(ko ? [ko] : []), ...rep, ...S.weekNotes.splice(0)];
  weekReport += listHtml(lines);
  autosave();
  render();
  void r;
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
  ${sr.pos ? `<p>${esc(sr.club)} finished ${ordinal(sr.pos)} in the ${esc(sr.league)}${sr.note ? `: ${esc(sr.note.toLowerCase())}` : ''}.</p>` : ''}
  <dl class="facts">${statsList(sr)}</dl>` : ''}
  ${S.qualNote ? `<p>${esc(S.qualNote)}</p>` : ''}
  ${r.youth && r.youth.apps ? `<h3>Youth side</h3><p>${esc(r.club)} finished ${ordinal(r.youth.pos)} in the ${esc(r.youth.league)}.</p><dl class="facts">${statsList(r.youth)}</dl>` : ''}
  ${S.endNotes && S.endNotes.length ? `<h3>Honours and awards</h3>${listHtml(S.endNotes)}` : ''}
  <p>Overall rating: ${r.ovrFrom} to ${r.ovrTo}. ${esc(verdict(r))}</p>
  ${mustRetire(S) ? `<p>At ${S.player.age}, your body tells you it is time.</p><div class="actions"><button id="retire">Retire</button></div>` : `<div class="actions"><button id="next">Continue to the summer</button>${canRetire(S) ? '<button id="retire">Retire</button>' : ''}</div>`}`;
  on('retire', () => retireConfirm(reviewScreen));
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
    // Under contract, the summer window is yours to use: bids, and your agent looking where you choose.
    if (canMove(S)) { S.phase = 'window'; autosave(); render(); return; }
  }
  if (!S.summerLoanDone) {
    S.summerLoanDone = true;
    if (summerLoan(S)) { autosave(); render(); return; }
  }
  const from = clubName(S, S.clubId);
  const news = nextSeason(S);
  S.summerLoanDone = false;
  S.windowDone = false;
  const to = clubName(S, S.clubId);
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
  return bids.length ? `<ul class="plain">${bids.map((b, i) => `<li>${esc(b.clubName)}${b.abroadName ? ` (${esc(b.abroadName)})` : ''}: bid ${esc(money(S, b.fee))}, ${b.accepted ? (b.offer && !b.offer.gone ? `accepted. <button data-terms="${i}">Talk terms with ${esc(b.clubName)}</button>` : b.renewed ? 'accepted, but you have since signed a new contract with your club.' : 'accepted, but they have walked away.') : 'turned down by your club.'}</li>`).join('')}</ul>` : '<p>No bids so far.</p>';
}
// Your club's offer of a new contract, until you sign it or the next window opens.
function stayHtml() {
  const o = S.stayOffer;
  if (!o || o.gone) return '';
  return `<h3>Your club's offer</h3><p>${esc(offerText(S, o))}.${o.note ? ` ${esc(o.note)}` : ''}</p>
  <div class="actions"><button id="stayterms">Talk terms with ${esc(o.clubName)}</button></div>`;
}
function hookStay(then) {
  on('stayterms', () => {
    const o = S.stayOffer;
    talks = { offer: o, sign: () => { const t = signRenewal(S, o); addLogText(t); say(t); }, back: () => {}, then };
    render();
  });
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

// Where your agent looks for a club: anywhere, at home, anywhere abroad, or one country.
let agentWhere = 'any';
function whereSel() {
  const opts = [['any', 'Anywhere, at home or abroad'], ['home', `At home, in ${countryText(S.home)}`], ['abroad', 'Anywhere abroad'], ...destinations(S).map(c => [c.code, c.name])];
  if (!opts.some(o => o[0] === agentWhere)) agentWhere = 'any';
  return intlSel('where', 'Where should your agent look?', opts, agentWhere);
}
// Your agent's part of a transfer screen: the search, or (with no agent) agents to hire.
function agentHtml(canShop, button) {
  if (!S.agent) return `<h3>An agent</h3><p>You have no agent. An agent can look for a club for you, at home or abroad.</p>
  <ul class="plain">${agentList(S).map((a, i) => `<li><button data-agent="${i}">Hire ${esc(agentText(a))}</button></li>`).join('')}</ul>`;
  return canShop ? `<h3>Your agent</h3>${whereSel()}<div class="actions"><button id="shop">${esc(button)}</button></div>` : '';
}
function hookAgent(again) {
  const w = document.getElementById('where');
  if (w) w.addEventListener('change', () => { agentWhere = w.value; });
  main.querySelectorAll('[data-agent]').forEach(b => b.addEventListener('click', () => { const t = hireAgent(S, +b.dataset.agent); addLogText(t); autosave(); again(); focusHeading(); say(t); }));
}

function windowScreen() {
  main.innerHTML = `<h2>The summer transfer window</h2>
  ${windowNews.length ? `<ul>${windowNews.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
  ${stayHtml()}
  <h3>Bids</h3>${bidsHtml()}
  ${agentHtml(!S.shopDone, `Ask ${S.agent ? S.agent.name : 'your agent'} to find a club`)}
  <div class="actions"><button id="done">Close the window and stay</button></div>`;
  hookBids(true);
  hookStay(() => { autosave(); render(); });
  hookAgent(windowScreen);
  on('shop', () => { const t = shopAround(S, true, agentWhere); windowNews = [t]; addLogText(t); autosave(); windowScreen(); focusHeading(); });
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
  ${windowOpen ? `<p>The mid-season window is open. A move now takes effect straight away, abroad as well as at home.</p>${bidsHtml()}${S.agent && !S.shopDone && !S.loan ? `${whereSel()}<div class="actions"><button id="shop">Ask your agent to find a club</button></div>` : ''}` : '<p>The window is shut. It opens mid-season and in the summer.</p>'}
  ${stayHtml() || '<h3>Your club</h3>'}
  <div class="actions">${S.stayOffer ? '' : '<button id="newdeal">Ask for a new contract</button>'}<button id="req">${S.request ? 'Withdraw your transfer request' : 'Hand in a transfer request'}</button></div>` : ''}
  <h3>Agents</h3>
  ${S.agent ? '<div class="actions"><button id="fire">Part ways with your agent</button></div>' : ''}
  <p>An agent takes a cut of your wages. Better agents get you better terms and more interest from clubs, and can look for a club for you, at home or in any country abroad, when the window is open.</p>
  <ul class="plain">${agents.map((a, i) => `<li><button data-agent="${i}">Hire ${esc(agentText(a))}</button></li>`).join('')}</ul>
  ${honoursHtml()}
  ${canRetire(S) ? '<h3>Retirement</h3><p>You can hang up your boots whenever you choose.</p><div class="actions"><button id="retire">Retire</button></div>' : ''}`;
  on('retire', () => retireConfirm(careerScreen));
  hookBids(false);
  hookStay(() => { autosave(); render(); });
  const w = document.getElementById('where');
  if (w) w.addEventListener('change', () => { agentWhere = w.value; });
  on('shop', () => { const t = shopAround(S, false, agentWhere); addLogText(t); autosave(); careerScreen(); focusHeading(); say(t); });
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
  const lvl = id => levelName(S, id);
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
  // Your club matches anything better that has come in since: an agent's find, or terms talked up elsewhere.
  const keep = kind === 'renewal' ? keepUp(S) : null;
  if (keep) { addLogText(keep); say(keep); }
  main.innerHTML = `<h2>${title}</h2>
  ${intro ? `<p>${esc(intro)}</p>` : ''}
  ${offers.length ? `<p>${offers.length === 1 ? 'You have one offer.' : `You have ${offers.length} offers.`}</p>
  <ul class="plain">${offers.map((o, i) => `<li><p>${esc(offerText(S, o))}${o.clubId === S.clubId ? ' (your club)' : ''}.${o.note ? ` ${esc(o.note)}` : ''}</p>
  <div class="actions"><button data-sign="${i}">Sign</button>${o.type === 'scholar' ? '' : `<button data-ask="${i}">Negotiate</button>`}</div></li>`).join('')}</ul>`
  : '<p>No club has made you an offer.</p>'}
  ${kind === 'renewal' ? agentHtml(!S.freeShopDone, `Ask ${S.agent ? S.agent.name : 'your agent'} to find you a club`) : ''}
  <div class="actions"><button id="decline">${offers.length ? 'Turn them all down' : 'Continue'}</button></div>`;
  if (kind === 'renewal') {
    hookAgent(decisionScreen);
    on('shop', () => { const t = shopFree(S, agentWhere); addLogText(t); const k = keepUp(S); if (k) addLogText(k); autosave(); decisionScreen(); focusHeading(); say(k ? `${t} ${k}` : t); });
  }
  main.querySelectorAll('[data-sign]').forEach(b => b.addEventListener('click', () => {
    const o = offers[+b.dataset.sign];
    const t = offerText(S, o);
    sign(S, o);
    addLogText(`Signed: ${t}.`);
    summerNote = '';
    afterBusiness();
    say(`Signed with ${o.clubId === S.clubId ? clubName(S, S.clubId) : t.split(':')[0]}.`);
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
function addLogText(t) { S.log.unshift({ d: S.world.date, t }); }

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
  <ul class="plain">${left.map(id => `<li><button data-trial="${id}">Trial at ${esc(name(id))} (${esc(levelName(S, id))})</button></li>`).join('')}</ul>`;
  main.querySelectorAll('[data-trial]').forEach(b => b.addEventListener('click', () => {
    unlock();
    summerNote = '';
    S.pending = trialMatch(S, b.dataset.trial);
    kickOff(S);
    startMatch();
  }));
}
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
  <dt>Nationality</dt><dd>${esc(NATION[p.nat] ? NATION[p.nat].name : p.nat)}${p.nat2 ? ` and ${esc(nationName(p.nat2))}` : ''}</dd>
  <dt>International</dt><dd>${S.intl.caps ? `${S.intl.caps} ${S.intl.caps === 1 ? 'cap' : 'caps'} and ${S.intl.goals} ${S.intl.goals === 1 ? 'goal' : 'goals'} for ${esc(nationName(S.intl.rep))}` : `Uncapped at senior level`}</dd>
  <dt>Club</dt><dd>${esc(clubName(S, S.clubId))}</dd>
  <dt>Contract</dt><dd>${esc(contractText(S, S.contract))}</dd>
  ${S.nextContract ? `<dt>Next season</dt><dd>${esc(contractText(S, S.nextContract))}</dd>` : ''}
  ${S.releasedAtEnd ? '<dt>Next season</dt><dd>Released in the summer</dd>' : ''}
  <dt>Savings</dt><dd>${money(S, S.player.money || 0)}</dd>
  <dt>Reputation</dt><dd>${esc(repWord(p.rep || 0))}</dd>
  <dt>Personality</dt><dd>${esc(personality(p))}</dd>
  <dt>Overall</dt><dd>${o}, ${skillWord(o)} (${o - p.startOvr >= 0 ? '+' : ''}${o - p.startOvr} since you joined)</dd>
  <dt>Fitness</dt><dd>${word.cond(p.cond)}</dd>
  <dt>Mood</dt><dd>${word.mor(p.mor)}</dd>
  <dt>Squad</dt><dd>${esc(statusLine())}</dd>
  ${p.age < 18 ? `<dt>Education</dt><dd>${word.edu(p.edu)}</dd>` : ''}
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

const TH = '<thead><tr><th scope="col">Pos</th><th scope="col">Club</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">GD</th><th scope="col">Pts</th><th scope="col">Note</th></tr></thead>';
function tableHtml(caption, rows, mine) {
  return `<table><caption>${esc(caption)}</caption>${TH}<tbody>${rows.map((t, i) => `<tr${t.key === mine || t.id === mine ? ' class="mine"' : ''}><td>${t.pos || i + 1}</td><th scope="row">${esc(t.name || clubName(S, t.id))}</th><td>${t.p}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td><td>${t.gd}</td><td>${t.pts}</td><td>${esc(t.zone || '')}</td></tr>`).join('')}</tbody></table>`;
}
// The division a club plays in (for the North American league, its division and the overall table).
function divsOf(key) {
  const [code] = parseKey(key);
  const c = clubView(S, key);
  return divisionsOf(S, code).filter(e => e.code === code && (e.div.g === -1 || e.div.annual ? c && c.t === e.div.t : e.div.st && e.div.st[parseKey(key)[1]]));
}

function clubScreen() {
  const sc = seniorClub(S) || S.clubId;
  const R = S.loan ? S.loan.srival : S.srival;
  const fx = clubFixtures(S, sc);
  let html = `<h2>${esc(clubName(S, sc))}${S.loan ? ' (on loan)' : ''}</h2>
  <p>${esc(statusLine())}</p>
  ${R && seniorClub(S) ? `<p>First-team rival for your position: ${esc(R.first)} ${esc(R.last)}, ${R.age}, ${skillWord(R.r)}.</p>` : ''}
  ${divsOf(sc).map(e => tableHtml(e.name, tableRows(S, e), sc)).join('') || '<p>This club is outside the league system.</p>'}
  ${contClubHtml(sc)}
  <h3>First-team fixtures and results</h3>
  <ul class="plain">${fx.map(f => `<li>${dateText(f.d)}, ${esc(f.comp)}: ${esc(f.opp)}${f.home === null ? '' : f.home ? ' (home)' : ' (away)'}${f.score ? `: ${f.score[0]}-${f.score[1]}` : ''}${f.text ? `. ${esc(f.text)}` : ''}</li>`).join('')}</ul>`;
  if (S.youth) {
    const r = S.rival;
    html += `<h3>${esc(clubName(S, S.clubId))} ${S.youth.name.startsWith('Under-21') ? 'Under-21s' : 'Under-18s'}</h3>
    ${r && !S.ft ? `<p>Your rival in the youth side: ${esc(r.first)} ${esc(r.last)}, ${r.age}, ${skillWord(r.r)}.</p>` : ''}
    ${tableHtml(S.youth.name, youthTable(S).map((t, i) => ({ ...t, pos: i + 1 })), S.clubId)}
    <h4>Youth fixtures and results</h4>
    <ul class="plain">${S.youth.rounds.map(R2 => { const g = R2.games.find(x => x.h === S.clubId || x.a === S.clubId); if (!g) return ''; const home = g.h === S.clubId; return `<li>${dateText(R2.day)}, ${esc(clubName(S, home ? g.a : g.h))} (${home ? 'home' : 'away'})${g.hs === null ? '' : `: ${home ? g.hs : g.as}-${home ? g.as : g.hs}`}</li>`; }).join('')}</ul>`;
  }
  main.innerHTML = html;
}

// Your club's continental competitions, for the Club page.
function contClubHtml(key) {
  const list = contStatusList(S, key);
  const q = cccPlace(S, key);
  if (!list.length && !(q && S.seasonOver)) return '';
  return `<h3>Continental competitions</h3><ul class="plain">${list.map(x => `<li>${esc(x.name)}: ${esc(x.text)}.</li>`).join('')}${q && S.seasonOver ? `<li>${esc(q)}</li>` : ''}</ul>`;
}

// ---------- Tables, cups and continental competitions ----------

let tableCountry = null, tableSel = 0;
function tablesScreen() {
  if (!tableCountry) tableCountry = S.home;
  const list = divisionsOf(S, tableCountry);
  if (!list[tableSel]) tableSel = 0;
  const E = list[tableSel];
  const kos = knockoutsOf(S, tableCountry);
  main.innerHTML = `<h2>Leagues and cups</h2>
  <label for="tcountry">Country</label><select id="tcountry">${PLAY_COUNTRIES.map(c => `<option value="${c.code}" ${c.code === tableCountry ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
  <label for="tsel">League</label><select id="tsel">${list.map((e, i) => `<option value="${i}" ${i === tableSel ? 'selected' : ''}>${esc(e.name)}</option>`).join('')}</select>
  ${E ? tableHtml(E.name, tableRows(S, E), seniorClub(S) || S.clubId) : ''}
  <h3>Play-offs and cups</h3>
  ${kos.length ? kos.map(k => `<h4>${esc(k.name)}</h4>${k.log.length ? `<ul>${k.log.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '<p>Not started.</p>'}`).join('') : '<p>None this season yet.</p>'}
  <h3>Continental competitions</h3>
  ${contBrowserHtml()}`;
  document.getElementById('tcountry').addEventListener('change', e => { tableCountry = e.target.value; tableSel = 0; tablesScreen(); document.getElementById('tcountry').focus(); });
  document.getElementById('tsel').addEventListener('change', e => { tableSel = +e.target.value; tablesScreen(); document.getElementById('tsel').focus(); });
  const ch = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('change', () => { fn(el.value); tablesScreen(); const again = document.getElementById(id); if (again) again.focus(); }); };
  ch('cc-comp', v => { contView = { id: v, stage: null, round: null }; });
  ch('cc-stage', v => { contView.stage = +v; contView.round = null; });
  ch('cc-round', v => { contView.round = +v; });
}

// Every continental club competition: pick one to see where your club stands, its rounds and ties or its group
// tables, and every club in it. Your club's competitions come first, then those of the country shown above.
let contView = { id: null, stage: null, round: null };
const CONF_OF = { Europe: 'UEFA', 'South America': 'CONMEBOL', Asia: 'AFC', Africa: 'CAF' };
function contBrowserHtml() {
  const me = seniorClub(S) || S.clubId;
  const conf = CONF_OF[CFG[tableCountry].conf] || 'CONCACAF';
  const comps = (S.world.cont ? S.world.cont.comps : []).filter(c => c.stages.length || Object.keys(c.entered).length)
    .sort((a, b) => (!!b.entered[me] - !!a.entered[me]) || ((b.conf === conf) - (a.conf === conf)) || (a.done - b.done) || b.y - a.y || compName(a.key).localeCompare(compName(b.key)));
  if (!comps.length) return '<p>None drawn yet.</p>';
  const pick = comps.find(c => c.id === contView.id) || comps[0];
  const title = c => `${compName(c.key)} ${c.label}${c.done ? ', finished' : ''}${c.entered[me] ? `, with ${clubName(S, me)}` : ''}`;
  const n = k => clubName(S, k);
  let status = '';
  if (pick.done && pick.winner) status = `${n(pick.winner)} won it${pick.runnerUp ? `, beating ${n(pick.runnerUp)} in the final` : ''}.`;
  else { const d = compDays(pick)[0]; status = d ? `Next matches: ${dateText(d)}.` : ''; }
  const mine = contStatus(S, me, pick);
  const sIdx = contView.stage !== null && pick.stages[contView.stage] ? contView.stage : pick.stages.length - 1;
  const st = pick.stages[sIdx];
  const keys = Object.keys(pick.entered);
  const country = k => CFG[homeOf(parseKey(k)[0])].name;
  keys.sort((a, b) => country(a).localeCompare(country(b)) || n(a).localeCompare(n(b)));
  return `${intlSel('cc-comp', 'Competition', comps.map(c => [c.id, title(c)]), pick.id)}
  ${status ? `<p>${esc(status)}</p>` : ''}
  ${mine ? `<p>${esc(n(me))}: ${esc(mine)}.</p>` : ''}
  ${pick.stages.length > 1 ? intlSel('cc-stage', 'Stage', pick.stages.map((x, i) => [i, x.name]), sIdx) : ''}
  ${st ? `<h4>${esc(st.name || '')}</h4>${contStageHtml(pick, st, me)}` : '<p>Not drawn yet.</p>'}
  ${keys.length ? `<details><summary>All ${keys.length} clubs</summary><ul>${keys.map(k => `<li${k === me ? ' class="mine"' : ''}>${esc(n(k))} (${esc(country(k))})</li>`).join('')}</ul></details>` : ''}`;
}
function contTieText(t) {
  const n = k => clubName(S, k);
  if (t.winner) return koTieText(n, t);
  if (t.legs === 2 && t.l1) return `${n(t.h)} against ${n(t.a)}: first leg ${n(t.a)} ${t.l1[1]}, ${n(t.h)} ${t.l1[0]}; the second leg is to come.`;
  return `${n(t.h)} against ${n(t.a)}${t.legs === 2 ? ', over two legs' : ''}.`;
}
function contStageHtml(comp, st, me) {
  if (st.type === 'ko') {
    if (!st.rounds.length) return '<p>Not drawn yet.</p>';
    const i = contView.round !== null && st.rounds[contView.round] ? contView.round : st.rounds.length - 1;
    const R = st.rounds[i];
    const rsel = st.rounds.length > 1 ? intlSel('cc-round', 'Round', st.rounds.map((x, k) => [k, x.name]), i) : '';
    const ties = R.ties.map(t => `<li${t.h === me || t.a === me ? ' class="mine"' : ''}>${esc(contTieText(t))}</li>`).join('');
    const byes = comp.key === 'ccc' && R.name === 'Round one' && comp.data.byes && comp.data.byes.length ? `<p>Straight into the round of 16: ${esc(comp.data.byes.map(k => clubName(S, k)).join(', '))}.</p>` : '';
    return `${rsel}<h5>${esc(R.name)}, ${R.days.map(d => esc(dateText(d))).join(' and ')}</h5><ul>${ties}</ul>${byes}`;
  }
  const order = st.groups.map((g, gi) => gi).sort((a, b) => (st.groups[b].includes(me) ? 1 : 0) - (st.groups[a].includes(me) ? 1 : 0));
  return order.map(gi => {
    const cap = st.names && st.names[gi] ? `${st.name}: ${st.names[gi]}` : st.groups.length > 1 ? `${st.name}, group ${gi + 1}` : st.name;
    const rows = stageTable(st, gi);
    return `<table><caption>${esc(cap)}</caption><thead><tr><th scope="col">Position</th><th scope="col">Club</th><th scope="col">Played</th><th scope="col">Won</th><th scope="col">Drawn</th><th scope="col">Lost</th><th scope="col">Goals for</th><th scope="col">Goals against</th><th scope="col">Points</th></tr></thead><tbody>${rows.map(r => `<tr${r.key === me ? ' class="mine"' : ''}><td>${r.pos}</td><th scope="row">${esc(clubName(S, r.key))}</th><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.f}</td><td>${r.a}</td><td>${r.pts}</td></tr>`).join('')}</tbody></table>`;
  }).join('');
}

// ---------- Life off the pitch ----------

function lifeScreen() {
  initLife(S);
  const p = S.player;
  const wage = S.contract && S.contract.wage ? S.contract.wage : 0;
  const cut = S.agent ? Math.round(wage * S.agent.fee / 100) : 0;
  const spons = S.sponsors.reduce((s2, x) => s2 + x.weekly, 0);
  const help = familyHelp(S);
  const cost = lifeCost(S);
  const net = wage - cut + spons - cost + help;
  const per = annualView() ? 'a year' : 'a week';
  const m = n => money(S, annualView() ? n * 52 : n);
  main.innerHTML = `<h2>Life</h2>
  <h3>You</h3>
  <dl class="facts">
  <dt>Reputation</dt><dd>${esc(repWord(p.rep))}</dd>
  <dt>The fans</dt><dd>${esc(fansWord(p.fans))}</dd>
  <dt>Public image</dt><dd>${esc(imageWord(p.image))}</dd>
  <dt>Personality</dt><dd>${esc(personality(p))}</dd>
  </dl>
  <h3>Money, ${per}</h3>
  <dl class="facts">
  <dt>Wages</dt><dd>${esc(m(wage))}</dd>
  ${cut ? `<dt>Agent's cut</dt><dd>minus ${esc(m(cut))}</dd>` : ''}
  ${spons ? `<dt>Sponsors</dt><dd>${esc(m(spons))}</dd>` : ''}
  <dt>Living costs and lifestyle</dt><dd>minus ${esc(m(cost))}</dd>
  ${help ? `<dt>Your family covers</dt><dd>${esc(m(help))}</dd>` : ''}
  <dt>${net >= 0 ? 'Left over' : 'Short by'}</dt><dd>${esc(m(Math.abs(net)))}</dd>
  <dt>Savings</dt><dd>${esc(money(S, p.money || 0))}</dd>
  </dl>
  <p>First-team appearances, wins, goals and assists also earn match bonuses.</p>
  <h3>Your lifestyle</h3>
  ${Object.entries(LIFE_CHOICES).map(([k, T]) => `<label for="life-${k}">${LIFE_LABELS[k]}</label><select id="life-${k}">${Object.entries(T).map(([key, x]) => `<option value="${key}" ${S.life[k] === key ? 'selected' : ''} ${allowed(S, k, key) ? '' : 'disabled'}>${esc(x.name)}${x.cost ? `, ${esc(m(x.cost))} ${per}` : ''}</option>`).join('')}</select>`).join('')}
  <p>A better home, diet and personal trainer help you recover and grow. A lively social life lifts your mood but costs fitness and can end up in the papers. Under 18 you live with your family or in the club's digs. Basic living costs: ${esc(m(livingCost(S)))} ${per}.</p>
  <h3>Sponsors</h3>
  ${S.sponsorOffers.length ? `<ul class="plain">${S.sponsorOffers.map((o, i) => `<li>${esc(o.brand)} offer ${esc(o.what)}: ${esc(m(o.weekly))} ${per} for ${Math.round(o.weeks / 52)} ${o.weeks >= 104 ? 'years' : 'year'}. <button data-spon="${i}">Accept</button> <button data-nospon="${i}">Decline</button></li>`).join('')}</ul>` : ''}
  ${S.sponsors.length ? `<ul class="plain">${S.sponsors.map(x => `<li>${esc(x.brand)}, ${esc(x.what)}: ${esc(m(x.weekly))} ${per}, ${Math.ceil(x.weeks / 4.3)} months left</li>`).join('')}</ul>` : '<p>No sponsorship deals yet. They come as your name grows.</p>'}`;
  Object.keys(LIFE_CHOICES).forEach(k => document.getElementById(`life-${k}`).addEventListener('change', e => {
    S.life[k] = e.target.value; autosave(); say(`${LIFE_LABELS[k]}: ${LIFE_CHOICES[k][e.target.value].name}.`);
    const before = document.activeElement && document.activeElement.id; lifeScreen(); if (before) { const el = document.getElementById(before); if (el) el.focus(); }
  }));
  main.querySelectorAll('[data-spon]').forEach(b => b.addEventListener('click', () => { const t = acceptSponsor(S, +b.dataset.spon); addLogText(t); autosave(); lifeScreen(); focusHeading(); say(t); }));
  main.querySelectorAll('[data-nospon]').forEach(b => b.addEventListener('click', () => { const t = declineSponsor(S, +b.dataset.nospon); autosave(); lifeScreen(); focusHeading(); say(t); }));
}
function annualView() { return S.home === 'USA' || S.home === 'CAN'; }

function pressScreen() {
  const P = S.press;
  main.innerHTML = `<h2>The press</h2>
  <p>${esc(P.q.q)}</p>
  <div class="choices" role="group" aria-label="Your answer">${P.q.a.map((a, i) => `<button data-ans="${i}">${esc(a.t)}</button>`).join('')}</div>`;
  main.querySelectorAll('[data-ans]').forEach(b => b.addEventListener('click', () => {
    const t = answerPress(S, +b.dataset.ans);
    weekReport = (weekReport || '') + `<h3>The press</h3><p>${esc(t)}</p>`;
    autosave();
    render();
  }));
}

// ---------- News ----------

// ---------- Honours, retirement and the legacy ----------

function clubStatsTable(clubs) {
  return `<table><caption>Senior career by club</caption><thead><tr><th scope="col">Club</th><th scope="col">Seasons</th><th scope="col">Appearances</th><th scope="col">Goals</th><th scope="col">Assists</th><th scope="col">Expected goals</th><th scope="col">Expected assists</th><th scope="col">Clean sheets</th><th scope="col">Average rating</th></tr></thead><tbody>${clubs.map(c => `<tr><th scope="row">${esc(c.name)}</th><td>${esc(c.from === c.to ? c.from : `${c.from} to ${c.to}`)}</td><td>${c.apps} (${c.starts} starts)</td><td>${c.g}</td><td>${c.ast}</td><td>${Math.round(c.xg * 10) / 10}</td><td>${Math.round(c.xa * 10) / 10}</td><td>${c.cs}</td><td>${c.apps ? (c.rsum / c.apps).toFixed(2) : '-'}</td></tr>`).join('')}</tbody></table>`;
}
function honoursHtml() {
  initRecord(S);
  const t = careerTotals(S).senior;
  const clubs = Object.values(S.rec.clubs);
  const crowns = S.rec.crowns.filter(c => c.rank <= 10);
  return `<h3>Honours</h3>${S.honours.length ? listHtml(S.honours.map(h => h.text)) : '<p>None yet.</p>'}
  <h3>Awards</h3>${S.awards.length ? listHtml(S.awards.map(a => a.text)) : '<p>None yet.</p>'}
  ${crowns.length ? `<p>${esc(AWARD_NAME)} voting: ${esc(crowns.map(c => `${ord(c.rank)} in ${c.y}`).join(', '))}.</p>` : ''}
  <h3>Career statistics</h3>
  ${t.apps ? `<p>Senior: ${t.apps} appearances, ${t.g} goals, ${t.ast} assists, average rating ${t.avg}. Best overall rating ${S.rec.peak}, at ${S.rec.peakAge}.</p>${clubStatsTable(clubs)}` : '<p>No senior appearances yet.</p>'}`;
}
function retireConfirm(back) {
  showNav(false);
  main.innerHTML = `<h2>Retire?</h2><p>This ends your career for good. Your legacy goes into the hall of fame on this device.</p><div class="actions"><button id="yes">Retire now</button><button id="no">Not yet</button></div>`;
  on('yes', () => {
    const last = S.player.career[S.player.career.length - 1];
    if (!last || last.label !== S.label) { const r = seasonReview(S); S.history.push(r); S.player.career.push(r); }
    retire(S);
    try { const hall = JSON.parse(fetchKey(HALL_KEY) || '[]'); const e = hallEntry(S); setKey(HALL_KEY, JSON.stringify([...hall.filter(x => x.id !== e.id), e])); } catch { /* ignore */ }
    autosave(); render();
  });
  on('no', () => { if (back === reviewScreen && mustRetire(S)) { reviewScreen(); } else render(); focusHeading(); });
  focusHeading();
}
const HALL_KEY = 'fta-hall';
function legacyScreen() {
  const p = S.player, R = S.retired;
  const t = R.totals.senior;
  const I = S.intl || { caps: 0, goals: 0, youth: {} };
  main.innerHTML = `<h2>${esc(fullName(p))}: a legacy</h2>
  <p>${esc(fullName(p))} retired at ${R.age}, ${esc(R.word)}.</p>
  <dl class="facts">
  <dt>Position</dt><dd>${POSITIONS[p.pos].name}</dd>
  <dt>Nationality</dt><dd>${esc(NATION[p.nat] ? NATION[p.nat].name : p.nat)}${p.nat2 ? ` and ${esc(nationName(p.nat2))}` : ''}</dd>
  <dt>Senior career</dt><dd>${t.apps} appearances, ${t.g} goals, ${t.ast} assists, expected goals ${t.xg}, expected assists ${t.xa}${t.cs ? `, ${t.cs} clean sheets` : ''}, average rating ${t.avg ?? 'none'}</dd>
  <dt>Youth football</dt><dd>${R.totals.youth.apps} appearances, ${R.totals.youth.g} goals</dd>
  <dt>International</dt><dd>${I.caps} ${I.caps === 1 ? 'cap' : 'caps'} and ${I.goals} ${I.goals === 1 ? 'goal' : 'goals'} for ${esc(nationName(R.nation))}</dd>
  ${Object.entries(I.youth || {}).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v.caps} caps, ${v.goals} goals</dd>`).join('')}
  <dt>Best overall rating</dt><dd>${R.peak}, at ${R.peakAge}</dd>
  <dt>Legacy score</dt><dd>${R.score}</dd>
  </dl>
  ${clubStatsTable(R.clubs)}
  <h3>Honours</h3>${S.honours.length ? listHtml(S.honours.map(h => h.text)) : '<p>None.</p>'}
  <h3>Awards</h3>${S.awards.length ? listHtml(S.awards.map(a => a.text)) : '<p>None.</p>'}
  <h3>Season by season</h3><ul>${(p.career || []).map(c => `<li>${esc(c.label)}: ${esc(c.srClub || c.club)}, ${c.srApps || 0} first-team appearances, ${c.srG || 0} goals</li>`).join('')}</ul>
  <div class="actions"><button id="hall">Hall of fame</button><button id="quit">Back to the title screen</button></div>`;
  on('hall', hallScreen);
  on('quit', () => { S = null; title(); });
}
function hallScreen() {
  showNav(false);
  let hall = [];
  try { hall = JSON.parse(fetchKey(HALL_KEY) || '[]'); } catch { hall = []; }
  hall.sort((a, b) => b.score - a.score);
  main.innerHTML = `<h2>Hall of fame</h2>${hall.length ? `<table><caption>Retired players on this device, by legacy score</caption><thead><tr><th scope="col">Player</th><th scope="col">Nation</th><th scope="col">Position</th><th scope="col">Clubs</th><th scope="col">Appearances</th><th scope="col">Goals</th><th scope="col">Caps</th><th scope="col">Honours</th><th scope="col">${esc(AWARD_NAME)}s</th><th scope="col">Legacy</th></tr></thead><tbody>${hall.map(h => `<tr><th scope="row">${esc(h.name)}</th><td>${esc(h.nation)}</td><td>${esc(h.pos)}</td><td>${esc(h.clubs.join(', '))}</td><td>${h.apps}</td><td>${h.goals}</td><td>${h.caps}</td><td>${h.honours}</td><td>${h.crowns}</td><td>${h.score}, ${esc(h.word)}</td></tr>`).join('')}</tbody></table>` : '<p>No retired players yet. Finish a career to add one.</p>'}
  <div class="actions"><button id="back">Back</button></div>`;
  on('back', () => { if (S) render(); else title(); });
  focusHeading();
}

// ---------- International ----------

let intlView = { tab: 'me', id: null, stage: null, round: null };
function intlSel(id, label, options, value) {
  return `<label for="${id}">${label}</label><select id="${id}">${options.map(([v, t]) => `<option value="${esc(String(v))}" ${String(v) === String(value) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
}
function intlTable(rows, caption, me) {
  return `<table><caption>${esc(caption)}</caption><thead><tr><th scope="col">Position</th><th scope="col">Team</th><th scope="col">Played</th><th scope="col">Won</th><th scope="col">Drawn</th><th scope="col">Lost</th><th scope="col">Goals for</th><th scope="col">Goals against</th><th scope="col">Points</th></tr></thead><tbody>${rows.map(r => `<tr${r.key === me ? ' class="mine"' : ''}><td>${r.pos}</td><th scope="row">${esc(nationName(r.key))}</th><td>${r.p}</td><td>${r.w}</td><td>${r.d}</td><td>${r.l}</td><td>${r.f}</td><td>${r.a}</td><td>${r.pts}</td></tr>`).join('')}</tbody></table>`;
}
function intlStage(comp, st, me) {
  if (st.type === 'ko') {
    const i = intlView.round !== null && st.rounds[intlView.round] ? intlView.round : st.rounds.length - 1;
    const R = st.rounds[i];
    if (!R) return '<p>Not drawn yet.</p>';
    const rsel = st.rounds.length > 1 ? intlSel('iv-round', 'Round', st.rounds.map((x, k) => [k, x.name]), i) : '';
    const ties = R.ties.map(t => {
      const txt = t.winner ? koTieText(nationName, t) : `${nationName(t.h)} against ${nationName(t.a)}${t.legs === 2 ? ', two legs' : ''}`;
      return `<li${t.h === me || t.a === me ? ' class="mine"' : ''}>${esc(txt)}</li>`;
    }).join('');
    return `${rsel}<h4>${esc(R.name)}, ${R.days.map(d => esc(dateText(d))).join(' and ')}</h4><ul>${ties}</ul>`;
  }
  const out = [];
  // Your nation's group first.
  const order = st.groups.map((g, gi) => gi).sort((a, b) => (st.groups[b].includes(me) ? 1 : 0) - (st.groups[a].includes(me) ? 1 : 0));
  for (const gi of order) {
    const cap = st.names && st.names[gi] ? `${st.name}: ${st.names[gi]}` : st.groups.length > 1 ? `${st.name}, group ${gi + 1}` : st.name;
    out.push(intlTable(stageTable(st, gi), cap, me));
  }
  return out.join('');
}
function intlScreen() {
  const w = S.world, I = S.intl, p = S.player, code = I.rep;
  const tabSel = intlSel('iv-tab', 'Show', [['me', 'My international career'], ['comps', 'Competitions'], ['rank', 'World ranking'], ['results', 'Recent results']], intlView.tab);
  let body = '';
  if (intlView.tab === 'me') {
    const opts = nationOptions(S);
    const camp = I.camp && I.camp.picked ? (I.camp.side === 'senior' ? `In the ${nationName(code)} squad (${I.camp.why}).` : `In the ${nationName(code)} ${I.camp.name} squad.`) : 'Not with a national squad right now.';
    const youth = Object.entries(I.youth);
    const next = nextNatMatches(S, 6);
    const lvl = Math.round(seniorLevel(S));
    body = `<dl class="facts">
    <dt>Playing for</dt><dd>${esc(nationName(code))}</dd>
    <dt>Eligibility</dt><dd>${esc(natTieText(S))}</dd>
    <dt>Now</dt><dd>${esc(camp)}</dd>
    <dt>Senior caps</dt><dd>${I.caps} (${I.ccaps} competitive), ${I.goals} ${I.goals === 1 ? 'goal' : 'goals'}</dd>
    ${youth.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v.caps} ${v.caps === 1 ? 'cap' : 'caps'}, ${v.goals} ${v.goals === 1 ? 'goal' : 'goals'}</dd>`).join('')}
    <dt>The senior side</dt><dd>${(() => { const rk = natRanking(w), i = rk.findIndex(r => r.code === code); return i >= 0 ? `Ranked ${ordinal(i + 1)} in the world, with ${rk[i].pts.toFixed(2)} ranking points.` : 'Not in the world ranking.'; })()} Their regulars are about ${lvl} overall; you are ${overall(p)}.</dd>
    </dl>
    ${opts.length > 1 ? `<h3>Which nation?</h3><p>You can choose which of your nations to make yourself available for.</p>${intlSel('iv-nation', 'Available for', opts.map(c => [c, nationName(c)]), code)}` : ''}
    <h3>Coming up for ${esc(nationName(code))}</h3><ul>${next.map(x => `<li>${esc(dateText(x.d))}, ${esc(sideLabel(S, x.comp))}, ${esc(x.comp ? natCompName(x.comp.key) : 'International friendly')}${x.round ? `, ${esc(x.round)}` : ''}: ${esc(nationName(x.h))} against ${esc(nationName(x.a))}</li>`).join('') || '<li>Nothing scheduled yet.</li>'}</ul>
    ${I.honours.length ? `<h3>International honours</h3><ul>${I.honours.map(h => `<li>${esc(natCompName(h.key))} ${esc(h.label)}${h.side === 'youth' ? ' (youth side)' : ''}</li>`).join('')}</ul>` : ''}
    <h3>Your international matches</h3><ul>${I.games.slice(0, 20).map(g => `<li>${esc(dateText(g.d))}, ${esc(g.side)}, ${esc(g.comp)}: ${g.us}-${g.them} against ${esc(g.opp)}${g.r !== null ? `, ${g.min} minutes, rated ${g.r}${g.g ? `, ${g.g} ${g.g === 1 ? 'goal' : 'goals'}` : ''}` : ', unused substitute'}</li>`).join('') || '<li>None yet.</li>'}</ul>`;
  } else if (intlView.tab === 'rank') {
    const rk = natRanking(w);
    const rows = rk.map((r, i) => ({ ...r, i })).filter(r => r.i < 50 || r.code === code);
    body = `<table><caption>World ranking (points as in FIFA's ranking)</caption><thead><tr><th scope="col">Rank</th><th scope="col">Nation</th><th scope="col">Points</th></tr></thead><tbody>${rows.map(r => `<tr${r.code === code ? ' class="mine"' : ''}><td>${r.i + 1}</td><th scope="row">${esc(nationName(r.code))}</th><td>${r.pts.toFixed(2)}</td></tr>`).join('')}</tbody></table>`;
  } else if (intlView.tab === 'results') {
    const rs = w.intl.recent.filter(r => r[2] === code || r[3] === code).slice(0, 40);
    body = `<h3>${esc(nationName(code))}, all sides</h3><ul>${rs.map(r => `<li>${esc(dateText(r[0]))}, ${esc(natCompName(r[1]))}: ${esc(nationName(r[2]))} ${r[4]}, ${esc(nationName(r[3]))} ${r[5]}${r[6] ? ` (${esc(nationName(r[6]))} win on penalties)` : ''}</li>`).join('') || '<li>No matches yet.</li>'}</ul>`;
  } else {
    const has = c => c.stages.some(st => st.groups ? st.groups.some(g => g.includes(code)) : st.rounds.some(R => R.ties.some(t => t.h === code || t.a === code)));
    const comps = w.intl.comps.filter(c => c.stages.length).sort((a, b) => (has(b) - has(a)) || (a.done - b.done) || a.y - b.y || a.id.localeCompare(b.id));
    const pick = comps.find(c => c.id === intlView.id) || comps[0];
    if (!pick) body = '<p>Nothing drawn yet.</p>';
    else {
      const title = c => `${natCompName(c.key)} ${c.label}${c.done ? ', finished' : ''}${has(c) ? `, with ${nationName(code)}` : ''}`;
      const sIdx = intlView.stage !== null && pick.stages[intlView.stage] ? intlView.stage : pick.stages.length - 1;
      const st = pick.stages[sIdx];
      let status = '';
      if (pick.done) status = pick.winner ? `<p>${esc(nationName(pick.winner))} won, beating ${esc(nationName(pick.runnerUp))} in the final.</p>` : (pick.data.qualified ? `<p>Qualified: ${esc(pick.data.qualified.map(nationName).join(', '))}.</p>` : '');
      else { const d = compDays(pick)[0]; if (d) status = `<p>Next matches: ${esc(dateText(d))}.</p>`; }
      body = `${intlSel('iv-comp', 'Competition', comps.map(c => [c.id, title(c)]), pick.id)}${status}${pick.stages.length > 1 ? intlSel('iv-stage', 'Stage', pick.stages.map((x, i) => [i, x.name]), sIdx) : ''}<h3>${esc(st.name || '')}</h3>${intlStage(pick, st, code)}`;
    }
    const hist = w.intl.hist.filter(h => h.winner && !/q$/.test(h.key)).slice(-10).reverse();
    if (hist.length) body += `<h3>Recent winners</h3><ul>${hist.map(h => `<li>${esc(natCompName(h.key))} ${esc(h.label)}: ${esc(nationName(h.winner))} beat ${esc(nationName(h.runnerUp))}</li>`).join('')}</ul>`;
  }
  main.innerHTML = `<h2>International</h2>${tabSel}${body}`;
  const ch = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('change', () => { fn(el.value); intlScreen(); const again = document.getElementById(id); if (again) again.focus(); }); };
  ch('iv-tab', v => { intlView = { tab: v, id: null, stage: null, round: null }; });
  ch('iv-comp', v => { intlView.id = v; intlView.stage = null; intlView.round = null; });
  ch('iv-stage', v => { intlView.stage = +v; intlView.round = null; });
  ch('iv-round', v => { intlView.round = +v; });
  ch('iv-nation', v => { const t = chooseNation(S, v); autosave(); if (t) say(t); });
}

function newsScreen() {
  main.innerHTML = `<h2>News</h2><ul class="plain">${S.log.map(l => `<li>${dateText(l.d)}: ${esc(l.t)}</li>`).join('')}</ul>`;
}

// ---------- Menu ----------

function menuScreen() {
  main.innerHTML = `<h2>Menu</h2>
  <h3>Save</h3>
  <div class="actions">${[1, 2, 3].map(n => `<button data-save="${n}">Save to slot ${n}</button>`).join('')}</div>
  <h3>Load a saved career or start a new one</h3>
  <p>Either one replaces the career you are playing. Save it to a slot first if you want to keep it.</p>
  <div class="actions">${[1, 2, 3].map(n => `<button data-load="${n}" disabled>Load slot ${n}</button>`).join('')}</div>
  <div class="actions"><button id="newcareer">Start a new career</button><button id="hall">Hall of fame</button></div>
  <h3>Save file</h3>
  <div class="actions"><button id="export">Copy save to clipboard</button></div>
  <label for="imp">Paste a save to load it</label><textarea id="imp" rows="3"></textarea>
  <div class="actions"><button id="import">Load pasted save</button></div>
  <h3>Real names</h3>
  <p>${S.namesText ? 'A real names list is in use.' : 'Made-up names are in use.'}</p>
  <label for="namesfile">Choose a names list file</label><input type="file" id="namesfile" accept=".txt,text/plain">
  <label for="namestext">Or paste a names list</label><textarea id="namestext" rows="3"></textarea>
  <div class="actions"><button id="realnames">Use the real names list</button><button id="loadnames">Load names list</button>${S.namesText ? '<button id="clearnames">Go back to made-up names</button>' : ''}</div>
  <h3>Game</h3>
  <div class="actions"><button id="snd">Sound: ${soundOn() ? 'on' : 'off'}</button><button id="how">How to play</button><button id="quit">Save and quit to title</button></div>`;
  // What each slot holds, so you know what saving over it or loading it means.
  const fillSlots = () => store.metas().then(m => {
    for (const n of [1, 2, 3]) {
      const mt = m[`slot${n}`];
      const sv = main.querySelector(`[data-save="${n}"]`), ld = main.querySelector(`[data-load="${n}"]`);
      if (sv) sv.textContent = `Save to slot ${n} (${mt ? `holds ${metaText(mt)}` : 'empty'})`;
      if (ld) { ld.textContent = mt ? `Load slot ${n}: ${metaText(mt)}` : `Load slot ${n}: empty`; ld.disabled = !mt; }
    }
  }).catch(() => {});
  fillSlots();
  main.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', async () => {
    try { await store.save(`slot${b.dataset.save}`, serialise(), meta()); say(`Saved to slot ${b.dataset.save}.`); fillSlots(); } catch { say('The game could not be saved on this device.'); }
  }));
  main.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', async () => {
    const n = b.dataset.load, m = (await store.metas())[`slot${n}`];
    if (!m) return;
    replaceWarning(`Load slot ${n}?`, `Slot ${n} holds ${metaText(m)}. Loading it replaces the career you are playing (${metaText(meta())}), which is lost unless it is saved in another slot.`, `Load slot ${n}`, () => openSave(`slot${n}`));
  }));
  on('newcareer', () => replaceWarning('Start a new career?', `A new career replaces the one you are playing (${metaText(meta())}) once you create your player, and it is lost unless it is saved in a slot.`, 'Start a new career', () => { showNav(false); createScreen(); }));
  on('hall', hallScreen);
  on('export', async () => { try { await navigator.clipboard.writeText(serialise()); say('Save copied.'); } catch { say('Copying is not allowed here.'); } });
  on('import', () => { try { loadFrom(document.getElementById('imp').value); autosave(); render(); say('Save loaded.'); } catch (e) { say(e.message || 'That save could not be read.'); } });
  const useList = text => {
    const parsed = parseNames(text);
    if (!Object.keys(parsed).length) { say('No names found in that list.'); return; }
    S.namesText = text;
    setKey(NAMES_KEY, text);
    const n = applyRealNames(S.world, parsed);
    autosave();
    menuScreen();
    say(`Names loaded: ${n} clubs renamed.`);
  };
  on('loadnames', async () => {
    const f = document.getElementById('namesfile').files[0];
    useList(f ? await f.text() : document.getElementById('namestext').value);
  });
  on('realnames', async () => { const t = await builtInNames(); if (t) useList(t); });
  on('clearnames', () => { S.namesText = ''; applyRealNames(S.world, null); autosave(); menuScreen(); say('Back to made-up names.'); });
  on('snd', () => { toggleSound(); menuScreen(); });
  on('how', howScreen);
  on('quit', async () => { autosave(); await saving; S = null; title(); });
}

// Before anything replaces the career in progress: what is about to happen, and the way back.
function replaceWarning(heading, text, yes, go) {
  showNav(false);
  main.innerHTML = `<h2>${esc(heading)}</h2><p>${esc(text)}</p><div class="actions"><button id="no">No, back to the menu</button><button id="yes">${esc(yes)}</button></div>`;
  on('no', () => render());
  on('yes', go);
  focusHeading();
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
