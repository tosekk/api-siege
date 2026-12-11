// The match log (design/match-log/, notes.md, direction "Column").
// One MatchLog per place on a page. Each lane is a list in that place: newest on top, at most `max` lines.
// A line's look depends only on its age (server time now minus the line's time), recomputed every frame,
// so the 4 state messages a second never restart a fade, and nothing ever flashes: lines only fade and slide.
// Big lines stay 30 s, small ones 15 s; the server sends only the lines this screen may show (LOG_RULES).
import { Art, artReady, drawFrame, heroCanvas, heroKey, phaseOf } from "/static/js/art.js";
import { fmtTime, esc } from "/static/js/map.js";

export const T = {
  life: { big: 30, small: 15 },  // s from coming in to the start of the fade-out
  room: 0.35,       // the lines already there slide aside (ease-out)
  inDelay: 0.1,     // then the new line fades in (ease-in-out) and slides 24 px (ease-out)
  in: 0.45,
  slide: 24,
  out: 1.2,         // fade-out in place (ease-in-out)
  collapse: 0.4,    // then the gap closes (ease-in-out)
  replace: 0.3,     // one-line lanes (the grid): the old line fades out this fast, then the new one comes in
  gapIn: 1.0,       // lines that come together enter 1 s apart in the same lane (fewer slides of text over text)
};

const clamp = (x) => Math.max(0, Math.min(1, x));
const prog = (t, s, d) => clamp((t - s) / d);
const easeOut = (k) => 1 - Math.pow(1 - k, 3);
const easeInOut = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

let still = false;     // teacher's "Animations off": no slides (fades stay)
export function setLogStill(on) { still = !!on; }

