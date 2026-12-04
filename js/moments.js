// Key moments: the situations your player faces in a match, the choices you get, and how each can turn out.
// Each choice uses a mix of skills; the cue in the situation makes some choices smarter than others.
// Outcome fields: t (text), r (rating change), goal ('you' | 'tm' | 'them'), tm (chance a teammate then scores,
// giving you the assist), shot (your shot's expected-goals value), concede (chance they score after your mistake),
// follow (another moment straight after), coach (the coach's opinion of the decision).

const S = (label, w, base, ok, fail, extra = {}) => ({ label, w, base, ok, fail, ...extra });

export const MOMENTS = {
  oneOnOne: {
    text: 'A ball over the top and you are through, one on one with the keeper.',
    variants: [
      { t: 'The keeper is rushing off his line.', mod: [-3, 4, 9] },
      { t: 'The keeper stays on his line.', mod: [5, 1, -6] },
      { t: 'A defender is closing fast from behind.', mod: [6, -6, 0] },
    ],
    choices: [
      S('Shoot early and low', { fin: 3, cmp: 2 }, 4, { t: 'Low and hard into the corner. Goal!', r: 1, goal: 'you', shot: 0.45 }, { t: 'You snatch at it and it skids wide.', r: -0.3, shot: 0.45 }, { near: 'The keeper gets a hand to it and pushes it round the post.' }),
      S('Round the keeper', { dri: 3, pac: 1, cmp: 2 }, 0, { t: 'You drop the shoulder, go round him and roll it in. Goal!', r: 1.1, goal: 'you', shot: 0.5 }, { t: 'The keeper reads it and smothers the ball at your feet.', r: -0.3, shot: 0.5 }),
      S('Chip him', { fin: 2, cmp: 2, vis: 1 }, -3, { t: 'A delicate chip over the keeper and into the net. Goal!', r: 1.2, goal: 'you', shot: 0.4 }, { t: 'The chip floats over the bar.', r: -0.35, shot: 0.4 }, { near: 'The chip drops just over the bar. So close.' }),
    ],
  },
  boxChance: {
    text: 'The ball drops to you on the edge of the six-yard box.',
    variants: [
      { t: 'The box is crowded with bodies.', mod: [-4, 6, 2] },
      { t: 'You have a yard of space.', mod: [6, -2, 0] },
      { t: '{tm} is unmarked at the back post.', mod: [-2, 9, -2] },
    ],
    choices: [
      S('Shoot first time', { fin: 3, cmp: 1 }, 4, { t: 'First time, into the roof of the net. Goal!', r: 1, goal: 'you', shot: 0.38 }, { t: 'It is blocked on the line.', r: -0.15, shot: 0.38 }, { near: 'Great reflex save from the keeper.' }),
      S('Square it to {tm}', { pas: 2, vis: 2 }, 6, { t: 'You slide it across to {tm}.', r: 0.3, tm: 0.6 }, { t: 'The pass is cut out by a defender.', r: -0.2 }, { coach: 1 }),
      S('Take a touch to set yourself', { dri: 2, cmp: 2 }, 0, { t: 'One touch to set it, then you finish calmly. Goal!', r: 1, goal: 'you', shot: 0.32 }, { t: 'The touch is heavy and the chance is gone.', r: -0.3 }),
    ],
  },
  cross: {
    text: 'A cross is coming in from the {side}.',
    variants: [
      { t: 'It is whipped in towards the near post.', mod: [6, -3, 0] },
      { t: 'It is floated deep towards the far post.', mod: [-4, 6, 0] },
      { t: 'The defenders are dropping deep.', mod: [-2, -1, 7] },
    ],
    choices: [
      S('Attack the near post', { hea: 3, pos: 1, str: 1 }, 0, { t: 'You get across your marker and glance it in. Goal!', r: 1, goal: 'you', shot: 0.22 }, { t: 'The header flies over.', r: -0.15, shot: 0.22 }, { near: 'Your header is clawed away by the keeper.' }),
      S('Hold your run at the back post', { hea: 2, pos: 2 }, 0, { t: 'It reaches you at the far post and you nod it down and in. Goal!', r: 1, goal: 'you', shot: 0.25 }, { t: 'The ball never reaches you; it is cleared.', r: -0.05 }),
      S('Pull back to the edge of the box', { pos: 2, cmp: 1, fin: 1 }, 2, { t: 'The defence clears it straight to you. You hit it on the volley. Goal!', r: 1.2, goal: 'you', shot: 0.12 }, { t: 'The clearance goes elsewhere.', r: -0.05 }, { near: 'Your volley flashes just wide.' }),
    ],
  },
  wing: {
    text: 'You pick the ball up out wide, one on one with their full-back.',
    variants: [
      { t: 'He is showing you down the line.', mod: [5, -3, 1] },
      { t: 'He is standing off you.', mod: [0, 6, 1] },
      { t: 'A second defender is coming across to double up.', mod: [-5, -5, 7] },
    ],
    choices: [
      S('Beat him on the outside and cross', { pac: 2, dri: 2, cro: 2 }, 2, { t: 'You burn past him and whip in a cross for {tm}.', r: 0.35, tm: 0.42 }, { t: 'He stays with you and wins the ball.', r: -0.2 }),
      S('Cut inside and shoot', { dri: 2, fin: 2 }, -2, { t: 'Inside, onto your strong foot, curled into the far corner. Goal!', r: 1.1, goal: 'you', shot: 0.1 }, { t: 'The shot is blocked.', r: -0.15, shot: 0.1 }, { near: 'Your curler drifts just past the post.' }),
      S('Play it back and keep the ball', { pas: 2, cmp: 1 }, 10, { t: 'You keep it simple and your team keeps the ball.', r: 0.05, coach: 1 }, { t: 'The pass back is loose and they win it.', r: -0.25 }),
    ],
  },
  counter: {
    text: 'Counter-attack! You carry the ball forward; it is three on two.',
    variants: [
      { t: '{tm} is sprinting into space on your right.', mod: [6, -2, 0] },
      { t: 'The defenders are backing off you.', mod: [-2, 6, 0] },
      { t: 'Their midfield is racing back.', mod: [2, -3, 5] },
    ],
    choices: [
      S('Slip in {tm}', { pas: 2, vis: 2 }, 3, { t: 'Perfectly weighted into the path of {tm}.', r: 0.4, tm: 0.55 }, { t: 'The pass is overhit and runs out of play.', r: -0.25 }, { coach: 1 }),
      S('Drive at goal and shoot', { dri: 2, pac: 1, fin: 2 }, -1, { t: 'You drive on and fire past the keeper. Goal!', r: 1.1, goal: 'you', shot: 0.2 }, { t: 'You run into a defender and the chance is gone.', r: -0.3, shot: 0.2 }, { coach: -0.5 }),
      S('Slow it down and wait for support', { cmp: 2, pas: 1 }, 8, { t: 'You hold it up and your team builds the attack.', r: 0, coach: 0.5 }, { t: 'You dwell on it and are dispossessed.', r: -0.3 }),
    ],
  },
  holdUp: {
    text: 'A long ball is played up to you. Your back is to goal and a defender is tight on you.',
    variants: [
      { t: 'He is right up against you.', mod: [3, 5, -2] },
      { t: 'You feel him off your shoulder; there is room to turn.', mod: [0, -4, 6] },
      { t: '{tm} is running past you.', mod: [0, 6, 0] },
    ],
    choices: [
      S('Hold it up and lay it off', { str: 2, cmp: 1, pas: 1 }, 4, { t: 'You shield it, then lay it off. Good centre-forward play.', r: 0.25, coach: 1 }, { t: 'He nicks it off you.', r: -0.2 }),
      S('Flick it on for the runner', { hea: 2, vis: 2 }, 0, { t: 'A clever flick sends {tm} through.', r: 0.35, tm: 0.45 }, { t: 'The flick goes straight to a defender.', r: -0.15 }),
      S('Turn him and go', { dri: 2, pac: 2 }, -4, { t: 'You spin him and you are away!', r: 0.3, follow: 'oneOnOne' }, { t: 'He reads the turn and steps in.', r: -0.25 }),
    ],
  },
  freeKick: {
    text: 'Free kick, about twenty-two yards out, and you are standing over it.',
    variants: [
      { t: 'The wall looks badly set.', mod: [5, 0, 0] },
      { t: 'Your big centre-backs are up in the box.', mod: [-2, 6, 0] },
      { t: 'Their wall is huge.', mod: [-6, 1, 5] },
    ],
    choices: [
      S('Go for goal', { fin: 2, cmp: 1, cro: 1 }, -6, { t: 'Up and over the wall and into the top corner. Goal!', r: 1.2, goal: 'you', shot: 0.08 }, { t: 'It thumps into the wall.', r: -0.1, shot: 0.08 }, { near: 'It clips the top of the bar!' }),
      S('Cross it into the box', { cro: 3 }, 2, { t: 'An inviting delivery into the box.', r: 0.2, tm: 0.25 }, { t: 'The cross is headed away.', r: -0.05 }),
      S('Play a short routine', { pas: 2, vis: 2 }, 3, { t: 'The routine works and {tm} gets a clear shot.', r: 0.25, tm: 0.3 }, { t: 'The routine breaks down.', r: -0.1 }),
    ],
  },
  penalty: {
    text: 'Penalty! The coach has given you the ball.',
    variants: [{ t: 'The keeper is bouncing on his line.', mod: [0, 0, 0] }],
    choices: [
      S('Placed, bottom corner', { fin: 2, cmp: 3 }, 12, { t: 'Sent the keeper the wrong way. Goal!', r: 0.8, goal: 'you', shot: 0.76 }, { t: 'The keeper guesses right and saves it.', r: -0.6, shot: 0.76 }),
      S('Power, top corner', { fin: 3, cmp: 1 }, 8, { t: 'Unstoppable, into the top corner. Goal!', r: 0.9, goal: 'you', shot: 0.76 }, { t: 'You lean back and it sails over.', r: -0.7, shot: 0.76 }),
      S('Down the middle', { cmp: 4 }, 10, { t: 'The keeper dives and you stroke it down the middle. Goal!', r: 0.85, goal: 'you', shot: 0.76 }, { t: 'The keeper stays put and blocks it with his legs.', r: -0.7, shot: 0.76 }),
    ],
  },
  throughBall: {
    text: 'You receive the ball between the lines.',
    variants: [
      { t: '{tm} is making a run in behind.', mod: [7, -2, 0] },
      { t: 'There is space twenty-five yards out.', mod: [-2, 5, 0] },
      { t: 'Their whole team is behind the ball.', mod: [-5, -1, 6] },
    ],
    choices: [
      S('Thread a through ball to {tm}', { pas: 2, vis: 3 }, 0, { t: 'A beautiful pass splits the defence for {tm}.', r: 0.45, tm: 0.45 }, { t: 'The pass is intercepted.', r: -0.2 }),
      S('Shoot from distance', { fin: 2, cmp: 1, str: 1 }, -8, { t: 'You let fly, and it screams into the net. Goal!', r: 1.3, goal: 'you', shot: 0.05 }, { t: 'The shot flies high and wide.', r: -0.2, shot: 0.05 }, { near: 'A fingertip save from the keeper!', coach: -0.5 }),
      S('Switch the play wide', { pas: 2, vis: 1 }, 8, { t: 'You switch it and stretch their defence.', r: 0.1, coach: 0.5 }, { t: 'The switch goes out of play.', r: -0.15 }),
    ],
  },
  press: {
    text: 'Their midfielder takes a heavy touch near you.',
    variants: [
      { t: 'He has his back to you.', mod: [6, -2, 0] },
      { t: 'He has a teammate free behind you.', mod: [-3, 5, 0] },
      { t: 'You have already been booked.', mod: [0, 2, -12] },
    ],
    choices: [
      S('Press and win it', { tac: 2, pac: 1, wor: 2 }, 0, { t: 'You win the ball back high up the pitch!', r: 0.35, follow: 'counter' }, { t: 'He rides the challenge and plays through you.', r: -0.2 }),
      S('Hold your position', { pos: 3 }, 8, { t: 'You stay in shape and they go backwards.', r: 0.1, coach: 0.5 }, { t: 'He has time to pick a pass forward.', r: -0.05 }),
      S('Take him down', { tac: 2, cmp: 1 }, 4, { t: 'A cynical foul stops the attack. The referee waves play on with a warning.', r: 0, coach: -0.5 }, { t: 'Booked for the foul.', r: -0.3, card: true }),
    ],
  },
  trackRunner: {
    text: 'Their midfielder bursts past you towards the box.',
    variants: [
      { t: 'Your centre-backs are both busy with strikers.', mod: [6, -6, 0] },
      { t: 'A defender is free to pick him up.', mod: [-2, 6, -2] },
      { t: 'He is running into the area.', mod: [2, 0, -8] },
    ],
    choices: [
      S('Track him all the way', { sta: 2, wor: 2, mar: 1 }, 2, { t: 'You chase him down and nick the ball away.', r: 0.4, coach: 1 }, { t: 'He gets away from you and shoots.', r: -0.2, concede: 0.3 }),
      S('Pass him on to the defender', { pos: 3 }, 2, { t: 'The defender picks him up and you cover the space.', r: 0.15 }, { t: 'Nobody picks him up.', r: -0.35, concede: 0.4, coach: -1 }),
      S('Pull his shirt', { tac: 1, str: 1 }, 2, { t: 'A tug of the shirt stops him. Free kick, no card.', r: -0.05 }, { t: 'Booked for pulling him back.', r: -0.35, card: true }),
    ],
  },
  lastDitch: {
    text: 'Their striker is through on goal and you are the last defender.',
    variants: [
      { t: 'He has let the ball run away from him.', mod: [7, 0, -2] },
      { t: 'He has the ball tight under control.', mod: [-4, 5, 1] },
      { t: 'You are level with him, shoulder to shoulder.', mod: [0, -2, 7] },
    ],
    choices: [
      S('Slide in', { tac: 3, pac: 1 }, 0, { t: 'A perfectly timed slide takes the ball clean. What a tackle!', r: 0.7 }, { t: 'You mistime it.', r: -0.6, concede: 0.75, card: true }),
      S('Jockey and delay', { pos: 2, mar: 2, cmp: 1 }, 2, { t: 'You hold him up until help arrives and the danger passes.', r: 0.45, coach: 0.5 }, { t: 'He gets his shot away.', r: -0.3, concede: 0.45 }),
      S('Muscle him off the ball', { str: 3, tac: 1 }, 0, { t: 'You get your body in and shrug him off the ball.', r: 0.5 }, { t: 'He holds you off and shoots.', r: -0.35, concede: 0.45 }),
    ],
  },
  defCorner: {
    text: 'Corner against you. You are marking their tallest player.',
    variants: [
      { t: 'The kick is swinging in towards the six-yard box.', mod: [6, -2, 0] },
      { t: 'He is trying to block you off.', mod: [-3, 6, 1] },
      { t: 'They have three players around the penalty spot.', mod: [-2, 0, 6] },
    ],
    choices: [
      S('Attack the ball', { hea: 3, str: 1 }, 2, { t: 'You rise highest and head it clear.', r: 0.35 }, { t: 'He beats you in the air.', r: -0.3, concede: 0.35 }),
      S('Stay tight on your man', { mar: 3, str: 1 }, 2, { t: 'You stick to him and he never gets near it.', r: 0.25 }, { t: 'He loses you with a late run.', r: -0.35, concede: 0.4 }),
      S('Hold your zone', { pos: 3, hea: 1 }, 2, { t: 'You hold the zone and clear the second ball.', r: 0.25 }, { t: 'The ball lands in the gap you left.', r: -0.3, concede: 0.3 }),
    ],
  },
  attCorner: {
    text: 'Corner to your team, and you have gone up into the box.',
    variants: [
      { t: 'The taker is aiming at the near post.', mod: [6, -2, 0] },
      { t: 'Their keeper looks nervous under high balls.', mod: [0, 6, 0] },
      { t: 'Their defenders are packing the six-yard box.', mod: [-3, -3, 6] },
    ],
    choices: [
      S('Near-post flick', { hea: 2, pos: 2 }, -2, { t: 'You flick it on and it loops into the far corner. Goal!', r: 1, goal: 'you', shot: 0.12 }, { t: 'You do not get a touch.', r: -0.05 }, { near: 'Your flick hits the post!' }),
      S('Attack the far post', { hea: 3, str: 1 }, -2, { t: 'A towering header at the far post. Goal!', r: 1, goal: 'you', shot: 0.14 }, { t: 'The header goes over.', r: -0.1, shot: 0.14 }),
      S('Wait at the edge for a second ball', { pos: 1, fin: 2, cmp: 1 }, -2, { t: 'The ball breaks to you and you drill it in. Goal!', r: 1.1, goal: 'you', shot: 0.07 }, { t: 'Nothing comes your way.', r: 0 }),
    ],
  },
  playOut: {
    text: 'The keeper rolls the ball to you. Their striker is coming to press.',
    variants: [
      { t: 'Your midfielder has shown for it.', mod: [6, -2, -4] },
      { t: 'Their whole front line is pressing.', mod: [-3, 6, -6] },
      { t: 'The striker is coming at you too fast.', mod: [0, 2, 5] },
    ],
    choices: [
      S('Pass into midfield', { pas: 2, cmp: 2 }, 3, { t: 'A crisp pass breaks the press.', r: 0.2, coach: 0.5 }, { t: 'The pass is intercepted in a dangerous area.', r: -0.45, concede: 0.35 }),
      S('Go long', { pas: 2, str: 1 }, 10, { t: 'A long ball up the pitch. Safe.', r: 0.05 }, { t: 'The long ball goes straight to them.', r: -0.1 }),
      S('Beat the striker', { dri: 2, cmp: 2 }, -4, { t: 'You drop the shoulder, beat him and step into midfield.', r: 0.35 }, { t: 'He takes it off you!', r: -0.7, concede: 0.5, coach: -1 }),
    ],
  },
  fullBack: {
    text: 'Their winger has the ball and is running at you.',
    variants: [
      { t: 'He wants to cut inside onto his stronger foot.', mod: [6, -2, 1] },
      { t: 'He has the ball too far in front of him.', mod: [-1, 7, 0] },
      { t: 'Your midfielder is racing back to help.', mod: [0, -3, 7] },
    ],
    choices: [
      S('Show him down the line', { pos: 2, mar: 2 }, 2, { t: 'You force him wide and he runs it out of play.', r: 0.3 }, { t: 'He gets the cross in.', r: -0.2, concede: 0.2 }),
      S('Tackle now', { tac: 3, pac: 1 }, 0, { t: 'You win it cleanly.', r: 0.4 }, { t: 'He skips past your challenge.', r: -0.35, concede: 0.25 }),
      S('Wait for help', { pos: 2, cmp: 1 }, 1, { t: 'You hold him up, the help arrives and you win it together.', r: 0.25, coach: 0.5 }, { t: 'He does not wait for your help to arrive.', r: -0.25, concede: 0.2 }),
    ],
  },
  overlap: {
    text: 'Your winger has the ball and the space outside him is empty.',
    variants: [
      { t: 'Their winger has not tracked you.', mod: [6, -2, 0] },
      { t: 'Your team is defending a lead late on.', mod: [-4, 6, 0] },
      { t: 'Their full-back is watching the winger, not you.', mod: [4, 0, 4] },
    ],
    choices: [
      S('Overlap and cross', { sta: 1, pac: 1, cro: 3 }, 0, { t: 'You overlap, take the ball and drill a cross in for {tm}.', r: 0.35, tm: 0.4 }, { t: 'Your cross hits the first man.', r: -0.15 }),
      S('Stay back', { pos: 3 }, 8, { t: 'You hold your position. Solid.', r: 0.05, coach: 0.5 }, { t: 'The attack fizzles out without you.', r: -0.05 }),
      S('Underlap into the box', { pac: 1, dri: 1, pos: 2 }, -2, { t: 'You arrive in the box untracked.', r: 0.2, follow: 'boxChance' }, { t: 'The ball never comes.', r: -0.05 }),
    ],
  },
  trackBack: {
    text: 'Your team loses the ball and they break.',
    variants: [
      { t: 'You are the nearest player to the ball.', mod: [6, -4, 0] },
      { t: 'Your defence is outnumbered.', mod: [5, -6, -2] },
      { t: 'Your defence has numbers back.', mod: [-3, 6, 0] },
    ],
    choices: [
      S('Sprint back', { sta: 2, wor: 2, pac: 1 }, 4, { t: 'You get back in time and the danger is gone.', r: 0.3, coach: 1 }, { t: 'You cannot get back in time.', r: -0.1, concede: 0.25 }),
      S('Stay high for the counter', { pos: 2 }, 0, { t: 'They lose it and you are ready to break.', r: 0.15, follow: 'counter' }, { t: 'They exploit the gap you left.', r: -0.25, concede: 0.35, coach: -1 }),
      S('Take a tactical foul', { tac: 1, cmp: 1 }, 4, { t: 'You stop the break with a foul. No card.', r: 0.05 }, { t: 'Booked for the foul.', r: -0.25, card: true }),
    ],
  },
  run: {
    text: 'Your team is building an attack down the {side}.',
    variants: [
      { t: 'Their defensive line is high.', mod: [7, -2, 0] },
      { t: 'Your midfielder is surrounded.', mod: [-3, 7, 0] },
      { t: 'There is space in the box.', mod: [0, -2, 6] },
    ],
    choices: [
      S('Run in behind', { pac: 2, pos: 2 }, -1, { t: 'You time the run perfectly and the ball comes to you.', r: 0.2, follow: 'oneOnOne' }, { t: 'Offside.', r: -0.15 }),
      S('Drop short to help', { pas: 2, wor: 1 }, 6, { t: 'You give your teammate an option and keep the move going.', r: 0.15, coach: 0.5 }, { t: 'The move breaks down anyway.', r: 0 }),
      S('Get into the box', { pos: 3 }, 0, { t: 'You arrive in the box as the ball comes in.', r: 0.1, follow: 'boxChance' }, { t: 'The ball goes elsewhere.', r: 0 }),
    ],
  },
  gkOneOnOne: {
    text: 'Their striker is clean through on you.',
    variants: [
      { t: 'His touch is a little heavy.', mod: [7, -2, -2] },
      { t: 'He is steady, head up.', mod: [-4, 2, 5] },
      { t: 'He is coming in at an angle.', mod: [0, 6, 0] },
    ],
    choices: [
      S('Rush out and smother', { aer: 1, ref: 1, cmp: 2 }, 0, { t: 'You are out like a flash and smother it at his feet!', r: 0.7 }, { t: 'He nips it round you.', r: -0.4, concede: 0.85 }),
      S('Stay on your line', { ref: 3 }, -2, { t: 'He shoots and you fly to your left to save!', r: 0.7 }, { t: 'He picks his spot.', r: -0.2, concede: 0.85 }),
      S('Narrow the angle and stay big', { pos: 2, cmp: 2 }, 0, { t: 'You make yourself big and the shot hits you.', r: 0.6 }, { t: 'He slides it under you.', r: -0.35, concede: 0.85 }),
    ],
  },
  gkCross: {
    text: 'A high cross is coming into your box.',
    variants: [
      { t: 'It is hanging in the air, close to your goal.', mod: [6, 0, -3] },
      { t: 'There are bodies everywhere.', mod: [-4, 6, 1] },
      { t: 'It is drifting towards the far post.', mod: [-5, -1, 6] },
    ],
    choices: [
      S('Come and claim it', { aer: 3, han: 2 }, 0, { t: 'You come through the crowd and catch it cleanly.', r: 0.35, coach: 0.5 }, { t: 'You drop it!', r: -0.6, concede: 0.5 }),
      S('Punch it clear', { aer: 2, str: 1 }, 2, { t: 'A strong punch clears the danger.', r: 0.2 }, { t: 'The punch only goes as far as one of them.', r: -0.3, concede: 0.3 }),
      S('Stay on your line', { ref: 2, pos: 2 }, 0, { t: 'The header comes in and you save it!', r: 0.45 }, { t: 'An unmarked header beats you.', r: -0.3, concede: 0.6 }),
    ],
  },
  gkShot: {
    text: 'A shot is coming in from the edge of the box.',
    variants: [
      { t: 'It is dipping towards the top corner.', mod: [2, -2, 0] },
      { t: 'It is low and skidding.', mod: [-3, 4, 0] },
      { t: 'It takes a deflection!', mod: [0, 0, 0] },
    ],
    choices: [
      S('Full-stretch dive', { ref: 3 }, 2, { t: 'A flying save tips it round the post!', r: 0.6 }, { t: 'It is in the corner, beyond you.', r: -0.15, concede: 0.85 }),
      S('Get your body behind it', { han: 2, pos: 2 }, 2, { t: 'You get behind it and hold on.', r: 0.45 }, { t: 'It squirms under your body!', r: -0.5, concede: 0.75 }),
      S('Parry it wide', { ref: 2, han: 1 }, 2, { t: 'You parry it safely away from danger.', r: 0.45 }, { t: 'You parry it straight back out to a striker.', r: -0.4, concede: 0.5 }),
    ],
  },
  gkDistribution: {
    text: 'You have the ball in your hands.',
    variants: [
      { t: 'Your full-back is free on the touchline.', mod: [6, -2, 0] },
      { t: 'Their players have pushed up high.', mod: [-3, 6, 0] },
      { t: 'You are winning and time is ticking.', mod: [0, 0, 6] },
    ],
    choices: [
      S('Quick throw to your full-back', { kic: 1, vis: 2 }, 4, { t: 'A quick throw starts an attack.', r: 0.15, coach: 0.5 }, { t: 'The throw is intercepted.', r: -0.3, concede: 0.15 }),
      S('Long kick to the striker', { kic: 3 }, 4, { t: 'A huge kick finds your striker.', r: 0.15 }, { t: 'They win the header.', r: -0.05 }),
      S('Take your time', { cmp: 2 }, 6, { t: 'You take your time and let your team reset.', r: 0.05 }, { t: 'The referee warns you about time-wasting.', r: -0.1 }),
    ],
  },
};

