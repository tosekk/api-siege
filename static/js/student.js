import { MapView, COLORS, fmtTime, esc } from "/static/js/map.js";
import { DuelStage, HEROES, HERO_NAME, heroCanvas } from "/static/js/art.js";
import { EndScreen } from "/static/js/endfx.js";
import { MatchLog } from "/static/js/log.js";

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

let token = store.get("siege_token");
let ws = null, rid = 0;
const waiting = new Map();
let C = null;                 // /api/content
let S = { match: null, team: null, points: 0, round_status: "lobby" };
let me = null;
let work = null;              // {kind: "task", id} | {kind: "puzzle", building, puzzle}
let quiz = null;
let offset = 0;
const TASKS = {};

// ------------------------------------------------------------------ login
async function showLogin(msg = "") {
  $("login").classList.remove("hidden");
  $("game").classList.add("hidden");
  $("login-msg").textContent = msg;
  const roster = await (await fetch("/api/roster")).json();
  const groups = [...new Set(roster.map((r) => r.group))];
  const pick = (g) => {
    $("groups").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.g === g));
    $("names").innerHTML = roster.filter((r) => r.group === g)
      .map((r) => `<button data-id="${esc(r.id)}">${esc(r.name)}</button>`).join("");
  };
  $("groups").innerHTML = groups.map((g) => `<button data-g="${esc(g)}">${esc(g)}</button>`).join("");
  $("groups").onclick = (e) => { if (e.target.dataset.g) pick(e.target.dataset.g); };
  pick(groups[0]);
  $("names").onclick = async (e) => {
    const id = e.target.dataset.id;
    if (!id) return;
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    const body = await r.json();
    if (!r.ok) { $("login-msg").textContent = body.detail || "Could not log in"; return; }
    token = body.token;
    store.set("siege_token", token);
    start();
  };
}

