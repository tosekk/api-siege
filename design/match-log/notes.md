# Match log, version 2

Mockups only: nothing in `server/` or `static/` was changed. Three directions, each with a teacher view
(the opened map on the projector, 1920x1080) and a student view (Alma Demo's laptop, 1280x720, Alma plays for
Red). Direction 1 also has the grid of four matches, with a line per match and without a log.

The teacher chose direction 1, Column (14.11.2026). Version 2 polishes it: the student list has two zones, the
projector column sits on a dark panel, the grid line is larger, the own-line tint is softer, and there is a Blue
student clip next to the Red one. Directions 2 and 3 keep their version 1 layout, for reference.

## Files

| File | What it is |
|---|---|
| `column-teacher.html`, `column-student.html` (`?blue` for Bek Demo, Blue), `column-grid.html` (`?nolog` for the grid as today) | Direction 1, Column (chosen) |
| `sides-teacher.html`, `sides-student.html` | Direction 2, Sides |
| `band-teacher.html`, `band-student.html` | Direction 3, Band |
| `column.js`, `sides.js`, `band.js` | Layout of each direction |
| `log.js` | Shared: which line shows where (`RULES`), timing (`T`), the hero icons, cards, stack and row layout |
| `events.js` | The demo events: names, heroes and teams of real demo rounds, task titles from `server/tasks.py`. The Blue student's events are the Red ones mirrored onto Bek Demo's match |
| `backdrops/` | Screenshots of a demo round with the log hidden; `*-today.png` are the same screens with today's log |
| `record.py` | Records each page frame by frame at 30 fps to `out/<clip>.mp4` and `.gif` (4 clips at a time, about 1 minute in all) |
| `check_flash.py` | Per-pixel flash count, stricter than `../end-animations/check.py` |
| `out/` | The clips; `column-grid-nolog.png` is the grid with no log |
| `notes.md.bak-2026-11-14` | These notes as they were for version 1 |

Rebuild: `uv run --with playwright python record.py`, then `uv run --with numpy python ../end-animations/check.py`
and `uv run --with numpy python check_flash.py` from this folder. Watch a page live: serve `teaching/api-siege/` (`python3 -m http.server 8093` there) and open
`http://127.0.0.1:8093/design/match-log/column-teacher.html`. It loops every 18 s.

The pages load `/static/js/art.js` and `/static/art/*` in place; nothing was copied. The clips and backdrops
contain the Tiny Swords art, so they stay on the Mac like `static/art`: do not publish them.

The backdrop is a still screenshot, so the map, armies and team strip do not move in the clips. The top-bar
clock is painted over and ticks.

## Which events show where (all three directions)

Two levels. Big lines stay 30 s, small lines 15 s.

| Kind | Example (as drawn) | Level | Projector | Student laptops |
|---|---|---|---|---|
| capture (soldiers, puzzle, exam) | Saule Demo solved "Status families" and took the Barracks | big | yes | both teams |
| duel_win | Bek Demo won the duel 3:1 against Dana Demo. 24 Blue soldiers march on | big | yes | both teams |
| fortress | Red completed the rooms service: the server is a fortress | big | yes | both teams |
| fail (500) | Aisha Demo 500 on GET /rooms/{room_id}/messages. Blue's messages server is down for 15 s | big | yes | both teams |
| poach (paid off) | Kira Demo poached GET /users/me for Red: +30 soldiers | big | yes | both teams |
| clash | Clash Blue 14, Red 6 on the road. 8 Blue soldiers march on | big | yes | both teams |
| comeback | Blue takes the lead, 5 buildings to 4 | big | yes | both teams |
| poach_open | Red can poach GET /users/me for 60 s | big | no | that team only |
| build | Alma Demo built POST /rooms: +15/min | small | yes, since 14.11.2026 (see below) | that team only |
| took (and "is poaching") | Kira Demo took GET /users | small | no | that team only |
| timeout | Erlan Demo ran out of time on GET /users/me | small | no | that team only |
| step_up | Alma Demo steps up for Red | small | no | that team only |
| duel_start | Alma Demo duels Mira Demo, first to 3 | small | no | both teams |
| no_duel | No duel (Red did not answer the call) | small | no | both teams |

Not in the log at all: the duel call ("Press Fight within 5 s": the Fight button shows it), "The round has
started", "One minute left!" (the announcer and the clock show them), "Round over" (the end card shows it).

On a laptop, the student's own lines (they did it, or they are in the duel) get a warm tint and a thin gold edge.
It is drawn with the line and never changes, so there is nothing to pulse.

Line text: the name in the team colour, then the rest of the line. A line without a student starts with a coloured
word instead: "Blue" or "Red" (fortress, poach_open, comeback) or "Clash". Message colours as today: 500 lines pink
(`#ffb3b3`), poach and fortress lines gold (`#ffd98a`), the rest light. The time on the right is the match clock
at that moment, in the same format as the top bar (`13:17`).

