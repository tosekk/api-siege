"""API Siege server. Start it with ./run.sh from the api-siege folder."""

import asyncio
import csv
import io
import json
import os
import secrets
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import content
from game import CONFIG, HEROES, TEAM_NAMES, Game, bonus
from puzzles import PUZZLE_BY_ID
from tasks import TIERS

ROOT = Path(__file__).resolve().parent.parent
STATIC = ROOT / "static"
DATA = ROOT / "data"

KEY_FILE = DATA / "teacher_key.txt"
if not KEY_FILE.exists():
    KEY_FILE.write_text(secrets.token_hex(4))
TEACHER_KEY = os.environ.get("SIEGE_KEY") or KEY_FILE.read_text().strip()

game = Game(json.loads((DATA / "roster.json").read_text(encoding="utf-8")))


async def ticker():
    last = time.time()
    while True:
        await asyncio.sleep(0.25)
        t = time.time()
        game.tick(t - last)
        last = t
        await broadcast()


_last_board = [""]


async def broadcast():
    snaps = {mid: m.snapshot() for mid, m in game.matches.items()}
    logs = {}
    for pid, ws in list(game.sockets.items()):
        m = game.match_of(pid)
        msg = {"type": "state", "round_status": game.round_status, "round": game.round_no,
               "points": game.store.player(pid)["points"], "sitting_out": pid in game.round_sitters}
        if m:
            team = m.team_of(pid)
            if (m.id, team) not in logs:
                logs[(m.id, team)] = m.log_for(team)          # the match log this team's students may see
            msg["match"] = {**snaps[m.id], "feed": logs[(m.id, team)]}
            msg["team"] = team
        await game._send(ws, msg)
    if game.teachers:
        # the student list (points, bonus, online): sent again only when something in it changed
        board = {"type": "board", "rows": game.scoreboard(), "config": CONFIG}
        text = json.dumps(board, ensure_ascii=False, sort_keys=True)
        if text != _last_board[0]:
            _last_board[0] = text
            for ws in list(game.teachers):
                await game._send(ws, board)
        tsnaps = [m.snapshot(teacher=True) for m in game.matches.values()]
        msg = {"type": "state", "round_status": game.round_status, "round": game.round_no,
               "matches": tsnaps, "minutes": game.minutes, "unassigned": game.unassigned()}
        for ws in list(game.teachers):
            watched = game.watch.get(ws)
            if watched:
                m = game.match_of(watched)
                d = m.drafts.get(watched) if m else None
                msg = {**msg, "watch": {"pid": watched, "name": game.name(watched), "draft": d}}
            await game._send(ws, msg)


@asynccontextmanager
async def lifespan(app):
    task = asyncio.create_task(ticker())
    yield
    task.cancel()


