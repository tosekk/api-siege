// Shared engine for the match-log mockups: which line shows where, how long, and how it moves.
// Every page draws one canvas as a pure function of time (renderAt(ms)), like design/end-animations.
// Nothing here restarts on a redraw: a line's look depends only on (now - its time), so the real game
// can redraw 4 times a second and every fade carries on where it was.
import { Art, drawAnim, drawFrame, heroKey, phaseOf } from "/static/js/art.js";
import { artReady } from "/static/js/art.js";
import { clamp, prog, easeOut, easeInOut, FONT } from "../end-animations/lib.js";
import { PLAYERS, CLOCK0 } from "./events.js";

export { clamp, prog, easeOut, easeInOut, FONT };
export const COL = { A: "#4da3ff", B: "#ff5a52", text: "#e8eef4", muted: "#8a97a6", soft: "#b8c3cf",
  fail: "#ffb3b3", gold: "#ffd98a", panel: "#121b25", line: "#243242", water: "#47aba9" };
export const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

// ------------------------------------------------------------------ levels
// big: stays 30 s and stands out. small: stays 15 s, slim, only on that team's own laptops.
// projector: shown on the teacher's map. who: "all" = both teams' laptops, "team" = that team only.
export const RULES = {
  capture:    { level: "big", projector: true, who: "all" },    // soldiers, puzzle and exam captures
  duel_win:   { level: "big", projector: true, who: "all" },
  fortress:   { level: "big", projector: true, who: "all" },
  fail:       { level: "big", projector: true, who: "all" },    // 500: a server is down
  poach:      { level: "big", projector: true, who: "all" },    // a poach paid off
  clash:      { level: "big", projector: true, who: "all" },
  comeback:   { level: "big", projector: true, who: "all" },
  poach_open: { level: "big", projector: false, who: "team" },  // only the team that can poach
  duel_start: { level: "small", projector: false, who: "all" }, // the projector has the duel card
  no_duel:    { level: "small", projector: false, who: "all" },
  build:      { level: "small", projector: false, who: "team" },
  took:       { level: "small", projector: false, who: "team" },
  timeout:    { level: "small", projector: false, who: "team" },
  step_up:    { level: "small", projector: false, who: "team" },
};
// Hidden everywhere: the duel call ("Press Fight within 5 s", the Fight button already shows it),
// "The round has started", "One minute left!" (the announcer and the clock show them).

export const T = {
  life: { big: 30000, small: 15000 },   // from the moment it comes in to the start of its fade-out
  room: 350,        // the lines already there slide aside to make room (ease-out)
  inDelay: 100,     // then the new line fades in and slides 24 px (ease-in-out alpha, ease-out position)
  in: 450,
  slide: 24,
  out: 1200,        // fade-out (ease-in-out), no movement
  collapse: 400,    // then the gap closes (ease-in-out)
  replace: 300,     // grid: the old line fades out this fast before the new one comes in
  gapIn: 1000,      // at most one new line per place every second (fewer slides of text over text)
};

export function shows(e, view) {
  const r = RULES[e.kind];
  if (!r) return false;
  if (view.who === "teacher") return r.projector;
  return r.who === "all" || e.team === view.team;
}

// The lines one place shows, oldest first, each with its fade-out time. `max`: when a new line would
// make more than max, the oldest starts its fade-out the moment the new one comes in.
export function lane(events, view, max, filter = () => true) {
  const vis = events.filter((e) => shows(e, view)).map((e) => ({ ...e, level: RULES[e.kind].level }))
    .filter(filter).sort((a, b) => a.t - b.t);
  let last = -Infinity;
  vis.forEach((e, i) => {
    // lines that come in together enter one after another, T.gapIn ms apart (the time shown stays the event's)
    e.ms = Math.max(e.t * 1000, last + T.gapIn);
    last = e.ms;
    e.outAt = e.ms + T.life[e.level];
  });
  vis.forEach((e, i) => {
    if (max && vis[i + max]) e.outAt = Math.min(e.outAt, vis[i + max].ms);
    e.mine = view.pid && (e.pid === view.pid || e.pid2 === view.pid);
    e.id = `${e.kind}-${e.t}`;
  });
  return vis;
}

