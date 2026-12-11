# API Siege

A grade-up strategy game for Backend (ПО 25-K, moved to Mon 16.11.2026).
Students build API features of the chat; every working feature makes their server produce
more soldiers; soldiers take buildings on the map. Points come only from a student's own
solved work.

## Before the lesson

1. Plug in the Mac and join the college network.
2. Start the server:

   ```
   ./run.sh
   ```

   It prints the student address (`http://<Mac IP>:8080`) and the teacher key, and keeps the
   Mac awake while it runs. Stop it with Ctrl+C.
3. On the teacher PC, open `http://<Mac IP>:8080/teacher` and type the key once. Click anywhere
   on the page once so the browser allows sound. "Sound on / Sound off" in the top bar mutes the
   projector, and "Animations on / Animations off" next to it makes the hero icons in the strips and
   the lobby stand still and shows the game report without its animation (the page remembers both). The lab PCs never make a sound.
   A wrong key shows "Wrong teacher key" on the page (reload and type it again). If the server was
   restarted, students whose old login is no longer known go back to the name list by themselves.
4. Students open `http://<Mac IP>:8080` on the lab PCs, click their name and pick a hero. Python
   loads in their browser in the background ("Python ready" in the top bar). Until the first
   round, the projector shows the hero lobby: every online student with their hero and name.

A clean start: delete `data/ledger.json` and `data/events.jsonl` (the test runs made them).
Keep `data/roster.json` and `data/teacher_key.txt`. The ledger also holds the heroes, so a new
lesson with a fresh ledger means a new hero pick.

## During the lesson

- **Form teams**: as many 3 vs 3 matches as fit, the rest 2 vs 2, so nobody sits out with an even
  number online (22 online: three 3 vs 3 and one 2 vs 2; 20: two of each; 24: four 3 vs 3). Both
  teams of a match are always the same size. Teams are balanced by the journal average (snake
  draft), and the two closest teams meet. With an odd number online one student sits out this
  round, shown as "Sitting out this round: ..." over the maps: whoever sat out least so far (random
  among equals), and never someone who sat out the last round. With 2 or 3 online it makes one
  match, split as evenly as possible. A 2 vs 2 match plays the same map and rules as 3 vs 3. Sit-outs are counted when the round starts, so forming again before Start
  does not count twice. In setup you can move a student with the dropdown under their name, or
  move a sitter into a team. "Out" in the student list leaves someone out of every draw.
- **Start round**: a 5 s countdown with the versus splash on each map, then all matches start
  together (15 minutes by default).
- A match ends early when a team has no buildings left and no army on the road: the other team
  wins ("Blue has no buildings left. Red wins!"). The other matches play on; the round ends when
  every match has ended.
- **Several matches**: the maps sit in a grid, without the log column and without the "Built:" line
  under the heroes; each title bar shows the match's latest big event instead (see "Match log").
  Click a map (or its title bar) to see that match alone, with both; "All matches" or Esc goes back.
- **End round** stops early. Then form new teams for the next round: new teammates every round.
- **Projector mode** hides the student list, the points and the buttons. The panel icon at the top
  left hides or shows the student list on its own (the page remembers it).
- Click a student's name under a map to see their code live, and how much they pasted; click it
  again to close it. Under each hero: the task they are building, or in orange what they are
  attacking ("Duel with Kira", "Exam tower", "Barracks puzzle", "Attacking Red's rooms server").
- **Points CSV** downloads every student's points and the bonus.

## Rules in short

| What | Points | Effect on the map |
|---|---|---|
| Foundation (4 of them) | 10 | +15 soldiers per minute for that server; unlocks tasks |
| Task tier 1 / 2 / 3 / 4 / 5 | 5 / 10 / 15 / 20 / 25 | +10 / 15 / 20 / 25 / 30 soldiers per minute for that server |
| Poach (build a task the other team let time out, within 60 s) | +5 on top of the task | +30 soldiers once on that server |
| Complete a service (every task of a server, its foundation too) | none | fortress: holds 600, sends 20 to the nearest own building every 20 s while it holds more than 60 |
| Barracks or Archery range (solve a puzzle function) | 20 | the building is yours, 30 soldiers, +20 per minute |
| Exam tower (2 right answers in a row) | 5 per right answer | the same |
| Win a hero duel on a road | 10 per duel won, at most 30 per lesson | your army marches on whole; the other army is gone |

- A player holds one task at a time, with a timer (3 to 6 minutes; 4 minutes for a
  foundation). Only they can edit it.
- Run checks the visible tests in the browser. Submit runs all tests on the Mac, in a sandbox.
- A failed submit takes that server down for 15 s. Code that breaks a teammate's feature is refused.
- Each task, puzzle or question pays a student once for the whole lesson, so doing the
  same easy task again in the next round gives soldiers but no new points.
