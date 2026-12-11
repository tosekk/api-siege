// Direction 3, "Band": a strip under the map, next to the team strip. Newest on the left, older ones
// are pushed right and fade out at the far end.
//   teacher: one row of 4 cards under the map (the map shrinks to 85.5%)
//   student: big lines in the first row (2 cards), the own team's small lines in the second row (3 cards)
import { TEACHER, STUDENT, ME, PLAYERS } from "./events.js";
import { COL, lane, row, run, topClock, blit, FONT } from "./log.js";

const VIEW = document.body.dataset.view;
const DUR = 18000;
const BAND = "#0d141c";

// ------------------------------------------------------------------ teacher (1920x1080)
const S_T = { key: "bt", h: 100, pad: 10, icon: 76, gapI: 8, name: 19, msg: 17, time: 15, maxLines: 2, radius: 8, bar: 4, gap: 10, from: "left", bg: "#18232f" };

function teacher(c, ms, bg) {
  c.drawImage(bg, 0, 0);
  c.fillStyle = COL.water; c.fillRect(9, 91, 1902, 699);
  blit(c, bg, 228, 91, 1505, 813, 316.5, 91, 1287, 695);
  c.fillStyle = BAND; c.fillRect(9, 790, 1902, 114);
  topClock(c, ms, 220, 11, 60, 28);
  c.save(); c.beginPath(); c.rect(9, 790, 1902, 114); c.clip();
  row(c, lane(TEACHER, { who: "teacher" }, 4), ms, 16, 797, 460, S_T);
  c.restore();
}

// ------------------------------------------------------------------ student (1280x720), Alma Demo plays for Red
const S_BIG = { key: "sb", h: 112, pad: 9, icon: 64, gapI: 8, name: 15, msg: 14.5, time: 13, maxLines: 3, radius: 7, bar: 4, gap: 8, from: "left", bg: "#18232f" };
const S_SMALL = { key: "ss", h: 52, pad: 7, icon: 38, gapI: 6, name: 13, msg: 12.5, time: 11.5, maxLines: 1, radius: 6, bar: 2, gap: 6, from: "left", bg: "#18232f" };

function student(c, ms, bg) {
  c.drawImage(bg, 0, 0);
  c.fillStyle = COL.water; c.fillRect(0, 45, 720, 675);
  blit(c, bg, 0, 166, 720, 447, 21.6, 78, 676.8, 420.2);
  c.font = `400 12px ${FONT}`; c.fillStyle = "#8a97a6"; c.textAlign = "left"; c.textBaseline = "alphabetic";
  c.fillText("Click your building, then a target: half of its soldiers go.", 12, 67);
  c.fillStyle = BAND; c.fillRect(0, 506, 720, 214);
  topClock(c, ms, 1121, 8, 60, 28);
  const me = PLAYERS[ME];
  const view = { who: "student", team: me.team, pid: ME };
  c.save(); c.beginPath(); c.rect(0, 506, 720, 214); c.clip();
  row(c, lane(STUDENT, view, 2, (e) => e.level === "big"), ms, 12, 516, 344, S_BIG);
  row(c, lane(STUDENT, view, 3, (e) => e.level === "small"), ms, 12, 638, 228, S_SMALL);
  c.restore();
}

const VIEWS = {
  teacher: [1920, 1080, "backdrops/teacher-open.png", teacher],
  student: [1280, 720, "backdrops/student.png", student],
};
const [W, H, src, draw] = VIEWS[VIEW];
run({ W, H, DUR, backdropSrc: src, draw });