app = FastAPI(title="API Siege", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def student_page():
    return FileResponse(STATIC / "student.html")


@app.get("/teacher")
def teacher_page():
    return FileResponse(STATIC / "teacher.html")


@app.get("/api/runner.py")
def runner_source():
    return FileResponse(Path(__file__).resolve().parent / "runner.py", media_type="text/plain")


@app.get("/api/roster")
def roster():
    return [{"id": p["id"], "name": p["name"], "group": p["group"]} for p in game.roster.values()]


class LoginIn(BaseModel):
    id: str


@app.post("/api/login")
def login(body: LoginIn):
    if body.id not in game.roster:
        raise HTTPException(404, "unknown student")
    if game.online(body.id):
        raise HTTPException(409, "This name is already playing on another computer. Ask the teacher.")
    token = secrets.token_urlsafe(16)
    for tok, pid in list(game.sessions.items()):
        if pid == body.id:
            del game.sessions[tok]
    game.sessions[token] = body.id
    game.store.log("login", pid=body.id)
    return {"token": token}


@app.get("/api/content")
def content_info():
    return {
        "tasks": content.tasks_public(),
        "tiers": {str(k): {"points": v[0], "rate": v[1], "minutes": v[2]} for k, v in TIERS.items()},
        "config": {k: CONFIG[k] for k in ("base_rate", "centre_rate", "quiz_streak", "puzzle_points", "quiz_points",
                                           "quiz_seconds", "fail_pause", "submit_cooldown", "poach_soldiers",
                                           "poach_points", "poach_seconds", "fortress_cap", "fortress_every",
                                           "fortress_send", "countdown", "duel_min", "duel_call",
                                           "duel_q_seconds", "duel_max_q", "duel_win", "duel_points",
                                           "clash_pause")},
        "team_names": TEAM_NAMES,
        "heroes": HEROES,
    }


@app.get("/api/puzzle/{puzzle_id}")
def puzzle_info(puzzle_id: str):
    p = PUZZLE_BY_ID.get(puzzle_id)
    if not p:
        raise HTTPException(404)
    return content.puzzle_public(p)


@app.get("/api/base")
def base_code(token: str):
    """The base file plus the code the player's team has already built (for the Run button)."""
    pid = game.sessions.get(token)
    if not pid:
        raise HTTPException(401)
    m = game.match_of(pid)
    team_code = m.team_code(m.team_of(pid)) if m else {}
    from skeleton import BASE, FOOTER
    return {"base": BASE, "footer": FOOTER, "team": content.ordered_blocks(team_code)}


def check_key(key: str):
    if not secrets.compare_digest(key or "", TEACHER_KEY):
        raise HTTPException(403, "wrong key")


@app.get("/api/export.csv")
def export(key: str):
    check_key(key)
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";")
    w.writerow(["id", "group", "name", "points", "bonus_per_lesson", "earned"])
    for row in sorted(game.scoreboard(), key=lambda r: (r["group"], r["name"])):
        earned = game.store.player(row["id"])["earned"] if row["id"] in game.store.ledger["players"] else {}
        w.writerow([row["id"], row["group"], game.roster[row["id"]]["full"], row["points"], row["bonus"],
                    " ".join(sorted(earned))])
    return Response("﻿" + buf.getvalue(), media_type="text/csv",
                    headers={"Content-Disposition": "attachment; filename=api-siege-points.csv"})


@app.get("/api/code")
def team_code_view(key: str, match: str, team: str):
    """Everything a team has built, with authors, for the teacher."""
    check_key(key)
    m = game.matches.get(match)
    if not m or team not in m.teams:
        raise HTTPException(404)
    t = m.teams[team]
    return [{"task": tid, "author": game.name(c["author"]), "code": c["code"]}
            for tid, c in sorted(t["code"].items(), key=lambda kv: content.TASK_BY_ID[kv[0]]["order"])]


# ---------------------------------------------------------------------------- student socket
@app.websocket("/ws")
async def student_ws(ws: WebSocket, token: str):
    # accept first, then close with our code: a close before accept reaches the browser only as 1006,
    # and the page would keep reconnecting instead of showing the login (4001) or "already open" (4009)
    pid = game.sessions.get(token)
    if not pid or game.online(pid):
        await ws.accept()
        await ws.close(code=4001 if not pid else 4009)
        return
    await ws.accept()
    game.sockets[pid] = ws
    game.store.log("connect", pid=pid)
    await game._send(ws, game.me(pid))
    try:
        while True:
            msg = json.loads(await ws.receive_text())
            await handle_student(pid, msg)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if game.sockets.get(pid) is ws:
            del game.sockets[pid]
        game.store.log("disconnect", pid=pid)


async def reply(pid, rid, data):
    game.notify(pid, {"type": "reply", "rid": rid, **data})


