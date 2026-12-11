// The game report on the projector (1920x1080) when the teacher opens an ended match.
// ?win=A (Blue wins, default) or ?win=B. Same data shape as reportCard() in static/js/teacher.js.
import {
  TEAM, other, TEXT, MUTED, GOLD, prog, clamp, lerp, easeOut, easeInOut, easeOutBack,
  ribbon, hero, title, text, spans, counter, sparkle, backdrop, run, nine, IMG, wrap,
} from "./lib.js";

const W = 1920, H = 1080, CX = 960;
const WIN = new URLSearchParams(location.search).get("win") === "B" ? "B" : "A";
const LOSE = other(WIN);
const N = (k) => TEAM[k].name;

// Demo data. Points add up: task tiers 5 to 25, foundation 10, puzzle 20, exam answer 5, duel 10.
const W_ = WIN, L_ = LOSE;
const DATA = {
  seconds: 760,
  score: { [W_]: { buildings: 9, soldiers: 412 }, [L_]: { buildings: 0, soldiers: 0 } },
  teams: { [W_]: { built: 9, captures: 7, fortresses: 0 }, [L_]: { built: 5, captures: 2, fortresses: 0 } },
  players: [
    { name: "Alma Demo", hero: "warrior", team: W_, points: 80, built: ["UF", "U1", "U2", "U4"], solved: 1, answers: 2, duels: 1, sent: 290, captures: 3 },
    { name: "Bek Demo", hero: "archer", team: W_, points: 55, built: ["RF", "R1", "R3"], solved: 0, answers: 1, duels: 2, sent: 330, captures: 2 },
    { name: "Dana Demo", hero: "monk", team: W_, points: 35, built: ["MF", "M1"], solved: 1, answers: 0, duels: 0, sent: 120, captures: 2 },
    { name: "Erlan Demo", hero: "lancer", team: L_, points: 45, built: ["UF", "AF", "U1"], solved: 0, answers: 2, duels: 1, sent: 280, captures: 1 },
    { name: "Zhan Demo", hero: "torch", team: L_, points: 30, built: ["RF"], solved: 1, answers: 0, duels: 0, sent: 95, captures: 1 },
    { name: "Kira Demo", hero: "pawn_hammer", team: L_, points: 10, built: ["R1"], solved: 0, answers: 1, duels: 0, sent: 60, captures: 0 },
  ],
  mvp: [
    { title: "Top scorer", name: "Alma Demo", hero: "warrior", team: W_, text: "80 points in this match" },
    { title: "Most soldiers sent", name: "Bek Demo", hero: "archer", team: W_, text: "sent 330 soldiers" },
    { title: "Clutch", name: "Dana Demo", hero: "monk", team: W_, text: `took ${N(L_)}'s messages server with 42 soldiers, 0:48 before the end` },
  ],
};
// Blue rows first, then Red, each by points (as in reportCard)
const PLAYERS = [...DATA.players].sort((a, b) => (a.team > b.team) - (a.team < b.team) || b.points - a.points);

// Timing in ms: [start, duration]. notes.md lists the same numbers.
const P = {
  dim: [0, 800], drop: [150, 500], unroll: [300, 500], sub: [650, 300], panel: [800, 500],
  teamHead: [1100, 250], teamRow: 1200, teamStep: 120, mvp: 1450, mvpStep: 150,
  playerHead: [1900, 250], playerRow: 2000, playerStep: 130, rowDur: 280, countDur: 400, sparkles: 1300, end: 5000,
};

const fmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const appear = (t, s, d = P.rowDur) => easeOut(prog(t, s, d));

