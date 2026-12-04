# From the Academy — Design Doc

A single-player soccer career game. You are one player, from academy kid to retirement. It is built on the Ninety Minutes world: the same countries, leagues, cups, continental competitions, real-names import file, contracts, transfers and player skill model.

Screen-reader first: playable with VoiceOver on iPhone and JAWS on computer, with no repetitive spoken instructions.

## Core decisions (settled)

- Its own game, separate from Ninety Minutes, sharing its world and data.
- Matches are played as **key moments**: no live control, no pure sim.
- You pick your nationality, position, preferred foot and starting background.
- Potential is **not fixed**. It is shaped entirely by your choices, plus a little luck.
- Life off the pitch is included: agent, contracts, press, teammates, money, housing and lifestyle.
- **No simming matches.** Every match you are in the squad for is played, so matches stay short (about 2–4 minutes).

## 1. Career start

- **Create your player:** name, nationality, position, preferred foot, and a starting background:
  - Top academy: better coaching and facilities, but tougher competition for places.
  - Small local club: more minutes early, but a weaker pathway.
  - Late developer: lower starting skills, faster early growth.
- You start at about age 15 in an academy in your country, at a club chosen from your background.

## 2. Academy years (about 15–17)

- Youth league matches played as key moments.
- Weekly choices: training focus, rest, schoolwork or education, extra sessions.
- Big decision points:
  - Scholarship offer at 16. If no offer comes, you're released and go to trials at other clubs.
  - First professional contract at 17–18.
- Youth national team call-ups are possible.

## 3. Matches: key moments

- Commentary covers the match. Only your player's involvement is told in detail, and the rest is summarized.
- About 3–8 moments per match, depending on position, role, form and how the match is going:
  - Striker: chances in the box, holding up the ball, runs in behind.
  - Midfielder: line-breaking passes, pressing, long shots, tracking runners.
  - Defender: last-ditch tackles, aerial duels, covering, playing out from the back.
  - Goalkeeper: saves, claiming crosses, one-on-ones, distribution.
- Each moment gives 2–4 choices. The outcome depends on your skills, the situation (pressure, fatigue, score, minute) and some luck.
- Off-the-ball choices (make the run or hold position, track back or stay high) affect your rating and what the manager thinks of you.
- After the match: a rating out of 10, your stats and the manager's reaction.
- Bench: sometimes you're brought on late and only get the last moments. Not picked: you only get the result.

## 4. Growth and potential

- Skills use the same detailed model as Ninety Minutes (finishing, heading, passing, tackling, pace and so on).
- There is no hidden ceiling. Growth comes from:
  - training focus and intensity
  - playing time and the level you play at
  - rest and recovery
  - lifestyle choices
  - how you handle setbacks (injuries, being dropped)
  - coaching quality and facilities at your club
  - a little luck (growth spurts, a coach who clicks with you)
- Ageing: physical skills (pace, stamina) decline first, from about the late 20s. Mental and technical skills hold up longer.
- Position changes: you can retrain into a new position if your skills suit it, and a manager may suggest it.

## 5. Your club life

- **Manager opinion** affects selection, contract offers and loan decisions.
- **Teammate relationships** affect chemistry, captaincy votes and dressing-room events.
- **Fans and reputation:** local and international reputation, growing from performances and big moments.
- Squad status: prospect, rotation, key player, star.
- Loans: you can ask for a loan, or the club may send you on one to lower-league or foreign clubs.

## 6. Agent, contracts and transfers

- Hire an agent (better agents cost more and find better deals).
- Contract talks: wages, length, signing bonus, release clause, squad-status promises.
- Transfer requests, interest from other clubs, moving abroad (language and settling-in effects).
- Broken promises from the club can lead to unhappiness and a transfer request.

## 7. Life off the pitch

- **Money:** wages, bonuses and sponsorships come in; living costs and the agent's fee go out.
- **Housing:** a better home gives better rest and recovery, but costs more.
- **Lifestyle choices:** nights out, a diet or personal trainer, hobbies. These affect fitness, morale, growth and how the press sees you.
- **Press:** interviews where your answers affect reputation, manager opinion and fan opinion.
- Personality develops from your choices and is shown in plain words.

## 8. International career

- Youth national teams first (Under-17, Under-19, Under-21), then the senior team.
- Qualifiers and tournaments use the Ninety Minutes international system.
- Dual nationality: if eligible, you choose which country to represent.

## 9. Honours and legacy

- Season awards: player of the season, young player, golden boot, team of the season.
- A fictional world player award.
- Career stats: appearances, goals, assists, expected goals and expected assists, ratings and clean sheets for keepers and defenders.
- Retirement: you choose when to retire, and a legacy page records your career and honours.
- Hall of fame across careers on this device.

## 10. Accessibility and controls

- Plain HTML/JS, built for VoiceOver and JAWS.
- Moments are focused buttons with short labels. Commentary is read once, with no repeated instructions.
- A readable match log is kept.
- Sound effects on.

## Real names

- The game ships with fictional names, like Ninety Minutes.
- The Ninety Minutes real-names file (leagues, cups and clubs) can be imported and works fully in this game.

## Not planned

- A retired player cannot be carried into Ninety Minutes. The two games stay separate; retirement ends the career with the legacy page.

## Milestones (proposed)

1. Player creation and the academy season (youth league, key-moment matches, weekly choices, growth)
2. Scholarship, release and trials, then the first pro contract
3. First team and the full Ninety Minutes league world (with real-names import), manager opinion, loans
4. Agent, contracts and transfers
5. Life off the pitch (money, housing, lifestyle, press)
6. International career
7. Honours, ageing, retirement and legacy
8. Balance, polish, user guide, and App Store preparation
