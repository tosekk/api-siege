# Grid win card

The card on each map in the teacher's grid when a match ends. Mockups first (two versions), then version b
was built into the game (see the end). Times are in ms from the moment the match ends.

## Files

| File | What it is |
|---|---|
| `index.html` | Both versions side by side: final frames and links to the clips |
| `grid.html?n=4\|2&opt=a\|b` | The grid at 1920x1080 with the cards, looping (`&still=1`: the final frame only) |
| `card.js` | The two cards and the timing table `G`; uses the helpers in `../end-animations/lib.js` |
| `grid.js`, `scenarios.js` | The page: the backdrop, the dim layer and one card per map box |
| `capture.py`, `scenarios.py` | Took the backdrops from the demo (`tools/demo.py`): every match ended, the old card hidden, the scenario scores in the title bars |
| `backdrops/` | `grid4.png` / `grid2.png` and the map boxes in page pixels (`.json`) |
| `record.py` | Records each clip at 30 fps, encodes MP4 + GIF, saves the last frame as `out/<clip>-final.png` |
| `out/` | `grid4-a`, `grid4-b`, `grid2-a`, `grid2-b` |

Serve `teaching/api-siege/` (`python3 -m http.server 8093` there) and open
`http://127.0.0.1:8093/design/grid-win-card/`. Rebuild: `uv run --with playwright python record.py`, then
`uv run --with numpy python ../end-animations/check.py` from this folder.

The frames and backdrops contain the Tiny Swords art: they stay on the Mac like `static/art`.

## The two versions

- **a, Ribbon**: the ribbon in the winner's colour with "Blue wins", then "Buildings: Blue 6, Red 3" (team
  names and numbers in the team colour, outlined) and the reason line, straight on the darkened map.
- **b, Scoreboard**: the same ribbon over a small dark panel with gold corners (the report's panel). Inside:
  each team's tower and its building count in big digits, "buildings" between them, the reason line under.
  A team with no buildings left has its tower faded.

Both: a draw gets the black ribbon and "A draw"; the reason line is "Blue lost every building." or "A tie on
buildings: soldiers decide, 142 to 97.", and there is none for a time-out win or a draw (as now). Blue and Red
differ only in colour. The card is laid out in a 640 x 290 box scaled into the map: about 1.12x in the
4-match grid (title 56 px, buildings line 34 px) and 1.48x in the 2-match grid.

## Timings (both versions)

| ms | What happens | Easing |
|---|---|---|
| 0 to 800 | The map darkens to 60% (the existing `.t-mvp` dim layer) | ease-in-out |
| 150 to 600 | Ribbon fades in and settles 14 px down, no overshoot | alpha sine in-out, position ease-out |
| 250 to 800 | The title fades in on it | sine in-out |
| 400 to 900 | (a) the two lines, (b) the panel fade in and rise 8 px | sine in-out / ease-out |
| 900 on | Still. No sparkles, nothing moves | |

Four matches that end on the same update come in together, in step. Sine in-out is the gentlest of the smooth
curves (steepest slope 1.57 against 3 for cubic), so the light title never brightens a spot by more than about
0.08 in one frame.

## Checks (`../end-animations/check.py` on the MP4s)

| Clip | Frames | Largest one-frame change of mean luminance | Most screen brighter by 0.1 in one frame | Flash pairs |
|---|---|---|---|---|
| grid4-a | 76 (2.53 s) | 0.020 (darker) | 0.31% | 0 |
| grid4-b | 76 | 0.020 (darker) | 0.33% | 0 |
| grid2-a | 76 | 0.026 (darker) | 0.40% | 0 |
| grid2-b | 76 | 0.026 (darker) | 0.40% | 0 |

A WCAG general flash needs about a tenth of the screen to change both ways more than 3 times a second.

## Built into the game (14.11.2026): version b, Scoreboard

The teacher chose b. `static/js/endfx.js` has `GridCard` (the card, with the timings above in `GC`), drawn by
the same `Player` as the report: one canvas per map, `.endfx-grid` in the map's `.canvas-box`, over the
`.t-mvp` dim layer (z-index 3) and under the report (z-index 4). `teacher.js` `renderResult()` shows it on an
ended map in the grid and hides it when the match is opened; the old HTML card (`mvpCard()`) and its CSS
are gone. Changes from the mockup:

- The layout box is the whole `.canvas-box` (946 x 325 in the 4-match grid, 946 x 836 in the 2-match
  grid), scaled to fit: 1.12x and 1.48x, as in the mockup.
- Keyed per match (`siege_gridcard_<match>_<start>`, also in sessionStorage): a state update (4 a second)
  or Esc back to the grid only repaints the final frame. A reload, a key already seen, or "Animations off"
  paints the final frame at once and fades the card in over 0.5 s (the same as the report).
- Opening a match fades the card out (0.5 s) while the report comes in; Esc fades the same frame back in.
- The announcer: a big line still on screen when its match ends fades out, and an ended match shows no new
  lines (sounds still play), so no line covers the card.

### Live checks (`tools/demo.py`, Playwright headless shell, 1920x1080, projector mode)

| Check | 4 matches (24 bots) | 2 matches (12 bots) |
|---|---|---|
| Cards in the grid after "End round" | 4 | 2 |
| Same card pixels 6 s later (24 state updates) | yes | yes |
| CSS animations / canvases started in those 6 s | 0 / 0 | 0 / 0 |
| Open a map: report shown, card faded out | yes | yes |
| Esc: card back at once, same pixels as before | yes (80 ms after Esc) | yes |
| "Animations off": first paint is the final frame | yes (cards there 217 ms after "End round") | |
| Page errors | none | none |

Opening the match adds one canvas (the report's, made on first open); a new round adds the new maps' and
heroes' canvases. The wipe-out and tie lines (which the bots did not produce) were drawn with `GridCard` on a
test page, for both colours.

`../end-animations/check.py` on the live clips, cut from the recorded page around "End round":

| Clip | Frames | Most screen brighter by 0.1 in one frame | Flash pairs |
|---|---|---|---|
| live-grid4 | 135 (4.5 s) | 0.81% | 0 |
| live-grid4-anim-off | 104 | 0.56% | 0 |
| live-grid2 | 134 | 0.45% | 1 |

The one pair in live-grid2 is in the hero strip (y 966 to 1026), 0.2 s before the end: a hero sprite
changing frame, 0.12% of the screen. It is not the card. Stills: `out/live-grid4.png`, `out/live-grid2.png`,
`out/live-grid4-opened.png`.