// ------------------------------------------------------------------ socket
function connect() {
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws?token=${encodeURIComponent(token)}`);
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = (e) => {
    if (e.code === 4001 || e.code === 4010) { store.del("siege_token"); showLogin(e.code === 4010 ? "The teacher logged you out." : ""); return; }
    if (e.code === 4009) { showLogin("This name is already open on another computer."); return; }
    setTimeout(connect, 1500);
  };
}

function send(msg) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); }
function ask(msg) {
  return new Promise((resolve) => {
    msg.rid = ++rid;
    waiting.set(msg.rid, resolve);
    send(msg);
    setTimeout(() => { if (waiting.has(msg.rid)) { waiting.delete(msg.rid); resolve({ ok: false, why: "no answer from the server" }); } }, 60000);
  });
}

function onMessage(m) {
  if (m.type === "reply") { const f = waiting.get(m.rid); if (f) { waiting.delete(m.rid); f(m); } return; }
  if (m.type === "me") {
    me = m; $("me-name").textContent = m.name; $("me-points").textContent = m.points;
    $("me-hero").dataset.hero = m.hero || "";
    if (!m.hero) showHeroPick(); else $("heropick").classList.add("hidden");
    return;
  }
  if (m.type === "state") return onState(m);
  if (m.type === "duel_q") return onDuelQ(m);
  if (m.type === "duel_r") return onDuelR(m);
  if (m.type === "duel_end") return onDuelEnd(m);
  if (m.type === "claim_lost") { if (work && work.kind === "task" && work.id === m.task) outLine(m.why === "round" ? "The round is over." : "Time is up: the task went back to the board.", "bad"); return; }
  if (m.type === "quiz_result") return onQuizResult(m);
}

// ------------------------------------------------------------------ state
const map = new MapView($("map"), { onClick: onMapClick });
// The match log under the map: big lines of both teams (2 at most), then this team's small lines (3 at most),
// in two fixed places so small lines never push a big one out.
const log = new MatchLog([
  { el: document.querySelector("#feed .lg-zone.big"), max: 2, inline: true, filter: (e) => e.level === "big" },
  { el: document.querySelector("#feed .lg-zone.small"), max: 3, inline: true, filter: (e) => e.level === "small" },
]);
// victory / defeat / draw over the map and the task panel; plays once per match (endfx.js)
const endfx = new EndScreen(document.querySelector("main.layout"));

function onState(m) {
  const prevPassing = S.match ? JSON.stringify(S.match.teams[S.team]?.passing) : "";
  S = m;
  $("me-points").textContent = m.points;
  map.myTeam = m.team;
  map.setMatch(m.match || null);
  if (m.match) offset = m.match.now - Date.now() / 1000;
  const team = m.team;
  const pill = $("me-team");
  if (team && m.match) {
    pill.textContent = m.match.teams[team].name;
    pill.style.background = COLORS[team];
  } else { pill.textContent = ""; pill.style.background = "transparent"; }

  // overlay
  const ov = $("wait");
  $("mvp").innerHTML = "";
  $("rules").classList.remove("hidden");
  if (!m.match && m.sitting_out) {
    ov.classList.remove("hidden");
    $("wait-title").textContent = "You sit out this round";
    $("wait-text").textContent = "Teams are exactly 3, so someone waits each round. You play in the next one. Your points so far: " + m.points + ".";
  } else if (!m.match) {
    ov.classList.remove("hidden");
    $("wait-title").textContent = "Waiting for the round";
    $("wait-text").textContent = "The teacher will put you in a team. Your points so far: " + m.points + ".";
  } else if (m.match.status === "countdown") {
    ov.classList.remove("hidden");
    $("wait-title").textContent = "Get ready: " + Math.max(1, Math.ceil(m.match.started_at - m.match.now));
    $("wait-text").textContent = "You are in team " + m.match.teams[team].name + ".";
  } else if (m.match.status === "setup") {
    ov.classList.remove("hidden");
    const t = m.match.teams[team];
    $("wait-title").textContent = `You are in team ${t.name}`;
    $("wait-text").textContent = "With " + t.members.map((x) => x.name).join(", ") + ". The round starts soon.";
  } else if (m.match.status === "ended" && m.match.result && team) {
    ov.classList.add("hidden");
    endfx.show(m.match, team, me, m.points, mvpHtml(m.match.result.mvp));
  } else ov.classList.add("hidden");
  if (!(m.match && m.match.status === "ended" && m.match.result && team) && !endfx.el.classList.contains("hidden")) endfx.hide();

  // feed
  log.update(m.match?.feed || [], m.match || null, me?.id || null);
  $("me-hero").dataset.team = team || "A";
  renderTasks();
  renderTowers();
  renderDuels(m);
  if (work) refreshWorkHead();
  const nowPassing = m.match ? JSON.stringify(m.match.teams[team]?.passing) : "";
  if (nowPassing !== prevPassing && !$("tab-code").classList.contains("hidden")) loadTeamCode();
}

function mvpHtml(list) {
  if (!list || !list.length) return "";
  return '<div class="mvp-list">' + list.map((x) => `<div class="mvp-row"><span class="mvp-title">${esc(x.title)}</span>` +
    `<b style="color:${COLORS[x.team] || "inherit"}">${esc(x.name)}</b><span class="muted">${esc(x.text)}</span></div>`).join("") + "</div>";
}

setInterval(() => {
  const m = S.match;
  $("clock").textContent = m && m.status === "running" ? fmtTime(m.ends_at - (Date.now() / 1000 + offset)) : "--:--";
  if (work) refreshWorkHead();
  if (quiz && quiz.until) $("quiz-timer").textContent = fmtTime(quiz.until - (Date.now() / 1000 + offset));
}, 500);

function myTeam() { return S.match && S.team ? S.match.teams[S.team] : null; }
function serverNow() { return Date.now() / 1000 + offset; }

// ------------------------------------------------------------------ map
function onMapClick(b) {
  if (!S.match || S.match.status !== "running") return;
  if (!b) { map.selected = null; return; }
  if (map.selected && map.selected !== b.id) {
    send({ type: "send", from: map.selected, to: b.id });
    map.selected = null;
    return;
  }
  if (b.owner === S.team) { map.selected = b.id; return; }
  if (b.kind === "puzzle" || b.kind === "exam") openTower(b.id);
}

// ------------------------------------------------------------------ tasks tab
function renderTasks() {
  const team = myTeam();
  const host = $("task-list");
  if (!C) return;
  if (!team) { host.innerHTML = '<p class="muted">Tasks appear when you are in a team.</p>'; return; }
  const groups = { users: "users server", rooms: "rooms server", messages: "messages server" };
  let html = `<p class="muted small">A built task adds soldiers per minute to its server. A failed submit takes that server down for ${C.config.fail_pause} s. Start with the foundations: they unlock the other tasks.</p>`;
  for (const g of Object.keys(groups)) {
    const all = C.tasks.filter((x) => x.building === g);
    const done = all.filter((x) => team.passing.includes(x.id)).length;
    const fort = S.match.buildings.find((b) => b.id === `${S.team}-${g}`)?.fortress;
    html += `<div class="group-title">${groups[g]} <span class="${fort ? "fort-tag" : ""}">${fort ? "fortress" : `${done} of ${all.length} built`}</span></div>`;
    for (const t of all.sort((a, b) => (a.kind === "foundation" ? 0 : 1) - (b.kind === "foundation" ? 0 : 1) || a.tier - b.tier || a.order - b.order)) {
      const tier = C.tiers[t.tier];
      const claim = team.claims[t.id];
      const missing = t.needs.filter((n) => !team.passing.includes(n));
      const poachUntil = team.poach?.[t.id];
      const poachLeft = poachUntil ? poachUntil - serverNow() : 0;
      let cls = "", status = `+${tier.points} pts, +${tier.rate}/min, ${tier.minutes} min`;
      if (team.passing.includes(t.id)) { cls = "built"; status = "built by " + esc(team.authors[t.id] || ""); }
      else if (claim && claim.pid === me?.id) { cls = "mine" + (claim.poach ? " poach" : ""); status = (claim.poach ? "poaching, " : "yours, ") + fmtTime(claim.until - serverNow()) + " left"; }
      else if (claim) { cls = "taken"; status = esc(claim.name) + (claim.poach ? " is poaching it, " : " is on it, ") + fmtTime(claim.until - serverNow()); }
      else if (missing.length) { cls = "locked"; status = "needs " + missing.map((n) => esc(TASKS[n]?.title || n)).join(" and "); }
      if (!team.passing.includes(t.id) && !claim && poachLeft > 0) {
        cls += " poach";
        status = `POACH ${fmtTime(poachLeft)}: the other team ran out of time. Build it for +${C.config.poach_soldiers} soldiers and +${C.config.poach_points} pts. ` + status;
      }
      const label = t.kind === "foundation" ? "foundation" : `tier ${t.tier}`;
      // the list is redrawn several times a second: the glow takes its phase from the clock, so it never restarts
      const glow = cls.includes("poach") ? ` style="animation-delay:-${((Date.now() / 1000) % 2.4).toFixed(2)}s"` : "";
      html += `<div class="task ${cls}" data-task="${t.id}"${glow}><span class="tier">${label}</span><div class="grow"><div class="t">${esc(t.title)}</div><div class="meta">${status}</div></div></div>`;
    }
  }
  host.innerHTML = html;
}

$("task-list").onclick = (e) => {
  const el = e.target.closest(".task");
  if (el) openTask(el.dataset.task);
};

// ------------------------------------------------------------------ editor
const cm = CodeMirror($("editor"), {
  mode: "python", theme: "material-darker", lineNumbers: true, indentUnit: 4, tabSize: 4,
  indentWithTabs: false, matchBrackets: true,
  extraKeys: { Tab: (c) => c.replaceSelection("    ") },
});
let draftTimer = null;
cm.on("change", (c, ch) => {
  if (!work) return;
  const key = draftKey();
  store.set(key, c.getValue());
  if (ch.origin === "paste") {
    const text = ch.text.join("\n");
    send({ type: "paste", id: workId(), length: text.length, text });
  }
  clearTimeout(draftTimer);
  const kind = work.kind, id = workId();       // `work` may be gone when the timer fires
  draftTimer = setTimeout(() => send({ type: "draft", kind, id, code: c.getValue() }), 1200);
});

function workId() { return work.kind === "task" ? work.id : work.puzzle; }
function draftKey() { return `siege_draft:${me?.id}:${S.match?.id}:${work.kind}:${workId()}`; }

function showWork(on) {
  $("work").classList.toggle("hidden", !on);
  $("quiz").classList.add("hidden");
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("hidden", on || t.id !== "tab-" + currentTab));
  if (on) setTimeout(() => cm.refresh(), 0);
}

async function openTask(id) {
  const team = myTeam();
  if (!team || !S.match || S.match.status !== "running") return;
  const t = TASKS[id];
  work = { kind: "task", id };
  $("work-title").textContent = t.title;
  $("work-brief").textContent = t.brief;
  $("vis-tests").textContent = t.visible_tests + `\n\n# + ${t.hidden_count} hidden tests on the server`;
  $("vis-wrap").classList.remove("hidden");
  $("out").innerHTML = "";
  if (team.passing.includes(id)) {
    cm.setValue("# Built by " + (team.authors[id] || "") + ". See the Team code tab.");
    cm.setOption("readOnly", true);
  } else {
    const claim = team.claims[id];
    const missing = t.needs.filter((n) => !team.passing.includes(n));
    if (!claim && missing.length) {
      work = null; alert("Locked. Your team must build " + missing.map((n) => TASKS[n]?.title || n).join(" and ") + " first."); return;
    }
    if (!claim) {
      const r = await ask({ type: "claim", task: id });
      if (!r.ok) { work = null; alert(r.why); return; }
    } else if (claim.pid !== me.id) {
      work = null; alert(`${claim.name} is working on it.`); return;
    }
    cm.setOption("readOnly", false);
    cm.setValue(store.get(draftKey()) ?? t.starter);
  }
  showWork(true);
  refreshWorkHead();
}

