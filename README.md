# From the Academy

A screen-reader-first, single-player football (soccer) career game. You are one player, from a fifteen-year-old academy kid to the end of your career. Built on the Ninety Minutes world.

See [DESIGN.md](DESIGN.md) for the full design.

## Status: Milestone 5 (life off the pitch)

- Create your player: name, nationality (any of 211 nations), academy country (every country in the Ninety Minutes world), position, preferred foot, starting background (top academy, small local club, late developer) and your academy club (top-level clubs for a top academy, the bottom two levels for a small local club, any club for a late developer).
- Your academy club comes from that country's real league structure, with fictional clubs in real towns. A twelve-team under-18 league around your club's level, played home and away from August to May.
- Every week: a training focus, training intensity and what to do with your free time (rest, extra session, schoolwork, friends, video study). Fitness, mood, the coach's opinion, education, injuries and a little luck (growth spurts, being noticed).
- Growth with no hidden ceiling: training, intensity, rest, playing time, mood, coaching and a small natural aptitude.
- A rival for your position. Selection on ability, form, fitness, mood and the coach's opinion: start, bench or left out.
- Matches as key moments: about 3 to 6 per match depending on your position, each with three choices; the details of each situation make some choices smarter. Ratings out of 10, goals, assists, expected goals and expected assists, clean sheets, cards.
- Season review, then the summer's business.
- Scholarship decision after your first season: your academy's offer (judged on ability against its youth level, the coach's opinion, form and schoolwork) and offers from other clubs that have been watching.
- Decision day in February of your second scholarship year: a first professional contract, or release in the summer. Other clubs can offer too. Ask for more once on a professional offer: the club improves it or holds firm.
- Release and trials: five clubs invite you, three trial matches played as key moments, an offer or not after each. No offers: amateur terms (at 16) or a one-year deal (later) at a club at the bottom, with another look next summer.
- Contracts with weekly wages in the country's currency, savings, contract renewals when a professional contract runs out, and moves between clubs at the start of a season.
- Under-21 league from age 18 to 21.
- The football world runs on the Ninety Minutes engines (lite.js, continental.js and their helpers, copied into js/shared): every country's leagues in their real formats and calendars, all play-offs (including the North American league's 34-game Division Series format and 16-team play-offs, split seasons, Apertura and Clausura, relegation play-offs and play-outs), every domestic cup, the feeder leagues, B teams, and every continental club competition (the US Open Cup, the Leagues Cup, the Canadian Championship, the Champions Cup, the European cups, the Libertadores, the Asian and African cups, the Club World Cup). England is added to that engine (js/shared/data/england-lite.js) with its real play-off formats (including the six-team Second Division play-offs) and its three cups.
- Your club's matches in every competition are held back and played as key moments when you are picked; your result goes back into the world, which adds extra time and penalties when a knockout needs them.
- League salary rules: the North American league's senior minimum for first-team contracts, North American salaries shown by the year, and unpaid academy places there.
- Saves are kept in IndexedDB (a career holds the whole world). Careers from earlier versions carry on in a new world with the player's skills, contract, money, agent and history.
- The first team: the manager calls you up when you are close to the first team's level (sooner the older you are), picks you to start, puts you on the bench or leaves you out against your first-team rival, and you drop down to the youth side when you are not in the matchday squad. Midweek rounds when a league has more rounds than weekends. A first-team debut.
- The manager's opinion: training, video study and first-team performances.
- Loans: ask in the mid-season window (refused if you are a regular), a summer season-long loan suggested by the club, three offers from clubs where you would play, and the loan's effect on your manager when you return.
- Agents: five levels, each taking a cut of your wages; better agents get better terms and more interest, and can look for a club for you in a window.
- Contracts with wages that follow your ability and what the club can pay, length, signing bonus, release clause and a promised role; talks where every request makes the next harder, other clubs walk away when their patience runs out, and your own club gives its final word.
- Market value from ability, age and contract length. Transfer windows mid-season (moves at home, straight away) and in the summer (at home and abroad, from the next season). Bids, your club's answer (release clauses, transfer requests, broken promises and a contract running down all make selling likelier), then personal terms.
- Asking for a new contract, transfer requests, promises checked at the end of each season, and settling in when you move to a country with another language.
- Life off the pitch (Milestone 5): money each week (wages, the agent's cut, sponsors, living costs and lifestyle; family help while living at home on little or no wage; debt and selling up), match bonuses for first-team appearances, wins, goals and assists, housing from the family home to a mansion, diet, personal trainer, social life, hobby and car, each with its costs and effects on recovery, growth, injuries, mood and professionalism; reputation, the fans and public image; scandals; sponsorship offers from fictional brands as your name grows; press interviews after big days, bad days, runs on the bench, transfer rumours and scandals; and a personality (professionalism, temperament, ambition, loyalty, ego) shaped by your choices and shown in plain words, with effects on growth, injuries, mood and transfer interest. A Life page brings it together.
- Real names follow levels, groups and divisions (in closed leagues, real clubs go to their own towns), the feeder clubs, league, cup and continental competition names.
- Real names: load the Ninety Minutes real names list (`names/real-names.txt`) from the Menu or when starting a career.
- Autosave, three save slots, and save copy and paste.

## Testing

Play it on GitHub Pages. Everything runs in the browser and saves on the device.
