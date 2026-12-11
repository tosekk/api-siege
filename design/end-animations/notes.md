# End-of-match animations, version 1

Mockups only: nothing in `server/` or `static/` was changed. All times are in ms from the moment the
match ends (student) or the moment the teacher opens the ended match (projector).

## Files

| File | What it is |
|---|---|
| `victory.html?team=A` / `?team=B` | Victory on a student's laptop, 1280x720 (Blue or Red viewer) |
| `defeat.html?team=A` / `?team=B` | Defeat on a student's laptop, 1280x720 |
| `report.html` (`?win=B` for a Red win) | The game report on the projector, 1920x1080 |
| `end-card.js`, `report.js` | The two animations; the timing table `P` at the top of each is the one below |
| `lib.js` | Easing, nine-slice panels, ribbons, flags, titles, the number counter, sparkles, the page harness |
| `backdrops/` | Screenshots of a demo match (projector map; laptop = a crop of it, the bots held every login) |
| `record.py` | Serves `teaching/api-siege/` on a free local port, records each page frame by frame at 30 fps, encodes MP4 + GIF |
| `check.py` | Photosensitivity and format check of `out/*.mp4` |
| `out/` | `victory-blue`, `victory-red`, `defeat-blue`, `defeat-red`, `report` as `.mp4` and `.gif` |

Rebuild everything: `uv run --with playwright python record.py`, then `uv run --with numpy python check.py`.
Watch a page live: serve `teaching/api-siege/` (for example `python3 -m http.server 8093` there) and open
`http://127.0.0.1:8093/design/end-animations/victory.html?team=A`. It loops.

Art: the pages load `/static/js/art.js`, `/static/art/*` and the Tiny Swords UI sheets from
`assets-src/tiny-swords-free/` where they are. Nothing was copied. The videos, GIFs and backdrops contain
the art, so they stay on the Mac like `static/art`: do not publish them or put them in a public repo.

Pieces used: `BigRibbons.png` (the team-colour ribbon), `Banner.png` (the cream scroll), `SpecialPaper.png`
(the dark report panel with gold corners), the hanging flag from the store-page `Ribbon_Blue/Red.png`,
`bld.castle.*` and `bld.tower.*`, and the hero idle and attack animations. Drawn in canvas: the flag rods,
the four-point sparkles, the row stripes.

## Common rules

- One canvas, drawn as a pure function of time. Images are drawn at whole pixel positions with smoothing off.
- Fades: big areas (the dim, the paper, the report panel) use ease-in-out, so no frame jumps. Movement uses
  ease-out; only the two banner drops have a small overshoot (easeOutBack, s 0.8 to 0.9).
- The last 1200 ms are one still frame (`HOLD` in `lib.js`).
- Sparkles: 2 to 4 px pixel stars, one fade in and out every 2000 ms (2200 ms on the projector), never faster.
- No shake, no white, no full-screen brightening. The screen only gets darker, and slowly.

## 1. Victory (student laptop, 4500 ms)

| ms | What happens | Easing |
|---|---|---|
| 0 to 800 | Map darkens to 72% black and blurs to 3 px | ease-in-out |
| 250 to 950 | Castle in the team colour comes down 44 px with two hanging flags; fades in over the first 390 ms | easeOutBack 0.9; alpha ease-in-out |
| 670 to about 2700 | Flags swing once and settle (1100 ms period, 650 ms decay, 0.2 rad at most) | damped sine |
| 600 to 1100 | Team-colour ribbon unrolls from the centre; "Victory" fades in over 825 to 1100 | ease-out |
| 1150 to 1450 | "Team Blue wins" (team word in team colour) fades in, rises 10 px | ease-in-out / ease-out |
| 1250 to 2050 | Cream scroll fades in, rises 30 px | ease-in-out / ease-out |
| 1550 to 1850 | "Buildings: Blue 9, Red 0" | same |
| 1700 to 2000 | "Red lost every building." (only when that is the reason) | same |
| 1850 to 2150 | Divider grows; the student's hero, name and "Your points" | same |
| 2000 to 2700 | Points count 0 to 80, digits in fixed cells | ease-out |
| 2700 to 3040 | The hero plays its attack once, then idles | |
| 2300 on | Six slow sparkles around the castle | 2000 ms cycle |
| 3300 to 4500 | Held | |

## 2. Defeat (student laptop, 4500 ms)

Same layout and order, slower and with no bounce. Differences from victory:

| ms | What happens |
|---|---|
| 0 to 1000 | Map darkens to 78%, blurs, and loses 55% of its colour |
| 300 to 1100 | The team's own tower comes down 30 px, plain ease-out; flags hang still |
| 700 to 1400 | Ribbon unrolls (ease-in-out); "Defeat" fades in over 1015 to 1400 |
| 1400 to 1800 | "Red won this match" (winner's name in its colour) |
| 1500 to 2400 | Scroll fades in |
| 1800, 1950, 2100 | Buildings line, reason line, points row (400 ms each) |
| 2200 to 2900 | Points count 0 to 45 |
| 2600 to 3000 | "Losing buildings never takes points away." (from the rules; drop it if you prefer) |
| none | No sparkles, no attack: the hero only idles |
| 3300 to 4500 | Held |

## 3. Game report (projector, 5000 ms)

| ms | What happens |
|---|---|
| 0 to 800 | Map darkens to 80%, blurs to 4 px (ease-in-out) |
| 150 to 650 | Winner ribbon drops 60 px (easeOutBack 0.8), fading in |
| 300 to 800 | It unrolls; "Blue wins" fades in over 525 to 800 |
| 650 to 950 | "Buildings: Blue 9, Red 0. Red lost every building. Played 12:40." |
| 800 to 1300 | Dark panel with gold corners fades in, rises 40 px |
| 1100 to 1350 | Team table header |
| 1200, 1320 | Blue row, Red row: 280 ms each, fade + slide 24 px from the left |
| 1450, 1600, 1750 | Top scorer, Most soldiers sent, Clutch: 300 ms each, slide 30 px from the right |
| 1900 to 2150 | Student table header |
| 2000 + 130 x row | Six student rows (Blue first, then Red, by points), 280 ms each; last one done at 2930 |
| row start + 80 | Each row's points count up over 400 ms; the last finishes at 3130 |
| 1300 on | Four slow sparkles by the ribbon |
| 3800 to 5000 | Held |

Everything is on screen and still by 3.1 s.

## Checks (check.py on the final MP4s)

| Clip | Frames | Largest one-frame change of mean luminance | Most screen turning brighter by 0.1 in one frame | Held end |
|---|---|---|---|---|
| victory-blue / red | 136 (4.53 s) | 0.040 (darker) | 0.5% | 2.4 s |
| defeat-blue / red | 136 (4.53 s) | 0.033 (darker) | 0.7% | 1.8 s |
| report | 151 (5.03 s) | 0.030 (darker) | 0.6% | 2.3 s |

The report shows 4 frames where about 0.2% of the screen changes both ways: the edge of the textured
ribbon as it drops. That is movement, not a flash. A WCAG general flash needs about a tenth of the screen.
Version 1 failed this check at first: the cream scroll faded in over 500 ms and lit 10% of the screen in
one frame, so its fade is now 800 to 900 ms.

GIFs: laptop clips 1280 px at 30 fps (5.5 to 6.1 MB); report 1920 px at 20 fps (5.8 MB; at 30 fps it was over 8 MB).

## Built into the game (14.11.2026)

`static/js/endfx.js` draws both animations with the timings above; `student.js` shows the end screen
over the map and task panel, `teacher.js` shows the report on an opened ended match (a single match
counts as open). Changes from these mockups:

- No backdrop image: the live page is under the canvas, blurred (and greyed for a defeat) with a slow
  `backdrop-filter` transition, and the canvas draws only the dark veil.
- The scroll fades in at a constant speed over 800 to 900 ms (ease-in-out peaked too fast on a busy PC).
- The animation clock advances at most 50 ms per frame, so a stalled PC slows it down instead of jumping.
- Added: a draw ("A draw", black ribbon, neutral tower, one flag of each team), the tie on buildings
  ("A tie on buildings: soldiers decide, 87 to 98."), and "Time is up." for a time-out win.
- The MVP titles fade in at the bottom right of the student screen once the animation has settled.
- On the projector the report lies over the whole match panel, on top of the grid's 60% dim layer
  (report veil 50%, 80% in all), so opening a match from the grid never brightens it. Leaving it fades out.
- Plays once per match and page (also kept in sessionStorage); a reload, a second opening or "Animations
  off" fades in the last frame.

Live test with the demo bots (two human students, 2 matches and 1 match): no page errors, no restart on
state updates, at most 1.4% of the screen brighter by 0.1 in one frame on the student pages and 2% on
the projector.