function refreshWorkHead() {
  const team = myTeam();
  if (!work || !team) return;
  if (work.kind === "task") {
    const claim = team.claims[work.id];
    const mine = claim && claim.pid === me?.id;
    $("work-timer").textContent = mine ? fmtTime(claim.until - serverNow()) : team.passing.includes(work.id) ? "built" : "not yours";
    $("btn-submit").disabled = !mine || claim.checking;
    $("btn-drop").classList.toggle("hidden", !mine);
  } else {
    const b = S.match.buildings.find((x) => x.id === work.building);
    $("work-timer").textContent = b.owner === S.team ? "your team holds it" : "";
    $("btn-submit").disabled = b.owner === S.team;
    $("btn-drop").classList.add("hidden");
    if (b.puzzle !== work.puzzle && b.owner !== S.team) {
      outLine("Someone solved this puzzle. The building has a new one.", "bad");
      openTower(work.building);
    }
  }
}

$("work-back").onclick = () => { work = null; showWork(false); };
$("btn-drop").onclick = () => {
  if (work?.kind === "task" && confirm("Drop this task? Someone else can take it.")) {
    send({ type: "unclaim", task: work.id });
    work = null; showWork(false);
  }
};

// ------------------------------------------------------------------ output
function outLine(text, cls = "") { $("out").insertAdjacentHTML("beforeend", `<div class="line ${cls}">${esc(text)}</div>`); }
function showResult(res, title) {
  const out = $("out");
  out.innerHTML = `<div class="line"><b>${esc(title)}</b></div>`;
  if (res.build_error) { outLine("Your code does not load:\n" + res.build_error, "bad"); }
  for (const r of res.results || res.report || []) outLine((r.ok ? "PASS  " : "FAIL  ") + r.name + (r.msg ? "\n      " + r.msg : ""), r.ok ? "ok" : "bad");
  if (res.stdout) outLine("print output:\n" + res.stdout);
}

