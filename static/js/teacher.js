import { MapView, COLORS, fmtTime, esc } from "/static/js/map.js";
import { DuelStage, heroCanvas, setHtmlKeepHeroes, setIconsStill } from "/static/js/art.js";
import { Banner, bannerItem, DuelIntro, GridCard, ReportScreen, artUiReady, paintSlate } from "/static/js/endfx.js";
import { MatchLog, setLogStill } from "/static/js/log.js";

const $ = (id) => document.getElementById(id);
let key = sessionStorage.getItem("siege_key") || new URLSearchParams(location.search).get("key");
if (!key) key = prompt("Teacher key (printed when the server starts):") || "";
sessionStorage.setItem("siege_key", key);
if (location.search) history.replaceState(null, "", "/teacher");
$("export").href = "/api/export.csv?key=" + encodeURIComponent(key);

let ws, rid = 0, S = null, rows = [], offset = 0, CONF = {};
const views = new Map();     // match id -> {el, map}
let watching = null;
let focus = null;            // match id shown alone (clicked in the grid), or null for all matches
let tasks = {};

fetch("/api/content").then((r) => r.json()).then((c) => { for (const t of c.tasks) tasks[t.id] = t; });

function connect() {
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws/teacher?key=${encodeURIComponent(key)}`);
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.type === "state") onState(m);
    if (m.type === "board") { rows = m.rows; CONF = m.config || CONF; renderRoster(); renderLobby(); }
    if (m.type === "reply" && m.error) alert(m.error);
  };
  ws.onclose = (e) => {
    if (e.code === 4003) {
      sessionStorage.removeItem("siege_key");
      $("empty").innerHTML = "<b>Wrong teacher key.</b> Open the teacher link that <code>run.sh</code> printed (it ends in <code>?key=...</code>), or reload and type the key.";
      $("empty").classList.add("bad-key");
      $("round-label").textContent = "Not connected";
      alert("Wrong teacher key. Open the link that run.sh printed, or reload and type the key.");
      return;
    }
    setTimeout(connect, 1500);
  };
}
const cmd = (msg) => ws.send(JSON.stringify({ ...msg, rid: ++rid }));

$("btn-form").onclick = () => {
  if (S && S.round_status === "running" && !confirm("A round is running. Form new teams anyway?")) return;
  cmd({ type: "form" });
};
$("btn-start").onclick = () => cmd({ type: "start", minutes: Number($("minutes").value) });
$("btn-end").onclick = () => { if (confirm("End the round now?")) cmd({ type: "end" }); };
// the student list on the left can be folded away (remembered on this PC)
function setSide(open) {
  document.body.classList.toggle("side-off", !open);
  $("btn-side").title = open ? "Hide the student list" : "Show the student list";
  try { localStorage.setItem("siege_side", open ? "1" : "0"); } catch (e) { /* private window */ }
}
$("btn-side").onclick = () => setSide(document.body.classList.contains("side-off"));
try { setSide(localStorage.getItem("siege_side") !== "0"); } catch (e) { setSide(true); }

$("btn-proj").onclick = () => {
  document.body.classList.toggle("projector");
  $("btn-proj").textContent = document.body.classList.contains("projector") ? "Teacher mode" : "Projector mode";
};
function closeWatch() { watching = null; cmd({ type: "watch", pid: null }); $("watch").classList.add("hidden"); }
$("watch-close").onclick = closeWatch;

function renderRoster() {
  const groups = [...new Set(rows.map((r) => r.group))];
  let html = "";
  for (const g of groups) {
    html += `<tr><td colspan="5" class="muted small" style="padding-top:8px">${esc(g)}</td></tr>`;
    for (const r of rows.filter((x) => x.group === g).sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name))) {
      html += `<tr><td><span class="dot ${r.online ? "on" : ""}"></span></td><td>${esc(r.name)}</td>` +
        `<td title="points, bonus per lesson">${r.points} <span class="muted">(+${r.bonus})</span></td>` +
        `<td><button class="link small" data-out="${r.id}">${r.out ? "<b>out</b>" : "in"}</button></td>` +
        `<td><button class="link small" data-kick="${r.id}" title="log this name out">x</button></td></tr>`;
    }
  }
  $("roster").innerHTML = html;
  $("online-count").textContent = `${rows.filter((r) => r.online).length} online`;
}
$("roster").onclick = (e) => {
  const out = e.target.closest("[data-out]"), kick = e.target.closest("[data-kick]");
  if (out) cmd({ type: "sit_out", pid: out.dataset.out });
  if (kick && confirm("Log this student out? They can log in again.")) cmd({ type: "kick", pid: kick.dataset.kick });
};

function onState(m) {
  S = m;
  $("round-label").textContent = m.round ? `Round ${m.round}, ${m.round_status}` : "No round yet";
  const host = $("maps");
  const ids = m.matches.map((x) => x.id);
  for (const [id, v] of views) if (!ids.includes(id)) { v.el.remove(); views.delete(id); }
  if (focus && !ids.includes(focus)) focus = null;
  for (const match of m.matches) {
    let v = views.get(match.id);
    if (!v) {
      const el = document.createElement("div");
      el.className = "t-map";
      el.innerHTML = `<h3><button class="back link hidden">&larr; All matches</button><span class="mid"></span><span class="lg-line"></span><span class="grow"></span><span class="score"></span></h3><div class="canvas-box"><div class="map-holder"><canvas></canvas></div><div class="feed"><div class="lg-lane big"></div><div class="lg-lane small"></div></div><div class="duel-cards"></div><div class="t-mvp hidden"></div><div class="vs-splash hidden"></div></div><div class="teams"></div>`;
      host.appendChild(el);
      v = { el, map: new MapView(el.querySelector(".map-holder canvas")), queue: [], showing: false, cards: new Map(), seen: new Set(),
            // the match log: a column on the right of an opened map (big lines on top, builds in slim lines at
            // the bottom, so builds never push a big line out); one big line in the title bar in the grid
            log: new MatchLog([
              { el: el.querySelector(".feed .lg-lane.big"), max: 6, filter: (e) => e.level === "big" },
              { el: el.querySelector(".feed .lg-lane.small"), max: 2, filter: (e) => e.level === "small" },
            ]),
            line: new MatchLog([{ el: el.querySelector("h3 .lg-line"), max: 1, inline: true, replace: true, filter: (e) => e.level === "big" }]) };
      el.querySelector(".teams").onclick = (e) => {
        const w = e.target.closest("[data-pid]");
        if (!w) return;
        if (watching === w.dataset.pid && !$("watch").classList.contains("hidden")) return closeWatch();   // the same hero again: close
        watching = w.dataset.pid; cmd({ type: "watch", pid: watching }); $("watch").classList.remove("hidden");
      };
      el.querySelector(".teams").onchange = (e) => {
        const mv = e.target.closest("[data-move]");
        if (!mv) return;
        const [mid, team] = mv.value.split("|");
        cmd({ type: "move", pid: mv.dataset.move, match: mid, team });
      };
      const open = () => { if (!focus && S.matches.length > 1) { focus = match.id; applyFocus(); } };
      el.querySelector("h3").onclick = open;
      el.querySelector(".canvas-box").onclick = open;
      el.querySelector(".back").onclick = (e) => { e.stopPropagation(); focus = null; applyFocus(); };
      views.set(match.id, v);
    }
    v.map.setMatch(match);
    offset = match.now - Date.now() / 1000;
    const own = (k) => match.buildings.filter((b) => b.owner === k).length;
    v.el.querySelector(".mid").textContent = `${match.id} (${match.status})`;
    v.el.querySelector(".score").innerHTML = `<span style="color:${COLORS.A}">${match.teams.A.name} ${own("A")}</span> : <span style="color:${COLORS.B}">${own("B")} ${match.teams.B.name}</span>`;
    v.log.update(match.feed, match);
    v.line.update(match.feed, match);
    setHtml(v.el.querySelector(".teams"), ["A", "B"].map((k) => teamHtml(match, k, m)).join(""));
    fillDoing(v.el.querySelector(".teams"));
    renderResult(v, match);
    takeAnnouncements(v, match);
    renderDuelCards(v, match);
  }
  applyFocus();
  firstState = false;
  $("empty").classList.toggle("hidden", m.matches.length > 0);
  renderLobby();
  renderSitters(m);
  if (watching && m.watch && m.watch.pid === watching) renderWatch(m.watch, m);
}

// Several matches: a grid of maps; click one to see it alone, "All matches" or Esc goes back.
function applyFocus() {
  const host = $("maps");
  const multi = (S?.matches.length || 0) > 1;
  if (!multi) focus = null;
  host.classList.toggle("multi", multi && !focus);
  host.style.gridTemplateColumns = multi && !focus ? "1fr 1fr" : "1fr";
  for (const [id, v] of views) {
    const match = S?.matches.find((x) => x.id === id);
    if (match) renderResult(v, match);
    v.el.classList.toggle("hidden", !!focus && id !== focus);
    v.el.querySelector(".back").classList.toggle("hidden", focus !== id);
  }
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && focus) { focus = null; applyFocus(); } });

// An ended match: a darkened map with the win card (endfx.js GridCard) in the grid. An opened match (focus, or
// the only match) gets the animated game report instead. Each plays once per match, then shows its last frame;
// "Animations off" skips to the end. Opening a match fades the card out under the report; Esc back to the grid
// fades its last frame in again.
function renderResult(v, match) {
  const el = v.el.querySelector(".t-mvp");
  const show = match.status === "ended" && match.result;
  const single = (S?.matches.length || 0) <= 1;
  const full = !!(show && (focus === match.id || single) && match.result.report);
  // .t-mvp is the dim layer under the card and the report, so opening a match never brightens the map
  el.classList.toggle("hidden", !show);
  if (show && !v.resultShown) {           // fade the dim layer in once; showing the view again never replays it
    v.resultShown = true;
    el.style.opacity = "0";
    requestAnimationFrame(() => requestAnimationFrame(() => { el.style.opacity = ""; }));
    v.queue.length = 0;                   // the win card says who won: a line still on screen fades out
    if (v.banner) v.banner.stop(() => nextLine(v));
  }
  if (!show) v.resultShown = false;
  if (full) {
    // over the whole match panel below its title bar (map and hero strip), so the map never changes size
    v.report ||= new ReportScreen(v.el);
    v.report.el.style.top = v.el.querySelector("h3").offsetHeight + "px";
    v.report.show(match, { still: !iconsOn });
  } else if (v.report) v.report.hide();
  if (show && !full) {
    v.card ||= new GridCard(v.el.querySelector(".canvas-box"));
    v.card.show(match, { still: !iconsOn });
  } else if (v.card) v.card.hide();
}

function renderSitters(m) {
  const el = $("sitters");
  const list = m.unassigned || [];
  if (!m.round || !list.length || m.round_status === "ended") { el.classList.add("hidden"); return; }
  const setup = m.matches.some((x) => x.status === "setup");
  const opts = m.matches.flatMap((mm) => ["A", "B"].map((kk) => `<option value="${mm.id}|${kk}">${mm.id} ${mm.teams[kk].name}</option>`)).join("");
  const who = (x) => esc(x.name) + (setup ? ` <select data-move="${x.id}" class="small controls"><option value="">move to...</option>${opts}</select>` : "");
  const rot = list.filter((x) => x.rotation), late = list.filter((x) => !x.rotation);
  let html = "";
  if (rot.length) html += `<b>Sitting out this round:</b> ${rot.map(who).join(", ")}. <span class="muted">They play the next round.</span> `;
  if (late.length) html += `<span class="muted">Not in a team (logged in after the draw):</span> ${late.map(who).join(", ")}`;
  setHtml(el, html);
  el.classList.remove("hidden");
}
$("sitters").onchange = (e) => {
  const mv = e.target.closest("[data-move]");
  if (!mv || !mv.value) return;
  const [mid, team] = mv.value.split("|");
  cmd({ type: "move", pid: mv.dataset.move, match: mid, team });
};

// ------------------------------------------------------------------ announcer and sound (projector only)
let firstState = true;
let lastSeq = 0;
function takeAnnouncements(v, match) {
  const fresh = (match.announce || []).filter((a) => a.seq > lastSeq);
  for (const a of match.announce || []) lastSeq = Math.max(lastSeq, a.seq);
  if (firstState) return;                    // do not replay what happened before the page opened
  for (const a of fresh) {
    if (a.kind === "countdown") { versus(v, match, a.at); continue; }
    Sound.play(a.kind);
    if (match.status === "ended") continue;   // sound only: no big line over the win card
    if (a.kind === "duel") { duelSplash(v, a); continue; }
    // a clash or a duel call: sound only. Round over: sound only too, the win card and the report say who won
    if (!a.text || a.kind === "round_over") continue;
    say(v, bannerItem(a));
  }
}

function say(v, item) {
  v.queue.push(item);
  if (!v.showing) nextLine(v);
}
// One banner at a time at the top of the map (endfx.js Banner: a ribbon in the team's colour, like the win
// screens). Each fades in, holds and fades out before the next; with a queue they get shorter, never faster.
// Photosensitivity: fades and short slides only, and "Animations off" turns them into plain fades.
function nextLine(v) {
  const item = v.queue.shift();
  if (!item) { v.showing = false; return; }
  v.showing = true;
  v.banner ||= new Banner(v.el.querySelector(".canvas-box"));
  v.banner.play(item, v.queue.length > 1 ? 2000 : 3000, { still: !iconsOn, done: () => nextLine(v) });
}
// The versus splash: the two teams' heroes on a diagonal split while the round counts down.
function versus(v, match, at) {
  const el = v.el.querySelector(".vs-splash");
  const half = (k) => `<div class="vs-half vs-${k}"><div class="vs-team">${esc(match.teams[k].name)}</div><div class="vs-heroes">` +
    match.teams[k].members.map((p) => `<div class="vs-hero">${heroCanvas(p.hero, k, { flip: k === "B" })}<span>${esc(p.name)}</span></div>`).join("") +
    "</div></div>";
  el.innerHTML = half("A") + half("B") + '<div class="vs-line"></div><div class="vs-mark">VS</div><div class="vs-count"></div>';
  el.classList.remove("hidden", "out");
  const count = el.querySelector(".vs-count");
  const nowS = Date.now() / 1000 + offset;
  const n = CONF.countdown || 5;
  const steps = [...Array(n).keys()].map((i) => [String(n - i), at - (n - i)]).concat([["GO!", at]]);
  for (const [label, when] of steps) {
    const ms = (when - nowS) * 1000;
    if (ms < -500) continue;
    setTimeout(() => {
      count.textContent = label;
      count.classList.remove("pop"); void count.offsetWidth; count.classList.add("pop");
      if (v === views.values().next().value) Sound.play(label === "GO!" ? "go" : "count");   // one sound for all maps
      if (label === "GO!") {
        setTimeout(() => el.classList.add("out"), 700);
        setTimeout(() => { el.classList.add("hidden"); el.innerHTML = ""; }, 1300);
      }
    }, Math.max(0, ms));
  }
}

// The duel splash: the two fighters face each other for a moment, then the duel card takes over.
// Drawn by endfx.js DuelIntro in the style of the win screens: the heroes under a yellow "Duel" ribbon.
function duelSplash(v, a) {
  v.duel ||= new DuelIntro(v.el.querySelector(".canvas-box"));
  const f = a.fighters || {};
  v.duel.play(a.duel || a.seq, {
    heroes: { A: f.A?.hero, B: f.B?.hero }, names: { A: f.A?.name || "", B: f.B?.name || "" },
    amounts: { A: a.amounts?.A ?? 0, B: a.amounts?.B ?? 0 }, sub: `First to ${CONF.duel_win || 3} right answers`,
  }, (CONF.duel_intro || 3) * 1000, { still: !iconsOn });
}

// Live duels on the projector: both heroes, the score, the question number and the clock.
function renderDuelCards(v, match) {
  const host = v.el.querySelector(".duel-cards");
  const nowS = Date.now() / 1000 + offset;
  const live = (match.duels || []).filter((d) => d.phase === "fight" || d.phase === "call" || (d.phase === "done" && nowS - d.ended_at < 4));
  for (const [id, card] of v.cards) if (!live.some((d) => d.id === id)) { card.el.remove(); v.cards.delete(id); }
  for (const d of live) {
    let card = v.cards.get(d.id);
    if (!card) {
      const el = document.createElement("div");
      el.className = "dcard";
      el.innerHTML = '<canvas class="dpanel"></canvas><canvas class="dstage"></canvas><div class="drow"><b class="dA"></b><span class="dscore"></span><b class="dB"></b></div><div class="dinfo"></div>';
      host.appendChild(el);
      // the report's slate panel behind the card (painted again only when the card changes size)
      const panel = el.querySelector(".dpanel");
      artUiReady.then(() => paintSlate(panel));
      new ResizeObserver(() => paintSlate(panel)).observe(el);
      card = { el, stage: new DuelStage(el.querySelector("canvas.dstage")) };
      for (const e of d.events) v.seen.add(d.id + ":" + e.seq);
      v.cards.set(d.id, card);
    }
    const name = (k) => d.fighters[k]?.name || "...";
    card.stage.set({ A: d.fighters.A?.hero || d.heroes.A, B: d.fighters.B?.hero || d.heroes.B }, d.phase === "done" ? d.winner : null);
    card.el.querySelector(".dA").textContent = name("A");
    card.el.querySelector(".dB").textContent = name("B");
    card.el.querySelector(".dA").style.color = COLORS.A;
    card.el.querySelector(".dB").style.color = COLORS.B;
    card.el.querySelector(".dscore").textContent = `${d.score.A} : ${d.score.B}`;
    let info;
    if (d.phase === "call") info = `Clash, ${d.amounts.A} against ${d.amounts.B}: who steps up? ${Math.max(0, Math.ceil(d.call_until - nowS))} s`;
    else if (d.phase === "done") info = `${name(d.winner)} wins the duel!`;
    else if (d.q_until) info = `Question ${d.qi + 1} of ${d.n}, ${Math.max(0, Math.ceil(d.q_until - nowS))} s` +
      (d.answered.A || d.answered.B ? `. Answered: ${["A", "B"].filter((k) => d.answered[k]).map(name).join(", ")}` : "");
    else if (d.qi >= 0) {                       // between questions: who was right on the last one
      const said = { A: "no answer", B: "no answer" };
      for (const e of d.events) if (e.qi === d.qi) said[e.side] = e.right ? "right" : e.answered ? "wrong" : "no answer";
      info = `Question ${d.qi + 1}: ${name("A")} ${said.A}, ${name("B")} ${said.B}`;
    } else info = `${d.amounts.A + d.amounts.B} soldiers at stake. Get ready...`;
    card.el.querySelector(".dinfo").textContent = info;
    const both = {};
    for (const e of d.events) {
      const key = d.id + ":" + e.seq;
      if (v.seen.has(key)) continue;
      v.seen.add(key);
      if (!e.right) continue;
      both[e.qi] = (both[e.qi] || 0) + 1;
      card.stage.hit(e.side, (both[e.qi] - 1) * 0.7);
      setTimeout(() => Sound.play("hit"), ((both[e.qi] - 1) * 0.7 + 0.3) * 1000);
    }
  }
}

const lobbySeen = new Set();
// ------------------------------------------------------------------ hero lobby (before the first round)
function renderLobby() {
  const el = $("empty");
  if (S && S.matches && S.matches.length) return;
  const online = rows.filter((r) => r.online);
  const picked = online.filter((r) => r.hero).length;
  // a card zooms in only the first time it appears; later redraws must not replay it (no flashing)
  const cards = online.map((r) => {
    const fresh = !lobbySeen.has(r.id);
    lobbySeen.add(r.id);
    return `<div class="lobby-card ${r.hero ? "" : "waiting"} ${fresh ? "fresh" : ""}">${heroCanvas(r.hero, "A", { key: "lobby-" + r.id })}<b>${esc(r.name)}</b></div>`;
  }).join("");
  setHtml(el, `<h2>Pick your hero</h2><p class="muted">${online.length ? `${picked} of ${online.length} online have picked. ` : ""}` +
    `Students log in on the lab PCs and pick a hero for the whole lesson; several can pick the same one. Then press "Form teams" (3 vs 3, the rest 2 vs 2).</p>` +
    `<div class="lobby-grid">${cards}</div>`);
}

const Sound = {
  ctx: null,
  muted: (() => { try { return localStorage.getItem("siege_mute") === "1"; } catch { return false; } })(),
  last: {},
  unlock() {
    try {
      if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === "suspended") this.ctx.resume();
    } catch { this.ctx = null; }
  },
  tone(freq, at, dur, { type = "sine", gain = 0.18, to = null } = {}) {
    const c = this.ctx, t0 = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(c.destination);
    o.start(t0); o.stop(t0 + dur + 0.05);
  },
  noise(at, dur, { gain = 0.25, freq = 800, q = 0.7, type = "lowpass", to = null } = {}) {
    const c = this.ctx, t0 = c.currentTime + at;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t0);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f).connect(g).connect(c.destination);
    src.start(t0); src.stop(t0 + dur);
  },
  play(kind) {
    if (this.muted || !this.ctx || this.ctx.state !== "running") return;
    const t = performance.now();
    if (this.last[kind] && t - this.last[kind] < 350) return;   // two maps, one event: one sound
    this.last[kind] = t;
    const T = (f, a, d, o) => this.tone(f, a, d, o), N = (a, d, o) => this.noise(a, d, o);
    switch (kind) {
      case "count": T(660, 0, 0.14, { type: "square", gain: 0.12 }); break;
      case "go": T(990, 0, 0.45, { type: "square", gain: 0.14 }); T(1320, 0.05, 0.4, { gain: 0.1 }); break;
      case "first_build": [523, 659, 784, 1046].forEach((f, i) => T(f, i * 0.08, 0.25, { type: "triangle" })); break;
      case "capture": N(0, 0.5, { gain: 0.4, freq: 900, to: 120 }); T(140, 0, 0.5, { gain: 0.3, to: 45 }); break;
      case "down": T(220, 0, 0.55, { type: "sawtooth", gain: 0.12, to: 90 }); T(233, 0, 0.55, { type: "sawtooth", gain: 0.08, to: 95 }); break;
      case "fortress": [392, 523, 659, 784].forEach((f, i) => T(f, i * 0.12, i === 3 ? 0.7 : 0.18, { type: "square", gain: 0.09 })); T(196, 0, 1.1, { type: "triangle", gain: 0.15 }); break;
      case "poach_open": N(0, 0.45, { gain: 0.2, type: "bandpass", freq: 400, to: 3000, q: 2 }); T(880, 0.3, 0.15, { gain: 0.08 }); break;
      case "poach": T(784, 0, 0.12, { type: "triangle" }); T(1046, 0.1, 0.12, { type: "triangle" }); T(1568, 0.2, 0.3, { type: "triangle" }); break;
      case "comeback": T(330, 0, 0.6, { type: "sawtooth", gain: 0.08, to: 660 }); [523, 659, 784].forEach((f) => T(f, 0.6, 0.6, { type: "triangle", gain: 0.1 })); break;
      case "last_minute": [0, 0.3, 0.6].forEach((a) => { T(880, a, 0.14, { type: "square", gain: 0.1 }); T(660, a + 0.15, 0.14, { type: "square", gain: 0.1 }); }); break;
      case "duel_call": T(220, 0, 0.5, { type: "sawtooth", gain: 0.08, to: 330 }); T(330, 0.45, 0.5, { type: "sawtooth", gain: 0.08 }); break;
      case "duel": N(0, 0.25, { gain: 0.35, type: "highpass", freq: 2500 }); [1568, 2093].forEach((f, i) => T(f, 0.02 + i * 0.03, 0.4, { type: "triangle", gain: 0.07 })); T(110, 0.3, 0.8, { type: "sawtooth", gain: 0.12, to: 55 }); break;
      case "duel_win": [523, 659, 784, 1046, 784, 1046].forEach((f, i) => T(f, i * 0.1, 0.22, { type: "square", gain: 0.08 })); break;
      case "clash": N(0, 0.18, { gain: 0.25, type: "highpass", freq: 1800 }); T(1200, 0, 0.2, { type: "triangle", gain: 0.05 }); break;
      case "hit": N(0, 0.12, { gain: 0.3, freq: 1200, to: 200 }); T(180, 0, 0.18, { type: "square", gain: 0.1, to: 80 }); break;
      case "round_over": [784, 659, 523].forEach((f, i) => T(f, i * 0.18, 0.3, { type: "square", gain: 0.09 })); [262, 330, 392, 523].forEach((f) => T(f, 0.6, 1.4, { type: "triangle", gain: 0.08 })); break;
      default: T(600, 0, 0.12);
    }
  },
};
// "Animations on / off": the hero icons in the strips and the lobby play or stand still (remembered on this PC)
let iconsOn = (() => { try { return localStorage.getItem("siege_icons") !== "0"; } catch { return true; } })();
const animLabel = () => { $("btn-anim").textContent = iconsOn ? "Animations on" : "Animations off"; setIconsStill(!iconsOn); setLogStill(!iconsOn); };
animLabel();
$("btn-anim").onclick = () => {
  iconsOn = !iconsOn;
  animLabel();
  try { localStorage.setItem("siege_icons", iconsOn ? "1" : "0"); } catch {}
};
const muteLabel = () => { $("btn-mute").textContent = Sound.muted ? "Sound off" : "Sound on"; };
muteLabel();
$("btn-mute").onclick = () => {
  Sound.muted = !Sound.muted;
  try { localStorage.setItem("siege_mute", Sound.muted ? "1" : "0"); } catch {}
  muteLabel();
  Sound.unlock();
  if (!Sound.muted) Sound.play("count");
};
const unlockAudio = () => { Sound.unlock(); if (Sound.ctx && Sound.ctx.state === "running") document.removeEventListener("pointerdown", unlockAudio); };
document.addEventListener("pointerdown", unlockAudio);

// Only touch the DOM when the content changed, so open dropdowns are not reset.
function fillDoing(el) {
  const t = Date.now() / 1000 + offset;
  for (const d of el.querySelectorAll(".doing[data-until] .left")) d.textContent = fmtTime(Number(d.parentElement.dataset.until) - t);
}

function setHtml(el, html) {
  setHtmlKeepHeroes(el, html);
}

function teamHtml(match, k, m) {
  const t = match.teams[k];
  const claimOf = (pid) => Object.entries(t.claims).find(([, c]) => c.pid === pid);
  const people = t.members.map((p) => {
    const c = claimOf(p.id);
    // the task title is part of the card; its countdown is filled in by fillDoing, so the hero canvas is not rebuilt every second
    // attacking (a duel, the Exam tower, a puzzle, an army on its way) is shown first; otherwise the task being built
    const doing = p.doing ? `<span class="doing atk">${esc(p.doing)}</span>`
      : c ? `<span class="doing muted" data-until="${c[1].until}">${esc(tasks[c[0]]?.title || c[0])} <span class="left"></span></span>` : `<span class="doing muted"></span>`;
    let mover = "";
    if (match.status === "setup") {
      const opts = m.matches.flatMap((mm) => ["A", "B"].map((kk) => `<option value="${mm.id}|${kk}" ${mm.id === match.id && kk === k ? "selected" : ""}>${mm.id} ${mm.teams[kk].name}</option>`)).join("");
      mover = ` <select data-move="${p.id}" class="small">${opts}</select>`;
    }
    const hero = heroCanvas(p.hero, k, { flip: k === "B", cls: "tm-hero", key: "tm-" + p.id, act: p.act || "idle" });
    return `<div class="who" data-pid="${p.id}" title="${esc(p.name)}">${hero}<div class="who-name"><span class="dot ${p.online ? "on" : ""}"></span> ${esc(p.name)} <span class="pts muted">${p.points ?? ""}</span></div>${doing}${mover}</div>`;
  }).join("");
  const built = t.passing.map((id) => `${id} <span class="muted">${esc(t.authors[id] || "")}</span>`).join(", ") || '<span class="muted">nothing built yet</span>';
  return `<div class="tm" style="border-color:${COLORS[k]}"><b style="color:${COLORS[k]}">${t.name}</b><div class="people">${people}</div><div class="small built" style="margin-top:4px">Built: ${built}</div></div>`;
}

function renderWatch(w, m) {
  $("watch-name").textContent = w.name;
  const d = w.draft;
  $("watch-item").textContent = d ? `${d.kind} ${d.id}${tasks[d.id] ? " " + tasks[d.id].title : ""}, ${Math.round(Date.now() / 1000 + offset - d.t)} s ago` : "no code typed yet";
  $("watch-code").textContent = d ? d.code : "";
  $("watch-flag").textContent = d && d.pasted ? `pasted ${d.pasted} characters` : "";
}

setInterval(() => {
  const running = S?.matches.find((x) => x.status === "running");
  $("clock").textContent = running ? fmtTime(running.ends_at - (Date.now() / 1000 + offset)) : "--:--";
}, 500);

connect();
