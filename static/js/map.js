// Draws the battle map on a canvas with Tiny Swords art. Shared by the student and teacher pages.
// Map units: x 0..1.78, y 0..1. Home servers are Tiny Swords buildings in the owner's colour,
// armies on the roads are small marching units, clashes and duels are drawn where they happen.
import { Art, artReady, anim, box, drawAnim, drawFrame, duration, heroKey, SKIN } from "/static/js/art.js";

export const COLORS = {
  A: "#4da3ff",
  B: "#ff5a52",
  none: "#7d8796",
  bg: "#0d141c",
  grid: "#16222e",
  text: "#e8eef4",
  dim: "#8a97a6",
};

const W = 1.78;
// home servers all look the same (a tower) and turn into a castle as a fortress; centre buildings differ
const BUILDING = { home: "tower", fortress: "castle", "C-top": "barracks", "C-mid": "monastery", "C-bot": "archery" };
// the main roads (neighbours) are wide; every other pair has a thinner cross road
const MAIN = new Set([["A-users", "A-rooms"], ["A-rooms", "A-messages"], ["B-users", "B-rooms"], ["B-rooms", "B-messages"],
  ["A-users", "C-top"], ["A-rooms", "C-mid"], ["A-messages", "C-bot"], ["B-users", "C-top"], ["B-rooms", "C-mid"],
  ["B-messages", "C-bot"], ["C-top", "C-mid"], ["C-mid", "C-bot"]].map(([a, b]) => (a < b ? a + "|" + b : b + "|" + a)));
// Roads are gentle curves. The same formula is in server/game.py (road_bend, road_point).
function roadBend(i, j) {
  let h = 0;
  for (const ch of i + "|" + j) h += ch.charCodeAt(0);
  const f = ((h * 37) % 100) / 100;
  return (f < 0.5 ? -1 : 1) * (0.05 + 0.08 * ((f * 2) % 1));
}
function roadCurve(pos, src, dst) {        // pos: id -> [x, y]; returns the points of the curve from i to j (i < j)
  const [i, j] = src < dst ? [src, dst] : [dst, src];
  const a = pos[i], b = pos[j], dx = b[0] - a[0], dy = b[1] - a[1], bend = roadBend(i, j);
  return { i, j, a, b, c: [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend] };
}
// point and direction k of the way from src to dst
export function roadAt(pos, src, dst, k) {
  const r = roadCurve(pos, src, dst);
  const fwd = src < dst, kk = fwd ? k : 1 - k, u = 1 - kk;
  const x = u * u * r.a[0] + 2 * u * kk * r.c[0] + kk * kk * r.b[0];
  const y = u * u * r.a[1] + 2 * u * kk * r.c[1] + kk * kk * r.b[1];
  let tx = 2 * u * (r.c[0] - r.a[0]) + 2 * kk * (r.b[0] - r.c[0]);
  let ty = 2 * u * (r.c[1] - r.a[1]) + 2 * kk * (r.b[1] - r.c[1]);
  if (!fwd) { tx = -tx; ty = -ty; }
  return { x, y, ang: Math.atan2(ty, tx), left: tx < 0 };
}
const SPOTS = { "A-users": [0.17, 0.2], "A-rooms": [0.11, 0.5], "A-messages": [0.17, 0.8], "B-users": [1.61, 0.2],
  "B-rooms": [1.67, 0.5], "B-messages": [1.61, 0.8], "C-top": [0.89, 0.18], "C-mid": [0.89, 0.5], "C-bot": [0.89, 0.82] };