- Losing buildings never takes points away.

### Foundations

The base file now holds only the database (engine, `SessionLocal`, `get_db`, `SessionDep`), the
security functions (`hash_password`, `verify_password`, `create_access_token`,
`read_access_token`, `oauth2_scheme`), the three models, the four routers and `app`. The rest is
written by the teams, in lab 16 names and style:

| Foundation | Building | What the team writes | Unlocks |
|---|---|---|---|
| Users foundation (UF) | users | `UserIn`, `UserOut`, `Token`, `UserNotFound`, `UserExists` and their handlers | U1, U2, U4; with AF: U3, U5 |
| Auth foundation (AF) | users | `BadCredentials`, `InvalidToken` and their handlers, `get_current_user`, `CurrentUser` | with UF: U3, U5; with MF: M4, M5 |
| Rooms foundation (RF) | rooms | `RoomOut`, `RoomNotFound` and its handler, `get_room_or_404` | R1 to R5; with UF: MF |
| Messages foundation (MF) | messages | `MessageIn`, `MessageOut` (nested author), `MessageNotFound`, `NotYourMessage` and their handlers, `get_message_in_room` | M1 to M5 |

A locked task is greyed out in the student list with "needs Rooms foundation"; the server
refuses a claim until the team has built what it needs. The starters give part of each
foundation (one handler as an example, the other to write). Endpoint starters have no
decorator: the student writes `@rooms_router.post("", status_code=201, response_model=RoomOut)`
from the brief, which names the method, path, status code and response model.

### Poaching

When a player's claim times out, that task glows in the other team's list for 60 s with a
countdown (and a log line on their laptops), unless they have built it already. If someone on that team claims it
inside the 60 s and builds it before their own timer ends: +30 soldiers on their server for that
router (if they hold it) and +5 points to the builder (ledger key `poach:<match>:<task>`), on top
of the normal task points, which are still paid once per lesson.

### Heroes

Each student picks one hero for the whole lesson on the first screen after login (Blooket-style
cards): Warrior, Archer, Lancer, Monk, Axe/Hammer/Pickaxe/Knife Pawn, Torch/TNT/Barrel Goblin.
Several students may pick the same hero; the name always shows under it. A pick cannot be
changed. Whoever has not picked when the teams are formed gets a random hero. Heroes wear the
team colour: team Blue is blue, team Red is red. A player's armies march on the roads as small copies of
their hero (fortress reinforcements march as warriors).

### Clashes on the roads

Two enemy armies on the same road (one going X to Y, the other Y to X) fight where they meet.

- If either army has fewer than 10 soldiers: the smaller army is subtracted from the bigger one,
  and the rest marches on after a 1.5 s fight on the road. Equal armies both vanish.
- If both have 10 or more (any ratio): a duel call opens for 5 s on both teams' screens. The first
  player of each team to press **Fight** duels for the team. If a team does not press in time,
  there is no duel and the armies fight by subtraction.
- An army in a duel stands still and cannot be attacked. A friendly army that reaches it on the
  same road joins it, and the total is what the duel is about.

### Hero duels

- First to 3 right answers. Both fighters get the same question (duel bank, 30 questions, options
  shuffled for each duel), one at a time, 15 s each, at most 6. A question ends when both answered
  or the time is up; then the right answer shows for 2.5 s, each fighter sees whether the other
  was right, and the projector card shows "Question 2: Alma right, Kira wrong". Then the next question.
- 3:3, or level after 6 questions: the faster total time on the right answers wins. Nobody right
  at all, or an exact tie: no winner, the armies fight by subtraction.
- The winner's army marches on whole; the loser's army is gone. The winner gets 10 points
  (ledger key `duel:<match>-D<n>`, so every duel won pays once). Duel answers pay nothing else.
- A player fights one duel at a time. Questions not yet seen by either fighter come first.
- A right answer plays that hero's attack (the Monk heals) and the blow on the other hero, on the
  fighters' screens, on the projector and on the map.
- Agreed with the teacher on 10.11.2026: 10 or more each with any ratio, fastest volunteer,
  15 s x 6, 10 points per duel, at most 30 duel points per student per lesson (`duel_points_max`). The numbers are in `CONFIG` in `server/game.py` (`duel_*`).

### Fortress

A home server becomes a fortress while its own team holds it and has built every task of it
(users: 7 tasks, rooms: 6, messages: 6). It holds up to 600 soldiers instead of 300, and every
20 s, if it holds more than 60, it sends 20 to the nearest other building the team owns. The map
draws a ring around it, and its tower turns into a castle.