// ------------------------------------------------------------------ Pyodide
let worker = null, pyReady = false, runSeq = 0;
const runs = new Map();
function startWorker() {
  pyReady = false;
  worker = new Worker("/static/js/pyworker.js", { type: "module" });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === "status") { $("py-status").textContent = m.text; pyReady = m.text === "Python ready"; }
    if (m.type === "result") { const f = runs.get(m.id); if (f) { runs.delete(m.id); f(m.result); } }
  };
}
function runInBrowser(job) {
  return new Promise((resolve) => {
    const id = ++runSeq;
    runs.set(id, resolve);
    worker.postMessage({ id, job });
    setTimeout(() => {
      if (runs.has(id)) {
        runs.delete(id);
        worker.terminate();
        startWorker();
        resolve({ build_error: "Stopped after 20 s (an endless loop?). Python is restarting.", results: [] });
      }
    }, 20000);
  });
}

$("btn-run").onclick = async () => {
  if (!work) return;
  $("btn-run").disabled = true;
  $("out").innerHTML = '<div class="line">Running in your browser...</div>';
  try {
    let job;
    if (work.kind === "task") {
      const t = TASKS[work.id];
      const base = await (await fetch("/api/base?token=" + encodeURIComponent(token))).json();
      const blocks = base.team.filter((b) => b[0] !== work.id);
      blocks.push([work.id, cm.getValue()]);
      blocks.sort((a, b) => (TASKS[a[0]]?.order ?? 99) - (TASKS[b[0]]?.order ?? 99));
      job = { kind: "api", base: base.base, footer: base.footer, blocks, tests_src: t.visible_tests, tests: t.visible_names };
    } else {
      job = { kind: "func", code: cm.getValue(), func: work.p.func, cases: work.p.visible };
    }
    const res = await runInBrowser(job);
    showResult(res, "Visible tests (in your browser)");
    const passed = (res.results || []).filter((r) => r.ok).length;
    send({ type: "ran", id: workId(), passed, total: (res.results || []).length });
  } finally { $("btn-run").disabled = false; }
};

