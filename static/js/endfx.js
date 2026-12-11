// End-of-match animations: victory / defeat / draw on the student page, the game report on the projector.
// Designed in design/end-animations (approved 14.11.2026); its notes.md has every timing.
// Photosensitivity: fades and slides only, the screen only gets darker and slowly, sparkles are small and
// fade once per 2 s. Each animation plays once per match on a page; after that (and after a reload, and with
// the teacher's "Animations off") the final frame is drawn still. State updates never restart it.
import { Art, artReady, drawAnim, drawFrame, heroKey } from "/static/js/art.js";

const IMG = {};
const loadImg = (k) => new Promise((res) => {
  const im = new Image();
  im.onload = () => { IMG[k] = im; res(); };
  im.onerror = res;
  im.src = `/static/art/ui/${k}.png`;
});
const ready = Promise.all([artReady, ...["ribbons", "scroll", "slate", "flag-blue", "flag-red"].map(loadImg)]);

const TEAM = {
  A: { col: "#4da3ff", ink: "#1d5ea6", row: 0, skin: "blue", flag: "flag-blue" },
  B: { col: "#ff5a52", ink: "#b2302a", row: 1, skin: "red", flag: "flag-red" },
};
const NEUTRAL_ROW = 4;                      // the black ribbon, for a draw
const other = (k) => (k === "A" ? "B" : "A");
const FONT_TITLE = '"Arial Black", "Arial Bold", Impact, sans-serif';
const FONT = 'system-ui, "Segoe UI", -apple-system, sans-serif';
const INK = "#3b2a1a", INK_SOFT = "#6e5a40", GOLD = "#f2b84b", TEXT = "#e8eef4", MUTED = "#9aa7b6";
const HOLD = 1200;

// ------------------------------------------------------------------ easing
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const prog = (t, start, dur) => clamp((t - start) / dur);
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOutBack = (k, s = 1.1) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);
const lerp = (a, b, k) => a + (b - a) * k;
// alpha eases in and out (no jump on the first frame), the position eases out
const rise = (t, [s, d], px = 10) => { const k = prog(t, s, d); return [easeInOut(k), (1 - easeOut(k)) * px]; };

// ------------------------------------------------------------------ drawing
function tile(c, im, sx, sy, sw, sh, dx, dy, dw, dh, s) {
  const tw = sw * s, th = sh * s;
  for (let y = 0; y < dh - 0.01; y += th) {
    const h = Math.min(th, dh - y);
    for (let x = 0; x < dw - 0.01; x += tw) {
      const w = Math.min(tw, dw - x);
      c.drawImage(im, sx, sy, w / s, h / s, Math.round(dx + x), Math.round(dy + y), Math.ceil(w), Math.ceil(h));
    }
  }
}

// Nine-slice panel: Tiny Swords sheets have corner cells of `cs` px and a 64 px middle cell after a 64 px gap.
function nine(c, im, cs, x, y, w, h, s) {
  if (!im) return;
  const W = im.width, H = im.height, cx = [0, cs + 64, W - cs], cy = [0, cs + 64, H - cs], d = cs * s;
  const mw = Math.max(0, w - 2 * d), mh = Math.max(0, h - 2 * d);
  const X = [x, x + d, x + d + mw], Y = [y, y + d, y + d + mh], SW = [cs, 64, cs], DW = [d, mw, d], DH = [d, mh, d];
  for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
    if (!DW[q] || !DH[r]) continue;
    if (q === 1 || r === 1) tile(c, im, cx[q], cy[r], SW[q], SW[r], X[q], Y[r], DW[q], DH[r], s);
    else c.drawImage(im, cx[q], cy[r], cs, cs, Math.round(X[q]), Math.round(Y[r]), d, d);
  }
}

// A ribbon from BigRibbons (row = colour), centred at (cx, cy), full width w with both ends; open 0..1 unrolls it.
function ribbon(c, row, cx, cy, w, s, open = 1) {
  const im = IMG.ribbons;
  if (!im) return;
  const y0 = row * 128, cap = 128 * s, mid = Math.max(0, w - 2 * cap) * open, top = Math.round(cy - 64 * s);
  tile(c, im, 192, y0, 64, 128, cx - mid / 2, top, mid, 128 * s, s);
  c.drawImage(im, 0, y0, 128, 128, Math.round(cx - mid / 2 - cap), top, cap, cap);
  c.drawImage(im, 320, y0, 128, 128, Math.round(cx + mid / 2), top, cap, cap);
}

// A hanging flag on a wooden rod, hung from (x, y), turned by `ang`.
function flag(c, team, x, y, s, ang = 0, alpha = 1) {
  const im = IMG[TEAM[team].flag];
  if (!im) return;
  c.save();
  c.globalAlpha *= alpha;
  c.translate(Math.round(x), Math.round(y));
  c.rotate(ang);
  c.drawImage(im, Math.round(-45 * s), 0, 90 * s, 107 * s);
  const r = Math.round(4 * s);
  c.fillStyle = "#2a1c14"; c.fillRect(Math.round(-56 * s), -r - 2, Math.round(112 * s), 2 * r + 4);
  c.fillStyle = "#8a5a34"; c.fillRect(Math.round(-54 * s), -r, Math.round(108 * s), 2 * r);
  c.fillStyle = "#b67c45"; c.fillRect(Math.round(-54 * s), -r, Math.round(108 * s), Math.max(2, Math.round(r / 2)));
  c.fillStyle = "#2a1c14";
  for (const k of [-1, 1]) c.fillRect(Math.round(k * 58 * s) - r - 2, -r - 4, 2 * r + 4, 2 * r + 8);
  c.fillStyle = "#e0b04a";
  for (const k of [-1, 1]) c.fillRect(Math.round(k * 58 * s) - r, -r - 2, 2 * r, 2 * r + 4);
  c.restore();
}

function building(c, key, x, y, s, alpha = 1) {
  const a = Art.anims[key];
  if (!a) return;
  const [, , w, h, ox, oy] = a.frames[0];
  drawFrame(c, key, 0, Math.round(x), Math.round(y), s, { anchor: [ox + w / 2, oy + h], alpha });
}