// State of one line at time ms: alpha, slide (1 -> 0) and presence (the room it takes, 0..1).
export function stateOf(e, ms) {
  if (ms < e.ms) return null;
  const kIn = prog(ms, e.ms + T.inDelay, T.in);
  const kRoom = prog(ms, e.ms, T.room);
  const out = e.outDur ?? T.out;
  const kOut = prog(ms, e.outAt, out);
  const kCol = prog(ms, e.outAt + out, T.collapse);
  if (kCol >= 1) return null;
  return { alpha: easeInOut(kIn) * (1 - easeInOut(kOut)), slide: 1 - easeOut(kIn), presence: easeOut(kRoom) * (1 - easeInOut(kCol)) };
}

// ------------------------------------------------------------------ text
export const clock = (sec) => {
  sec = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
};
export const stamp = (e) => clock(CLOCK0 - e.t);
export const nameOf = (e) => (e.pid ? PLAYERS[e.pid].name : e.name);
export const teamCol = (e) => (e.pid ? COL[PLAYERS[e.pid].team] : e.team ? COL[e.team] : COL.soft);
export const msgCol = (e) => (e.kind === "fail" ? COL.fail : e.kind === "poach" || e.kind === "poach_open" || e.kind === "fortress" ? COL.gold : COL.text);

export function font(c, size, weight = 600, fam = FONT) { c.font = `${weight} ${size}px ${fam}`; }

