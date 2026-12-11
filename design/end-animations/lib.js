// Shared helpers for the end-of-match mockups. Served from teaching/api-siege/ as the web root,
// so the game's own art.js and sprite sheets are used in place (nothing is copied).
// Every page draws one canvas as a pure function of time: renderAt(ms). The recorder calls it
// frame by frame; opened in a browser, the page plays it in a loop.
import { Art, artReady, drawAnim, drawFrame, heroKey } from "/static/js/art.js";
export { Art, drawAnim, drawFrame, heroKey };

const UI = "/assets-src/tiny-swords-free/Tiny Swords (Free Pack)/UI Elements/";
const FILES = {
  ribbons: UI + "UI Elements/Ribbons/BigRibbons.png",       // rows: blue, red, yellow, purple, black
  scroll: UI + "UI Elements/Banners/Banner.png",            // cream paper with a rolled bottom
  slate: UI + "UI Elements/Papers/SpecialPaper.png",        // dark paper with gold corners
  flagA: UI + "UI Banners from the store page/Ribbons/Ribbon_Blue.png",
  flagB: UI + "UI Banners from the store page/Ribbons/Ribbon_Red.png",
};
export const IMG = {};
const load = (k, src) => new Promise((res, rej) => {
  const im = new Image();
  im.onload = () => { IMG[k] = im; res(); };
  im.onerror = () => rej(new Error("missing " + src));
  im.src = encodeURI(src);
});

export const TEAM = {
  A: { name: "Blue", col: "#4da3ff", ink: "#1d5ea6", row: 0, skin: "blue" },
  B: { name: "Red", col: "#ff5a52", ink: "#b2302a", row: 1, skin: "red" },
};
export const other = (k) => (k === "A" ? "B" : "A");
export const FONT_TITLE = '"Arial Black", "Arial Bold", Impact, sans-serif';
export const FONT = 'system-ui, "Segoe UI", -apple-system, sans-serif';
export const INK = "#3b2a1a", INK_SOFT = "#6e5a40", GOLD = "#f2b84b", TEXT = "#e8eef4", MUTED = "#9aa7b6";

// ------------------------------------------------------------------ time and easing
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const prog = (t, start, dur) => clamp((t - start) / dur);          // 0..1 over [start, start + dur]
export const easeOut = (k) => 1 - Math.pow(1 - k, 3);
export const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
export const easeOutBack = (k, s = 1.1) => 1 + (s + 1) * Math.pow(k - 1, 3) + s * Math.pow(k - 1, 2);
export const lerp = (a, b, k) => a + (b - a) * k;

// ------------------------------------------------------------------ drawing
// Tile a source rect over a destination rect at pixel scale s, cropping the last tiles.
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

// Nine-slice panel. Tiny Swords sheets: corner cells of `cs` source px, a 64 px middle cell after a 64 px gap.
export function nine(c, im, cs, x, y, w, h, s) {
  const W = im.width, H = im.height, m = 64, cx = [0, cs + 64, W - cs], cy = [0, cs + 64, H - cs];
  const d = cs * s;
  const mw = Math.max(0, w - 2 * d), mh = Math.max(0, h - 2 * d);
  const X = [x, x + d, x + d + mw], Y = [y, y + d, y + d + mh];
  const SW = [cs, m, cs], DW = [d, mw, d], DH = [d, mh, d];
  for (let r = 0; r < 3; r++) for (let q = 0; q < 3; q++) {
    if (!DW[q] || !DH[r]) continue;
    if (q === 1 || r === 1) tile(c, im, cx[q], cy[r], SW[q], SW[r], X[q], Y[r], DW[q], DH[r], s);
    else c.drawImage(im, cx[q], cy[r], cs, cs, Math.round(X[q]), Math.round(Y[r]), d, d);
  }
}

