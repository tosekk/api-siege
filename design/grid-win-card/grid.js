// The teacher's grid at 1920x1080 (a screenshot of the demo with every match ended, card hidden), with the
// dim layer and a win card drawn over each map. renderAt(ms) is a pure function of time; the recorder calls
// it frame by frame, a browser plays it in a loop. ?n=4|2 picks the grid, ?opt=a|b the card, ?still=1
// draws the final frame at once (as "Animations off" or Esc back to the grid would).
import { IMG, FONT_TITLE } from "../end-animations/lib.js";
import { artReady } from "/static/js/art.js";
import { CARDS, CW, CH, G, dimAt } from "./card.js";
import { SCENARIOS } from "./scenarios.js";

const q = new URLSearchParams(location.search);
const grid = q.get("n") === "2" ? "grid2" : "grid4";
const opt = q.get("opt") === "b" ? "b" : "a";
const W = 1920, H = 1080, PRE = 400, HOLD = 1200;
const DUR = PRE + G.end + HOLD;

const img = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("missing " + src)); im.src = src; });
const cv = document.querySelector("canvas");
cv.width = W; cv.height = H;
const c = cv.getContext("2d");

Promise.all([
  img(`backdrops/${grid}.png`), fetch(`backdrops/${grid}.json`).then((r) => r.json()),
  img("/static/art/ui/ribbons.png"), img("/static/art/ui/slate.png"), artReady, document.fonts.load(`40px ${FONT_TITLE}`),
]).then(([bg, boxes, rib, slate]) => {
  IMG.ribbons = rib; IMG.slate = slate;
  const scen = SCENARIOS[grid];
  window.DUR = DUR;
  window.renderAt = (ms) => {
    const t = q.has("still") ? G.end : Math.min(ms, DUR - HOLD) - PRE;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(bg, 0, 0, W, H);
    if (t < 0) return;
    boxes.forEach((b, i) => {
      c.save();
      c.beginPath(); c.rect(b.x, b.y, b.w, b.h); c.clip();
      c.fillStyle = `rgba(6, 9, 14, ${(0.6 * dimAt(t)).toFixed(3)})`;
      c.fillRect(b.x, b.y, b.w, b.h);
      const s = Math.min(b.w / CW, b.h / CH);
      c.setTransform(s, 0, 0, s, Math.round(b.x + (b.w - CW * s) / 2), Math.round(b.y + (b.h - CH * s) / 2));
      c.imageSmoothingEnabled = false;
      CARDS[opt](c, t, scen[i]);
      c.restore();
    });
  };
  window.isReady = true;
  if (q.has("rec")) { window.renderAt(0); return; }
  const t0 = performance.now();
  const loop = (now) => { window.renderAt((now - t0) % (DUR + 1500)); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
}).catch((e) => { document.body.textContent = String(e); });