$("btn-submit").onclick = async () => {
  if (!work) return;
  $("btn-submit").disabled = true;
  $("out").innerHTML = '<div class="line">Checking on the server with all tests...</div>';
  const r = work.kind === "task"
    ? await ask({ type: "submit_task", task: work.id, code: cm.getValue() })
    : await ask({ type: "submit_puzzle", building: work.building, code: cm.getValue() });
  if (!r.ok) { $("out").innerHTML = ""; outLine(r.why, "bad"); return; }
  showResult({ report: r.report, build_error: r.passed ? null : r.why || null }, r.passed ? "All tests pass!" : "Not yet");
  if (r.passed) {
    outLine(r.points ? `+${r.points} points for you.` : "Correct. You already had points for this one.", "ok");
    if (r.poach) outLine(`Poached! +${C.config.poach_soldiers} soldiers on your server` + (r.poach_points ? ` and +${r.poach_points} points for you.` : "."), "ok");
    if (work.kind === "puzzle") outLine(r.captured ? "The building is yours!" : "Too late: the building changed hands first.", r.captured ? "ok" : "bad");
    if (work.kind === "task") cm.setOption("readOnly", true);
  }
};

// ------------------------------------------------------------------ towers
function renderTowers() {
  const host = $("tower-list");
  if (!S.match) { host.innerHTML = ""; return; }
  const rows = S.match.buildings.filter((b) => b.kind !== "home").map((b) => {  // centre buildings
    const owner = b.owner ? S.match.teams[b.owner].name : "nobody";
    const what = b.kind === "exam" ? `Answer ${C?.config.quiz_streak ?? 2} exam questions in a row (+${C?.config.quiz_points ?? 5} pts each)` : `Solve a Python puzzle (+${C?.config.puzzle_points ?? 20} pts)`;
    const name = b.id === "C-top" ? "Barracks" : b.id === "C-bot" ? "Archery range" : "Exam tower";
    return `<div class="task ${b.owner === S.team ? "built" : ""}" data-b="${b.id}"><span class="tier" style="color:${b.owner ? COLORS[b.owner] : ""}">${esc(owner)}</span><div class="grow"><div class="t">${name}</div><div class="meta">${what}</div></div></div>`;
  });
  host.innerHTML = `<p class="muted small">Take a centre building by solving it. A building your team holds makes ${C?.config.centre_rate ?? 10} soldiers per minute. It can also be taken with soldiers.</p>` + rows.join("");
}
$("tower-list").onclick = (e) => { const el = e.target.closest(".task"); if (el) openTower(el.dataset.b); };

async function openTower(bid) {
  const b = S.match?.buildings.find((x) => x.id === bid);
  if (!b || S.match.status !== "running") return;
  if (b.owner === S.team) { alert("Your team holds this building. Defend it with soldiers."); return; }
  if (b.kind === "exam") return openQuiz();
  const p = await (await fetch("/api/puzzle/" + b.puzzle)).json();
  work = { kind: "puzzle", building: bid, puzzle: p.id, p };
  $("work-title").textContent = p.title;
  $("work-brief").textContent = p.brief;
  $("vis-tests").textContent = p.visible.map(([args, exp]) => `${p.func}(${args.map((a) => JSON.stringify(a)).join(", ")}) == ${JSON.stringify(exp)}`).join("\n") + `\n\n# + ${p.hidden_count} hidden cases on the server`;
  $("out").innerHTML = "";
  cm.setOption("readOnly", false);
  cm.setValue(store.get(draftKey()) ?? p.starter);
  showWork(true);
}

