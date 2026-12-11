// The grid win card, two versions, drawn with the end-animation helpers (ribbon, title, text, building,
// nine-slice panel). Each card is a pure function of time t (ms since the match ended), drawn in a
// 640 x 290 box that the page scales into the map. Everything is still from G.end (900 ms) on.
//
//   a "Ribbon":     the ribbon with the title, the buildings line and the reason line under it, on the dim map.
//   b "Scoreboard": the ribbon over a small dark panel with gold corners (the report's panel), each team's
//                   tower and building count in big digits, the reason line at the bottom.
import { IMG, TEAM, FONT, FONT_TITLE, TEXT, MUTED, ribbon, title, text, spans, nine, building } from "../end-animations/lib.js";

export const CW = 640, CH = 290, CX = 320;
const NEUTRAL_ROW = 4;

// times in ms from the moment the match ends; [start, duration]
export const G = {
  dim: [0, 800],          // the map darkens to 60% (the .t-mvp layer, CSS ease-in-out .8s)
  ribbon: [150, 450],     // fades in and settles 14 px down, no overshoot
  title: [250, 550],      // the title fades in on the ribbon, a little behind it
  body: [400, 500],       // lines (a) or the panel (b) fade in and rise 8 px
  end: 900,
  drop: 14, rise: 8,
};

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const prog = (t, [s, d]) => clamp((t - s) / d);
// alpha: sine ease-in-out (gentlest slope of the smooth curves, so no frame jumps); position: ease-out
const fade = (k) => (1 - Math.cos(Math.PI * k)) / 2;
const easeOut = (k) => 1 - Math.pow(1 - k, 3);

export const dimAt = (t) => { const k = prog(t, G.dim); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };

const NAME = { A: "Blue", B: "Red" };
export function reasonOf(r) {
  if (r.wiped) return `${NAME[r.wiped]} lost every building.`;
  if (r.winner && r.A === r.B) return `A tie on buildings: soldiers decide, ${r.sA} to ${r.sB}.`;
  return "";
}

function head(c, t, r, y, w) {
  const k = prog(t, G.ribbon);
  if (k <= 0) return;
  const dy = -(1 - easeOut(k)) * G.drop;
  c.save();
  c.globalAlpha = fade(k);
  ribbon(c, r.winner ? TEAM[r.winner].row : NEUTRAL_ROW, CX, y + dy, w, 0.75);
  c.restore();
  const kt = prog(t, G.title);
  if (kt > 0) title(c, r.winner ? `${NAME[r.winner]} wins` : "A draw", CX, y - 5 + dy, 50, { alpha: fade(kt) });
}

// ------------------------------------------------------------------ a: Ribbon
function cardA(c, t, r) {
  const why = reasonOf(r), off = why ? 0 : 21;
  head(c, t, r, 100 + off, 560);
  const k = prog(t, G.body);
  if (k <= 0) return;
  const a = fade(k), dy = (1 - easeOut(k)) * G.rise;
  spans(c, [["Buildings: ", TEXT], [`Blue ${r.A}`, TEAM.A.col], [", ", TEXT], [`Red ${r.B}`, TEAM.B.col]],
    CX, 184 + off + dy, 30, { weight: 800, align: "center", alpha: a, outline: "rgba(6,9,14,.92)" });
  if (why) text(c, why, CX, 226 + dy, 22, "#cfd8e2", { weight: 600, align: "center", alpha: a, outline: "rgba(6,9,14,.92)" });
}

// ------------------------------------------------------------------ b: Scoreboard
function count(c, n, x, y, col, alpha) {
  c.save();
  c.globalAlpha *= alpha;
  c.font = `54px ${FONT_TITLE}`;
  c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "miter"; c.miterLimit = 2;
  c.strokeStyle = "#0b1016"; c.lineWidth = 8; c.strokeText(String(n), x, y);
  c.fillStyle = col; c.fillText(String(n), x, y);
  c.restore();
}

function cardB(c, t, r) {
  const why = reasonOf(r), base = why ? 72 : 86, y0 = base + 16, ph = why ? 160 : 132;
  const k = prog(t, G.body);
  if (k > 0) {
    const a = fade(k), dy = (1 - easeOut(k)) * G.rise;
    c.save();
    c.globalAlpha = a;
    c.translate(0, Math.round(dy));
    nine(c, IMG.slate, 64, 96, y0, 448, ph, 0.75);
    c.fillStyle = "rgba(9, 14, 20, .55)";
    c.fillRect(116, y0 + 20, 408, ph - 40);
    const ry = y0 + 70;
    // a team with no buildings left shows its tower faded (the same rule for both colours)
    for (const [team, tx, nx] of [["A", 176, 242], ["B", 464, 398]]) {
      building(c, `bld.tower.${TEAM[team].skin}`, tx, ry + 32, 0.36, r[team] ? 1 : 0.35);
      count(c, r[team], nx, ry + 2, TEAM[team].col, 1);
    }
    text(c, "buildings", CX, ry + 2, 18, MUTED, { weight: 700, align: "center" });
    if (why) text(c, why, CX, y0 + 128, 18, "#cfd8e2", { weight: 600, align: "center" });
    c.restore();
  }
  head(c, t, r, base, 540);
}

export const CARDS = { a: cardA, b: cardB };
export const OPTION_NAME = { a: "Ribbon", b: "Scoreboard" };