Roads: an army can go from any building to any other, and all 36 roads are drawn from the start
as gentle curves with soft edges (the 12 roads between neighbours wide, the cross roads thinner).
The curve formula is in both `server/game.py` (`road_bend`, `road_point`) and `static/js/map.js`
(`roadBend`, `roadAt`): change both together, or duels and clashes will sit off the road.

Map art: the three home servers of a team all look the same (a Tiny Swords tower in the team
colour) until one becomes a fortress. The centre buildings each have their own look: the Barracks
(north, puzzles), the Exam tower (a monastery) and the Archery range (south, puzzles)
(`BUILDING` in `static/js/map.js`). The teams are Blue (A) and Red (B).

### MVP titles

At the end of each match, in a box under the students' end screen (see "End of a match"). An ended
map in the grid darkens, with the win card on it (see "End of a match"). Open an ended match (click it; a single
match counts as open) for the game report: each team's buildings, soldiers, tasks built, buildings
taken and fortresses; the MVP titles; and every student's points, built tasks, puzzles, exam answers,
duels won, soldiers sent and buildings taken in that match. Taken tasks go back
when a match ends, armies on the roads stop, and every hero icon goes idle.
The titles:

- **Top scorer**: most points earned in this match. The card lists what they built and solved.
- **Most soldiers sent**: the most soldiers sent by clicks (fortress reinforcements do not count).
- **Clutch**: the player whose action made the last capture of the final 2 minutes (the sender
  of the packet for a soldier capture, the solver for a puzzle or exam capture).

Ties go to whoever got there first. A title nobody earned is left out.

### End of a match

Short Tiny Swords animations from `static/js/endfx.js` (designed in `design/end-animations/`, with
every timing in its `notes.md`).

- **Students** (over the map and the task panel): "Victory" with the team's castle and flags, or
  "Defeat" with the team's tower, calmer and with no bounce, or "A draw" with both flags. Then a scroll
  with the buildings of each team, why it ended ("Red lost every building.", the tie on buildings
  with the soldier counts, or "Time is up."), the student's hero and their points counting up. A defeat
  adds "Losing buildings never takes points away." The MVP titles fade in at the bottom right. Blue
  and Red see the same screen; only the colour changes. About 3.3 s, then it stays.
- **Projector, grid**: each ended map darkens and gets a win card (designed in `design/grid-win-card/`,
  version b, timings in its `notes.md`): the ribbon in the winner's colour with "Blue wins" (a black ribbon
  and "A draw" for a draw) over a small dark panel with each team's tower and building count, and under
  them "Blue lost every building." or "A tie on buildings: soldiers decide, 142 to 97." when that decided it.
  A team with no buildings left has its tower faded. It fades in and settles in 0.9 s, then stays still,
  with no sparkles; four matches that end together come in together. Opening a match fades the card out
  under the report; Esc or "All matches" fades the same still card back in.
- **Projector, opened match**: the game report of an opened ended match builds up in about 3 s (the win
  ribbon, the team table, the titles, then one row per student), then stays still.

Each plays once per match; a reload, opening the match again, going back to the grid, or "Animations
off" shows the last frame (faded in). The 4 state updates a second only repaint that frame. Photosensitivity: fades and slides only, the screen only gets darker and slowly,
the clock never jumps more than 50 ms per frame (a busy PC slows the animation down instead), and the
few sparkles fade once per 2 s. The UI pieces (ribbons, scroll, dark panel, flags) are cut by
`tools/pack_art.py` into `static/art/ui/` (same rule as the rest of `static/art`: never publish).

### Match log

Designed in `design/match-log/` (its `notes.md` has every rule and timing); drawn by `static/js/log.js`.
Each line starts with the student's hero and name in the team colour and ends with the match clock at
that moment. Lines without a student start with "Blue", "Red" or "Clash" and a castle, tower or two
warriors.

- **Big lines** stay 30 s: captures (soldiers, puzzle, exam), duel wins, fortresses, 500s, poaches that
  paid off, clashes, comebacks. **Small lines** stay 15 s: took a task, built it, ran out of time,
  stepped up for a duel, a duel starting or not happening.
- **Projector**: a column on the right of an opened match; the map moves left to make room. Big lines
  on top (6 at most, newest on top), and both teams' builds in their own place at the bottom (2 at
  most, smaller), so builds never push a big line out. Other small lines stay off the projector. In
  the grid, the latest big event in each title bar.
- **Laptops**: under the map, in two fixed places, so small lines never push a big one out: big lines of
  both teams (2 at most), then the team's own small lines (3 at most). Small lines of the other team
  are never shown, and "Red can poach ..." only to Red. The student's own lines have a gold edge.
- Not in the log: the duel call (the Fight button shows it), "The round has started", "One minute
  left!" and "Round over" (the announcer, the clock and the win card show them).