async function openQuiz() {
  work = null;
  const r = await ask({ type: "quiz_start", building: "C-mid" });
  if (!r.ok) { alert(r.why); return; }
  quiz = r;
  $("work").classList.add("hidden");
  document.querySelectorAll(".tab").forEach((t) => t.classList.add("hidden"));
  $("quiz").classList.remove("hidden");
  $("quiz-streak").textContent = `Right answers in a row: ${r.streak} of ${r.need}. A wrong answer locks you out for a while.`;
  $("quiz-q").textContent = r.q;
  $("quiz-msg").textContent = "";
  $("quiz-next").classList.add("hidden");
  $("quiz-options").innerHTML = r.options.map((o, i) => `<button data-i="${i}">${"①②③④⑤"[i]} ${esc(o)}</button>`).join("");
}
$("quiz-options").onclick = (e) => {
  const btn = e.target.closest("button");
  if (!btn || !quiz || quiz.answered) return;
  quiz.answered = true;
  quiz.choice = Number(btn.dataset.i);
  send({ type: "quiz_answer", qid: quiz.qid, choice: quiz.choice });
};
function onQuizResult(m) {
  if (!quiz) return;
  const btns = $("quiz-options").querySelectorAll("button");
  btns.forEach((b, i) => { if (i === m.answer) b.classList.add("right"); else if (i === quiz.choice) b.classList.add("wrong"); });
  quiz.until = 0;
  $("quiz-timer").textContent = "";
  if (m.right) {
    $("quiz-msg").innerHTML = `<span style="color:var(--ok)">Right! ${m.points ? "+" + m.points + " points." : ""}</span> ${m.captured ? "<b>The Exam tower is yours!</b>" : ""}`;
    if (!m.captured) $("quiz-next").classList.remove("hidden");
  } else {
    $("quiz-msg").innerHTML = `<span style="color:var(--bad)">${m.timeout ? "Time is up." : "Wrong."}</span> Locked for ${Math.max(1, Math.ceil(m.locked_until - serverNow()))} s.`;
  }
}
$("quiz-next").onclick = () => openQuiz();
$("quiz-back").onclick = () => { quiz = null; $("quiz").classList.add("hidden"); selectTab(currentTab); };

// ------------------------------------------------------------------ hero pick (once per lesson)
let picked = null;
function showHeroPick() {
  const box = $("heropick");
  if (!box.classList.contains("hidden")) return;
  box.classList.remove("hidden");
  $("hero-grid").innerHTML = HEROES.map((h) => `<button class="hero-card" data-hero="${h.id}">${heroCanvas(h.id, "A")}<b>${esc(h.name)}</b></button>`).join("");
}
$("hero-grid").onclick = (e) => {
  const b = e.target.closest(".hero-card");
  if (!b) return;
  picked = b.dataset.hero;
  $("hero-grid").querySelectorAll(".hero-card").forEach((x) => x.classList.toggle("on", x === b));
  $("btn-pick").disabled = false;
  $("btn-pick").textContent = "Pick " + HERO_NAME[picked];
};
$("btn-pick").onclick = async () => {
  if (!picked) return;
  $("btn-pick").disabled = true;
  const r = await ask({ type: "pick_hero", hero: picked });
  if (!r.ok) { $("pick-msg").textContent = r.why; $("btn-pick").disabled = false; }
};

// ------------------------------------------------------------------ clashes and duels
let duel = null;               // the duel I fight: {id, side, qi, until, chosen, over}
const stage = new DuelStage($("duel-stage"));
const seenEv = new Set();
let lastSync = 0;

function iFight(d) { return Object.values(d.fighters).some((f) => f.pid === me?.id); }