// Which moments each kind of player gets, and how often.
export const BY_FAMILY = {
  ST: [['oneOnOne', 3], ['boxChance', 4], ['cross', 3], ['holdUp', 3], ['run', 3], ['counter', 1], ['trackBack', 1], ['freeKick', 0.5], ['penalty', 0.4]],
  WIDE: [['wing', 4], ['counter', 2], ['run', 2], ['boxChance', 2], ['trackBack', 2], ['cross', 1], ['freeKick', 0.7], ['penalty', 0.2]],
  AM: [['throughBall', 4], ['boxChance', 2], ['counter', 2], ['run', 2], ['press', 1], ['freeKick', 1], ['wing', 1], ['penalty', 0.3]],
  MID: [['throughBall', 3], ['press', 3], ['trackRunner', 3], ['trackBack', 2], ['counter', 1], ['playOut', 1], ['freeKick', 0.5]],
  FB: [['fullBack', 4], ['overlap', 3], ['playOut', 1], ['defCorner', 1], ['trackBack', 1], ['lastDitch', 1]],
  DEF: [['lastDitch', 3], ['defCorner', 3], ['playOut', 3], ['attCorner', 1], ['trackRunner', 1], ['fullBack', 1]],
  GK: [['gkShot', 4], ['gkOneOnOne', 2], ['gkCross', 3], ['gkDistribution', 2]],
};

// Which moments are your team attacking (a defensive success or failure means nothing for the other team).
export const DEFENSIVE = new Set(['trackRunner', 'lastDitch', 'defCorner', 'fullBack', 'gkOneOnOne', 'gkCross', 'gkShot', 'trackBack', 'press', 'playOut']);