// Horizontal ribbon from BigRibbons.png in a team colour. (cx, cy) is the centre, w the full width
// with both ends, open 0..1 unrolls it from the centre. Returns the inner box the middle covers.
export function ribbon(c, row, cx, cy, w, s, open = 1) {
  const im = IMG.ribbons, y0 = row * 128, cap = 128 * s;
  const mid = Math.max(0, w - 2 * cap) * open;
  const top = Math.round(cy - 64 * s);
  tile(c, im, 192, y0, 64, 128, cx - mid / 2, top, mid, 128 * s, s);
  c.drawImage(im, 0, y0, 128, 128, Math.round(cx - mid / 2 - cap), top, cap, cap);
  c.drawImage(im, 320, y0, 128, 128, Math.round(cx + mid / 2), top, cap, cap);
  return { x: cx - mid / 2, w: mid, top: top + 20 * s, bottom: top + 123 * s };
}

// A hanging swallowtail flag (store-page ribbon sheet), hung from its top centre at (x, y), turned by `ang`.
export function flag(c, team, x, y, s, ang = 0, alpha = 1) {
  const im = team === "A" ? IMG.flagA : IMG.flagB;
  c.save();
  c.globalAlpha *= alpha;
  c.translate(Math.round(x), Math.round(y));
  c.rotate(ang);
  c.drawImage(im, 51, 448, 90, 107, Math.round(-45 * s), 0, 90 * s, 107 * s);
  // a wooden rod with two knobs, drawn over the top edge of the flag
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

// A building sprite from art.json, standing with its base centre at (x, y).
export function building(c, key, x, y, s, alpha = 1) {
  const a = Art.anims[key];
  if (!a) return;
  const [, , w, h, ox, oy] = a.frames[0];
  drawFrame(c, key, 0, Math.round(x), Math.round(y), s, { anchor: [ox + w / 2, oy + h], alpha });
}

// A hero standing with its feet at (x, y); `t` in seconds.
export function hero(c, id, team, act, t, x, y, s, { flip = false, alpha = 1, loop = true } = {}) {
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle = "rgba(0,0,0,.25)";
  c.beginPath(); c.ellipse(x, y, 22 * s, 6 * s, 0, 0, Math.PI * 2); c.fill();
  c.restore();
  drawAnim(c, heroKey(id, act, team), t, Math.round(x), Math.round(y), s, { flip, alpha, loop });
}

// Big title: hard pixel shadow, dark outline, light fill. No blur, no glow.
export function title(c, text, x, y, size, { fill = "#fff7e6", outline = "#1b1f2a", shadow = "rgba(0,0,0,.45)", align = "center", alpha = 1 } = {}) {
  c.save();
  c.globalAlpha *= alpha;
  c.font = `${size}px ${FONT_TITLE}`;
  c.textAlign = align; c.textBaseline = "middle";
  c.lineJoin = "miter"; c.miterLimit = 2;
  const o = Math.max(3, Math.round(size * 0.1));
  c.fillStyle = shadow; c.fillText(text, x, y + Math.round(size * 0.08));
  c.strokeStyle = outline; c.lineWidth = o * 2; c.strokeText(text, x, y);
  c.fillStyle = fill; c.fillText(text, x, y);
  c.restore();
}

export function text(c, str, x, y, size, color, { weight = 600, align = "left", alpha = 1, font = FONT, outline = null, base = "middle" } = {}) {
  c.save();
  c.globalAlpha *= alpha;
  c.font = `${weight} ${size}px ${font}`;
  c.textAlign = align; c.textBaseline = base;
  if (outline) { c.lineJoin = "round"; c.strokeStyle = outline; c.lineWidth = Math.max(3, size * 0.18); c.strokeText(str, x, y); }
  c.fillStyle = color; c.fillText(str, x, y);
  c.restore();
}

// Several coloured pieces on one line: parts = [[text, color], ...]
export function spans(c, parts, x, y, size, { weight = 600, align = "left", alpha = 1, outline = null } = {}) {
  c.save();
  c.font = `${weight} ${size}px ${FONT}`;
  const total = parts.reduce((n, [s]) => n + c.measureText(s).width, 0);
  let px = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  for (const [s, col] of parts) {
    text(c, s, px, y, size, col, { weight, alpha, outline });
    px += c.measureText(s).width;
  }
  c.restore();
}

export function wrap(c, str, maxW, size, weight = 500) {
  c.save();
  c.font = `${weight} ${size}px ${FONT}`;
  const words = str.split(" "), lines = [];
  let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (c.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  c.restore();
  return lines;
}

// A number counting up, each digit in a fixed cell so the width never jumps.
export function counter(c, value, x, y, size, color, { align = "right", outline = null, alpha = 1 } = {}) {
  const s = String(value);
  c.save();
  c.globalAlpha *= alpha;
  c.font = `${size}px ${FONT_TITLE}`;
  c.textBaseline = "middle"; c.textAlign = "center";
  const cell = c.measureText("0").width;
  let px = align === "right" ? x - cell * s.length : align === "center" ? x - (cell * s.length) / 2 : x;
  for (const ch of s) {
    if (outline) { c.lineJoin = "miter"; c.strokeStyle = outline; c.lineWidth = size * 0.16; c.strokeText(ch, px + cell / 2, y); }
    c.fillStyle = color; c.fillText(ch, px + cell / 2, y);
    px += cell;
  }
  c.restore();
}

// A small 4-point pixel star. Twinkle: one slow fade in and out per `period` ms (never faster than 1 s).
export function sparkle(c, x, y, px, t, start, period = 1800, phase = 0, color = "#ffe7a3") {
  if (t < start) return;
  const k = ((t - start + phase) % period) / period;
  const a = Math.sin(k * Math.PI) * clamp((t - start) / 600);   // 0 -> 1 -> 0, eased in at first
  if (a <= 0.02) return;
  c.save();
  c.globalAlpha *= a * 0.9;
  c.fillStyle = color;
  const r = Math.round;
  c.fillRect(r(x - px / 2), r(y - px * 2.5), px, px * 5);
  c.fillRect(r(x - px * 2.5), r(y - px / 2), px * 5, px);
  c.globalAlpha *= 0.6;
  c.fillRect(r(x - px * 1.5), r(y - px * 1.5), px * 3, px * 3);
  c.restore();
}

// Backdrop: the map screenshot, then a dark veil over it. dim 0..1, blur in px, grey 0..1 (all fade in, never flash).
export function backdrop(c, im, W, H, { dim = 0, blur = 0, grey = 0, veil = "6, 9, 14" } = {}) {
  c.drawImage(im, 0, 0, W, H);
  if (blur > 0 || grey > 0) {
    c.save();
    c.filter = `blur(${blur.toFixed(2)}px) grayscale(${grey.toFixed(2)})`;
    c.drawImage(im, 0, 0, W, H);
    c.restore();
  }
  c.fillStyle = `rgba(${veil}, ${dim.toFixed(3)})`;
  c.fillRect(0, 0, W, H);
}

// ------------------------------------------------------------------ page harness
export const HOLD = 1200;
export function run({ W, H, DUR, backdropSrc, draw }) {
  const cv = document.querySelector("canvas");
  cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  const bg = new Image();
  const bgReady = new Promise((res) => { bg.onload = res; bg.onerror = res; bg.src = backdropSrc; });
  const all = Promise.all([artReady, bgReady, ...Object.entries(FILES).map(([k, f]) => load(k, f)),
    document.fonts.load(`40px ${FONT_TITLE}`)]);
  window.DUR = DUR;
  // The last HOLD ms show one still frame (the result held for reading, and a clean GIF loop).
  window.renderAt = (ms) => {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, W, H);
    draw(c, Math.min(ms, DUR - HOLD), bg);
  };
  all.then(() => {
    window.isReady = true;
    if (new URLSearchParams(location.search).has("rec")) { window.renderAt(0); return; }
    const t0 = performance.now();
    const loop = (now) => { window.renderAt(Math.min((now - t0) % (DUR + 1500), DUR)); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }).catch((e) => { document.body.textContent = String(e); });
}