const DECO = [
  ["deco.tree1", 0.46, 0.34], ["deco.tree2", 0.55, 0.37], ["deco.tree3", 0.5, 0.66], ["deco.tree1", 1.27, 0.63],
  ["deco.tree2", 1.34, 0.67], ["deco.tree3", 1.3, 0.35], ["deco.tree2", 0.36, 0.05], ["deco.tree1", 1.45, 0.96],
  ["deco.tree3", 0.03, 0.97], ["deco.tree1", 1.75, 0.04], ["deco.tree2", 0.68, 0.98], ["deco.tree3", 1.1, 0.03],
  ["deco.tree1", 0.03, 0.06], ["deco.tree2", 1.76, 0.97], ["deco.bush", 0.62, 0.33], ["deco.bush2", 1.18, 0.67],
  ["deco.bush", 0.42, 0.68], ["deco.bush2", 1.38, 0.31], ["deco.rock1", 0.3, 0.36], ["deco.rock2", 1.5, 0.64],
  ["deco.rock3", 0.74, 0.34], ["deco.rock4", 1.04, 0.66], ["deco.bush", 0.89, 0.97], ["deco.rock2", 0.89, 0.03],
];
const SHEEP = [[0.6, 0.62], [1.2, 0.38]];

export class MapView {
  constructor(canvas, { onClick } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.match = null;
    this.offset = 0;        // server time minus local time
    this.selected = null;
    this.myTeam = null;
    this.onClick = onClick;
    this.blink = 0;
    this.bg = null;
    this.owners = {};       // building id -> owner, to spot captures
    this.effects = [];      // {x, y, t0}: a capture
    this.seenEv = new Set();
    this.blows = [];        // {duel, side, t0}: a right answer in a duel
    canvas.addEventListener("click", (e) => this._click(e));
    const ro = new ResizeObserver(() => this._resize());
    ro.observe(canvas.parentElement);
    this._resize();
    artReady.then(() => { this.bg = null; });
    const loop = () => { this.draw(); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  setMatch(match) {
    const prev = this.match;
    this.match = match;
    if (!match) return;
    this.offset = match.now - Date.now() / 1000;
    const local = Date.now() / 1000;
    if (!prev || prev.id !== match.id) { this.owners = {}; this.effects = []; }
    for (const b of match.buildings) {
      if (b.id in this.owners && this.owners[b.id] !== b.owner) this.effects.push({ x: b.x, y: b.y, t0: local });
      this.owners[b.id] = b.owner;
    }
    for (const d of match.duels || []) {
      const both = {};
      for (const e of d.events) {
        const key = d.id + ":" + e.seq;
        if (this.seenEv.has(key)) continue;
        this.seenEv.add(key);
        if (!e.right || !prev) continue;
        both[e.qi] = (both[e.qi] || 0) + 1;
        this.blows.push({ duel: d.id, side: e.side, t0: local + (both[e.qi] - 1) * 0.7 });
      }
    }
  }

  _resize() {
    const p = this.canvas.parentElement.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.dpr = dpr;
    this.cw = Math.max(200, p.width);
    this.ch = Math.max(120, p.height);
    this.canvas.width = this.cw * dpr;
    this.canvas.height = this.ch * dpr;
    this.canvas.style.width = this.cw + "px";
    this.canvas.style.height = this.ch + "px";
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.scale = Math.min(this.cw / W, this.ch / 1.0) * 0.96;
    this.ox = (this.cw - W * this.scale) / 2;
    this.oy = (this.ch - this.scale) / 2;
    this.bg = null;
    // Setting the canvas size clears it: draw again now, or the map shows blank for one frame (a dark flash
    // whenever the panel below changes height, for example at the end of a match).
    if (this.ctx) this.draw();
  }

  px(x) { return this.ox + x * this.scale; }
  py(y) { return this.oy + y * this.scale; }

  buildingAt(cx, cy) {
    if (!this.match) return null;
    let best = null, bestD = 1e9;
    for (const b of this.match.buildings) {
      const d = Math.hypot(this.px(b.x) - cx, this.py(b.y) - cy);
      if (d < this.scale * 0.1 && d < bestD) { best = b; bestD = d; }
    }
    return best;
  }

  _click(e) {
    const r = this.canvas.getBoundingClientRect();
    const b = this.buildingAt(e.clientX - r.left, e.clientY - r.top);
    if (this.onClick) this.onClick(b);
  }

  color(owner) { return owner ? COLORS[owner] : COLORS.none; }

  // ---------------------------------------------------------------- terrain (drawn once per size)
  _buildBg() {
    const off = document.createElement("canvas");
    off.width = this.cw * this.dpr;
    off.height = this.ch * this.dpr;
    const c = off.getContext("2d");
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.imageSmoothingEnabled = false;
    const s = this.scale;
    c.fillStyle = (Art.anims.water && Art.anims.water.color) || "#47aba9";
    c.fillRect(0, 0, this.cw, this.ch);
    const ts = Math.max(10, Math.round(s * 0.07));
    const x0 = Math.round(this.px(-0.035)), y0 = Math.round(this.py(-0.045));
    const cols = Math.ceil((this.px(W + 0.035) - x0) / ts), rows = Math.ceil((this.py(1.045) - y0) / ts);
    const k = ts / 64;
    if (Art.ready) {
      for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
          if (r === 0 || q === 0 || r === rows - 1 || q === cols - 1) {
            drawFrame(c, "deco.foam", 0, x0 + q * ts + ts / 2, y0 + r * ts + ts / 2, k, { anchor: [96, 96] });
          }
        }
      }
      for (let r = 0; r < rows; r++) {
        for (let q = 0; q < cols; q++) {
          const tr = r === 0 ? 0 : r === rows - 1 ? 2 : 1, tc = q === 0 ? 0 : q === cols - 1 ? 2 : 1;
          drawFrame(c, "tile.grass", tr * 3 + tc, x0 + q * ts, y0 + r * ts, k, { anchor: [0, 0] });
        }
      }
    } else {
      c.fillStyle = "#5f9e4e";
      c.fillRect(x0, y0, cols * ts, rows * ts);
    }
    // an army can go from any building to any other, so every road is there from the start:
    // first all soft edges, then all dirt, then the light middle, so crossings merge like real paths
    const ids = Object.keys(SPOTS), roads = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const r = roadCurve(SPOTS, ids[i], ids[j]);
      roads.push({ r, w: MAIN.has(r.i + "|" + r.j) ? 0.03 : 0.017 });
    }
    for (const pass of [0, 1, 2, 3]) for (const { r, w } of roads) this._road(c, r, w, pass);
    if (Art.ready) {
      for (const [key, x, y] of DECO) {
        const a = anim(key);
        if (!a) continue;
        const sc = key.includes("tree") ? s / 2300 : s / 1900;
        drawFrame(c, key, 0, this.px(x), this.py(y), sc, { anchor: [a.fw / 2, a.fh * 0.85] });
      }
    }
    this.bg = off;
    this.bgFor = `${this.cw}x${this.ch}`;
  }

  // one pass of a curved dirt road: 0, 1 soft darker edges on the grass, 2 the dirt, 3 a lighter worn middle
  _road(c, r, w, pass) {
    const s = this.scale;
    const style = [["#4f7a35", 0.35, 1.7], ["#8f7447", 0.55, 1.25], ["#c9a46a", 1, 1], ["#dcc08a", 0.7, 0.45]][pass];
    c.save();
    c.globalAlpha = style[1];
    c.lineCap = "round";
    c.lineJoin = "round";
    c.strokeStyle = style[0];
    c.lineWidth = s * w * style[2];
    c.beginPath();
    c.moveTo(this.px(r.a[0]), this.py(r.a[1]));
    c.quadraticCurveTo(this.px(r.c[0]), this.py(r.c[1]), this.px(r.b[0]), this.py(r.b[1]));
    c.stroke();
    c.restore();
  }

  // ---------------------------------------------------------------- frame
  draw() {
    const c = this.ctx, s = this.scale;
    if (!this.bg || this.bgFor !== `${this.cw}x${this.ch}`) this._buildBg();
    c.drawImage(this.bg, 0, 0, this.cw, this.ch);
    const local = Date.now() / 1000;
    for (const [x, y] of SHEEP) drawAnim(c, "deco.sheep", local + x * 3, this.px(x), this.py(y), s / 2200, { anchor: [64, 92], flip: x > 1 });
    const m = this.match;
    if (!m) {
      c.fillStyle = "rgba(13, 20, 28, .55)";
      c.fillRect(0, this.ch / 2 - s * 0.06, this.cw, s * 0.1);
      c.fillStyle = COLORS.text;
      c.font = `${Math.round(s * 0.05)}px system-ui, sans-serif`;
      c.textAlign = "center";
      c.fillText("Waiting for the round", this.cw / 2, this.ch / 2);
      return;
    }
    const t = local + this.offset;
    this.blink = true;   // steady, no blinking (photosensitive students)
    const byId = Object.fromEntries(m.buildings.map((b) => [b.id, b]));

    if (this.selected && byId[this.selected]) {
      const b = byId[this.selected];
      c.strokeStyle = "rgba(255,255,255,.55)";
      c.lineWidth = 1.5;
      c.setLineDash([6, 6]);
      for (const o of m.buildings) {
        if (o.id === b.id) continue;
        const r = roadCurve(SPOTS, b.id, o.id);
        c.beginPath(); c.moveTo(this.px(r.a[0]), this.py(r.a[1]));
        c.quadraticCurveTo(this.px(r.c[0]), this.py(r.c[1]), this.px(r.b[0]), this.py(r.b[1])); c.stroke();
      }
      c.setLineDash([]);
    }

    // a duel right next to a building is drawn a little lower, and that building's name is hidden
    this.nearDuel = new Set();
    for (const d of m.duels || []) {
      if (d.phase === "off") continue;
      for (const b of m.buildings) if (Math.hypot(b.x - d.x, b.y - d.y) < 0.08) { this.nearDuel.add(b.id); d.shift = true; }
    }
    const labels = [];
    for (const b of [...m.buildings].sort((p, q) => p.y - q.y)) labels.push(this._building(b, local));

    // armies on the roads
    for (const p of m.packets) {
      if (p.duel) continue;
      const k = p.k != null ? p.k : Math.min(1, Math.max(0, (t - p.depart) / (p.arrive - p.depart)));
      const { x, y, ang, left } = roadAt(SPOTS, p.from, p.to, k);
      this._army(p, x, y, left, ang, p.k != null ? "idle" : "run", local);
      labels.push(() => this._pill(p.amount, this.px(x), this.py(y) - s * 0.07, COLORS[p.team], s * 0.028));
    }
    // skirmishes
    for (const f of m.fights || []) {
      const x = this.px(f.x), y = this.py(f.y), us = s / 1250;
      drawAnim(c, "fx.dust", local * 1.3, x, y + s * 0.01, s / 900, { anchor: [32, 40] });
      drawAnim(c, heroKey(f.heroes.A, "attack", "A"), local, x - s * 0.03, y + s * 0.02, us);
      drawAnim(c, heroKey(f.heroes.B, "attack", "B"), local + 0.2, x + s * 0.03, y + s * 0.02, us, { flip: true });
      drawAnim(c, "fx.spark", (local * 2) % 0.5, x, y - s * 0.02, s / 2400, { anchor: [96, 96] });
    }
    // duels
    for (const d of m.duels || []) labels.push(this._duel(d, t, local));
    // captures: an explosion, then fire
    this.effects = this.effects.filter((e) => local - e.t0 < 2.4);
    for (const e of this.effects) {
      const k = local - e.t0, x = this.px(e.x), y = this.py(e.y);
      if (k < 0.65) drawAnim(c, "fx.explosion", k, x, y - s * 0.02, s / 900, { loop: false, anchor: [96, 110] });
      if (k > 0.3) drawAnim(c, "fx.fire", k, x + s * 0.02, y, s / 1300, { anchor: [64, 100], alpha: Math.min(1, (2.4 - k) * 2) });
    }
    for (const l of labels) if (l) l();
  }

  _army(p, x, y, left, ang, act, local) {
    const s = this.scale, us = s / 1300;
    const n = Math.min(5, 1 + Math.floor(p.amount / 12));
    const spots = [[0, 0], [-1, -0.8], [-1, 0.8], [-2, 0], [-2.2, -1.4]];
    const key = heroKey(p.hero, act, p.team);
    const units = spots.slice(0, n).map(([back, side]) => ({
      back, side,
      qx: x - Math.cos(ang) * back * 0.026 - Math.sin(ang) * side * 0.022,
      qy: y - Math.sin(ang) * back * 0.026 + Math.cos(ang) * side * 0.022,
    })).sort((u, v) => u.qy - v.qy);
    for (const u of units) {
      drawAnim(this.ctx, key, local + u.back * 0.13 + u.side * 0.07 + p.id, this.px(u.qx), this.py(u.qy) + s * 0.02, us, { flip: left });
    }
  }

  _pill(text, x, y, color, size) {
    const c = this.ctx;
    c.font = `bold ${Math.round(size)}px system-ui, sans-serif`;
    const tw = c.measureText(String(text)).width + size * 0.9;
    c.fillStyle = color;
    roundRect(c, x - tw / 2, y - size * 0.85, tw, size * 1.3, size * 0.65);
    c.fill();
    c.fillStyle = "#0d141c";
    c.textAlign = "center";
    c.fillText(String(text), x, y + size * 0.15);
  }

  _building(b, local) {
    const c = this.ctx, s = this.scale;
    const x = this.px(b.x), y = this.py(b.y);
    const col = this.color(b.owner);
    const sel = this.selected === b.id;
    const kind = b.kind === "home" ? BUILDING[b.fortress ? "fortress" : "home"] : BUILDING[b.id];
    const key = `bld.${kind}.${b.owner ? SKIN[b.owner] : "black"}`;
    const sc = s / 1350;
    const bx = box(key, sc);
    const t = Date.now() / 1000;
    if (sel || b.fortress) {
      c.save();
      c.fillStyle = col;
      c.globalAlpha = sel ? 0.35 : 0.18 + 0.1 * Math.sin(t * 3);
      c.beginPath(); c.ellipse(x, y + s * 0.045, s * 0.1, s * 0.035, 0, 0, Math.PI * 2); c.fill();
      c.restore();
    }
    if (b.fortress) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 3);
      c.strokeStyle = col;
      c.lineWidth = 3;
      c.globalAlpha = 0.9;
      c.beginPath(); c.arc(x, y, s * 0.115, 0, Math.PI * 2); c.stroke();
      c.globalAlpha = 0.25 + 0.35 * pulse;
      c.lineWidth = 2;
      c.setLineDash([s * 0.012, s * 0.01]);
      c.beginPath(); c.arc(x, y, s * (0.13 + 0.006 * pulse), 0, Math.PI * 2); c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
    }
    let top = y - s * 0.07;
    if (bx && Art.ready) {
      const a = anim(key);
      const [, , w, h, ox, oy] = a.frames[0];
      drawFrame(c, key, 0, x, y, sc, { anchor: [ox + w / 2, oy + h * 0.6] });
      top = y - bx.h * 0.6;
    } else {
      c.fillStyle = "#1b2633"; c.strokeStyle = col; c.lineWidth = 2.5;
      roundRect(c, x - s * 0.05, y - s * 0.06, s * 0.1, s * 0.12, 6); c.fill(); c.stroke();
    }
    if (b.paused) {
      drawAnim(c, "fx.fire", local, x - s * 0.025, y, s / 1500, { anchor: [64, 100] });
      drawAnim(c, "fx.fire", local + 0.3, x + s * 0.03, y - s * 0.02, s / 1700, { anchor: [64, 100] });
    }
    return () => {
      if (b.paused && this.blink) {
        c.fillStyle = "#ff3b3b";
        c.font = `bold ${Math.round(s * 0.05)}px system-ui, sans-serif`;
        c.textAlign = "center";
        c.lineWidth = 4; c.strokeStyle = "#0d141c";
        c.strokeText("500", x, y + s * 0.018);
        c.fillText("500", x, y + s * 0.018);
      }
      const name = this.nearDuel.has(b.id) ? "" : b.kind === "home" ? "/" + b.router : b.kind === "exam" ? "Exam tower" : b.id === "C-top" ? "Barracks" : "Archery range";
      c.font = `${b.kind === "home" ? "" : ""}${Math.round(s * 0.026)}px ${b.kind === "home" ? "ui-monospace, monospace" : "system-ui, sans-serif"}`;
      c.textAlign = "center";
      c.lineWidth = 3; c.strokeStyle = "rgba(13,20,28,.85)";
      const ny = y + s * 0.1;
      c.strokeText(name, x, ny);
      c.fillStyle = COLORS.text;
      c.fillText(name, x, ny);
      if (b.fortress) {
        const right = b.x < 0.89;
        c.fillStyle = col;
        c.font = `bold ${Math.round(s * 0.026)}px system-ui, sans-serif`;
        c.textAlign = right ? "left" : "right";
        c.strokeText("FORTRESS", x + (right ? 1 : -1) * s * 0.14, y + s * 0.009);
        c.fillText("FORTRESS", x + (right ? 1 : -1) * s * 0.14, y + s * 0.009);
      }
      const by = top - s * 0.012;
      this._pill(b.soldiers, x, by, col, s * 0.034);
      if (b.rate > 0) {
        c.font = `${Math.round(s * 0.022)}px system-ui, sans-serif`;
        c.textAlign = "center";
        c.lineWidth = 3; c.strokeStyle = "rgba(13,20,28,.85)";
        c.strokeText(`+${Math.round(b.rate)}/min`, x, by - s * 0.04);
        c.fillStyle = COLORS.text;
        c.fillText(`+${Math.round(b.rate)}/min`, x, by - s * 0.04);
      }
    };
  }

  _duel(d, t, local) {
    if (d.phase === "off") return null;
    if (d.phase === "done" && t - d.ended_at > 2.2) return null;
    const c = this.ctx, s = this.scale;
    const x = this.px(d.x), y = this.py(d.y) + s * (d.shift ? 0.1 : 0.03), us = s / 850;
    const heroes = { A: d.fighters.A?.hero || d.heroes.A, B: d.fighters.B?.hero || d.heroes.B };
    this.blows = this.blows.filter((b) => local - b.t0 < 2.5);
    c.fillStyle = "rgba(0,0,0,.25)";
    c.beginPath(); c.ellipse(x, y, s * 0.075, s * 0.018, 0, 0, Math.PI * 2); c.fill();
    for (const side of ["A", "B"]) {
      const other = side === "A" ? "B" : "A";
      const hk = heroKey(heroes[side], "attack", side);
      const mine = this.blows.find((b) => b.duel === d.id && b.side === side && local >= b.t0 && local - b.t0 < duration(hk));
      const hit = this.blows.find((b) => b.duel === d.id && b.side === other && local - b.t0 > 0.35 && local - b.t0 < 0.8);
      const dx = (side === "A" ? -1 : 1) * s * 0.04 + (hit ? Math.sin(local * 40) * s * 0.004 : 0);
      const lost = d.phase === "done" && d.winner !== side;
      drawAnim(c, heroKey(heroes[side], mine ? "attack" : "idle", side), mine ? local - mine.t0 : local, x + dx, y, us,
        { flip: side === "B", loop: !mine, alpha: lost ? 0.3 : 1, filter: hit ? "brightness(1.8)" : null });
      if (hit) drawAnim(c, "fx.spark", local - hit.t0 - 0.35, x + dx, y - s * 0.03, s / 1800, { loop: false, anchor: [96, 96] });
    }
    return () => {
      let text, color = "#f2b84b";
      if (d.phase === "call") text = `DUEL? ${Math.max(0, Math.ceil(d.call_until - t))}`;
      else if (d.phase === "fight") text = `${d.score.A} : ${d.score.B}`;
      else { text = `${d.score.A} : ${d.score.B}`; color = COLORS[d.winner]; }
      this._pill(text, x, y - s * 0.105, color, s * 0.032);
      c.font = `bold ${Math.round(s * 0.022)}px system-ui, sans-serif`;
      c.textAlign = "center";
      c.lineWidth = 3; c.strokeStyle = "rgba(13,20,28,.85)";
      for (const side of ["A", "B"]) {
        const lx = x + (side === "A" ? -1 : 1) * s * 0.012;
        c.textAlign = side === "A" ? "right" : "left";
        const label = d.fighters[side] ? d.fighters[side].name.split(" ")[0] : String(d.amounts[side]);
        c.strokeText(label, lx, y + s * 0.03);
        c.fillStyle = COLORS[side];
        c.fillText(label, lx, y + s * 0.03);
      }
    };
  }
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}