async def handle_student(pid, msg):
    kind = msg.get("type")
    rid = msg.get("rid")
    m = game.match_of(pid)
    if kind == "hello":
        game.notify(pid, game.me(pid))
        return
    if kind == "pick_hero":
        res = game.pick_hero(pid, msg.get("hero"))
        await reply(pid, rid, res)
        game.notify(pid, game.me(pid))
        return
    if not m:
        if rid:
            await reply(pid, rid, {"ok": False, "why": "you are not in a match yet"})
        return
    if kind == "send":
        m.send(pid, msg.get("from"), msg.get("to"))
    elif kind == "claim":
        await reply(pid, rid, m.claim(pid, msg.get("task")))
    elif kind == "unclaim":
        m.unclaim(pid, msg.get("task"))
    elif kind == "draft":
        m.draft(pid, msg.get("kind", "task"), msg.get("id"), str(msg.get("code", "")))
    elif kind == "paste":
        game.store.log("paste", match=m.id, pid=pid, item=msg.get("id"), length=int(msg.get("length", 0)),
                       text=str(msg.get("text", ""))[:2000])
        if int(msg.get("length", 0)) >= 40:
            m.drafts.setdefault(pid, {"kind": "task", "id": msg.get("id"), "code": "", "t": time.time()})
            m.drafts[pid]["pasted"] = m.drafts[pid].get("pasted", 0) + int(msg.get("length", 0))
    elif kind == "ran":
        game.store.log("run", match=m.id, pid=pid, item=msg.get("id"), passed=msg.get("passed"), total=msg.get("total"))
    elif kind == "submit_task":
        asyncio.create_task(_submit_task(m, pid, rid, msg.get("task"), str(msg.get("code", ""))))
    elif kind == "submit_puzzle":
        asyncio.create_task(_submit_puzzle(m, pid, rid, msg.get("building"), str(msg.get("code", ""))))
    elif kind == "quiz_start":
        await reply(pid, rid, m.quiz_start(pid, msg.get("building")))
    elif kind == "quiz_answer":
        m.quiz_answer(pid, msg.get("qid"), msg.get("choice"))
    elif kind == "duel_fight":
        await reply(pid, rid, m.duel_fight(pid, msg.get("duel")))
    elif kind == "duel_answer":
        m.duel_answer(pid, msg.get("duel"), msg.get("qi"), msg.get("choice"))
    elif kind == "duel_sync":
        m.duel_sync(pid)


async def _submit_task(m, pid, rid, tid, code):
    res = await m.submit_task(pid, tid, code)
    await reply(pid, rid, res)


async def _submit_puzzle(m, pid, rid, bid, code):
    res = await m.submit_puzzle(pid, bid, code)
    await reply(pid, rid, res)


# ---------------------------------------------------------------------------- teacher socket
@app.websocket("/ws/teacher")
async def teacher_ws(ws: WebSocket, key: str):
    if not secrets.compare_digest(key or "", TEACHER_KEY):
        await ws.accept()                       # then close with 4003, so the page can say "wrong key"
        await ws.close(code=4003)
        return
    await ws.accept()
    game.teachers.add(ws)
    try:
        await game._send(ws, {"type": "board", "rows": game.scoreboard(), "config": CONFIG})
        while True:
            msg = json.loads(await ws.receive_text())
            out = handle_teacher(ws, msg)
            await game._send(ws, {"type": "reply", "rid": msg.get("rid"), "error": out})
            await game._send(ws, {"type": "board", "rows": game.scoreboard(), "config": CONFIG})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        game.teachers.discard(ws)
        game.watch.pop(ws, None)


def handle_teacher(ws, msg):
    kind = msg.get("type")
    if kind == "board":
        return None
    if kind == "form":
        return game.form_round()
    if kind == "start":
        return game.start_round(float(msg.get("minutes", CONFIG["round_minutes"])))
    if kind == "end":
        game.end_round()
        return None
    if kind == "move":
        game.move(msg["pid"], msg.get("match"), msg.get("team"))
        return None
    if kind == "sit_out":
        pid = msg["pid"]
        game.sitting_out.symmetric_difference_update({pid})
        return None
    if kind == "kick":
        pid = msg["pid"]
        ws_p = game.sockets.pop(pid, None)
        for tok, p in list(game.sessions.items()):
            if p == pid:
                del game.sessions[tok]
        if ws_p:
            asyncio.ensure_future(ws_p.close(code=4010))
        game.store.log("kick", pid=pid)
        return None
    if kind == "watch":
        if msg.get("pid"):
            game.watch[ws] = msg["pid"]
        else:
            game.watch.pop(ws, None)
        return None
    return f"unknown command {kind}"