function hero(c, id, team, act, t, x, y, s, { flip = false, alpha = 1, loop = true } = {}) {
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle = "rgba(0,0,0,.25)";
  c.beginPath(); c.ellipse(x, y, 22 * s, 6 * s, 0, 0, Math.PI * 2); c.fill();
  c.restore();
  drawAnim(c, heroKey(id || "warrior", act, team), t, Math.round(x), Math.round(y), s, { flip, alpha, loop });
}

function title(c, str, x, y, size, alpha = 1) {
  c.save();
  c.globalAlpha *= alpha;
  c.font = `${size}px ${FONT_TITLE}`;
  c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "miter"; c.miterLimit = 2;
  const o = Math.max(3, Math.round(size * 0.1));
  c.fillStyle = "rgba(0,0,0,.45)"; c.fillText(str, x, y + Math.round(size * 0.08));
  c.strokeStyle = "#1b1f2a"; c.lineWidth = o * 2; c.strokeText(str, x, y);
  c.fillStyle = "#fff7e6"; c.fillText(str, x, y);
  c.restore();
}

// Text that shrinks to fit maxW (down to minSize), then is cut with "...".
function text(c, str, x, y, size, color, { weight = 600, align = "left", alpha = 1, outline = null, maxW = 0, minSize = 12 } = {}) {
  c.save();
  c.globalAlpha *= alpha;
  c.font = `${weight} ${size}px ${FONT}`;
  str = String(str);
  if (maxW) {
    while (size > minSize && c.measureText(str).width > maxW) { size -= 1; c.font = `${weight} ${size}px ${FONT}`; }
    if (c.measureText(str).width > maxW) {
      while (str.length > 1 && c.measureText(str + "...").width > maxW) str = str.slice(0, -1);
      str = str.trimEnd() + "...";
    }
  }
  c.textAlign = align; c.textBaseline = "middle";
  if (outline) { c.lineJoin = "round"; c.strokeStyle = outline; c.lineWidth = Math.max(3, size * 0.18); c.strokeText(str, x, y); }
  c.fillStyle = color; c.fillText(str, x, y);
  c.restore();
}

function spans(c, parts, x, y, size, { weight = 600, align = "left", alpha = 1, outline = null, maxW = 0 } = {}) {
  c.save();
  const width = () => { c.font = `${weight} ${size}px ${FONT}`; return parts.reduce((n, [s]) => n + c.measureText(s).width, 0); };
  let total = width();
  while (maxW && size > 12 && total > maxW) { size -= 1; total = width(); }
  let px = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  for (const [s, col] of parts) {
    text(c, s, px, y, size, col, { weight, alpha, outline });
    c.font = `${weight} ${size}px ${FONT}`;
    px += c.measureText(s).width;
  }
  c.restore();
}

