"""Demo run: the real game with bot players, to look at the map, animations and sound before class.

    .venv/bin/python tools/demo.py              # 6 bots, one match
    .venv/bin/python tools/demo.py --players 12 # two matches on the projector
    .venv/bin/python tools/demo.py --players 24 # four matches

Then open http://127.0.0.1:8090/teacher?key=demo, press "Form teams" and "Start round".
The bots pick heroes, build tasks with the real solutions (through the real referee), send armies,
take the Barracks, Archery range and Exam tower, and fight duels. Some submits fail on purpose.

Everything is kept in a temporary folder: data/ (roster, ledger, events) is not touched,
and the bots have made-up names. Only for trying the game, never during a lesson.
"""

import argparse
import asyncio
import os
import random
import sys
import tempfile
from contextlib import asynccontextmanager
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "server"))
sys.stdout.reconfigure(line_buffering=True)
os.chdir(ROOT / "server")             # the server is started from here by run.sh too

ap = argparse.ArgumentParser()
ap.add_argument("--players", type=int, default=6)
ap.add_argument("--port", type=int, default=8090)
args = ap.parse_args()

import game  # noqa: E402

TMP = Path(tempfile.mkdtemp(prefix="siege-demo-"))
game.DATA = TMP                      # the ledger and the event log go here, not to data/

import main  # noqa: E402
import uvicorn  # noqa: E402
from duel import DUEL_BY_ID  # noqa: E402
from puzzles import PUZZLE_BY_ID  # noqa: E402
from quiz import QUIZ  # noqa: E402
from tasks import TASKS  # noqa: E402

QUIZ_BY_ID = {q["id"]: q for q in QUIZ}
NAMES = ["Alma Demo", "Bek Demo", "Dana Demo", "Erlan Demo", "Zhan Demo", "Kira Demo", "Nurlan Demo",
         "Saule Demo", "Timur Demo", "Aisha Demo", "Daulet Demo", "Mira Demo", "Arman Demo", "Leila Demo",
         "Ruslan Demo", "Gaukhar Demo", "Ilyas Demo", "Asel Demo", "Yerbol Demo", "Madina Demo", "Sanzhar Demo",
         "Togzhan Demo", "Olzhas Demo", "Zarina Demo"]
roster = [{"id": f"D{i + 1:02d}", "group": "Demo", "full": n, "name": n, "avg": 70}
          for i, n in enumerate(NAMES[:max(2, min(args.players, len(NAMES)))])]
G = game.Game(roster)
main.game = G
main.TEACHER_KEY = "demo"


class FakeSocket:
    """Counts as online; whatever the server sends to a bot is dropped."""
    async def send_text(self, _):
        pass


for r in roster:
    G.sockets[r["id"]] = FakeSocket()
    G.pick_hero(r["id"], random.choice(game.HEROES))

TASK = {t["id"]: t for t in TASKS}


def match_of(pid):
    m = G.match_of(pid)
    return m if m and m.status == "running" else None


