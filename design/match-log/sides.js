// Direction 2, "Sides": each team's lines on its own side of the map, as in the team strip under it.
//   teacher: Blue's lines in the left margin, Red's in the right margin (the map shrinks to 88% to widen them)
//   student: the other team's big lines over the map, the student's own team under it
import { TEACHER, STUDENT, ME, PLAYERS } from "./events.js";
import { COL, lane, stack, run, topClock, blit, FONT } from "./log.js";

const VIEW = document.body.dataset.view;
const DUR = 18000;

// ------------------------------------------------------------------ teacher (1920x1080)
const S_A = { key: "a", pad: 9, icon: 54, gapI: 8, name: 17, msg: 16, time: 14, maxLines: 4, radius: 8, bar: 4, gap: 8, from: "left" };
const S_B = { ...S_A, key: "bb", from: "right", barRight: true };

function teacher(c, ms, bg) {
  c.drawImage(bg, 0, 0);
  c.fillStyle = COL.water; c.fillRect(9, 91, 1902, 813);
  blit(c, bg, 228, 91, 1505, 813, 298, 140, 1324, 715);
  topClock(c, ms, 220, 11, 60, 28);
  const view = { who: "teacher" };
  stack(c, lane(TEACHER, view, 6, (e) => e.team === "A"), ms, 18, 104, 272, S_A);
  stack(c, lane(TEACHER, view, 6, (e) => e.team === "B"), ms, 1630, 104, 272, S_B);
}

// ------------------------------------------------------------------ student (1280x720), Alma Demo plays for Red
const S_BIG = { key: "sb", inline: true, h: 38, pad: 8, icon: 34, gapI: 8, name: 15, msg: 15, time: 13, radius: 6, bar: 4, gap: 4, from: "right" };
const S_SMALL = { ...S_BIG, key: "ss", h: 30, icon: 26, name: 13.5, msg: 13.5, time: 12 };

function student(c, ms, bg) {
  c.drawImage(bg, 0, 0);
  c.fillStyle = COL.water; c.fillRect(0, 45, 720, 675);
  blit(c, bg, 0, 166, 720, 447, 21.6, 160, 676.8, 420.2);
  c.font = `400 12px ${FONT}`; c.fillStyle = "#8a97a6"; c.textAlign = "left"; c.textBaseline = "alphabetic";
  c.fillText("Click your building, then a target: half of its soldiers go.", 12, 67);
  topClock(c, ms, 1121, 8, 60, 28);
  const me = PLAYERS[ME];
  const view = { who: "student", team: me.team, pid: ME };
  const style = (e) => (e.level === "big" ? S_BIG : S_SMALL);
  c.save(); c.beginPath(); c.rect(0, 74, 720, 84); c.clip();
  stack(c, lane(STUDENT, view, 2, (e) => e.team && e.team !== me.team), ms, 12, 76, 696, style);
  c.restore();
  c.save(); c.beginPath(); c.rect(0, 584, 720, 136); c.clip();
  stack(c, lane(STUDENT, view, 3, (e) => !e.team || e.team === me.team), ms, 12, 588, 696, style);
  c.restore();
}

const VIEWS = {
  teacher: [1920, 1080, "backdrops/teacher-open.png", teacher],
  student: [1280, 720, "backdrops/student.png", student],
};
const [W, H, src, draw] = VIEWS[VIEW];
run({ W, H, DUR, backdropSrc: src, draw });
