// Tiny Swords sprites (static/art, packed by tools/pack_art.py). Shared by every page.
// Team A (Blue) wears blue, team B (Red) red, neutral buildings are black.

export const HEROES = [
  { id: "warrior", name: "Warrior" }, { id: "archer", name: "Archer" }, { id: "lancer", name: "Lancer" },
  { id: "monk", name: "Monk" }, { id: "pawn_axe", name: "Axe Pawn" }, { id: "pawn_hammer", name: "Hammer Pawn" },
  { id: "pawn_pickaxe", name: "Pickaxe Pawn" }, { id: "pawn_knife", name: "Knife Pawn" },
  { id: "torch", name: "Torch Goblin" }, { id: "tnt", name: "TNT Goblin" }, { id: "barrel", name: "Barrel Goblin" },
];
export const HERO_NAME = Object.fromEntries(HEROES.map((h) => [h.id, h.name]));
export const SKIN = { A: "blue", B: "red" };

export const Art = { ready: false, anims: {}, sheets: {} };
export const artReady = (async () => {
  try {
    const data = await (await fetch("/static/art/art.json")).json();
    Art.anims = data.anims;
    await Promise.all(Object.entries(data.sheets).map(([k, f]) => new Promise((res) => {
      const im = new Image();
      im.onload = () => { Art.sheets[k] = im; res(); };
      im.onerror = res;
      im.src = "/static/art/" + f;
    })));
    Art.ready = true;
  } catch { Art.ready = false; }
})();

export function anim(key) { return Art.anims[key]; }
export function heroKey(hero, act, team) { return `${hero || "warrior"}.${act}.${SKIN[team] || "blue"}`; }
export function duration(key) { const a = Art.anims[key]; return a ? a.frames.length / a.fps : 0; }

export function frameAt(a, t, loop = true) {
  const n = a.frames.length, i = Math.floor(t * a.fps);
  return loop ? ((i % n) + n) % n : Math.min(n - 1, Math.max(0, i));
}

// Draws frame i of an animation. (x, y) is where the anchor goes: the feet of a unit, or the
// point given in `anchor` (source pixels). `scale` is screen pixels per source pixel.
export function drawFrame(c, key, i, x, y, scale, { flip = false, alpha = 1, anchor = null, filter = null } = {}) {
  const a = Art.anims[key];
  if (!Art.ready || !a || !a.frames) return false;
  const im = Art.sheets[a.sheet];
  if (!im) return false;
  const [sx, sy, w, h, ox, oy] = a.frames[((i % a.frames.length) + a.frames.length) % a.frames.length];
  const ax = anchor ? anchor[0] : (a.ax ?? a.fw / 2), ay = anchor ? anchor[1] : (a.ay ?? a.fh / 2);
  c.save();
  c.imageSmoothingEnabled = false;
  if (alpha !== 1) c.globalAlpha *= alpha;
  if (filter) c.filter = filter;
  c.translate(x, y);
  if (flip) c.scale(-1, 1);
  c.drawImage(im, sx, sy, w, h, (ox - ax) * scale, (oy - ay) * scale, w * scale, h * scale);
  c.restore();
  return true;
}

export function drawAnim(c, key, t, x, y, scale, opts = {}) {
  const a = Art.anims[key];
  if (!a) return false;
  return drawFrame(c, key, frameAt(a, t, opts.loop !== false), x, y, scale, opts);
}

// The visible box of frame 0, relative to the anchor (for buildings and labels).
export function box(key, scale) {
  const a = Art.anims[key];
  if (!a) return null;
  const [, , w, h, ox, oy] = a.frames[0];
  return { w: w * scale, h: h * scale, ox: ox * scale, oy: oy * scale, fw: a.fw * scale, fh: a.fh * scale };
}

// ------------------------------------------------------------------ idle hero canvases
// <canvas class="hero-cv" data-hero="monk" data-team="B" data-flip="1"> anywhere on a page.
export function heroCanvas(hero, team, { flip = false, cls = "", phase = null, act = "idle", key = null } = {}) {
  // key: a stable id (for lists that are redrawn). keepHeroCanvases() then moves the old canvas into the
  // new HTML, so an icon is never blank for a frame, and the phase stays the same between redraws.
  const ph = phase ?? (key ? phaseOf(key) : Math.random() * 3);
  return `<canvas class="hero-cv ${cls}" ${key ? `data-key="${key}"` : ""} data-hero="${hero || ""}" data-team="${team || "A"}" data-flip="${flip ? 1 : 0}" data-act="${act}" data-phase="${ph.toFixed(2)}"></canvas>`;
}

export function phaseOf(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) % 997;
  return (h / 997) * 3;
}

// Replace el's HTML, but keep every keyed hero canvas that is still there: copy the new settings onto the
// old canvas and put it back in place. Without this, every redraw shows blank canvases for a frame (flashing).
export function setHtmlKeepHeroes(el, html) {
  if (el._html === html) return;
  const old = new Map();
  for (const cv of el.querySelectorAll("canvas.hero-cv[data-key]")) old.set(cv.dataset.key, cv);
  el.innerHTML = html;
  el._html = html;
  for (const cv of el.querySelectorAll("canvas.hero-cv[data-key]")) {
    const o = old.get(cv.dataset.key);
    if (!o) continue;
    o.className = cv.className;
    for (const k of ["hero", "team", "flip", "act", "phase"]) o.dataset[k] = cv.dataset[k];
    cv.replaceWith(o);
  }
}

function fit(cv) {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return null;
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
  }
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