function wrap(c, str, maxW, size, weight = 500) {
  c.save();
  c.font = `${weight} ${size}px ${FONT}`;
  const lines = [];
  let line = "";
  for (const w of String(str).split(" ")) {
    const t = line ? line + " " + w : w;
    if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  c.restore();
  return lines;
}

// A number counting up, each digit in a fixed cell so the width never jumps.
function counter(c, value, x, y, size, color, { align = "right", alpha = 1 } = {}) {
  const s = String(value);
  c.save();
  c.globalAlpha *= alpha;
  c.font = `${size}px ${FONT_TITLE}`;
  c.textBaseline = "middle"; c.textAlign = "center";
  const cell = c.measureText("0").width;
  let px = align === "right" ? x - cell * s.length : align === "center" ? x - (cell * s.length) / 2 : x;
  for (const ch of s) { c.fillStyle = color; c.fillText(ch, px + cell / 2, y); px += cell; }
  c.restore();
}

// A small 4-point pixel star that fades in and out once every `period` ms (never faster than 1 s).
function sparkle(c, x, y, px, t, start, period = 2000, phase = 0) {
  if (t < start) return;
  const k = ((t - start + phase) % period) / period;
  const a = Math.sin(k * Math.PI) * clamp((t - start) / 600);
  if (a <= 0.02) return;
  c.save();
  c.globalAlpha *= a * 0.9;
  c.fillStyle = "#ffe7a3";
  const r = Math.round;
  c.fillRect(r(x - px / 2), r(y - px * 2.5), px, px * 5);
  c.fillRect(r(x - px * 2.5), r(y - px / 2), px * 5, px);
  c.globalAlpha *= 0.6;
  c.fillRect(r(x - px * 1.5), r(y - px * 1.5), px * 3, px * 3);
  c.restore();
}

// ------------------------------------------------------------------ player
// One canvas over `host`, drawn in a W x H layout scaled to fit (centred); the dark veil covers the whole host.
// The host blurs (and for a defeat greys) what is under it with backdrop-filter, as a slow CSS transition.
class Player {
  constructor(host, cls, W, H, dur, draw) {
    this.el = document.createElement("div");
    this.el.className = cls + " hidden";
    this.cv = document.createElement("canvas");
    this.el.appendChild(this.cv);
    host.appendChild(this.el);
    Object.assign(this, { W, H, dur, draw, key: null, data: null, raf: 0, still: false, done: null });
    new ResizeObserver(() => { if (!this.raf && this.data) this.paint(this.dur); }).observe(this.el);
  }
  // key: one id per match; replaying the same key never restarts the animation. A still frame (seen before, a
  // reload, "Animations off") fades in over 0.5 s; hide() fades out, so showing or leaving it never pops.
  show(key, data, { still = false, filter = "", veil = 0.75, onDone = null } = {}) {
    this.data = data; this.veil = veil; this.done = onDone;
    const fresh = key !== this.key;
    this.key = key;
    clearTimeout(this.hideTimer);
    const wasOff = this.el.classList.contains("hidden") || this.el.classList.contains("out");
    this.el.classList.remove("hidden");
    if (!fresh) {
      if (!this.raf) this.paint(this.dur);
      if (wasOff) { this.setFilter(filter, true); this.fadeIn(); }
      return;
    }
    this.still = still;
    cancelAnimationFrame(this.raf); this.raf = 0;
    this.setFilter(filter, still);
    if (still) this.fadeIn(); else this.el.classList.remove("out");
    ready.then(() => {
      if (this.key !== key) return;
      if (this.still) { this.paint(this.dur); this.finish(); return; }
      // The clock moves at most 50 ms per frame: after a stall (a busy PC) the animation slows down
      // for a moment instead of jumping, so a fade can never turn into a sudden change.
      let t = 0, last = performance.now();
      const loop = (now) => {
        t += Math.min(50, Math.max(0, now - last));
        last = now;
        this.paint(t);
        if (t < this.dur - HOLD) this.raf = requestAnimationFrame(loop);
        else { this.raf = 0; this.finish(); }
      };
      this.raf = requestAnimationFrame(loop);
    });
  }
  finish() { if (this.done) this.done(); }
  fadeIn() { this.el.classList.add("out"); void this.el.offsetWidth; this.el.classList.remove("out"); }
  hide() {
    if (this.el.classList.contains("hidden") || this.el.classList.contains("out")) return;
    this.el.classList.add("out");
    this.hideTimer = setTimeout(() => {
      this.el.classList.add("hidden"); cancelAnimationFrame(this.raf); this.raf = 0; this.el.style.backdropFilter = "";
    }, 550);
  }
  setFilter(f, now) {
    const st = this.el.style, op = "opacity .5s ease-in-out";
    if (now || !f) { st.transition = op; st.backdropFilter = f; return; }
    st.transition = op; st.backdropFilter = "blur(0px) grayscale(0)";
    requestAnimationFrame(() => requestAnimationFrame(() => { st.transition = `backdrop-filter .9s ease-in-out, ${op}`; st.backdropFilter = f; }));
  }
  paint(ms) {
    const t = Math.min(ms, this.dur - HOLD);
    const cv = this.cv, w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.imageSmoothingEnabled = false;
    const k = this.draw.dim(t);
    c.fillStyle = `rgba(6, 9, 14, ${(k * this.veil).toFixed(3)})`;
    c.fillRect(0, 0, cv.width, cv.height);
    const s = Math.min(cv.width / this.W, cv.height / this.H);
    c.setTransform(s, 0, 0, s, (cv.width - this.W * s) / 2, (cv.height - this.H * s) / 2);
    c.imageSmoothingEnabled = false;
    this.draw.frame(c, t, this.data);
  }
}

// ------------------------------------------------------------------ student: victory, defeat, draw (1280 x 720)
const SW = 1280, SH = 720, SX = 640;
const VIC = {
  dim: [0, 800], crest: [250, 700], ribbon: [600, 500], sub: [1150, 300], panel: [1250, 800],
  l1: [1550, 300], l2: [1700, 300], row: [1850, 300], count: [2000, 700], cheer: 2700, sparkles: 2300, end: 4500,
};
const CALM = {
  dim: [0, 1000], crest: [300, 800], ribbon: [700, 700], sub: [1400, 400], panel: [1500, 900],
  l1: [1800, 400], l2: [1950, 400], row: [2100, 400], count: [2200, 700], foot: [2600, 400], end: 4500,
};

const endDraw = {
  frame(c, t, d) {
    const vic = d.mode === "victory", P = vic ? VIC : CALM;
    const me = d.team, row = d.mode === "draw" ? NEUTRAL_ROW : TEAM[me].row;

    // crest: castle for a win, the team's own tower for a loss, a neutral tower between both flags for a draw
    const kc = prog(t, ...P.crest);
    const ca = easeInOut(clamp(kc * 1.8));
    const dy = vic ? lerp(-44, 0, easeOutBack(kc, 0.9)) : lerp(-30, 0, easeOut(kc));
    const base = 252 + dy;
    if (ca > 0) {
      const fx = vic ? 172 : 112;
      const since = t - P.crest[0] - P.crest[1] * 0.6;
      const ang = vic && since > 0 ? 0.2 * Math.exp(-since / 650) * Math.sin((since / 1100) * Math.PI * 2) : 0;
      const left = d.mode === "draw" ? "A" : me, right = d.mode === "draw" ? "B" : me;
      flag(c, left, SX - fx, base - 150, 1, ang, ca);
      flag(c, right, SX + fx, base - 150, 1, -ang, ca);
      const key = vic ? `bld.castle.${TEAM[me].skin}` : d.mode === "draw" ? "bld.tower.black" : `bld.tower.${TEAM[me].skin}`;
      building(c, key, SX, base, vic ? 0.8 : 0.9, ca);
    }

    const kr = prog(t, ...P.ribbon);
    if (kr > 0) {
      c.save();
      c.globalAlpha = easeInOut(clamp(kr * 2.5));
      ribbon(c, row, SX, 300, 620, 1, vic ? easeOut(kr) : easeInOut(kr));
      title(c, vic ? "Victory" : d.mode === "draw" ? "A draw" : "Defeat", SX, 293, 62, easeOut(clamp((kr - 0.45) / 0.55)));
      c.restore();
    }

    const [sa, sy] = rise(t, P.sub);
    if (sa > 0) {
      const parts = vic ? [["Team ", TEXT], [d.names[me], TEAM[me].col], [" wins", TEXT]]
        : d.mode === "draw" ? [["Nobody wins this match", TEXT]]
        : [[d.names[d.win], TEAM[d.win].col], [" won this match", TEXT]];
      spans(c, parts, SX, 384 + sy, 28, { weight: 800, align: "center", alpha: sa, outline: "rgba(6,9,14,.9)" });
    }

    // the scroll is the brightest area: it fades in at a constant speed (no steep middle), and rises with ease-out
    const kpan = prog(t, ...P.panel), pa = kpan, py = (1 - easeOut(kpan)) * 30;
    if (pa <= 0) return;
    c.save();
    c.globalAlpha = pa;
    c.translate(0, Math.round(py));
    nine(c, IMG.scroll, 128, SX - 290, 378, 580, 340, 1);
    const PX = SX - 8;
    const [a1, y1] = rise(t, P.l1, 8);
    spans(c, [["Buildings: ", INK], [`${d.names.A} ${d.score.A.buildings}`, TEAM.A.ink], [", ", INK], [`${d.names.B} ${d.score.B.buildings}`, TEAM.B.ink]],
      PX, 466 + y1, 26, { weight: 800, align: "center", alpha: a1 });
    if (d.reason) {
      const [a2, y2] = rise(t, P.l2, 8);
      text(c, d.reason, PX, 501 + y2, 21, INK_SOFT, { align: "center", alpha: a2, maxW: 470 });
    }
    const [a3, y3] = rise(t, P.row, 8);
    if (a3 > 0) {
      c.save(); c.globalAlpha *= a3;
      c.fillStyle = "rgba(110,90,64,.3)"; c.fillRect(PX - 200 * a3, 527, 400 * a3, 2);
      const ry = (vic ? 588 : 578) + y3;
      const act = vic && t >= P.cheer && t < P.cheer + 340 ? "attack" : "idle";
      hero(c, d.hero, me, act, act === "attack" ? (t - P.cheer) / 1000 : t / 1000, PX - 196, ry + 34, 0.72, { loop: act === "idle" });
      text(c, d.name, PX - 150, ry - 14, 18, INK_SOFT, { maxW: 250 });
      text(c, "Your points", PX - 150, ry + 14, 26, INK, { weight: 800 });
      counter(c, Math.round(d.points * easeOut(prog(t, ...P.count))), PX + 205, ry + 2, 54, d.mode === "draw" ? INK : TEAM[me].ink);
      c.restore();
    }
    if (!vic) {
      const [a4, y4] = rise(t, P.foot, 6);
      text(c, "Losing buildings never takes points away.", PX, 634 + y4, 18, INK_SOFT, { align: "center", alpha: a4 });
    }
    c.restore();

    if (vic) {
      for (const [sx, sy2, px, ph] of [[-250, 118, 3, 0], [262, 150, 3, 700], [-120, 66, 2, 1200], [150, 84, 3, 400], [-318, 300, 2, 900], [318, 286, 2, 1500]])
        sparkle(c, SX + sx, sy2, px, t, VIC.sparkles, 2000, ph);
    }
  },
};

export class EndScreen {
  constructor(host) {
    this.mode = "victory";
    const draw = { dim: (t) => easeInOut(prog(t, ...(this.mode === "victory" ? VIC : CALM).dim)), frame: endDraw.frame };
    this.p = new Player(host, "endfx", SW, SH, VIC.end, draw);
    this.mvp = document.createElement("div");
    this.mvp.className = "endfx-mvp";
    this.p.el.appendChild(this.mvp);
  }
  get el() { return this.p.el; }
  // match: the ended match from the state; team: the viewer's team; me: {name, hero}; points: lesson points.
  show(match, team, me, points, mvpHtml = "") {
    const r = match.result || {};
    const names = { A: match.teams.A.name, B: match.teams.B.name };
    const tie = r.score && r.score.A.buildings === r.score.B.buildings;
    const mode = !r.winner ? "draw" : r.winner === team ? "victory" : "defeat";
    const reason = r.wiped ? `${names[r.wiped]} lost every building.`
      : tie && r.winner ? `A tie on buildings: soldiers decide, ${r.score.A.soldiers} to ${r.score.B.soldiers}.`
      : !r.winner ? "The same buildings and the same soldiers." : "Time is up.";
    this.mode = mode;
    const data = { mode, team, win: r.winner, names, score: r.score || { A: { buildings: 0 }, B: { buildings: 0 } }, reason,
      name: me?.name || "", hero: me?.hero || "warrior", points: points || 0 };
    const key = "siege_endfx_" + match.id + "_" + (match.started_at || "");
    let seen = false;
    try { seen = sessionStorage.getItem(key) === "1"; sessionStorage.setItem(key, "1"); } catch {}
    if (this.mvp._html !== mvpHtml) { this.mvp.innerHTML = mvpHtml; this.mvp._html = mvpHtml; }
    if (key !== this.p.key) this.mvp.classList.remove("on");
    this.p.show(key, data, {
      still: seen, veil: mode === "victory" ? 0.72 : 0.78,
      filter: mode === "victory" ? "blur(3px)" : "blur(3px) grayscale(.55)",
      onDone: () => this.mvp.classList.add("on"),
    });
  }
  hide() { this.p.hide(); this.mvp.classList.remove("on"); }
}

// ------------------------------------------------------------------ projector: the game report (1920 x 1080)
const RW = 1920, RH = 1080, RX = 960;
const RP = {
  dim: [0, 800], drop: [150, 500], unroll: [300, 500], sub: [650, 300], panel: [800, 500],
  teamHead: [1100, 250], teamRow: 1200, teamStep: 120, mvp: 1450, mvpStep: 150,
  playerHead: [1900, 250], playerRow: 2000, playerStep: 130, rowDur: 280, countDur: 400, sparkles: 1300, end: 5000,
};
const appear = (t, s, d = RP.rowDur) => easeOut(prog(t, s, d));
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

function head(c, cols, y, a, width) {
  if (a <= 0) return;
  for (const [label, x, al] of cols) text(c, label, x, y, 21, MUTED, { weight: 700, align: al || "center", alpha: a });
  c.save(); c.globalAlpha *= a; c.fillStyle = "rgba(255,255,255,.14)"; c.fillRect(150, y + 20, width, 2); c.restore();
}
function rowBg(c, x, y, w, h, team, a, dx) {
  c.save(); c.globalAlpha *= a;
  c.fillStyle = "rgba(255,255,255,.045)"; c.fillRect(x + dx, y - h / 2, w, h);
  c.fillStyle = TEAM[team].col; c.fillRect(x + dx, y - h / 2, 5, h);
  c.restore();
}

const reportDraw = {
  dim: (t) => easeInOut(prog(t, ...RP.dim)),
  frame(c, t, d) {
    const kb = prog(t, ...RP.drop);
    if (kb > 0) {
      const y = 120 + lerp(-60, 0, easeOutBack(kb, 0.8)), ku = prog(t, ...RP.unroll);
      c.save();
      c.globalAlpha = easeInOut(clamp(kb * 2.5));
      ribbon(c, d.winner ? TEAM[d.winner].row : NEUTRAL_ROW, RX, y, 1000, 1.5, easeOut(ku));
      title(c, d.winner ? `${d.names[d.winner]} wins` : "A draw", RX, y - 10, 84, easeOut(clamp((ku - 0.45) / 0.55)));
      c.restore();
    }
    if (d.winner) for (const [sx, sy, px, ph] of [[-560, 70, 4, 0], [575, 96, 4, 800], [-470, 190, 3, 1400], [500, 182, 3, 500]])
      sparkle(c, RX + sx, sy, px, t, RP.sparkles, 2200, ph);

    const ks = appear(t, ...RP.sub);
    if (ks > 0) {
      spans(c, [["Buildings: ", TEXT], [`${d.names.A} ${d.score.A.buildings}`, TEAM.A.col], [", ", TEXT], [`${d.names.B} ${d.score.B.buildings}`, TEAM.B.col],
        [`. ${d.why ? d.why + " " : ""}Played ${fmt(d.seconds)}.`, TEXT]], RX, 236 + (1 - ks) * 8, 30,
        { weight: 700, align: "center", alpha: ks, outline: "rgba(6,9,14,.9)", maxW: 1760 });
    }

    const kp0 = prog(t, ...RP.panel), kp = easeInOut(kp0);
    if (kp <= 0) return;
    c.save();
    c.globalAlpha = kp;
    c.translate(0, Math.round((1 - easeOut(kp0)) * 40));
    nine(c, IMG.slate, 64, 100, 268, 1720, 796, 1.5);
    c.fillStyle = "rgba(9, 14, 20, .55)";
    c.fillRect(140, 312, 1640, 712);
    c.restore();
    c.save();
    c.globalAlpha = kp;

    // team table
    const TC = [["Team", 170, "left"], ["Buildings", 470], ["Soldiers", 630], ["Tasks built", 800], ["Buildings taken", 990], ["Fortresses", 1165]];
    head(c, TC, 344, appear(t, ...RP.teamHead), 1110);
    ["A", "B"].forEach((k, i) => {
      const a = appear(t, RP.teamRow + i * RP.teamStep);
      if (a <= 0) return;
      const y = 406 + i * 62, dx = (1 - a) * -24;
      rowBg(c, 150, y, 1110, 54, k, a, dx);
      const v = [null, d.score[k].buildings, d.score[k].soldiers, d.teams[k].built, d.teams[k].captures, d.teams[k].fortresses];
      text(c, d.names[k], 170 + dx, y, 30, TEAM[k].col, { weight: 800, alpha: a });
      if (k === d.winner) text(c, "winner", 170 + dx + 92, y + 2, 18, GOLD, { weight: 700, alpha: a });
      for (let j = 1; j < TC.length; j++) text(c, String(v[j] ?? 0), TC[j][1] + dx, y, 30, TEXT, { weight: 700, align: "center", alpha: a });
    });

    // titles
    d.mvp.slice(0, 3).forEach((m, i) => {
      const a = appear(t, RP.mvp + i * RP.mvpStep, 300);
      if (a <= 0) return;
      const x = 1300 + (1 - a) * 30, y = 324 + i * 100;
      c.save(); c.globalAlpha *= a;
      c.fillStyle = "rgba(255,255,255,.06)"; c.fillRect(x, y, 470, 92);
      c.fillStyle = GOLD; c.fillRect(x, y, 5, 92);
      c.restore();
      text(c, m.title, x + 20, y + 17, 20, GOLD, { weight: 800, alpha: a });
      if (m.team) hero(c, m.hero, m.team, "idle", t / 1000 + i * 0.7, x + 52, y + 86, 0.5, { alpha: a, flip: m.team === "B" });
      text(c, m.name, x + 92, y + 38, 25, TEAM[m.team]?.col || TEXT, { weight: 800, alpha: a, maxW: 360 });
      // two lines at most, ending 6 px above the bottom of the 92 px box
      wrap(c, m.text, 360, 16).slice(0, 2).forEach((ln, j) => text(c, ln, x + 92, y + 60 + j * 18, 16, MUTED, { weight: 500, alpha: a, maxW: 370 }));
    });

    // every student; rows get closer when a team has more than 3
    const PC = [["Student", 170, "left"], ["Points", 580], ["Built", 660, "left"], ["Puzzles", 1060], ["Exam answers", 1215], ["Duels won", 1380], ["Soldiers sent", 1540], ["Buildings taken", 1695]];
    head(c, PC, 648, appear(t, ...RP.playerHead), 1620);
    const n = d.players.length, step = n > 1 ? Math.min(54, 284 / (n - 1)) : 54;
    d.players.forEach((p, i) => {
      const s0 = RP.playerRow + i * RP.playerStep, a = appear(t, s0);
      if (a <= 0) return;
      const gap = p.team === d.players[0].team ? 0 : 10;
      const y = 702 + i * step + gap, dx = (1 - a) * -24;
      rowBg(c, 150, y, 1620, step - 6, p.team, a, dx);
      hero(c, p.hero, p.team, "idle", t / 1000 + i * 0.45, 196 + dx, y + 22 * step / 54, 0.42 * step / 54, { alpha: a, flip: p.team === "B" });
      text(c, p.name, 234 + dx, y, 28, TEAM[p.team].col, { weight: 800, alpha: a, maxW: 300 });
      counter(c, Math.round(p.points * easeOut(prog(t, s0 + 80, RP.countDur))), 580 + dx, y, 30, "#fff3d6", { align: "center", alpha: a });
      text(c, String(p.built.length), 660 + dx, y, 28, TEXT, { weight: 700, alpha: a });
      if (p.built.length) text(c, p.built.join(", "), 692 + dx, y + 1, 20, MUTED, { weight: 500, alpha: a, maxW: 330, minSize: 16 });
      const v = [p.solved.length, p.answers, p.duels, p.sent, p.captures];
      for (let j = 0; j < v.length; j++) text(c, String(v[j] ?? 0), PC[j + 3][1] + dx, y, 28, TEXT, { weight: 700, align: "center", alpha: a });
    });
    c.restore();
  },
};

export class ReportScreen {
  constructor(host) { this.p = new Player(host, "endfx endfx-report", RW, RH, RP.end, reportDraw); }
  // match: an ended match with result.report (as reportCard in teacher.js used it). still: skip to the last frame.
  show(match, { still = false } = {}) {
    const r = match.result, rep = r.report;
    const names = { A: match.teams.A.name, B: match.teams.B.name };
    const tie = r.score.A.buildings === r.score.B.buildings;
    const players = [...rep.players].sort((a, b) => (a.team > b.team) - (a.team < b.team) || b.points - a.points);
    const byPid = Object.fromEntries(players.map((p) => [p.pid, p]));
    const mvp = (r.mvp || []).map((x) => ({ ...x, hero: byPid[x.pid]?.hero || "warrior",
      text: x.title === "Top scorer" ? `${byPid[x.pid]?.points ?? 0} points in this match` : x.text }));
    const data = { winner: r.winner, names, score: r.score, teams: rep.teams, seconds: rep.seconds || 0, players, mvp,
      why: r.wiped ? `${names[r.wiped]} lost every building.` : r.winner && tie ? "A tie on buildings: soldiers decide." : "" };
    const key = "siege_report_" + match.id + "_" + (match.started_at || "");
    try { if (sessionStorage.getItem(key) === "1" && key !== this.p.key) still = true; sessionStorage.setItem(key, "1"); } catch {}
    // veil 0.5 over the darkened result layer (.t-mvp at 60%) under it: 80% in all, and opening a match from the
    // grid starts from the dim it already had, so nothing gets brighter.
    this.p.show(key, data, { still, veil: 0.5, filter: "blur(4px)" });
  }
  hide() { this.p.hide(); }
  get el() { return this.p.el; }
}

// ------------------------------------------------------------------ projector: the win card on each map of the grid (640 x 290)
// Designed in design/grid-win-card (version b, "Scoreboard", approved 14.11.2026); its notes.md has the timings.
// The winner's ribbon over a small dark panel with each team's tower and building count, and the reason line.
// The map under it is darkened by the .t-mvp layer (teacher.js). Comes in once in 0.9 s, then stays still; four
// matches that end together come in together, in step. No sparkles.
const GW = 640, GH = 290, GX = 320;
const GC = { ribbon: [150, 450], title: [250, 550], body: [400, 500], end: 900, drop: 14, rise: 8 };
// alpha: sine ease-in-out, the gentlest smooth curve, so the light title never brightens a spot fast
const sine = (k) => (1 - Math.cos(Math.PI * k)) / 2;

function bigCount(c, n, x, y, col) {
  c.save();
  c.font = `54px ${FONT_TITLE}`;
  c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "miter"; c.miterLimit = 2;
  c.strokeStyle = "#0b1016"; c.lineWidth = 8; c.strokeText(String(n), x, y);
  c.fillStyle = col; c.fillText(String(n), x, y);
  c.restore();
}

const gridDraw = {
  dim: () => 0,                               // the dim is the .t-mvp layer under the card
  frame(c, t, d) {
    const why = d.why, base = why ? 72 : 86, y0 = base + 16, ph = why ? 160 : 132;
    const kb = prog(t, ...GC.body);
    if (kb > 0) {
      c.save();
      c.globalAlpha = sine(kb);
      c.translate(0, Math.round((1 - easeOut(kb)) * GC.rise));
      nine(c, IMG.slate, 64, 96, y0, 448, ph, 0.75);
      c.fillStyle = "rgba(9, 14, 20, .55)";
      c.fillRect(116, y0 + 20, 408, ph - 40);
      const ry = y0 + 70;
      // a team with no buildings left shows its tower faded (the same rule for both colours)
      for (const [k, tx, nx] of [["A", 176, 242], ["B", 464, 398]]) {
        building(c, `bld.tower.${TEAM[k].skin}`, tx, ry + 32, 0.36, d.score[k].buildings ? 1 : 0.35);
        bigCount(c, d.score[k].buildings, nx, ry + 2, TEAM[k].col);
      }
      text(c, "buildings", GX, ry + 2, 18, MUTED, { weight: 700, align: "center" });
      if (why) text(c, why, GX, y0 + 128, 18, "#cfd8e2", { align: "center", maxW: 396 });
      c.restore();
    }
    const kr = prog(t, ...GC.ribbon);
    if (kr <= 0) return;
    const dy = -(1 - easeOut(kr)) * GC.drop;
    c.save();
    c.globalAlpha = sine(kr);
    ribbon(c, d.winner ? TEAM[d.winner].row : NEUTRAL_ROW, GX, base + dy, 540, 0.75);
    c.restore();
    const kt = prog(t, ...GC.title);
    if (kt > 0) title(c, d.winner ? `${d.names[d.winner]} wins` : "A draw", GX, base - 5 + dy, 50, sine(kt));
  },
};

export class GridCard {
  // host: the map's .canvas-box; the card lies over the .t-mvp dim layer, under the report
  constructor(host) { this.p = new Player(host, "endfx endfx-grid", GW, GH, GC.end + HOLD, gridDraw); }
  // match: an ended match. still: the final frame at once ("Animations off"). The same match again (a state
  // update, or Esc back to the grid) only repaints the final frame; it never plays twice.
  show(match, { still = false } = {}) {
    const r = match.result;
    const names = { A: match.teams.A.name, B: match.teams.B.name };
    const tie = r.score.A.buildings === r.score.B.buildings;
    const why = r.wiped ? `${names[r.wiped]} lost every building.`
      : tie && r.winner ? `A tie on buildings: soldiers decide, ${r.score.A.soldiers} to ${r.score.B.soldiers}.` : "";
    const key = "siege_gridcard_" + match.id + "_" + (match.started_at || "");
    try { if (sessionStorage.getItem(key) === "1" && key !== this.p.key) still = true; sessionStorage.setItem(key, "1"); } catch {}
    this.p.show(key, { winner: r.winner, names, score: r.score, why }, { still, veil: 0 });
  }
  hide() { this.p.hide(); }
  get el() { return this.p.el; }
}

// ------------------------------------------------------------------ projector: announcer banners (over a map)
// The same look as the win screens: a Tiny Swords ribbon in the team's colour (yellow for both teams) with a short
// title, sometimes the building it is about above it, and one or two lines of outlined text under it. No dark box.
// Laid out in a 1000 x 300 box at the top of the map, scaled down in the grid. One line at a time: it comes in
// (0.6 s), holds, then fades out (0.4 s) before the next one. "Animations off": a plain fade, nothing moves.
const BW = 1000, BX = 500;
const BN = { crest: [0, 500], ribbon: [80, 450], title: [220, 400], sub: [420, 380], out: 400, sparkles: 700 };
const YELLOW_ROW = 2;
const CENTRE = { "C-top": "barracks", "C-mid": "monastery", "C-bot": "archery" };
const nb = (s) => String(s).replace(/ (s|soldiers|buildings)\b/g, " $1");   // "60 s" never splits over two lines

// The title, the line under it and the crest for one announcer line (the server sends kind, text, team, building).
export function bannerItem(a) {
  const t = String(a.text || "").trim();
  const strip = (re) => t.replace(re, "").replace(/!$/, "").trim();
  const team = a.team || null;
  const skin = team ? TEAM[team].skin : "black";
  switch (a.kind) {
    case "first_build": return { title: "First build", sub: strip(/^First build:\s*/), team };
    case "down": return { title: "500!", sub: strip(/^500!\s*/), team, crest: null };
    case "capture": {
      const b = a.building || "";
      const kind = CENTRE[b] || "tower";
      return { title: "Captured!", sub: strip(/^$/), team, crest: `bld.${kind}.${skin}`, big: true };
    }
    case "fortress": return { title: "Fortress!", sub: strip(/:\s*the server is a fortress!?$/), team, crest: `bld.castle.${skin}`, big: true };
    case "comeback": return { title: "Comeback!", sub: strip(/^Comeback!\s*/), team, big: true };
    case "last_minute": return { title: "One minute left", sub: "", team: null };
    case "poach_open": return { title: "Poach!", sub: strip(/^$/), team };
    case "poach": return { title: "Poached!", sub: strip(/^$/), team, big: true };
    case "duel_win": return { title: "Duel won", sub: strip(/^$/), team, big: true };
    default: return t.length <= 24 ? { title: t.replace(/!$/, ""), sub: "", team } : { title: "", sub: t, team };
  }
}

const bannerDraw = {
  frame(c, t, it, still, alphaOut) {
    const crest = it.crest && Art.anims[it.crest];
    const ry = crest ? 160 : 88;                       // ribbon centre
    const row = it.team ? TEAM[it.team].row : YELLOW_ROW;
    c.save();
    c.globalAlpha = alphaOut;
    // the title sets the ribbon's width
    c.font = `60px ${FONT_TITLE}`;
    const tw = it.title ? c.measureText(it.title).width : 0;
    const rw = Math.min(BW - 40, Math.max(420, tw + 300));
    if (crest) {
      const k = prog(t, ...BN.crest), a = still ? 1 : sine(k);
      const dy = still ? 0 : -(1 - easeOut(k)) * 16;
      const fh = Art.anims[it.crest].frames[0][3];          // every building about 105 px tall above the ribbon
      building(c, it.crest, BX, ry - 50 + dy, Math.min(0.6, 105 / fh), a);
    }
    if (it.title) {
      const k = prog(t, ...BN.ribbon);
      c.save();
      c.globalAlpha *= still ? 1 : sine(k);
      ribbon(c, row, BX, ry + (still ? 0 : -(1 - easeOut(k)) * 14), rw, 0.85, still ? 1 : 0.35 + 0.65 * easeOut(k));
      c.restore();
      const kt = prog(t, ...BN.title);
      title(c, it.title, BX, ry - 6, Math.min(60, 60 * (rw - 260) / Math.max(1, tw)), still ? 1 : sine(kt));
    }
    if (it.sub) {
      const [a, y] = still ? [1, 0] : rise(t, BN.sub, 8);
      const lines = wrap(c, nb(it.sub), 880, 32, 800).slice(0, 2);
      const sy = it.title ? ry + 74 : ry;
      lines.forEach((ln, i) => text(c, ln, BX, sy + i * 38 + y, 32, TEXT,
        { weight: 800, align: "center", alpha: a, outline: "rgba(6,9,14,.92)", maxW: 900 }));
    }
    if (it.big && it.title && !still) {
      for (const [sx, sy2, px, ph] of [[-rw / 2 - 18, ry - 34, 3, 0], [rw / 2 + 14, ry - 20, 3, 900]])
        sparkle(c, BX + sx, sy2, px, t, BN.sparkles, 2000, ph);
    }
    c.restore();
  },
};

export class Banner {
  // host: the map's box (.canvas-box). The canvas covers it; the banner sits at the top of the map.
  constructor(host) {
    this.el = document.createElement("div");
    this.el.className = "endfx-banner";
    this.cv = document.createElement("canvas");
    this.el.appendChild(this.cv);
    host.appendChild(this.el);
    this.raf = 0;
    this.item = null;
  }
  // Plays one line for `ms` (fade-out included), then calls done(). A new play() takes over from the old one.
  play(item, ms, { still = false, done = null } = {}) {
    cancelAnimationFrame(this.raf);
    this.item = item;
    ready.then(() => {
      if (this.item !== item) return;
      let t = 0, last = performance.now();
      const loop = (now) => {
        if (this.item !== item) return;
        t += Math.min(50, Math.max(0, now - last));     // a stall slows the animation down, it never jumps
        last = now;
        const fadeIn = still ? sine(prog(t, 0, 300)) : 1;
        const out = sine(1 - prog(t, ms - BN.out, BN.out));
        this.paint(t, still, fadeIn * out);
        if (t < ms) this.raf = requestAnimationFrame(loop);
        else { this.clear(); this.item = null; if (done) done(); }
      };
      this.raf = requestAnimationFrame(loop);
    });
  }
  // the line on screen fades out (the match ended, or a newer line is waiting)
  stop(done = null) {
    if (!this.item) { if (done) done(); return; }
    const item = this.item;
    cancelAnimationFrame(this.raf);
    let t = 0, last = performance.now();
    const loop = (now) => {
      if (this.item !== item) return;
      t += Math.min(50, Math.max(0, now - last));
      last = now;
      this.paint(this.lastT ?? 2000, this.lastStill, (this.lastA ?? 1) * sine(1 - prog(t, 0, BN.out)));
      if (t < BN.out) this.raf = requestAnimationFrame(loop);
      else { this.clear(); this.item = null; if (done) done(); }
    };
    this.raf = requestAnimationFrame(loop);
  }
  clear() { const c = this.cv.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height); }
  paint(t, still, a) {
    this.lastT = t; this.lastStill = still; this.lastA = a;
    const cv = this.cv, w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    // at most 1:1, at most 92% of the map's width and 45% of its height (so a small grid map keeps most of its view)
    const s = Math.min(1, (cv.width * 0.92) / BW, (cv.height * 0.5) / 300);
    c.setTransform(s, 0, 0, s, (cv.width - BW * s) / 2, Math.round(cv.height * 0.04));
    c.imageSmoothingEnabled = false;
    bannerDraw.frame(c, t, this.item, still, a);
  }
}

