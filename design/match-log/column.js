// Direction 1, "Column": one list, newest on top, hero icon + name in team colour + time.
//   teacher: a column on the right of the opened map (the map moves left into the water margin)
//   student: a list under the map (the map moves up and shrinks to 94%)
//   grid:    one line per match in its title bar, the latest big event only; ?nolog shows the grid as today
import { TEACHER, STUDENT, STUDENT_BLUE, GRID, ME, ME_BLUE, PLAYERS } from "./events.js";
import { COL, T, lane, stack, run, topClock, blit, card, stateOf, measure, FONT } from "./log.js";

const VIEW = document.body.dataset.view;
const q = new URLSearchParams(location.search);
const DUR = 18000;

// ------------------------------------------------------------------ teacher, opened map (1920x1080)
// The map moves to the left edge of its box; the column is a dark panel on the right (390 px).
const S_TEACHER = { key: "t", pad: 10, icon: 64, gapI: 10, name: 20, msg: 18, time: 16, maxLines: 4, radius: 8, bar: 4, gap: 8, from: "right", bg: "#18232f" };

function teacher(c, ms, bg) {
  c.drawImage(bg, 0, 0);
  c.fillStyle = COL.water; c.fillRect(9, 91, 1512, 813);
  blit(c, bg, 228, 91, 1505, 813, 14, 91, 1505, 813);
  c.fillStyle = "#0d141c"; c.fillRect(1521, 91, 390, 813);
  c.fillStyle = COL.line; c.fillRect(1521, 91, 1, 813);
  topClock(c, ms, 220, 11, 60, 28);
  stack(c, lane(TEACHER, { who: "teacher" }, 7), ms, 1532, 100, 370, S_TEACHER);
}

// ------------------------------------------------------------------ student (1280x720)
// Two zones under the map, so small lines never push big ones out: big lines (both teams, 2 at most),
// then the team's own small lines (3 at most). ?blue: the same for a Blue student.
const S_BIG = { key: "b", inline: true, h: 38, pad: 8, icon: 34, gapI: 8, name: 15, msg: 15, time: 13, radius: 6, bar: 4, gap: 4, from: "right" };
const S_SMALL = { ...S_BIG, key: "s", h: 30, icon: 26, name: 13.5, msg: 13.5, time: 12 };
const BLUE = q.has("blue");
const MY = BLUE ? { events: STUDENT_BLUE, me: ME_BLUE } : { events: STUDENT, me: ME };

function student(c, ms, bg) {
  c.drawImage(bg, 0, 0);
  c.fillStyle = COL.water; c.fillRect(0, 45, 720, 675);
  // the map (y 166..612 in the screenshot) at 94%, moved up under the hint line
  blit(c, bg, 0, 166, 720, 447, 21.6, 78, 676.8, 420.2);
  c.font = `400 12px ${FONT}`; c.fillStyle = "#8a97a6"; c.textAlign = "left"; c.textBaseline = "alphabetic";
  c.fillText("Click your building, then a target: half of its soldiers go.", 12, 67);
  topClock(c, ms, 1121, 8, 60, 28);
  const view = { who: "student", team: PLAYERS[MY.me].team, pid: MY.me };
  c.save(); c.beginPath(); c.rect(0, 504, 720, 88); c.clip();
  stack(c, lane(MY.events, view, 2, (e) => e.level === "big"), ms, 12, 508, 696, S_BIG);
  c.restore();
  c.save(); c.beginPath(); c.rect(0, 598, 720, 122); c.clip();
  stack(c, lane(MY.events, view, 3, (e) => e.level === "small"), ms, 12, 602, 696, S_SMALL);
  c.restore();
}

// ------------------------------------------------------------------ grid of four (1920x1080)
// Title bars: y 59.6 (top row) and 570.6 (bottom row), 31.6 tall; x 9..955 and 965..1911.
const S_GRID = { key: "g", inline: true, h: 30, pad: 4, icon: 30, zoom: 1.3, gapI: 6, name: 17, msg: 17, time: 15, radius: 5, bar: 3, gap: 0, from: "right", bg: "rgba(255, 255, 255, .045)" };
const SLOTS = [[9, 60], [965, 60], [9, 571], [965, 571]];

function gridLines(events) {
  // one at a time: a new line fades the old one out in T.replace ms, then comes in
  const vis = lane(events, { who: "teacher" }, 0);
  for (let i = 0; i < vis.length - 1; i++) {
    const n = vis[i + 1];
    if (n.ms < vis[i].outAt + T.out) {
      vis[i].outAt = n.ms; vis[i].outDur = T.replace;
      n.ms += T.replace;
    }
  }
  return vis;
}

function grid(c, ms, bg) {
  c.drawImage(bg, 0, 0);
  topClock(c, ms, 220, 11, 60, 28);
  if (q.has("nolog")) return;
  SLOTS.forEach(([x, y], i) => {
    for (const e of gridLines(GRID[i])) {
      const st = stateOf(e, ms);
      if (!st) continue;
      card(c, e, ms, x + 128, y + 1, 690, { h: 30 }, S_GRID, st);
    }
  });
}

const VIEWS = {
  teacher: [1920, 1080, "backdrops/teacher-open.png", teacher],
  student: [1280, 720, BLUE ? "backdrops/student-blue.png" : "backdrops/student.png", student],
  grid: [1920, 1080, "backdrops/teacher-grid.png", grid],
};
const [W, H, src, draw] = VIEWS[VIEW];
run({ W, H, DUR, backdropSrc: src, draw });