// Word wrap; the last allowed line ends with "..." if the text is longer.
export function wrapText(c, str, maxW, maxLines = 9, first = maxW) {
  // a path longer than the line breaks before a "/" (GET /rooms/{room_id} /messages)
  const words = [];
  for (const w of str.split(" ")) {
    if (c.measureText(w).width <= maxW) { words.push([w, " "]); continue; }
    w.split(/(?=\/)/).forEach((part, i) => words.push([part, i ? "" : " "]));
  }
  const lines = [];
  let line = "";
  for (const [w, sep] of words) {
    const lim = lines.length ? maxW : first;
    const t = line ? line + sep + w : w;
    if (c.measureText(t).width > lim && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const keep = lines.slice(0, maxLines);
    keep[maxLines - 1] = fitText(c, keep[maxLines - 1] + " " + lines[maxLines], maxW);
    return keep;
  }
  return lines;
}
export function fitText(c, str, maxW) {
  if (c.measureText(str).width <= maxW) return str;
  while (str.length > 1 && c.measureText(str + "...").width > maxW) str = str.slice(0, -1);
  return str.trimEnd() + "...";
}

export function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// ------------------------------------------------------------------ icons
// A hero idle in a square box, feet at 90% of its height, scale = size / 100: the same as heroCanvas()
// in static/js/art.js. The phase is fixed per student (phaseOf(pid)), so a redraw never restarts it.
// zoom: heroes stand small inside their 192 px frames; 1.25 fills a log icon better than the strip's 1.0.
export function icon(c, e, ms, x, y, size, alpha = 1, zoom = 1.25) {
  const t = ms / 1000;
  c.save();
  c.globalAlpha *= alpha;
  if (e.pid) {
    const p = PLAYERS[e.pid];
    c.fillStyle = "rgba(0,0,0,.22)";
    c.beginPath(); c.ellipse(x + size / 2, y + size * 0.93, size * 0.22, size * 0.05, 0, 0, Math.PI * 2); c.fill();
    drawAnim(c, heroKey(p.hero, "idle", p.team), t + phaseOf(e.pid), Math.round(x + size / 2), Math.round(y + size * 0.93), (size / 100) * zoom);
  } else if (e.icon === "clash") {
    const s = (size / 125) * zoom;
    drawAnim(c, heroKey("warrior", "idle", "A"), t + 0.4, Math.round(x + size * 0.3), Math.round(y + size * 0.88), s);
    drawAnim(c, heroKey("warrior", "idle", "B"), t + 1.3, Math.round(x + size * 0.7), Math.round(y + size * 0.88), s, { flip: true });
  } else if (e.icon) {
    const key = `bld.${e.icon}.${e.team === "B" ? "red" : "blue"}`;
    const a = Art.anims[key];
    if (a) {
      const [, , w, h, ox, oy] = a.frames[0];
      const s = Math.min(size * 0.86 / w, size * 0.86 / h);
      drawFrame(c, key, 0, Math.round(x + size / 2), Math.round(y + size * 0.93), s, { anchor: [ox + w / 2, oy + h] });
    }
  }
  c.restore();
}

// ------------------------------------------------------------------ cards
// "stack": icon on the left; name and time on the first line, the message wrapped under it.
// "inline": one row: icon, name, message (cut with "..."), time on the right.
export function measure(c, e, w, S) {
  if (S.inline) return { h: S.h, lines: null };
  font(c, S.msg, S.msgW ?? 500);
  const tw = w - S.pad * 2 - S.icon - S.gapI;
  const lines = wrapText(c, e.msg, tw, S.maxLines);
  const h = Math.max(S.icon + S.pad * 2 - (S.iconBleed ?? 0), S.pad * 2 + S.name * 1.25 + lines.length * S.msg * 1.3 + 2);
  return { h: Math.round(h), lines };
}

export function card(c, e, ms, x, y, w, m, S, st) {
  const { alpha, slide } = st;
  if (alpha <= 0.001) return;
  const dx = (S.from === "left" ? -1 : S.from === "up" ? 0 : 1) * slide * T.slide;
  const dy = S.from === "up" ? -slide * 16 : 0;
  x = Math.round(x + dx); y = Math.round(y + dy);
  const h = m.h, big = e.level === "big";
  c.save();
  c.globalAlpha = alpha;
  // panel
  rr(c, x, y, w, h, S.radius);
  c.fillStyle = S.bg ?? "rgba(13, 20, 28, .9)";
  c.fill();
  if (e.mine) {                      // the student's own line: a warm tint and a thin gold edge, no pulse
    c.fillStyle = "rgba(242, 184, 75, .07)"; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = "rgba(242, 184, 75, .8)"; c.stroke();
  }
  // team bar on the outer edge
  const bw = big ? S.bar : Math.max(2, S.bar - 2);
  c.save(); rr(c, x, y, w, h, S.radius); c.clip();
  c.fillStyle = e.team || e.pid ? teamCol(e) : COL.muted;
  if (S.barRight) c.fillRect(x + w - bw, y, bw, h); else c.fillRect(x, y, bw, h);
  c.restore();
  // icon, clipped to the card
  c.save(); rr(c, x, y, w, h, S.radius); c.clip();
  const ix = S.barRight ? x + w - S.pad - S.icon : x + S.pad;
  const iy = S.inline ? y + (h - S.icon) / 2 - S.icon * 0.06 : y + S.pad - (S.iconLift ?? 0);
  icon(c, e, ms, ix, iy, S.icon, 1, S.zoom ?? 1.25);
  c.restore();
  // text
  const tx = S.barRight ? x + S.pad : x + S.pad + S.icon + S.gapI;
  const tw = w - S.pad * 2 - S.icon - S.gapI;
  c.textBaseline = "middle";
  const time = stamp(e);
  font(c, S.time, 500, MONO);
  const timeW = c.measureText(time).width;
  if (S.inline) {
    const cy = y + h / 2 + 1;
    font(c, S.name, big ? 700 : 600);
    c.textAlign = "left";
    const nm = nameOf(e);
    c.fillStyle = teamCol(e); c.fillText(nm, tx, cy);
    const nw = c.measureText(nm + " ").width;
    font(c, S.msg, big ? 600 : 500);
    c.fillStyle = big ? msgCol(e) : COL.soft;
    c.fillText(fitText(c, e.msg, tw - nw - timeW - 12), tx + nw, cy);
    font(c, S.time, 500, MONO); c.fillStyle = COL.muted; c.textAlign = "right";
    c.fillText(time, x + w - (S.barRight ? S.pad + S.icon + S.gapI : S.pad), cy);
  } else {
    const ny = y + S.pad + S.name * 0.62;
    font(c, S.name, 700); c.textAlign = "left";
    c.fillStyle = teamCol(e);
    c.fillText(fitText(c, nameOf(e), tw - timeW - 10), tx, ny);
    font(c, S.time, 500, MONO); c.fillStyle = COL.muted; c.textAlign = "right";
    c.fillText(time, tx + tw, ny);
    font(c, S.msg, S.msgW ?? 500); c.textAlign = "left"; c.fillStyle = msgCol(e);
    m.lines.forEach((ln, i) => c.fillText(ln, tx, ny + S.name * 0.66 + S.msg * 0.68 + i * S.msg * 1.3));
  }
  c.restore();
}

// A vertical stack, newest on top. Older lines are pushed down by the room the newer ones take.
export function stack(c, lines, ms, x, y, w, S, { up = false } = {}) {
  const cache = stack.cache || (stack.cache = new Map());
  let off = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const e = lines[i];
    const st = stateOf(e, ms);
    if (!st) continue;
    const s = typeof S === "function" ? S(e) : S;
    const key = e.id + "|" + w + "|" + s.key;
    let m = cache.get(key);
    if (!m) { m = measure(c, e, w, s); cache.set(key, m); }
    const room = (m.h + s.gap) * st.presence;
    const cy = up ? y - off - m.h : y + off;
    // the newest line takes its room first (the older ones slide), then fades in where the room opened
    card(c, e, ms, x, cy, w, m, s, st);
    off += room;
  }
}