async def bot(pid):
    rnd = random.Random(pid)
    next_send = 0.0
    while True:
        await asyncio.sleep(rnd.uniform(0.4, 0.9))
        m = match_of(pid)
        if not m:
            continue
        key = m.team_of(pid)
        t = game.now()
        try:
            # a duel: step up when called, answer each question after a few seconds
            for d in list(m.duels.values()):
                if d["phase"] == "call" and key not in d["fighters"] and not m.fighting(pid) and rnd.random() < 0.25:
                    m.duel_fight(pid, d["id"])
                if d["phase"] == "fight" and pid in d["fighters"].values() and d.get("q"):
                    q = d["q"]
                    side = next(k for k, p in d["fighters"].items() if p == pid)
                    if side not in q["answers"] and t - q["start"] > rnd.uniform(2, 9):
                        right = q["order"].index(DUEL_BY_ID[q["qid"]]["answer"])
                        choice = right if rnd.random() < 0.65 else rnd.choice([i for i in range(5) if i != right])
                        m.duel_answer(pid, d["id"], d["qi"], choice)
            if m.fighting(pid):
                continue

            # armies: every 6 to 14 s, half of a building's soldiers go somewhere
            if t > next_send:
                next_send = t + rnd.uniform(6, 14)
                own = [b for b in m.buildings if b["owner"] == key and b["soldiers"] >= 30]
                if own:
                    src = rnd.choice(own)
                    army = src["soldiers"] // 2
                    # attack only what this army can take (with a little luck), else help the weakest friend
                    can_take = [b for b in m.buildings if b["owner"] != key and b["soldiers"] < army * rnd.uniform(0.8, 1.1)]
                    friends = sorted((b for b in m.buildings if b["owner"] == key and b is not src), key=lambda b: b["soldiers"])
                    if can_take:
                        m.send(pid, src["id"], rnd.choice(can_take)["id"])
                    elif friends and friends[0]["soldiers"] < src["soldiers"] / 3 and rnd.random() < 0.5:
                        m.send(pid, src["id"], friends[0]["id"])

            team = m.teams[key]
            mine = [tid for tid, c in team["claims"].items() if c["pid"] == pid]
            if mine:
                continue                     # the task coroutine below is building it
            roll = rnd.random()
            if roll < 0.08:
                await take_centre(m, key, pid, rnd)
            elif roll < 0.30:
                free = [tid for tid in TASK if tid not in team["passing"] and tid not in team["claims"]
                        and not m.missing_needs(key, tid)]
                if free:
                    tid = min(free, key=lambda x: (TASK[x]["tier"] if TASK[x]["kind"] != "foundation" else 0, rnd.random()))
                    if m.claim(pid, tid).get("ok"):
                        asyncio.create_task(build(m, pid, tid, rnd))
        except Exception as e:  # noqa: BLE001  (a demo bot must never stop the server)
            print("bot", pid, "error:", e)


async def build(m, pid, tid, rnd):
    await asyncio.sleep(rnd.uniform(20, 60))            # "typing"
    code = TASK[tid]["solution"] if rnd.random() < 0.85 else TASK[tid]["starter"]
    for _ in range(3):
        if m.status != "running":
            return
        res = await m.submit_task(pid, tid, code)
        if res.get("ok") is not False or "wait" not in str(res.get("why", "")):
            break
        await asyncio.sleep(9)
    if tid in m.teams[m.team_of(pid)]["claims"] and m.status == "running":
        await asyncio.sleep(rnd.uniform(5, 15))          # fix it and submit again
        await m.submit_task(pid, tid, TASK[tid]["solution"])


async def take_centre(m, key, pid, rnd):
    targets = [b for b in m.buildings if b["kind"] in ("puzzle", "exam") and b["owner"] != key]
    if not targets:
        return
    b = rnd.choice(targets)
    if b["kind"] == "exam":
        for _ in range(4):
            r = m.quiz_start(pid, "C-mid")
            if not r.get("ok"):
                return
            await asyncio.sleep(rnd.uniform(4, 10))
            qid = r["qid"]
            right = QUIZ_BY_ID[qid]["answer"]
            m.quiz_answer(pid, qid, right if rnd.random() < 0.7 else (right + 1) % len(QUIZ_BY_ID[qid]["options"]))
            if m.bmap["C-mid"]["owner"] == key or m.status != "running":
                return
        return
    for _ in range(rnd.randint(2, 5)):                   # typing a puzzle shows on the teacher strip
        p = PUZZLE_BY_ID[b["puzzle"]]
        m.draft(pid, "puzzle", p["id"], p["starter"] + "\n" + "#" * rnd.randint(1, 30))
        await asyncio.sleep(rnd.uniform(6, 12))
        if m.status != "running":
            return
    await m.submit_puzzle(pid, b["id"], PUZZLE_BY_ID[b["puzzle"]]["solution"])


inner = main.app.router.lifespan_context


@asynccontextmanager
async def demo_lifespan(app):
    async with inner(app):
        tasks = [asyncio.create_task(bot(r["id"])) for r in roster]
        print(f"\nDemo with {len(roster)} bots. Open http://127.0.0.1:{args.port}/teacher?key=demo")
        print('Press "Form teams", then "Start round". Data folder for this run:', TMP, "\n")
        yield
        for t in tasks:
            t.cancel()


main.app.router.lifespan_context = demo_lifespan

if __name__ == "__main__":
    uvicorn.run(main.app, host="127.0.0.1", port=args.port, log_level="warning")