const all = new Set();
function frame() {
  for (const log of all) log.paint();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

export class MatchLog {
  // lanes: [{ el, max, filter(line), inline, replace }]
  constructor(lanes) {
    this.lanes = lanes.map((l) => ({ max: 5, filter: () => true, inline: false, replace: false, ...l,
      nodes: new Map(), known: new Map(), seen: new Set(), plan: [] }));
    this.offset = 0;
    all.add(this);
  }

  // feed: the lines from the server; match: the match snapshot (players, clock); me: the student's id or null
  update(feed, match, me = null) {
    if (!match) feed = [];
    if ((match?.id || null) !== this.matchId) {        // line ids count from 1 in every match: start over
      this.matchId = match?.id || null;
      for (const lane of this.lanes) { for (const n of lane.nodes.values()) n.el.remove(); lane.nodes.clear(); lane.known.clear(); lane.seen.clear(); }
    }
    this.offset = match ? match.now - Date.now() / 1000 : this.offset;
    this.endsAt = match?.ends_at || null;
    const who = {};
    for (const k of ["A", "B"]) for (const p of match?.teams?.[k]?.members || []) who[p.id] = { ...p, team: k };
    this.who = who;
    this.me = me;
    // A lane keeps every line it has seen until its fade-out is over, even when the server stops sending it,
    // so a line never vanishes in one frame. When it comes in is fixed the first time it is seen.
    for (const lane of this.lanes) {
      // (`seen`: a line that has faded out is never taken in again, though the server sends it a little longer)
      for (const e of feed) if (!lane.seen.has(e.id) && lane.filter(e)) { lane.seen.add(e.id); admit(lane, { ...e }); }
      lane.plan = plan(lane);
    }
  }

  paint() {
    const now = Date.now() / 1000 + this.offset;
    for (const lane of this.lanes) {
      if (!lane.el.isConnected) continue;
      const keep = new Set();
      let off = 0;
      for (let i = lane.plan.length - 1; i >= 0; i--) {
        const e = lane.plan[i];
        const st = stateOf(e, now);
        if (!st) { lane.known.delete(e.id); continue; }
        keep.add(e.id);
        let n = lane.nodes.get(e.id);
        if (!n) { n = this.make(e, lane); lane.nodes.set(e.id, n); }
        if (!n.h) n.h = n.el.offsetHeight;
        const gap = lane.inline ? 4 : 8;
        const dx = still ? 0 : st.slide * T.slide;
        n.el.style.transform = `translate(${dx.toFixed(1)}px, ${lane.replace ? 0 : off.toFixed(1)}px)`;
        n.el.style.opacity = st.alpha.toFixed(3);
        n.el.style.visibility = st.alpha > 0.001 ? "visible" : "hidden";
        off += (n.h + gap) * st.presence;
      }
      for (const [id, n] of lane.nodes) if (!keep.has(id)) { n.el.remove(); lane.nodes.delete(id); }
    }
  }

  make(e, lane) {
    const p = e.pid ? this.who[e.pid] : null;
    const team = p ? p.team : e.team;
    const el = document.createElement("div");
    el.className = `lg-card ${team || "N"} ${e.level}${lane.inline ? " inline" : ""}${this.me && (e.pid === this.me || e.pid2 === this.me) ? " mine" : ""}`;
    el.style.opacity = "0";
    const name = p ? p.name : e.name || "";
    const tone = e.kind === "fail" ? "fail" : ["poach", "poach_open", "fortress"].includes(e.kind) ? "gold" : "";
    const clock = this.endsAt ? fmtTime(Math.max(0, this.endsAt - e.t)) : "";
    // in a card a long path may break before a "/"; a one-line card never breaks (Chrome breaks at <wbr> even in nowrap)
    const msg = lane.inline ? esc(e.msg || e.text || "") : esc(e.msg || e.text || "").replace(/\//g, "<wbr>/");
    const ico = p ? `<div class="lg-ico">${heroCanvas(p.hero, team, { key: "log-" + e.id, phase: phaseOf(e.pid) })}</div>`
      : `<div class="lg-ico"><canvas class="lg-bld" data-icon="${esc(e.icon || "")}" data-team="${team || ""}"></canvas></div>`;
    el.innerHTML = lane.inline
      ? `${ico}<span class="lg-name">${esc(name)}</span><span class="lg-msg ${tone}">${msg}</span><span class="lg-time">${clock}</span>`
      : `${ico}<div class="lg-body"><div class="lg-head"><span class="lg-name">${esc(name)}</span><span class="lg-time">${clock}</span></div><div class="lg-msg ${tone}">${msg}</div></div>`;
    lane.el.appendChild(el);
    const bld = el.querySelector("canvas.lg-bld");
    if (bld) artReady.then(() => drawIcon(bld));
    return { el, h: 0 };
  }
}

// A new line: when it comes in (server seconds), fixed once. In a one-line lane it also cuts the line before it.
function admit(lane, e) {
  let last = -Infinity, prev = null;
  for (const x of lane.known.values()) if (x.in > last) { last = x.in; prev = x; }
  e.in = Math.max(e.t, last + T.gapIn);
  if (lane.replace && prev && prev.cutAt == null && e.t < prev.in + T.life[prev.level] + T.out) {
    prev.cutAt = Math.max(prev.in, e.t);
    e.in = Math.max(e.in, prev.cutAt + T.replace);
  }
  lane.known.set(e.id, e);
}

// When each line starts to fade: its life is over, a one-line lane cut it, or `max` newer lines came in.
function plan(lane) {
  const vis = [...lane.known.values()].sort((a, b) => a.in - b.in || a.id - b.id);
  vis.forEach((e, i) => {
    e.outAt = e.in + T.life[e.level];
    e.outDur = T.out;
    if (e.cutAt != null && e.cutAt < e.outAt) { e.outAt = e.cutAt; e.outDur = T.replace; }
    const n = vis[i + lane.max];
    if (n && n.in < e.outAt) e.outAt = n.in;
  });
  return vis;
}

function stateOf(e, now) {
  if (now < e.in) return { alpha: 0, slide: 1, presence: 0 };
  const kIn = prog(now, e.in + T.inDelay, T.in);
  const kRoom = prog(now, e.in, T.room);
  const kOut = prog(now, e.outAt, e.outDur);
  const kCol = prog(now, e.outAt + e.outDur, T.collapse);
  if (kCol >= 1) return null;
  return { alpha: easeInOut(kIn) * (1 - easeInOut(kOut)), slide: 1 - easeOut(kIn), presence: easeOut(kRoom) * (1 - easeInOut(kCol)) };
}

// Icons of lines without a student, drawn once: the team's castle or tower, or two warriors for a clash.
function drawIcon(cv) {
  const w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) { requestAnimationFrame(() => drawIcon(cv)); return; }
  const dpr = window.devicePixelRatio || 1;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const c = cv.getContext("2d");
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.imageSmoothingEnabled = false;
  const icon = cv.dataset.icon, team = cv.dataset.team;
  if (icon === "clash") {
    const s = (h / 125) * 1.25;
    drawFrame(c, heroKey("warrior", "idle", "A"), 0, Math.round(w * 0.3), Math.round(h * 0.88), s);
    drawFrame(c, heroKey("warrior", "idle", "B"), 0, Math.round(w * 0.7), Math.round(h * 0.88), s, { flip: true });
    return;
  }
  const key = `bld.${icon || "tower"}.${team === "B" ? "red" : team === "A" ? "blue" : "black"}`;
  const a = Art.anims[key];
  if (!a) return;
  const [, , fw, fh, ox, oy] = a.frames[0];
  const s = Math.min((w * 0.86) / fw, (h * 0.86) / fh);
  drawFrame(c, key, 0, Math.round(w / 2), Math.round(h * 0.93), s, { anchor: [ox + fw / 2, oy + fh] });
}