function draw(c, t, bg) {
  // 1. the map darkens
  const kd = easeInOut(prog(t, ...P.dim));
  backdrop(c, bg, W, H, { dim: kd * 0.8, blur: kd * 4 });

  // 2. win banner drops in and unrolls
  const kb = prog(t, ...P.drop);
  if (kb > 0) {
    const y = 120 + lerp(-60, 0, easeOutBack(kb, 0.8));
    const ku = prog(t, ...P.unroll);
    c.save();
    c.globalAlpha = easeInOut(clamp(kb * 2.5));
    ribbon(c, TEAM[WIN].row, CX, y, 1000, 1.5, easeOut(ku));
    title(c, `${N(WIN)} wins`, CX, y - 10, 84, { alpha: easeOut(clamp((ku - 0.45) / 0.55)) });
    c.restore();
  }
  for (const [sx, sy, px, ph] of [[-560, 70, 4, 0], [575, 96, 4, 800], [-470, 190, 3, 1400], [500, 182, 3, 500]])
    sparkle(c, CX + sx, sy, px, t, P.sparkles, 2200, ph);

  // 3. one line under the banner
  const ks = appear(t, ...P.sub);
  if (ks > 0) {
    spans(c, [["Buildings: ", TEXT], [`${N("A")} ${DATA.score.A.buildings}`, TEAM.A.col], [", ", TEXT], [`${N("B")} ${DATA.score.B.buildings}`, TEAM.B.col],
      [`. ${N(LOSE)} lost every building. Played ${fmt(DATA.seconds)}.`, TEXT]], CX, 236 + (1 - ks) * 8, 30,
      { weight: 700, align: "center", alpha: ks, outline: "rgba(6,9,14,.9)" });
  }

  // 4. the report panel rises
  const kp0 = prog(t, ...P.panel), kp = easeInOut(kp0);
  if (kp <= 0) return;
  c.save();
  c.globalAlpha = kp;
  c.translate(0, Math.round((1 - easeOut(kp0)) * 40));
  nine(c, IMG.slate, 64, 100, 268, 1720, 796, 1.5);
  c.fillStyle = "rgba(9, 14, 20, .55)";              // darker inside the gold frame, like the game's own cards
  c.fillRect(140, 312, 1640, 712);
  c.restore();
  if (kp < 1) { c.save(); c.globalAlpha = kp; }

  // 4a. team table (left)
  const TC = [["Team", 170, "left"], ["Buildings", 470], ["Soldiers", 630], ["Tasks built", 800], ["Buildings taken", 990], ["Fortresses", 1165]];
  head(c, TC, 344, appear(t, ...P.teamHead));
  ["A", "B"].forEach((k, i) => {
    const a = appear(t, P.teamRow + i * P.teamStep);
    if (a <= 0) return;
    const y = 406 + i * 62, dx = (1 - a) * -24;
    rowBg(c, 150, y, 1110, 54, k, a, dx);
    const v = [null, DATA.score[k].buildings, DATA.score[k].soldiers, DATA.teams[k].built, DATA.teams[k].captures, DATA.teams[k].fortresses];
    text(c, N(k), 170 + dx, y, 30, TEAM[k].col, { weight: 800, alpha: a });
    if (k === WIN) text(c, "winner", 170 + dx + 92, y + 2, 18, GOLD, { weight: 700, alpha: a });
    for (let j = 1; j < TC.length; j++) text(c, String(v[j]), TC[j][1] + dx, y, 30, TEXT, { weight: 700, align: "center", alpha: a });
  });

  // 4b. titles (right)
  DATA.mvp.forEach((m, i) => {
    const a = appear(t, P.mvp + i * P.mvpStep, 300);
    if (a <= 0) return;
    const x = 1300 + (1 - a) * 30, y = 324 + i * 100;
    c.save(); c.globalAlpha *= a;
    c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(x, y, 470, 92);
    c.fillStyle = GOLD; c.fillRect(x, y, 5, 92);
    c.restore();
    text(c, m.title, x + 20, y + 20, 20, GOLD, { weight: 800, alpha: a });
    hero(c, m.hero, m.team, "idle", t / 1000 + i * 0.7, x + 52, y + 86, 0.5, { alpha: a, flip: m.team === "B" });
    text(c, m.name, x + 92, y + 46, 26, TEAM[m.team].col, { weight: 800, alpha: a });
    wrap(c, m.text, 360, 18).slice(0, 2).forEach((ln, j) => text(c, ln, x + 92, y + 72 + j * 21, 18, MUTED, { weight: 500, alpha: a }));
  });

  // 4c. every student
  const PC = [["Student", 170, "left"], ["Points", 580], ["Built", 660, "left"], ["Puzzles", 1060], ["Exam answers", 1215], ["Duels won", 1380], ["Soldiers sent", 1540], ["Buildings taken", 1695]];
  head(c, PC, 648, appear(t, ...P.playerHead));
  PLAYERS.forEach((p, i) => {
    const s0 = P.playerRow + i * P.playerStep, a = appear(t, s0);
    if (a <= 0) return;
    const gap = p.team === PLAYERS[0].team ? 0 : 10;
    const y = 702 + i * 54 + gap, dx = (1 - a) * -24;
    rowBg(c, 150, y, 1620, 48, p.team, a, dx);
    hero(c, p.hero, p.team, "idle", t / 1000 + i * 0.45, 196 + dx, y + 22, 0.42, { alpha: a, flip: p.team === "B" });
    text(c, p.name, 234 + dx, y, 28, TEAM[p.team].col, { weight: 800, alpha: a });
    const kn = easeOut(prog(t, s0 + 80, P.countDur));
    counter(c, Math.round(p.points * kn), 580 + dx, y, 30, "#fff3d6", { align: "center", alpha: a });
    text(c, String(p.built.length), 660 + dx, y, 28, TEXT, { weight: 700, alpha: a });
    text(c, p.built.join(", "), 692 + dx, y + 1, 20, MUTED, { weight: 500, alpha: a });
    const v = [p.solved, p.answers, p.duels, p.sent, p.captures];
    for (let j = 0; j < v.length; j++) text(c, String(v[j]), PC[j + 3][1] + dx, y, 28, TEXT, { weight: 700, align: "center", alpha: a });
  });
  if (kp < 1) c.restore();
}

function head(c, cols, y, a) {
  if (a <= 0) return;
  for (const [label, x, al] of cols) text(c, label, x, y, 21, MUTED, { weight: 700, align: al || "center", alpha: a });
  c.save(); c.globalAlpha *= a; c.fillStyle = "rgba(255,255,255,.14)";
  c.fillRect(150, y + 20, cols === undefined ? 0 : (cols.length > 6 ? 1620 : 1110), 2); c.restore();
}

function rowBg(c, x, y, w, h, team, a, dx) {
  c.save(); c.globalAlpha *= a;
  c.fillStyle = "rgba(255,255,255,.045)"; c.fillRect(x + dx, y - h / 2, w, h);
  c.fillStyle = TEAM[team].col; c.fillRect(x + dx, y - h / 2, 5, h);
  c.restore();
}

run({ W, H, DUR: P.end, backdropSrc: "backdrops/projector-map.png", draw });