Icons: the student's hero, idle, in the team colour, drawn like `heroCanvas()` (feet at 93% of the box) at 1.25 times
the strip's scale so it fills the box. Its phase is `phaseOf(pid)`, so the same student's icons move in step and a
redraw never restarts them. Fortress: the castle in the team colour. poach_open: the team's tower. Clash: a Blue
and a Red warrior facing each other.

## Timing (ms), the same in every direction

A line's look depends only on its age (now minus its time), never on when it was drawn first. Redrawing at
4 updates a second, or rebuilding the list, changes nothing on screen.

| ms from the event | What happens | Easing |
|---|---|---|
| 0 to 350 | The lines already there slide aside to make room | ease-out |
| 100 to 550 | The new line fades in and slides 24 px from its edge | alpha ease-in-out, position ease-out |
| 550 to 30 000 (big) or 15 000 (small) | Still | |
| then 1200 | Fade-out in place | ease-in-out |
| then 400 | The gap closes, the lines after it slide up | ease-in-out |

Lines that come in together enter one after another, at least 1000 ms apart in the same place (the time on
the line stays the event's own). With 600 ms, three quick lines made the student list slide three times in
1.5 s, and the per-pixel check flagged the text moving over itself (1.6% of the screen); with 1000 ms it is gone.

A place that is full: when a new line would make one too many, the oldest starts its 1200 ms fade-out at that
moment. Grid: a new line fades the old one out in 300 ms, then comes in.

Nothing flashes: lines only fade and slide, the highlight is still, and the only things that loop are the hero
idle animations, as in the team strip.

## Direction 1, Column (chosen)

One list, newest on top.

- Teacher, opened map: the map moves to the left edge of its box (into the water margin), and the right
  390 px become a dark panel (`#0d141c`, a 1 px `--line` border on its left). The column is 370 px wide, 11 px
  in from the panel's edge, from 9 px under the map's top, 7 lines at most. Card: `--card` background
  (`#18232f`), 4 px team bar on the left, 64 px hero, name 20 px bold, time 16 px, text 18 px, up to 4 lines,
  8 px between cards. With no events the panel is empty.
- Student: under the map, which moves up and shrinks to 94% (676 x 420). Two zones with fixed places, so
  small lines never push big ones out (the problem of today's log):
  - big zone (y 508 to 592): big lines of both teams, 2 at most, 38 px tall, 34 px hero, 15 px bold;
  - small zone (from y 602): the team's own small lines, 3 at most, 30 px tall, 26 px hero, 13.5 px,
    lighter text.
  The student's own lines, in either zone, get a 7% warm tint and a 1.5 px gold edge (`rgba(242,184,75,.8)`).
- Grid of four: the latest big event of each match in its title bar, between the match name and the score
  (17 px, 30 px hero). It stays 30 s, so a quiet match shows only its name. A new line fades the old one out in
  300 ms, then comes in. `?nolog` and `out/column-grid-nolog.png` show the grid as it is today.
- Blue and Red: `column-student` (Alma Demo, Red) and `column-student-blue` (Bek Demo, Blue) run the same
  events with the teams swapped. Only the colours differ.

## Direction 2, Sides

Each team's lines on its own side, like the team strip under the map.

- Teacher: Blue's lines in the left margin, Red's in the right margin, 272 px wide, 6 per side, newest on top.
  The map shrinks to 88% to widen the margins. Red's cards are mirrored (bar and hero on the right); a clash goes
  to the side that won it. Card: 54 px hero, name 17 px, text 16 px.
- Student: the other team's big lines above the map (2 at most), the student's own team under it (3 at most).
  The map shrinks to 94% and sits between them.

## Direction 3, Band

A dark strip under the map, next to the team strip. Newest on the left; older cards are pushed right.

- Teacher: 4 cards of 460 x 100 px in one row; the map shrinks to 85.5% to make room. Card: 76 px hero,
  name 19 px, text 17 px, 2 lines.
- Student: big lines in the first row (2 cards of 344 x 112), the student's own team's small lines in the second
  row (3 cards of 228 x 52). The map moves up and shrinks to 94%.

## Checks (check.py on the final MP4s)

Both checks were run on all nine MP4s (H.264, 30 fps, 540 frames = 18.0 s each; teacher 1920x1080, student 1280x720).

| Clip | Largest one-frame change of mean luminance | Most screen brighter by 0.1 in one frame | Flashing more than 3 times a second (check_flash.py) |
|---|---|---|---|
| column-teacher | 0.0002 | 1.3% | 0.002% |
| column-student | 0.0021 | 2.1% | 0.003% |
| column-student-blue | 0.0021 | 2.2% | 0% |
| column-grid | 0.0002 | 0.0% | 0% |
| column-grid-nolog | 0.0000 | 0.0% | 0% |
| sides-teacher | 0.0008 | 1.1% | 0.009% |
| sides-student | 0.0017 | 2.4% | 0.005% |
| band-teacher | 0.0002 | 0.6% | 0.030% |
| band-student | 0.0003 | 0.6% | 0.031% |

The mean brightness of the screen never moves more than 0.002 between frames. The "brighter by 0.1" areas are
cards sliding by a few pixels a frame (equally much turns darker at their other edge). `check.py` also counts
"flash pairs" (28 to 73 per clip): frames where a spot of 0.1% of the screen turns back. Those are the hero idle
animations (pixel-art frames, the same as in the team strip) and text edges while a line slides. The per-pixel
count shows what is left after hysteresis: at most 0.03% of the screen, the hero icons; a WCAG flash needs about
10%.

GIFs: 0.5 to 2.7 MB, full size at 30 fps.

## For building it into the game later

- `Match.say()` needs a few more fields: `id` (a counter, for stable keys), `pid` (who did it; for a soldier
  capture the sender, as in `_captured`), `pid2` (the other duellist) and the short `msg`. The kinds `info`, `duel`,
  `poach` and `big` split into the kinds in the table above (`took`, `timeout`, `step_up`, `duel_start`, `duel_win`,
  `no_duel`, `poach_open`, `poach`, `comeback`...). The long `text` can stay for the event log.
- The snapshot sends the last 12 of everything, so small lines would push big ones out of it. Send per viewer:
  the teacher the last 8 big lines, a student the last 12 lines that student may see.
- Render each line keyed by `id`, with `setHtmlKeepHeroes()` and `heroCanvas(hero, team, { key: "log-" + id,
  phase: phaseOf(pid) })`. Compute each line's opacity and offset from its age on every redraw, as `stateOf()` in
  `log.js` does; or, with CSS animations, give each line a negative `animation-delay` equal to its age, so a
  rebuilt element carries on where it was instead of starting again.
- Lines that arrive together are spaced 1000 ms apart per place (`gapIn` in `log.js`).
- "Animations off" on the teacher page: hero icons still, lines appear and go without movement.
- Teacher, Column: `MapView` needs a right inset of 390 px when a match is open (only then), and the panel
  goes in that space inside `.canvas-box`. The grid keeps today's map; only the `h3` gets the line.
- Student, Column: `#feed` moves from over the map to under it, as two blocks (big, small); `MapView` needs a
  bottom inset of about 215 px at 1280x720.
- Ages need the server clock: the client already keeps `offset = match.now - Date.now() / 1000`.

## Built into the game (14.11.2026)

Column is in the game. Where each part went:

| Part | File |
|---|---|
| `say()` with `id`, `pid`, `pid2`, `msg`, `name`, `icon`; the new kinds; `LOG_RULES`, `LOG_LIFE`; `Match.log_for(team)` | `server/game.py` |
| Each student gets the log of their team (`log_for(team)`), the projector the big lines (`snapshot(teacher=True)`) | `server/main.py`, `server/game.py` |
| The renderer: `MatchLog` with lanes, the timing table `T`, icons | `static/js/log.js` |
| Projector column and grid line | `static/js/teacher.js` (the map canvas now sits in `.map-holder`) |
| Student zones | `static/student.html`, `static/js/student.js` |
| Styles (`.map-holder`, `.feed`, `.lg-*`) | `static/style.css` |

Two things the mockup did not need:
- The server sends a line for 3 s past its life; a lane keeps every line it has shown until its fade-out
  ends and never takes one in twice, so a line neither vanishes in one frame nor comes back.
- When a line comes in is fixed the first time it is seen (with the 1 s spacing), so later messages never
  move it.

`live-check.html` replays the demo events of this folder through the real `static/js/log.js` and
`static/style.css` (with a copy of `log_for()`): its frames match `column-teacher` and `column-student`. Checked on
14.11.2026: the same lines in the same order at 0.5, 3.2, 9, 13.8 and 16.9 s, no console errors; its recording
and a 75 s recording of a bot match pass `check_flash.py` (at most 0.007% of the screen, the hero idle frames).

### Builds on the projector (14.11.2026)

The teacher asked for builds to be credited on the projector too. They stay small lines (15 s), and the column
got a second place so a burst of builds never pushes a big line out:

- big lines: top of the column, 6 at most (was 7);
- builds of both teams: the bottom 164 px under a 1 px `--line` divider, 2 at most, newest on top. A build card
  has two lines (name and time, then the message) because one line of 370 px cut off the "+10/min": 40 px hero,
  name 16 px, text 15 px in the lighter colour, a 2 px team bar.
- The grid's title line still shows only big lines. Laptops are unchanged.

`LOG_RULES["build"]` is now `("small", True, "team")`; `log_for()` sends up to 16 lines to every screen. Checked
again with `live-check.html` (builds in their own place, big lines in the same order as before, the seventh big
line fades as the next one comes in) and a bot match; `check_flash.py` on the replay: at most 0.005% of the screen.