function renderDuels(m) {
  const ds = m.match?.duels || [];
  let html = "";
  for (const d of ds) {
    if (iFight(d)) continue;
    const name = (k) => `<b style="color:${COLORS[k]}">${esc(d.fighters[k]?.name || m.match.teams[k].name)}</b>`;
    if (d.phase === "call" && S.team) {
      const ours = d.fighters[S.team];
      html += `<div class="duel-call"><div><b>Clash on the road!</b> <span style="color:${COLORS.A}">${d.amounts.A}</span> against ` +
        `<span style="color:${COLORS.B}">${d.amounts.B}</span>. ` +
        (ours ? `${esc(ours.name)} fights for your team.</div>`
          : `First to press Fight duels for your team: first to ${C.config.duel_win} right answers keeps the whole army and gets ${C.config.duel_points} points.</div>` +
            `<button class="primary fight" data-fight="${d.id}">Fight! <span class="fight-left" data-until="${d.call_until}"></span></button>`) + "</div>";
    } else if (d.phase === "fight") {
      html += `<div class="duel-call watch">Duel: ${name("A")} ${d.score.A} : ${d.score.B} ${name("B")}</div>`;
    }
  }
  const host = $("duel-calls");
  if (host._html !== html) { host.innerHTML = html; host._html = html; }
  // the countdown changes every second; only its text is updated, so the box does not zoom in again
  for (const s of host.querySelectorAll(".fight-left")) s.textContent = Math.max(0, Math.ceil(Number(s.dataset.until) - serverNow()));

  const mine = ds.find((d) => iFight(d));
  if (mine && (mine.phase === "fight" || mine.phase === "call") && (!duel || duel.id !== mine.id)) openDuel(mine);
  if (duel && mine && mine.id === duel.id) updateDuel(mine);
}
$("duel-calls").addEventListener("pointerdown", async (e) => {
  const b = e.target.closest("[data-fight]");
  if (!b || b.disabled) return;
  b.disabled = true;
  const r = await ask({ type: "duel_fight", duel: b.dataset.fight });
  if (!r.ok) alert(r.why);
});

function openDuel(d) {
  duel = { id: d.id, side: Object.keys(d.fighters).find((k) => d.fighters[k].pid === me.id), qi: -1, until: 0, chosen: null, over: false };
  for (const e of d.events) seenEv.add(d.id + ":" + e.seq);
  $("duel").classList.remove("hidden");
  $("duel-close").classList.add("hidden");
  $("duel-q").textContent = "";
  $("duel-options").innerHTML = "";
  $("duel-status").textContent = `Duel for ${d.amounts.A + d.amounts.B} soldiers. First to ${C.config.duel_win} right answers. Get ready...`;
  updateDuel(d);
  if (d.q_until) send({ type: "duel_sync" });
}

function pips(score) {
  return Array.from({ length: C.config.duel_win }, (_, i) => `<i class="${i < score ? "on" : ""}"></i>`).join("");
}

function updateDuel(d) {
  if (!duel.over) stage.set({ A: d.fighters.A?.hero || d.heroes.A, B: d.fighters.B?.hero || d.heroes.B });
  for (const k of ["A", "B"]) {
    $("duel-name-" + k).textContent = d.fighters[k] ? d.fighters[k].name + (duel.side === k ? " (you)" : "") : "...";
    if (d.fighters[k] && duel.side !== k) duel.foe = d.fighters[k].name;
    $("duel-pips-" + k).innerHTML = pips(d.score[k]);
  }
  if (d.phase === "call") {
    $("duel-status").textContent = `Waiting for ${S.match.teams[duel.side === "A" ? "B" : "A"].name} to press Fight: ${Math.max(0, Math.ceil(d.call_until - serverNow()))} s.`;
  }
  const both = {};
  for (const e of d.events) {
    const key = d.id + ":" + e.seq;
    if (seenEv.has(key)) continue;
    seenEv.add(key);
    if (e.right) { both[e.qi] = (both[e.qi] || 0) + 1; stage.hit(e.side, (both[e.qi] - 1) * 0.7); }
  }
  if (d.phase === "fight" && d.q_until && d.qi !== duel.qi && Date.now() - lastSync > 2000) {
    lastSync = Date.now();
    send({ type: "duel_sync" });
  }
  const other = duel.side === "A" ? "B" : "A";
  if (d.phase === "fight" && !d.q_until && duel.qi < 0) $("duel-status").textContent = `Duel for ${d.amounts.A + d.amounts.B} soldiers. First to ${C.config.duel_win} right answers. Get ready...`;
  if (d.phase === "fight" && duel.chosen != null && d.q_until && duel.qi === d.qi) {
    $("duel-status").textContent = d.answered[other] ? "Both answered." : `Locked in. Waiting for ${d.fighters[other].name}...`;
  }
}

setInterval(() => {
  if (!duel) return;
  const left = duel.until - serverNow();
  const bar = $("duel-bar");
  bar.style.width = duel.until && !duel.over ? Math.max(0, Math.min(100, left / C.config.duel_q_seconds * 100)) + "%" : "0%";
  bar.classList.toggle("low", left < 5);
}, 100);