// ------------------------------------------------------------------ projector: the duel intro (over a map, 3 s)
// The two fighters walk in from the sides and face each other under a yellow "Duel" ribbon, their names and army
// sizes under them. Laid out in 1280 x 560, scaled to the map. The map darkens a little (55%) and fades back.
const DW = 1280, DH = 560, DX = 640;
const DI = { dim: [0, 350], heroes: [0, 550], ribbon: [200, 450], title: [350, 400], sub: [600, 350], names: [500, 400], out: 400 };
const duelDraw = {
  frame(c, t, d, still) {
    for (const [k, x] of [["A", 330], ["B", 950]]) {
      const kh = prog(t, ...DI.heroes);
      const a = still ? 1 : sine(kh), dx = still ? 0 : (1 - easeOut(kh)) * (k === "A" ? -120 : 120);
      hero(c, d.heroes[k], k, "idle", t / 1000 + (k === "B" ? 0.4 : 0), x + dx, 380, 1.7, { flip: k === "B", alpha: a });
      const [na, ny] = still ? [1, 0] : rise(t, DI.names, 8);
      text(c, d.names[k], x, 430 + ny, 38, TEAM[k].col, { weight: 800, align: "center", alpha: na, outline: "rgba(6,9,14,.92)", maxW: 420 });
      text(c, `${d.amounts[k]} soldiers`, x, 474 + ny, 26, GOLD, { weight: 700, align: "center", alpha: na, outline: "rgba(6,9,14,.92)" });
    }
    const kr = prog(t, ...DI.ribbon);
    c.save();
    c.globalAlpha = still ? 1 : sine(kr);
    ribbon(c, YELLOW_ROW, DX, 150 + (still ? 0 : -(1 - easeOut(kr)) * 16), 460, 1, still ? 1 : 0.35 + 0.65 * easeOut(kr));
    c.restore();
    title(c, "Duel", DX, 142, 76, still ? 1 : sine(prog(t, ...DI.title)));
    const [sa, sy] = still ? [1, 0] : rise(t, DI.sub, 8);
    text(c, d.sub, DX, 250 + sy, 28, TEXT, { weight: 800, align: "center", alpha: sa, outline: "rgba(6,9,14,.92)" });
  },
};

