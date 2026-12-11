// Victory and defeat on a student's laptop (1280x720). ?team=A (Blue) or ?team=B (Red) is the viewer's team.
// The page's <body data-mode> picks victory or defeat. Only the colour changes between Blue and Red.
import {
  TEAM, other, INK, INK_SOFT, TEXT, prog, clamp, lerp, easeOut, easeInOut, easeOutBack,
  ribbon, flag, building, hero, title, text, spans, counter, sparkle, backdrop, run, nine, IMG,
} from "./lib.js";

const W = 1280, H = 720, CX = 640;
const q = new URLSearchParams(location.search);
const MODE = document.body.dataset.mode;
const VIC = MODE === "victory";
const ME = q.get("team") === "B" ? "B" : "A";
const WIN = VIC ? ME : other(ME), LOSE = other(WIN);
const T = TEAM[ME];
const score = { [WIN]: 9, [LOSE]: 0 };
const student = VIC ? { name: "Alma Demo", hero: "warrior", points: 80 } : { name: "Erlan Demo", hero: "lancer", points: 45 };

// Timing in ms: [start, duration]. notes.md lists the same numbers.
const P = VIC ? {
  dim: [0, 800], crest: [250, 700], ribbon: [600, 500], sub: [1150, 300], panel: [1250, 800],
  l1: [1550, 300], l2: [1700, 300], row: [1850, 300], count: [2000, 700], cheer: 2700, sparkles: 2300, end: 4500,
} : {
  dim: [0, 1000], crest: [300, 800], ribbon: [700, 700], sub: [1400, 400], panel: [1500, 900],
  l1: [1800, 400], l2: [1950, 400], row: [2100, 400], count: [2200, 700], foot: [2600, 400], end: 4500,
};

// fade + small rise for one line; returns [alpha, dy]
// alpha eases in and out (no jump on the first frame), the position eases out
const rise = (t, [s, d], px = 10) => { const k = prog(t, s, d); return [easeInOut(k), (1 - easeOut(k)) * px]; };

function draw(c, t, bg) {
  // 1. the map darkens (and, for defeat, slowly loses some colour)
  const kd = easeInOut(prog(t, ...P.dim));
  backdrop(c, bg, W, H, { dim: kd * (VIC ? 0.72 : 0.78), blur: kd * 3, grey: VIC ? 0 : kd * 0.55 });

  // 2. crest: castle (victory) or the team's tower (defeat) comes down, flags on both sides
  const kc = prog(t, ...P.crest);
  const ca = easeInOut(clamp(kc * 1.8));
  const dy = VIC ? lerp(-44, 0, easeOutBack(kc, 0.9)) : lerp(-30, 0, easeOut(kc));
  const base = 252 + dy;
  if (ca > 0) {
    const fx = VIC ? 172 : 112;
    const since = t - P.crest[0] - P.crest[1] * 0.6;
    // a damped swing after the drop (victory only); 1.1 s period, gone after about 2 s
    const ang = VIC && since > 0 ? 0.2 * Math.exp(-since / 650) * Math.sin((since / 1100) * Math.PI * 2) : 0;
    flag(c, ME, CX - fx, base - 150, 1, ang, ca);
    flag(c, ME, CX + fx, base - 150, 1, -ang, ca);
    building(c, VIC ? `bld.castle.${T.skin}` : `bld.tower.${T.skin}`, CX, base, VIC ? 0.8 : 0.9, ca);
  }

  // 3. ribbon unrolls from the centre, the title is uncovered with it
  const kr = prog(t, ...P.ribbon);
  if (kr > 0) {
    const open = VIC ? easeOut(kr) : easeInOut(kr);
    c.save();
    c.globalAlpha = easeInOut(clamp(kr * 2.5));
    ribbon(c, T.row, CX, 300, 620, 1, open);
    // the word fades in over the second half of the unroll (no clipping, no pop)
    title(c, VIC ? "Victory" : "Defeat", CX, 293, 62, { outline: "#1b1f2a", alpha: easeOut(clamp((kr - 0.45) / 0.55)) });
    c.restore();
  }

  // 4. subtitle
  const [sa, sy] = rise(t, P.sub);
  if (sa > 0) {
    const parts = VIC ? [["Team ", TEXT], [T.name, T.col], [" wins", TEXT]] : [[TEAM[WIN].name, TEAM[WIN].col], [" won this match", TEXT]];
    spans(c, parts, CX, 384 + sy, 28, { weight: 800, align: "center", alpha: sa, outline: "rgba(6,9,14,.9)" });
  }

  // 5. the paper with the result
  const [pa, py] = rise(t, P.panel, 30);
  if (pa > 0) {
    c.save();
    c.globalAlpha = pa;
    c.translate(0, Math.round(py));
    nineScroll(c, CX - 290, 378, 580, 340);
    const PX = CX - 8;
    const [a1, y1] = rise(t, P.l1, 8);
    spans(c, [["Buildings: ", INK], [`${TEAM.A.name} ${score.A}`, TEAM.A.ink], [", ", INK], [`${TEAM.B.name} ${score.B}`, TEAM.B.ink]],
      PX, 466 + y1, 26, { weight: 800, align: "center", alpha: a1 });
    const [a2, y2] = rise(t, P.l2, 8);
    text(c, `${TEAM[LOSE].name} lost every building.`, PX, 501 + y2, 21, INK_SOFT, { align: "center", alpha: a2 });
    const [a3, y3] = rise(t, P.row, 8);
    if (a3 > 0) {
      c.save(); c.globalAlpha *= a3;
      c.fillStyle = "rgba(110,90,64,.3)"; c.fillRect(PX - 200 * a3, 527, 400 * a3, 2);
      const ry = (VIC ? 588 : 578) + y3;
      const act = VIC && t >= P.cheer && t < P.cheer + 340 ? "attack" : "idle";
      const ht = act === "attack" ? (t - P.cheer) / 1000 : t / 1000;
      hero(c, student.hero, ME, act, ht, PX - 196, ry + 34, 0.72, { loop: act === "idle" });
      text(c, student.name, PX - 150, ry - 14, 18, INK_SOFT);
      text(c, "Your points", PX - 150, ry + 14, 26, INK, { weight: 800 });
      const kn = easeOut(prog(t, ...P.count));
      counter(c, Math.round(student.points * kn), PX + 205, ry + 2, 54, T.ink);
      c.restore();
    }
    if (!VIC) {
      const [a4, y4] = rise(t, P.foot, 6);
      text(c, "Losing buildings never takes points away.", PX, 634 + y4, 18, INK_SOFT, { align: "center", alpha: a4 });
    }
    c.restore();
  }

  // 6. a few small, slow sparkles around the crest (victory only)
  if (VIC) {
    const S = [[-250, 118, 3, 0], [262, 150, 3, 700], [-120, 66, 2, 1200], [150, 84, 3, 400], [-318, 300, 2, 900], [318, 286, 2, 1500]];
    for (const [sx, sy2, px, ph] of S) sparkle(c, CX + sx, sy2, px, t, P.sparkles, 2000, ph);
  }
}

function nineScroll(c, x, y, w, h) { nine(c, IMG.scroll, 128, x, y, w, h, 1); }

run({ W, H, DUR: P.end, backdropSrc: "backdrops/laptop-map.png", draw });