function onDuelQ(m) {
  if (!duel || duel.id !== m.duel) return;
  duel.qi = m.qi;
  duel.until = m.until;
  duel.chosen = m.chosen;
  $("duel-status").textContent = `Question ${m.qi + 1} of ${m.n}. ${C.config.duel_q_seconds} s.`;
  $("duel-q").textContent = m.q;
  $("duel-options").innerHTML = m.options.map((o, i) => `<button data-i="${i}" ${m.chosen != null ? "disabled" : ""} class="${m.chosen === i ? "chosen" : ""}">${"①②③④⑤"[i]} ${esc(o)}</button>`).join("");
}
$("duel-options").onclick = (e) => {
  const b = e.target.closest("button");
  if (!b || !duel || duel.chosen != null || duel.over) return;
  duel.chosen = Number(b.dataset.i);
  b.classList.add("chosen");
  $("duel-options").querySelectorAll("button").forEach((x) => { x.disabled = true; });
  send({ type: "duel_answer", duel: duel.id, qi: duel.qi, choice: duel.chosen });
  $("duel-status").textContent = "Locked in.";
};
function onDuelR(m) {
  if (!duel || duel.id !== m.duel) return;
  duel.until = 0;
  const btns = $("duel-options").querySelectorAll("button");
  btns.forEach((b, i) => { b.disabled = true; if (i === m.answer) b.classList.add("right"); else if (i === m.chosen) b.classList.add("wrong"); });
  const foe = esc(duel.foe || "The other fighter");
  const theirs = m.other === "right" ? `<span style="color:var(--bad)">${foe} was right.</span>`
    : m.other === "wrong" ? `<span style="color:var(--ok)">${foe} was wrong.</span>` : `<span class="muted">${foe} did not answer.</span>`;
  $("duel-status").innerHTML = (m.right ? '<span style="color:var(--ok)">Right! Your hero strikes.</span>'
    : m.chosen == null ? '<span style="color:var(--bad)">Time is up.</span>' : '<span style="color:var(--bad)">Wrong.</span>') +
    " " + theirs + ' <span class="muted">Next question in a moment.</span>';
  for (const k of ["A", "B"]) $("duel-pips-" + k).innerHTML = pips(m.score[k]);
}
function onDuelEnd(m) {
  if (!duel || duel.id !== m.duel) return;
  duel.over = true;
  duel.until = 0;
  stage.set(stage.heroes, m.winner);
  let html;
  if (m.off) html = esc(m.why);
  else if (m.won) html = `<span style="color:var(--ok)"><b>You won the duel${m.tie ? " on time" : ""}!</b></span> ${m.points ? "+" + m.points + " points." : "No points: you already have the 30 duel points for today."} Your ${m.amount} soldiers march on.`;
  else html = `<span style="color:var(--bad)"><b>You lost the duel${m.tie ? " on time" : ""}.</b></span> Your army is gone. Points you already have stay.`;
  $("duel-status").innerHTML = html;
  $("duel-close").classList.remove("hidden");
  const id = duel.id;
  setTimeout(() => { if (duel && duel.id === id) closeDuel(); }, 7000);
}
function closeDuel() { duel = null; $("duel").classList.add("hidden"); }
$("duel-close").onclick = closeDuel;

// ------------------------------------------------------------------ team code tab
async function loadTeamCode() {
  const base = await (await fetch("/api/base?token=" + encodeURIComponent(token))).json();
  const team = myTeam();
  $("team-code").textContent = base.team.length
    ? base.team.map(([id, code]) => `# ----- ${id} ${TASKS[id]?.title || ""}, by ${team?.authors[id] || "?"}\n${code}`).join("\n")
    : "# Nothing built yet.";
  $("base-code").textContent = base.base;
}

// ------------------------------------------------------------------ tabs
let currentTab = "tasks";
function selectTab(name) {
  currentTab = name;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("hidden", t.id !== "tab-" + name));
  $("work").classList.add("hidden");
  $("quiz").classList.add("hidden");
  work = null; quiz = null;
  if (name === "code") loadTeamCode();
}
document.querySelector(".tabs").onclick = (e) => { if (e.target.dataset.tab) selectTab(e.target.dataset.tab); };

// ------------------------------------------------------------------ start
async function start() {
  $("login").classList.add("hidden");
  $("game").classList.remove("hidden");
  if (!C) {
    C = await (await fetch("/api/content")).json();
    for (const t of C.tasks) TASKS[t.id] = t;
  }
  if (!worker) startWorker();
  connect();
}

if (token) start(); else showLogin();