export class DuelIntro {
  constructor(host) {
    this.el = document.createElement("div");
    this.el.className = "endfx-duel";
    this.cv = document.createElement("canvas");
    this.el.appendChild(this.cv);
    host.appendChild(this.el);
    this.raf = 0; this.key = null;
  }
  // d: {heroes: {A, B}, names: {A, B}, amounts: {A, B}, sub}; ms: how long it stays (fade-out included)
  play(key, d, ms, { still = false } = {}) {
    if (key === this.key) return;
    this.key = key;
    cancelAnimationFrame(this.raf);
    ready.then(() => {
      if (this.key !== key) return;
      let t = 0, last = performance.now();
      const loop = (now) => {
        if (this.key !== key) return;
        t += Math.min(50, Math.max(0, now - last));
        last = now;
        const a = sine(prog(t, ...DI.dim)) * sine(1 - prog(t, ms - DI.out, DI.out));
        this.paint(t, d, still, a);
        if (t < ms) this.raf = requestAnimationFrame(loop);
        else { const c = this.cv.getContext("2d"); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.cv.width, this.cv.height); this.key = null; }
      };
      this.raf = requestAnimationFrame(loop);
    });
  }
  paint(t, d, still, a) {
    const cv = this.cv, w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const c = cv.getContext("2d");
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, cv.width, cv.height);
    c.fillStyle = `rgba(6, 9, 14, ${(0.55 * a).toFixed(3)})`;
    c.fillRect(0, 0, cv.width, cv.height);
    const s = Math.min(cv.width / DW, cv.height / DH);
    c.setTransform(s, 0, 0, s, (cv.width - DW * s) / 2, (cv.height - DH * s) / 2);
    c.imageSmoothingEnabled = false;
    c.globalAlpha = a;
    duelDraw.frame(c, t, d, still);
  }
}

// ------------------------------------------------------------------ the live duel card's panel (the report's slate)
// Paints the slate panel into a canvas that lies behind the card's content; call again when the card resizes.
export function paintSlate(cv) {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.imageSmoothingEnabled = false;
  const s = 0.42;
  nine(c, IMG.slate, 64, 0, 0, w, h, s);
  c.fillStyle = "rgba(9, 14, 20, .55)";
  c.fillRect(14, 14, w - 28, h - 28);
}
export const artUiReady = ready;