let last = 0;
const t0 = performance.now();
// Still icons: every hero icon (canvas.hero-cv) shows one steady frame instead of playing (teacher's "Animations off").
let still = false;
export function setIconsStill(on) { still = !!on; }
function paintAll(now) {
  requestAnimationFrame(paintAll);
  if (now - last < 60) return;
  last = now;
  const t = (now - t0) / 1000;
  for (const cv of document.querySelectorAll("canvas.hero-cv")) {
    const f = fit(cv);
    if (!f) continue;
    if (!cv.dataset.hero) {
      f.c.fillStyle = "rgba(255,255,255,.12)";
      f.c.font = `bold ${Math.round(f.h * 0.4)}px system-ui, sans-serif`;
      f.c.textAlign = "center";
      f.c.fillText("?", f.w / 2, f.h * 0.7);
      continue;
    }
    const s = f.h / 100;
    f.c.fillStyle = "rgba(0,0,0,.22)";
    f.c.beginPath(); f.c.ellipse(f.w / 2, f.h * 0.9, f.h * 0.2, f.h * 0.05, 0, 0, Math.PI * 2); f.c.fill();
    drawAnim(f.c, heroKey(cv.dataset.hero, cv.dataset.act || "idle", cv.dataset.team), still ? 0 : t + Number(cv.dataset.phase || 0),
      f.w / 2, f.h * 0.9, s, { flip: cv.dataset.flip === "1" });
  }
}
requestAnimationFrame(paintAll);

// ------------------------------------------------------------------ duel stage
// Two heroes facing each other. hit(side) plays that side's attack and the blow on the other side.
export class DuelStage {
  constructor(canvas) {
    this.cv = canvas;
    this.heroes = { A: "warrior", B: "warrior" };
    this.acts = [];       // {side, t0}
    this.winner = null;
    const loop = () => {
      if (this.cv.isConnected) this.shown = true;
      else if (this.shown) return;              // the card was removed: stop drawing
      this.paint();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
  set(heroes, winner = null) { this.heroes = heroes; this.winner = winner; }
  hit(side, delay = 0) { this.acts.push({ side, t0: performance.now() / 1000 + delay }); }

  paint() {
    const f = fit(this.cv);
    if (!f) return;
    const { c, w, h } = f;
    const now = performance.now() / 1000;
    const s = h / 95;
    const pos = { A: w * 0.3, B: w * 0.7 }, feet = h * 0.86;
    this.acts = this.acts.filter((a) => now - a.t0 < 2.2);
    c.fillStyle = "rgba(0,0,0,.25)";
    for (const side of ["A", "B"]) { c.beginPath(); c.ellipse(pos[side], feet, h * 0.2, h * 0.05, 0, 0, Math.PI * 2); c.fill(); }
    for (const side of ["A", "B"]) {
      const other = side === "A" ? "B" : "A";
      const hero = this.heroes[side] || "warrior";
      const flip = side === "B";
      let x = pos[side], act = "idle", t = now, filter = null, alpha = 1;
      const mine = this.acts.find((a) => a.side === side && now >= a.t0 && now - a.t0 < duration(heroKey(hero, "attack", side)));
      if (mine) { act = "attack"; t = now - mine.t0; x += (flip ? -1 : 1) * w * 0.06; }
      const blow = this.acts.find((a) => a.side === other && now - a.t0 >= this.impact(other) && now - a.t0 < this.impact(other) + 0.45);
      if (blow) {
        const k = now - blow.t0 - this.impact(other);
        x += Math.sin(k * 40) * h * 0.03 * (1 - k / 0.45);
        filter = "brightness(1.8) saturate(0.4)";
      }
      if (this.winner && this.winner !== side) alpha = 0.35;
      drawAnim(c, heroKey(hero, act, side), t, x, feet, s, { flip, loop: act !== "attack", filter, alpha });
      if (blow) {
        const k = now - blow.t0 - this.impact(other);
        drawAnim(c, "fx.spark", k, pos[side], feet - h * 0.3, s * 0.9, { loop: false, anchor: [96, 96] });
      }
    }
    // projectiles and effects of the attacker
    for (const a of this.acts) {
      const k = now - a.t0;
      if (k < 0) continue;
      const hero = this.heroes[a.side], from = pos[a.side], to = pos[a.side === "A" ? "B" : "A"];
      const imp = this.impact(a.side);
      if (hero === "archer" && k > imp * 0.55 && k < imp) {
        const p = (k - imp * 0.55) / (imp * 0.45);
        drawFrame(c, `archer.arrow.${SKIN[a.side]}`, 0, from + (to - from) * p, feet - h * 0.35, s, { flip: a.side === "B", anchor: [32, 32] });
      }
      if (hero === "tnt" && k > imp * 0.5 && k < imp) {
        const p = (k - imp * 0.5) / (imp * 0.5);
        drawAnim(c, "fx.dynamite", k, from + (to - from) * p, feet - h * 0.3 - Math.sin(p * Math.PI) * h * 0.35, s, { anchor: [32, 32] });
      }
      if ((hero === "tnt" || hero === "barrel") && k >= imp && k < imp + 0.7) {
        drawAnim(c, "fx.explosion", k - imp, to, feet - h * 0.25, s * 0.8, { loop: false, anchor: [96, 96] });
      }
      if (hero === "monk" && k < duration(`monk.effect.${SKIN[a.side]}`)) {
        drawAnim(c, `monk.effect.${SKIN[a.side]}`, k, from, feet, s, { loop: false, anchor: [96, 134] });
        drawAnim(c, `monk.effect.${SKIN[a.side]}`, k, to, feet, s, { loop: false, anchor: [96, 134], alpha: 0.6 });
      }
    }
  }
  impact(side) {
    const d = duration(heroKey(this.heroes[side], "attack", side)) || 0.5;
    return this.heroes[side] === "archer" || this.heroes[side] === "tnt" ? d : d * 0.6;
  }
}