// A horizontal row, newest on the left (or right with dir -1), fixed width chips.
export function row(c, lines, ms, x, y, w, S, { dir = 1 } = {}) {
  const cache = row.cache || (row.cache = new Map());
  let off = 0;
  for (let i = lines.length - 1; i >= 0; i--) {
    const e = lines[i];
    const st = stateOf(e, ms);
    if (!st) continue;
    const s = typeof S === "function" ? S(e) : S;
    const key = e.id + "|" + w + "|" + s.key;
    let m = cache.get(key);
    if (!m) { m = { ...measure(c, e, w, s) }; m.h = s.h ?? m.h; cache.set(key, m); }
    const cx = dir > 0 ? x + off : x - off - w;
    card(c, e, ms, cx, y, w, m, s, st);
    off += (w + s.gap) * st.presence;
  }
}

// ------------------------------------------------------------------ backdrop helpers
// The clock in the top bar ticks with the clip (the screenshot's clock is painted over).
export function topClock(c, ms, x, y, w, h) {
  c.fillStyle = COL.panel; c.fillRect(x - 2, y, w + 4, h);
  c.font = `400 20px ${MONO}`; c.fillStyle = COL.text; c.textAlign = "left"; c.textBaseline = "middle";
  c.fillText(clock(CLOCK0 - ms / 1000), x, y + h / 2 + 1);
}

// Draws part of the backdrop somewhere else (to give the log room). Smooth scaling only when it is scaled.
export function blit(c, im, sx, sy, sw, sh, dx, dy, dw, dh) {
  c.save();
  const scaled = Math.abs(dw - sw) > 0.5 || Math.abs(dh - sh) > 0.5;
  c.imageSmoothingEnabled = scaled; c.imageSmoothingQuality = "high";
  c.drawImage(im, sx, sy, sw, sh, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
  c.restore();
}

// ------------------------------------------------------------------ page harness
export function run({ W, H, DUR, backdropSrc, draw }) {
  const cv = document.querySelector("canvas");
  cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  const bg = new Image();
  const bgReady = new Promise((res) => { bg.onload = res; bg.onerror = res; bg.src = backdropSrc; });
  window.DUR = DUR;
  window.renderAt = (ms) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, W, H);
    draw(c, ms, bg);
  };
  Promise.all([artReady, bgReady]).then(() => {
    window.isReady = true;
    if (new URLSearchParams(location.search).has("rec")) { window.renderAt(0); return; }
    const t0 = performance.now();
    const loop = (now) => { window.renderAt((now - t0) % DUR); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }).catch((e) => { document.body.textContent = String(e); });
}