- Movement, for the photosensitive students: a line fades in and slides 24 px, fades out over 1.2 s,
  and the gap closes slowly. Lines that arrive together come in 1 s apart. Each line's look is worked
  out from its age every frame, so the 4 updates a second never restart anything. "Animations off"
  drops the slide.
- Who sees what is in `LOG_RULES` in `server/game.py`; `Match.log_for()` sends each screen only its
  lines.

### Projector splashes

- **Versus**: during the 5 s countdown each map shows a diagonal split, Blue's three heroes with
  names on the left, Red's on the right, "VS" in the middle and the count.
- **Duel**: when both fighters are in, the map darkens a little and the two heroes walk in from the
  sides under a yellow "Duel" ribbon, with their names (team colours) and army sizes, for 3 s
  (`DuelIntro` in `static/js/endfx.js`). Then a duel card in the corner of the map follows the score,
  the question number and the clock, and plays the attacks. The card sits on the report's slate
  panel (`paintSlate`), with outlined names and a big score.

### Announcer and sound

The teacher page shows big lines over the map and plays short sounds made in the browser (no
sound files, no internet): the countdown, a duel call, a duel start, a right duel answer, a duel
win, a clash, the first build of a match, every capture, a
server down after a failed submit, a fortress, a poach (when the window opens and when it pays),
a comeback (a team that was behind on buildings takes the lead), and one minute left. Round over
plays only its sound: the win card (and the report in an opened match) says who won, so no big line
covers it. A line still on screen when its match ends fades out, and an ended match shows no new lines
(the sounds still play).
Each line is a banner in the style of the win screens (`Banner` and `bannerItem` in
`static/js/endfx.js`), not text on a dark box: a Tiny Swords ribbon in the team's colour (yellow when it
is about both teams, like "One minute left") with a short title ("First build", "500!", "Captured!",
"Fortress!", "Comeback!", "Poach!", "Poached!", "Duel won"), the captured building or the castle above
it for captures and fortresses, and the details under it in outlined text (two lines at most; "60 s"
never splits). It sits at the top of the map, so it stays clear of the duel card in the corner, and in
the grid it is scaled to half a map's height at most. One banner at a time: it comes in over 0.6 s,
holds, fades out over 0.4 s, then the next comes (3 s each, 2 s when several wait). Photosensitivity:
fades and short slides only; "Animations off" makes them plain fades.

**Bonus (confirmed by the teacher on 09.11.2026):** +1 on every past Backend lesson grade for each 10 points, at most +10,
never above 100; Н cells stay as they are. The rate and cap are in `server/game.py`
(`bonus_per`, `bonus_max`).

## What is recorded

`data/ledger.json`: points and what earned them, per student.
`data/events.jsonl`: every claim, code draft (every few seconds), paste with its text,
Run, submit with the full code, result and capture, with times.

## Files

- `server/tasks.py`, `task_tests.py`: the 4 foundations and 15 tasks, their `needs`, and their
  89 tests (names from lab 16). Tests with n = 1 or 2 are the visible ones.
- `server/puzzles.py`, `quiz.py`: centre tower content. `server/duel.py`: the 30 duel questions
  (routes, 404/422, PATCH, query params, the database, register/login, 401/403), each with a
  `check` that runs it.
- `server/verify.py`: runs every reference answer. Run it after any change to the content:
  `cd server && ../.venv/bin/python verify.py`. It checks the task table (needs, file order,
  depth at most 2, starters are valid Python, no decorators in endpoint starters), each answer
  with only the foundations it needs, each starter failing, all answers together, and every
  duel question's check (it must print exactly the marked option).
- `server/runner.py`: the checker, used both in the browser (Pyodide) and on the Mac.
- `server/referee.py`: runs student code under `sandbox-exec` (no network, writes only to a
  temp folder, 20 s limit).
- `static/`: the pages; `static/vendor/pyodide` is Pyodide 314.0.7 (Python 3.14), served
  from the Mac so the lab does not download it from the internet.
- `static/art/`: the Tiny Swords frames the game uses, trimmed and packed into `blue.png`,
  `red.png`, `world.png` and `art.json` by `tools/pack_art.py`
  (`uv run --with pillow python tools/pack_art.py`, reads `assets-src/`). `static/js/art.js`
  draws them; `static/js/map.js` draws the map; `static/js/log.js` draws the match log. Art: Tiny Swords by Pixel Frog. Units, buildings
  and terrain are from the free pack, which must not be redistributed: serve it from the Mac
  during the lesson only, and never copy `static/art` into `kilc-po25-publish` or any public repo.
  The goblins, the big explosion and the fire are from the older CC0 release. The Kings and Pigs,
  Pirate Bomb and Treasure Hunters packs in `assets-src/` are not used.
