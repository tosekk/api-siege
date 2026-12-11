"""API Siege: game state, simulation and the rules for every player action."""

import asyncio
import json
import math
import os
import random
import time
from collections import deque
from pathlib import Path

import content
import referee
from duel import DUEL, DUEL_BY_ID
from puzzles import PUZZLE_BY_ID, PUZZLES
from quiz import QUIZ, QUIZ_BY_ID
from tasks import TASK_BY_ID, TASKS, TIERS, all_needs, building_tasks

DATA = Path(__file__).resolve().parent.parent / "data"

CONFIG = dict(
    round_minutes=15,
    base_rate=20,            # soldiers per minute of a home building with no features
    centre_rate=20,         # soldiers per minute of a held centre building
    start_soldiers=10,
    neutral_soldiers=40,
    cap=300,
    speed=0.11,             # map units per second (the map is 1.78 x 1.0)
    capture_garrison=30,    # soldiers in a centre building just taken by solving
    fail_pause=15,          # seconds a building is offline after a failed submit
    submit_cooldown=8,
    quiz_seconds=40,
    quiz_lock=45,
    quiz_streak=2,          # right answers in a row to take the Exam tower
    quiz_points=5,
    puzzle_points=20,
    bonus_per=10,           # confirmed 09.11.2026: +1 per 10 points ...
    bonus_max=10,           # ... up to +10 on every past lesson, never above 100
    team_size=3,            # the biggest team; the rest play 2 vs 2 (see team_sizes), at most one sits out
    countdown=5,            # seconds of countdown (and the versus splash) before a round starts
    fortress_cap=600,       # a home building with all its tasks built
    fortress_every=20,      # seconds between a fortress's reinforcements
    fortress_min=60,        # it sends only when it holds more than this
    fortress_send=20,       # soldiers per reinforcement
    poach_seconds=60,       # a timed-out task glows for the other team this long
    poach_soldiers=30,      # one-off soldiers for a poached task
    poach_points=5,         # extra points for the player who poached it
    clutch_seconds=120,     # "clutch": the last capture in the final 2 minutes
    last_warning=60,
    clash_pause=1.5,        # seconds two armies fight on the road before the rest marches on
    duel_min=10,            # both armies need at least this many for a duel (agreed 10.11.2026)
    duel_call=5,            # seconds for each team to press Fight; first presser fights
    duel_q_seconds=15,
    duel_max_q=6,
    duel_win=3,             # first to 3 right answers
    duel_points=10,         # for the winner of a duel (agreed 10.11.2026)
    duel_points_max=30,     # most duel points one student can get per lesson (agreed 10.11.2026)
    duel_intro=3,           # seconds of the duel splash before the first question
    duel_gap=2.5,           # seconds between questions (the right answer shows)
)

HEROES = ["warrior", "archer", "lancer", "monk", "pawn_axe", "pawn_hammer", "pawn_pickaxe", "pawn_knife",
          "torch", "tnt", "barrel"]

TEAM_NAMES = {"A": "Blue", "B": "Red"}

# The match log (designed in design/match-log/, notes.md). kind: (level, on the projector, who of the students:
# "all" = both teams, "team" = only that team). Big lines stay 30 s, small ones 15 s. Builds are small but go on
# the projector too (agreed with the teacher on 14.11.2026), in their own slim place under the big lines. Kinds not listed
# (duel_call, round_start, minute, round_over) are never shown: the Fight button, the announcer and the clock do.
LOG_RULES = {
    "capture": ("big", True, "all"), "duel_win": ("big", True, "all"), "fortress": ("big", True, "all"),
    "fail": ("big", True, "all"), "poach": ("big", True, "all"), "clash": ("big", True, "all"),
    "comeback": ("big", True, "all"), "poach_open": ("big", False, "team"),
    "duel_start": ("small", False, "all"), "no_duel": ("small", False, "all"),
    "build": ("small", True, "team"), "took": ("small", False, "team"),
    "timeout": ("small", False, "team"), "step_up": ("small", False, "team"),
}
LOG_LIFE = {"big": 30, "small": 15}

LAYOUT = [
    ("A-users", "home", "A", "users", 0.17, 0.20),
    ("A-rooms", "home", "A", "rooms", 0.11, 0.50),
    ("A-messages", "home", "A", "messages", 0.17, 0.80),
    ("B-users", "home", "B", "users", 1.61, 0.20),
    ("B-rooms", "home", "B", "rooms", 1.67, 0.50),
    ("B-messages", "home", "B", "messages", 1.61, 0.80),
    ("C-top", "puzzle", None, None, 0.89, 0.18),
    ("C-mid", "exam", None, None, 0.89, 0.50),
    ("C-bot", "puzzle", None, None, 0.89, 0.82),
]


def road_bend(i, j):
    """How much the road between buildings i and j curves (a share of its length, + or - side).
    The same formula is in static/js/map.js, so armies, clashes and duels sit on the drawn road."""
    h = sum(ord(c) for c in i + "|" + j)
    f = (h * 37) % 100 / 100
    return (-1 if f < 0.5 else 1) * (0.05 + 0.08 * ((f * 2) % 1))


def road_point(bmap, src, dst, k):
    """The point k of the way along the curved road from src to dst (k = 0 at src, 1 at dst)."""
    i, j = (src, dst) if src < dst else (dst, src)
    kk = k if src < dst else 1 - k
    a, b = bmap[i], bmap[j]
    dx, dy = b["x"] - a["x"], b["y"] - a["y"]
    bend = road_bend(i, j)
    cx, cy = (a["x"] + b["x"]) / 2 - dy * bend, (a["y"] + b["y"]) / 2 + dx * bend
    u = 1 - kk
    return u * u * a["x"] + 2 * u * kk * cx + kk * kk * b["x"], u * u * a["y"] + 2 * u * kk * cy + kk * kk * b["y"]


def now() -> float:
    return time.time()


# ---------------------------------------------------------------------------- persistence
class Store:
    """Points ledger (data/ledger.json) and the event log (data/events.jsonl)."""

    def __init__(self):
        DATA.mkdir(exist_ok=True)
        self.ledger_path = DATA / "ledger.json"
        self.events_path = DATA / "events.jsonl"
        if self.ledger_path.exists():
            self.ledger = json.loads(self.ledger_path.read_text(encoding="utf-8"))
        else:
            self.ledger = {"players": {}}
        self._events = open(self.events_path, "a", encoding="utf-8")

    def player(self, pid: str) -> dict:
        return self.ledger["players"].setdefault(pid, {"points": 0, "earned": {}, "history": []})

    def award(self, pid: str, key: str, pts: int, why: str) -> int:
        p = self.player(pid)
        if key in p["earned"]:
            return 0
        p["earned"][key] = pts
        p["points"] += pts
        p["history"].append({"t": round(now()), "key": key, "pts": pts, "why": why})
        self.save()
        return pts

    def has(self, pid: str, key: str) -> bool:
        return key in self.player(pid)["earned"]

    def save(self):
        tmp = self.ledger_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.ledger, ensure_ascii=False, indent=1), encoding="utf-8")
        os.replace(tmp, self.ledger_path)

    def log(self, kind: str, **data):
        data.update(t=round(now(), 2), kind=kind)
        self._events.write(json.dumps(data, ensure_ascii=False) + "\n")
        self._events.flush()


# ---------------------------------------------------------------------------- match
class Match:
    def __init__(self, game, mid: str, team_a: list, team_b: list):
        self.game = game
        self.id = mid
        self.teams = {}
        for key, members in (("A", team_a), ("B", team_b)):
            self.teams[key] = {
                "members": list(members), "code": {}, "passing": set(), "claims": {},
                "poach": {},    # task id -> time the poach window closes
            }
        self.buildings = []
        for bid, kind, owner, router, x, y in LAYOUT:
            self.buildings.append({
                "id": bid, "kind": kind, "owner": owner, "router": router, "x": x, "y": y,
                "soldiers": float(CONFIG["start_soldiers"] if owner else CONFIG["neutral_soldiers"]),
                "paused_until": 0.0, "puzzle": None,
                "fortress": False, "was_fortress": False, "next_reinforce": 0.0,
            })
        self.bmap = {b["id"]: b for b in self.buildings}
        levels: dict[int, list] = {}
        for p in PUZZLES:
            levels.setdefault(p["level"], []).append(p["id"])
        self.puzzle_queue = []
        for lvl in sorted(levels):
            ids = levels[lvl][:]
            random.shuffle(ids)
            self.puzzle_queue += ids
        for b in self.buildings:
            if b["kind"] == "puzzle":
                b["puzzle"] = self._next_puzzle()
        self.packets = []
        self.feed = deque(maxlen=80)
        self.log_seq = 0
        self.status = "setup"
        self.started_at = 0.0
        self.ends_at = 0.0
        self.quiz = {}          # pid -> {"qid", "until", "streak", "locked_until", "asked": set()}
        self.drafts = {}        # pid -> {"kind", "id", "code", "t"}
        self.cooldown = {}      # pid -> time of last submit
        self.result = None
        self._pid_seq = 0
        self.announce = deque(maxlen=30)   # big lines and sounds for the projector
        self.stats = {}         # pid -> points, sends and what they did in this match (for MVP)
        self.last_capture = None
        self.first_build = False
        self.leader = None      # team with more buildings, None on a tie
        self.was_behind = set()
        self.warned = False
        self.duels = {}         # duel id -> duel (kept a few seconds after it ends, for the animations)
        self._duel_seq = 0
        self.fights = []        # skirmishes on the roads, for the map effect
        self.captures = {}      # team -> buildings taken in this match

    # ---- helpers
    def team_of(self, pid):
        for key, team in self.teams.items():
            if pid in team["members"]:
                return key
        return None

    def _next_puzzle(self):
        if not self.puzzle_queue:
            self.puzzle_queue = [p["id"] for p in PUZZLES]
            random.shuffle(self.puzzle_queue)
        return self.puzzle_queue.pop(0)

    def say(self, text, team=None, kind="info", pid=None, pid2=None, msg=None, name=None, icon=None):
        """A match log line. text: the full sentence. For the log on the pages (static/js/log.js): pid (who did it;
        their hero and name start the line), pid2 (the other duellist), msg (the rest of the line), or name and
        icon for a line without a student ("Red" + "castle"). LOG_RULES says who sees each kind and for how long."""
        self.log_seq += 1
        self.feed.append({"id": self.log_seq, "t": now(), "text": text, "team": team, "kind": kind,
                          "pid": pid, "pid2": pid2, "msg": msg if msg is not None else text, "name": name, "icon": icon})

    def log_for(self, team=None, t=None):
        """The log lines one screen may show: team None is the projector (big lines and builds), "A" or "B" a student
        of that team. Only lines still on screen (30 s for big, 15 s for small, plus the fade) are sent."""
        t = now() if t is None else t
        out = []
        for f in reversed(self.feed):
            rule = LOG_RULES.get(f["kind"])
            if not rule:
                continue
            level, projector, who = rule
            if t - f["t"] > LOG_LIFE[level] + 3:
                continue
            if team is None and not projector:
                continue
            if team is not None and who == "team" and f["team"] != team:
                continue
            out.append({**f, "level": level})
            if len(out) >= 16:
                break
        return out[::-1]

    def shout(self, kind, text, team=None, **extra):
        """An announcer line (teacher page only: big text and a sound)."""
        self.announce.append({"seq": self.game.next_seq(), "t": now(), "kind": kind, "text": text,
                              "team": team, **extra})

    def stat(self, pid):
        return self.stats.setdefault(pid, {"points": 0, "points_t": 0.0, "sent": 0, "sent_t": 0.0,
                                           "built": [], "solved": [], "answers": 0, "duels": 0, "captures": 0})

    def award(self, pid, key, pts, why):
        got = self.game.store.award(pid, key, pts, why)
        if got:
            s = self.stat(pid)
            s["points"] += got
            s["points_t"] = now()
        return got

    def cap(self, b) -> float:
        return float(CONFIG["fortress_cap"] if b["fortress"] else CONFIG["cap"])

    def home(self, team_key, router):
        return self.bmap[f"{team_key}-{router}"]

    def missing_needs(self, team_key, tid):
        passing = self.teams[team_key]["passing"]
        return [n for n in all_needs(tid) if n not in passing]

    def owned(self):
        return {k: sum(1 for b in self.buildings if b["owner"] == k) for k in self.teams}

    def rate(self, b) -> float:
        if b["owner"] is None or b["paused_until"] > now():
            return 0.0
        if b["kind"] != "home":
            return float(CONFIG["centre_rate"])
        team = self.teams[b["owner"]]
        extra = sum(TIERS[TASK_BY_ID[t]["tier"]][1] for t in team["passing"] if TASK_BY_ID[t]["building"] == b["router"])
        return float(CONFIG["base_rate"] + extra)

    # ---- lifecycle
    def start(self, minutes):
        self.status = "countdown"
        self.started_at = now() + CONFIG["countdown"]
        self.ends_at = self.started_at + minutes * 60
        self.shout("countdown", "Get ready", at=self.started_at)

    def end(self, wiped=None):
        """Time is up, the teacher ended the round, or the team `wiped` lost its last building."""
        if self.status not in ("running", "countdown"):
            return
        ended_at = now()
        self.status = "ended"
        for key, team in self.teams.items():      # taken tasks go back, nothing keeps counting down
            for tid, claim in team["claims"].items():
                self.game.notify(claim["pid"], {"type": "claim_lost", "task": tid, "why": "round"})
            team["claims"] = {}
            team["poach"] = {}
        for p in self.packets:                    # armies on the roads stop where they are
            if not p["held"]:
                self._hold(p, self._k(p, ended_at), None)
            p["held"]["until"] = None
            p["duel"] = None
        self.fights = []
        for d in self.duels.values():
            if d["phase"] in ("call", "fight"):
                d.update(phase="off", ended_at=ended_at, why="the round is over")
                for side, pid in d["fighters"].items():
                    self.game.notify(pid, {"type": "duel_end", "duel": d["id"], "winner": None, "off": True,
                                           "why": "The round is over.", "score": d["score"]})
        score = {}
        for key in self.teams:
            owned = [b for b in self.buildings if b["owner"] == key]
            soldiers = sum(b["soldiers"] for b in owned) + sum(p["amount"] for p in self.packets if p["team"] == key)
            score[key] = (len(owned), int(soldiers))
        a, b = score["A"], score["B"]
        winner = "A" if a > b else "B" if b > a else None
        if wiped:
            winner = "B" if wiped == "A" else "A"
        self.result = {"winner": winner, "score": {k: {"buildings": v[0], "soldiers": v[1]} for k, v in score.items()},
                       "mvp": self.mvp(ended_at), "wiped": wiped, "report": self.report(ended_at)}
        if wiped:
            line = f"{TEAM_NAMES[wiped]} has no buildings left. {TEAM_NAMES[winner]} wins!"
        elif winner:
            line = f"Round over. {TEAM_NAMES[winner]} wins with {score[winner][0]} buildings."
        else:
            line = "Round over. A draw."
        self.say(line, winner, kind="round_over")
        self.shout("round_over", line, winner, mvp=self.result["mvp"])
        self.game.store.log("match_end", match=self.id, result=self.result)

    def report(self, ended_at):
        """Match stats for the teacher's full report: each team and each player."""
        teams = {k: {"built": len(team["passing"]), "captures": self.captures.get(k, 0),
                     "fortresses": sum(1 for b in self.buildings if b["owner"] == k and b["fortress"])}
                 for k, team in self.teams.items()}
        players = []
        for k, team in self.teams.items():
            for p in team["members"]:
                s = self.stat(p)
                players.append({"pid": p, "name": self.game.name(p), "team": k, "hero": self.game.hero(p),
                                "points": s["points"], "built": s["built"], "solved": s["solved"],
                                "answers": s["answers"], "duels": s["duels"], "sent": s["sent"],
                                "captures": s["captures"]})
        return {"seconds": int(max(0, ended_at - self.started_at)), "teams": teams, "players": players}

    def mvp(self, ended_at):
        """Titles for this match. Ties go to whoever got there first; a title nobody earned is left out."""
        titles = []
        members = [p for team in self.teams.values() for p in team["members"]]

        def best(value, when):
            cands = [p for p in members if value(p) > 0]
            return min(cands, key=lambda p: (-value(p), when(p))) if cands else None

        top = best(lambda p: self.stat(p)["points"], lambda p: self.stat(p)["points_t"])
        if top:
            s = self.stat(top)
            parts = []
            if s["built"]:
                parts.append("built " + ", ".join(s["built"]))
            if s["solved"]:
                parts.append("solved " + ", ".join(f'"{x}"' for x in s["solved"]))
            if s["answers"]:
                parts.append(f"{s['answers']} right exam answer{'s' if s['answers'] > 1 else ''}")
            if s["duels"]:
                parts.append(f"won {s['duels']} duel{'s' if s['duels'] > 1 else ''}")
            titles.append({"title": "Top scorer", "pid": top, "name": self.game.name(top),
                           "team": self.team_of(top), "text": "; ".join(parts) or "solved the most"})
        sender = best(lambda p: self.stat(p)["sent"], lambda p: self.stat(p)["sent_t"])
        if sender:
            titles.append({"title": "Most soldiers sent", "pid": sender, "name": self.game.name(sender),
                           "team": self.team_of(sender), "text": f"sent {self.stat(sender)['sent']} soldiers"})
        c = self.last_capture
        if c and c["pid"] and c["t"] >= ended_at - CONFIG["clutch_seconds"] and self.team_of(c["pid"]):
            left = max(0, int(ended_at - c["t"]))
            titles.append({"title": "Clutch", "pid": c["pid"], "name": self.game.name(c["pid"]),
                           "team": c["team"], "text": f"{c['what']}, {left // 60}:{left % 60:02d} before the end"})
        return titles

    def tick(self, dt):
        t = now()
        if self.status == "countdown":
            if t < self.started_at:
                return
            self.status = "running"
            self.say("The round has started. Claim a task, build it, grow your army.", kind="round_start")
            dt = 0
        if self.status != "running":
            return
        self._update_fortresses(t)
        for b in self.buildings:
            cap = self.cap(b)
            if b["soldiers"] < cap:
                b["soldiers"] = min(cap, b["soldiers"] + self.rate(b) * dt / 60.0)
        for p in self.packets:              # armies that finished a skirmish march on
            h = p["held"]
            if h and h["until"] is not None and t >= h["until"]:
                self._release(p, t)
        self._clashes(t)
        self._duel_tick(t)
        arrived = [p for p in self.packets if not p["held"] and p["arrive"] <= t]
        if arrived:
            self.packets = [p for p in self.packets if p["held"] or p["arrive"] > t]
            for p in arrived:
                self._land(p)
        self.fights = [f for f in self.fights if f["until"] > t]
        for key, team in self.teams.items():
            other = "B" if key == "A" else "A"
            for tid, claim in list(team["claims"].items()):
                if claim["until"] < t and not claim.get("checking"):
                    del team["claims"][tid]
                    title = TASK_BY_ID[tid]["title"]
                    self.say(f"{self.game.name(claim['pid'])} ran out of time on {title}.", key, kind="timeout",
                             pid=claim["pid"], msg=f"ran out of time on {title}")
                    self.game.store.log("claim_timeout", match=self.id, pid=claim["pid"], task=tid)
                    self.game.notify(claim["pid"], {"type": "claim_lost", "task": tid, "why": "time"})
                    if tid not in self.teams[other]["passing"]:
                        self.teams[other]["poach"][tid] = t + CONFIG["poach_seconds"]
                        line = f"{TEAM_NAMES[other]} can poach {title} for {CONFIG['poach_seconds']} s!"
                        self.say(line, other, kind="poach_open", name=TEAM_NAMES[other], icon="tower",
                                 msg=f"can poach {title} for {CONFIG['poach_seconds']} s")
                        self.shout("poach_open", line, other)
                        self.game.store.log("poach_open", match=self.id, team=other, task=tid)
            for tid, until in list(team["poach"].items()):
                if until < t and not any(c.get("poach") for x, c in team["claims"].items() if x == tid):
                    del team["poach"][tid]
        for pid, q in self.quiz.items():
            if q.get("qid") and q["until"] < t:
                self._quiz_wrong(pid, q, timeout=True)
        self._reinforce(t)
        own = self.owned()
        for key in self.teams:          # no buildings and no army on the road: that team is out, the match ends
            if own[key] == 0 and not any(p["team"] == key for p in self.packets):
                self.end(wiped=key)
                return
        if not self.warned and self.ends_at - t <= CONFIG["last_warning"]:
            self.warned = True
            self.shout("last_minute", "One minute left!")
            self.say("One minute left!", kind="minute")
        if t >= self.ends_at:
            self.end()

    def _update_fortresses(self, t):
        for b in self.buildings:
            if b["kind"] != "home":
                continue
            key = b["id"][0]
            done = b["owner"] == key and all(x in self.teams[key]["passing"] for x in building_tasks(b["router"]))
            if done and not b["fortress"]:
                b["fortress"] = True
                b["next_reinforce"] = t + CONFIG["fortress_every"]
                if not b["was_fortress"]:
                    line = f"{TEAM_NAMES[key]} completed the {b['router']} service: the server is a fortress!"
                    self.shout("fortress", line, key)
                    self.say(line, key, kind="fortress", name=TEAM_NAMES[key], icon="castle",
                             msg=f"completed the {b['router']} service: the server is a fortress")
                    self.game.store.log("fortress", match=self.id, building=b["id"], team=key)
                else:
                    self.say(f"{self.label(b)} is a fortress again.", key, kind="fortress", name=TEAM_NAMES[key],
                             icon="castle", msg=f"made the {b['router']} server a fortress again")
                b["was_fortress"] = True
            elif not done and b["fortress"]:
                b["fortress"] = False

    def _reinforce(self, t):
        for b in self.buildings:
            if not b["fortress"] or t < b["next_reinforce"]:
                continue
            b["next_reinforce"] = t + CONFIG["fortress_every"]
            if b["soldiers"] <= CONFIG["fortress_min"]:
                continue
            targets = [o for o in self.buildings if o is not b and o["owner"] == b["owner"]]
            if not targets:
                continue
            dst = min(targets, key=lambda o: math.hypot(o["x"] - b["x"], o["y"] - b["y"]))
            self._launch(None, b["owner"], b, dst, CONFIG["fortress_send"], auto=True)

    def _launch(self, pid, team, a, b, amount, auto=False):
        a["soldiers"] -= amount
        dist = math.hypot(a["x"] - b["x"], a["y"] - b["y"])
        t = now()
        self._pid_seq += 1
        T = max(0.1, dist / CONFIG["speed"])
        self.packets.append({"id": self._pid_seq, "team": team, "amount": amount, "from": a["id"], "to": b["id"],
                             "depart": t, "arrive": t + T, "T": T, "pid": pid, "auto": auto,
                             "hero": (self.game.hero(pid) if pid else None) or "warrior",
                             "held": None, "duel": None, "gone": False})

    # ---- clashes on the roads and hero duels
    def _k(self, p, t):
        """How far along its road a packet is (0 at its start, 1 at its target)."""
        if p["held"]:
            return p["held"]["k"]
        return min(1.0, max(0.0, (t - p["depart"]) / p["T"]))

    def _point(self, p, k):
        return road_point(self.bmap, p["from"], p["to"], k)

    def _hold(self, p, k, until):
        p["held"] = {"k": k, "until": until}

    def _release(self, p, t):
        k = p["held"]["k"]
        p["held"] = None
        p["depart"] = t - k * p["T"]
        p["arrive"] = p["depart"] + p["T"]

    def _clashes(self, t):
        ps = [p for p in self.packets if not p["gone"]]
        for i, p in enumerate(ps):
            for q in ps[i + 1:]:
                if p["gone"] or q["gone"]:
                    continue
                if p["from"] == q["from"] and p["to"] == q["to"]:
                    # a friendly army that catches up with a halted one joins it
                    if p["team"] == q["team"] and bool(p["held"]) != bool(q["held"]):
                        held, mov = (p, q) if p["held"] else (q, p)
                        if self._k(mov, t) >= held["held"]["k"]:
                            held["amount"] += mov["amount"]
                            mov["gone"] = True
                    continue
                if p["team"] == q["team"] or p["from"] != q["to"] or p["to"] != q["from"]:
                    continue
                if p["duel"] or q["duel"]:
                    continue                    # an army in a duel cannot be attacked
                kp, kq = self._k(p, t), self._k(q, t)
                if kp + kq >= 1:
                    self._meet(p, q, t, kp, kq)
        self.packets = [p for p in self.packets if not p["gone"]]

    def _meet(self, p, q, t, kp, kq):
        k = min(1.0, max(0.0, (kp + 1 - kq) / 2))       # the meeting point, from p's start
        a, b = (p, q) if p["team"] == "A" else (q, p)
        x, y = self._point(p, k)
        self._hold(p, k, None)
        self._hold(q, 1 - k, None)
        if a["amount"] >= CONFIG["duel_min"] and b["amount"] >= CONFIG["duel_min"] and self.status == "running":
            self._duel_call(a, b, t, x, y)
        else:
            self._skirmish(a, b, t, x, y)

    def _skirmish(self, a, b, t, x, y):
        """No duel: the smaller army is subtracted from the bigger one; the rest marches on."""
        na, nb = a["amount"], b["amount"]
        self.fights.append({"x": x, "y": y, "until": t + CONFIG["clash_pause"], "amounts": {"A": na, "B": nb},
                            "heroes": {"A": a["hero"], "B": b["hero"]}})
        for p in (a, b):
            p["duel"] = None
        if na > nb:
            a["amount"], b["gone"], win = na - nb, True, a
        elif nb > na:
            b["amount"], a["gone"], win = nb - na, True, b
        else:
            a["gone"] = b["gone"] = True
            win = None
        if win:
            win["held"]["until"] = t + CONFIG["clash_pause"]
            line = (f"{TEAM_NAMES['A']} {na} and {TEAM_NAMES['B']} {nb} clashed on the road: "
                    f"{win['amount']} {TEAM_NAMES[win['team']]} soldiers march on.")
            short = f"{win['amount']} {TEAM_NAMES[win['team']]} soldiers march on"
        else:
            line = f"{TEAM_NAMES['A']} {na} and {TEAM_NAMES['B']} {nb} clashed on the road: nobody is left."
            short = "nobody is left"
        self.say(line, win["team"] if win else None, kind="clash", name="Clash", icon="clash",
                 msg=f"{TEAM_NAMES['A']} {na}, {TEAM_NAMES['B']} {nb} on the road. {short}")
        self.shout("clash", "", None)
        self.game.store.log("clash", match=self.id, amounts={"A": na, "B": nb}, left=win["amount"] if win else 0,
                            team=win["team"] if win else None)

    def _duel_call(self, a, b, t, x, y):
        self._duel_seq += 1
        did = f"{self.id}-D{self._duel_seq}"
        d = {"id": did, "packets": {"A": a, "B": b}, "x": x, "y": y, "phase": "call", "t0": t,
             "call_until": t + CONFIG["duel_call"], "fighters": {}, "score": {"A": 0, "B": 0},
             "time": {"A": 0.0, "B": 0.0}, "qs": [], "qi": -1, "q": None, "next_at": 0.0, "events": [],
             "winner": None, "ended_at": None, "why": ""}
        a["duel"] = b["duel"] = did
        self.duels[did] = d
        self.say(f"Clash on the road: {a['amount']} {TEAM_NAMES['A']} against {b['amount']} {TEAM_NAMES['B']}. "
                 f"Press Fight within {CONFIG['duel_call']} s to duel!", kind="duel_call")
        self.shout("duel_call", "", None, duel=did)
        self.game.store.log("duel_call", match=self.id, duel=did, amounts={"A": a["amount"], "B": b["amount"]})

    def fighting(self, pid):
        return any(pid in d["fighters"].values() for d in self.duels.values() if d["phase"] in ("call", "fight"))

    def activity(self, pid, t):
        """What the hero icon on the teacher's strip plays (attack, run or idle) and the line under it when attacking."""
        if self.status != "running":
            return "idle", ""                                      # the match is over (or not started)
        for d in self.duels.values():                              # in a duel
            if d["phase"] in ("call", "fight") and pid in d["fighters"].values():
                other = next((p for p in d["fighters"].values() if p != pid), None)
                return "attack", f"Duel with {self.game.name(other)}" if other else "Duel"
        q = self.quiz.get(pid)
        if q and q["qid"] and q["until"] > t:
            return "attack", "Exam tower"                          # answering at the Exam tower
        d = self.drafts.get(pid)
        if d and d["kind"] == "puzzle" and t - d["t"] < 60:       # solving a Barracks or Archery range puzzle
            b = next((b for b in self.buildings if b["kind"] == "puzzle" and b["puzzle"] == d["id"]), None)
            return "attack", (self.label(b)[4:].capitalize() + " puzzle") if b else "Centre puzzle"
        for p in self.packets:                                     # their army marches on a building the team does not hold
            b = self.bmap[p["to"]]
            if p.get("pid") == pid and b["owner"] != p["team"]:
                where = self.label(b)
                return "attack", f"Attacking {where[4:] if where.startswith('the ') else where}"
        if any(c["pid"] == pid for team in self.teams.values() for c in team["claims"].values()):
            return "run", ""                                       # building a task (the strip shows the task)
        return "idle", ""

    def duel_fight(self, pid, did):
        team_key = self.team_of(pid)
        d = self.duels.get(did)
        if not d or d["phase"] != "call" or team_key is None or self.status != "running":
            return {"ok": False, "why": "too late: the call is over"}
        if team_key in d["fighters"]:
            return {"ok": False, "why": f"{self.game.name(d['fighters'][team_key])} already fights for your team"}
        if self.fighting(pid):
            return {"ok": False, "why": "you are already in a duel"}
        d["fighters"][team_key] = pid
        self.say(f"{self.game.name(pid)} steps up for {TEAM_NAMES[team_key]}.", team_key, kind="step_up",
                 pid=pid, msg=f"steps up for {TEAM_NAMES[team_key]}")
        self.game.store.log("duel_fight", match=self.id, duel=did, pid=pid, team=team_key)
        if len(d["fighters"]) == 2:
            self._duel_begin(d, now())
        return {"ok": True}

    def _duel_begin(self, d, t):
        d["phase"] = "fight"
        d["next_at"] = t + CONFIG["duel_intro"]
        fa, fb = d["fighters"]["A"], d["fighters"]["B"]
        seen = self.game.duel_seen
        ids = [q["id"] for q in DUEL]
        random.shuffle(ids)
        ids.sort(key=lambda q: (q in seen.get(fa, ())) + (q in seen.get(fb, ())))
        d["qs"] = ids[:CONFIG["duel_max_q"]]
        names = {k: {"name": self.game.name(p), "hero": self.game.hero(p) or "warrior"} for k, p in d["fighters"].items()}
        line = f"Duel! {names['A']['name']} against {names['B']['name']}"
        self.say(line + f", first to {CONFIG['duel_win']}.", kind="duel_start", pid=d["fighters"]["A"],
                 pid2=d["fighters"]["B"], msg=f"duels {names['B']['name']}, first to {CONFIG['duel_win']}")
        self.shout("duel", line, None, duel=d["id"], fighters=names,
                   amounts={k: d["packets"][k]["amount"] for k in "AB"})
        self.game.store.log("duel_start", match=self.id, duel=d["id"], fighters=d["fighters"], qs=d["qs"])

    def _duel_ask(self, d, t):
        d["qi"] += 1
        qid = d["qs"][d["qi"]]
        order = list(range(5))
        random.shuffle(order)
        d["q"] = {"qid": qid, "order": order, "start": t, "until": t + CONFIG["duel_q_seconds"], "answers": {}}
        for pid in d["fighters"].values():
            self.game.duel_seen.setdefault(pid, set()).add(qid)
            self._send_q(d, pid)

    def _send_q(self, d, pid):
        q = d["q"]
        question = DUEL_BY_ID[q["qid"]]
        side = next(k for k, p in d["fighters"].items() if p == pid)
        mine = q["answers"].get(side)
        self.game.notify(pid, {"type": "duel_q", "duel": d["id"], "qi": d["qi"], "n": CONFIG["duel_max_q"],
                               "q": question["q"], "options": [question["options"][i] for i in q["order"]],
                               "until": q["until"], "score": d["score"], "side": side,
                               "chosen": mine["choice"] if mine else None})

    def duel_sync(self, pid):
        for d in self.duels.values():
            if d["phase"] == "fight" and d["q"] and pid in d["fighters"].values():
                self._send_q(d, pid)

    def duel_answer(self, pid, did, qi, choice):
        d = self.duels.get(did)
        t = now()
        if not d or d["phase"] != "fight" or not d["q"] or d["qi"] != qi:
            return
        side = next((k for k, p in d["fighters"].items() if p == pid), None)
        q = d["q"]
        if side is None or side in q["answers"] or t > q["until"] or not isinstance(choice, int) or not 0 <= choice < 5:
            return
        right = q["order"][choice] == DUEL_BY_ID[q["qid"]]["answer"]
        q["answers"][side] = {"choice": choice, "right": right, "at": t}
        self.game.store.log("duel_answer", match=self.id, duel=did, pid=pid, q=q["qid"], right=right,
                            seconds=round(t - q["start"], 2))
        if len(q["answers"]) == 2:
            self._duel_settle(d, t)

    def _duel_settle(self, d, t):
        q = d["q"]
        question = DUEL_BY_ID[q["qid"]]
        shown = q["order"].index(question["answer"])
        for side in "AB":
            a = q["answers"].get(side)
            if a and a["right"]:
                d["score"][side] += 1
                d["time"][side] += a["at"] - q["start"]
            d["events"].append({"seq": self.game.next_seq(), "qi": d["qi"], "side": side,
                                "right": bool(a and a["right"]), "answered": bool(a)})
        for side, pid in d["fighters"].items():
            a = q["answers"].get(side)
            o = q["answers"].get("B" if side == "A" else "A")
            self.game.notify(pid, {"type": "duel_r", "duel": d["id"], "qi": d["qi"], "answer": shown,
                                   "chosen": a["choice"] if a else None, "right": bool(a and a["right"]),
                                   "other": "right" if o and o["right"] else "wrong" if o else "none",
                                   "score": d["score"]})
        d["q"] = None
        d["next_at"] = t + CONFIG["duel_gap"]
        sa, sb, win = d["score"]["A"], d["score"]["B"], CONFIG["duel_win"]
        last = d["qi"] + 1 >= min(CONFIG["duel_max_q"], len(d["qs"]))
        if sa >= win or sb >= win or last:
            if sa != sb and (max(sa, sb) >= win and min(sa, sb) < win or last):
                winner = "A" if sa > sb else "B"
            elif sa == 0 and sb == 0:
                return self._duel_off(d, t, "nobody answered right")
            elif d["time"]["A"] != d["time"]["B"]:
                winner = "A" if d["time"]["A"] < d["time"]["B"] else "B"
            else:
                return self._duel_off(d, t, "a perfect tie")
            self._duel_finish(d, t, winner)

    def _duel_finish(self, d, t, winner):
        loser = "B" if winner == "A" else "A"
        d.update(phase="done", winner=winner, ended_at=t)
        wp, lp = d["packets"][winner], d["packets"][loser]
        lp["gone"] = True
        self.packets = [p for p in self.packets if not p["gone"]]
        wp["duel"] = None
        wp["held"]["until"] = t + 2.0          # the last blow plays, then the army marches on
        pid = d["fighters"][winner]
        so_far = sum(v for k, v in self.game.store.player(pid)["earned"].items() if k.startswith("duel:"))
        pay = max(0, min(CONFIG["duel_points"], CONFIG["duel_points_max"] - so_far))
        got = self.award(pid, f"duel:{d['id']}", pay, "won a duel") if pay else 0
        self.stat(pid)["duels"] += 1
        sa, sb = d["score"]["A"], d["score"]["B"]
        tie = " on time" if sa == sb else ""
        line = (f"{self.game.name(pid)} wins the duel {sa}:{sb}{tie}! "
                f"{wp['amount']} {TEAM_NAMES[winner]} soldiers march on.")
        loser = d["fighters"]["B" if winner == "A" else "A"]
        self.say(line, winner, kind="duel_win", pid=pid, pid2=loser,
                 msg=f"won the duel {sa}:{sb}{tie} against {self.game.name(loser)}. "
                     f"{wp['amount']} {TEAM_NAMES[winner]} soldiers march on")
        self.shout("duel_win", line, winner, duel=d["id"])
        self.game.store.log("duel_end", match=self.id, duel=d["id"], winner=winner, pid=pid, points=got,
                            score=d["score"], time={k: round(v, 2) for k, v in d["time"].items()})
        for side, p in d["fighters"].items():
            self.game.notify(p, {"type": "duel_end", "duel": d["id"], "winner": winner, "won": side == winner,
                                 "points": got if side == winner else 0, "score": d["score"], "tie": bool(tie),
                                 "amount": wp["amount"]})

    def _duel_off(self, d, t, why):
        """No duel after all: the armies fight it out by subtraction."""
        d.update(phase="off", ended_at=t, why=why)
        a, b = d["packets"]["A"], d["packets"]["B"]
        self.say(f"No duel ({why}).", kind="no_duel", name="No duel", msg=f"({why})")
        self.game.store.log("duel_off", match=self.id, duel=d["id"], why=why)
        for side, pid in d["fighters"].items():
            self.game.notify(pid, {"type": "duel_end", "duel": d["id"], "winner": None, "off": True,
                                   "why": f"No duel: {why}. The armies fought it out.", "score": d["score"]})
        if not a["gone"] and not b["gone"]:
            self._skirmish(a, b, t, d["x"], d["y"])
            self.packets = [p for p in self.packets if not p["gone"]]

    def _duel_tick(self, t):
        for d in list(self.duels.values()):
            if d["phase"] == "call" and t >= d["call_until"]:
                missing = [TEAM_NAMES[k] for k in "AB" if k not in d["fighters"]]
                self._duel_off(d, t, " and ".join(missing) + " did not answer the call")
            elif d["phase"] == "fight":
                if d["q"] is None and t >= d["next_at"]:
                    self._duel_ask(d, t)
                elif d["q"] is not None and t >= d["q"]["until"]:
                    self._duel_settle(d, t)
            elif d["phase"] in ("done", "off") and t > d["ended_at"] + 6:
                del self.duels[d["id"]]

    def duel_view(self, d, t):
        q = d["q"]
        return {
            "id": d["id"], "phase": d["phase"], "x": d["x"], "y": d["y"], "call_until": d["call_until"],
            "next_at": d["next_at"], "q_until": q["until"] if q else None, "qi": d["qi"], "n": CONFIG["duel_max_q"],
            "score": d["score"], "winner": d["winner"], "why": d["why"], "ended_at": d["ended_at"],
            "fighters": {k: {"pid": p, "name": self.game.name(p), "hero": self.game.hero(p) or "warrior"}
                         for k, p in d["fighters"].items()},
            "amounts": {k: p["amount"] for k, p in d["packets"].items()},
            "heroes": {k: p["hero"] for k, p in d["packets"].items()},
            "answered": {k: k in q["answers"] for k in "AB"} if q else {"A": False, "B": False},
            "events": d["events"][-12:],
        }

    def _captured(self, b, team_key, pid, how, what):
        t = now()
        self.last_capture = {"t": t, "pid": pid, "team": team_key, "building": b["id"], "what": what}
        self.captures[team_key] = self.captures.get(team_key, 0) + 1
        if pid:
            self.stat(pid)["captures"] += 1
        self.game.store.log("capture", match=self.id, building=b["id"], team=team_key, by=how, pid=pid)
        self._check_lead(b, team_key)

    def _check_lead(self, b, team_key):
        own = self.owned()
        a, c = own["A"], own["B"]
        leader = "A" if a > c else "B" if c > a else None
        if a < c:
            self.was_behind.add("A")
        if c < a:
            self.was_behind.add("B")
        if leader is not None and leader != self.leader and leader in self.was_behind:
            line = f"Comeback! {TEAM_NAMES[leader]} takes the lead, {own[leader]} buildings to {own['B' if leader == 'A' else 'A']}."
            self.shout("comeback", line, leader)
            self.say(line, leader, kind="comeback", name=TEAM_NAMES[leader], icon="tower",
                     msg=f"takes the lead, {own[leader]} buildings to {own['B' if leader == 'A' else 'A']}")
            self.was_behind.discard(leader)
        if leader is not None:
            self.leader = leader

    def _land(self, p):
        b = self.bmap[p["to"]]
        if b["owner"] == p["team"]:
            b["soldiers"] = max(b["soldiers"], min(self.cap(b), b["soldiers"] + p["amount"]))
            return
        b["soldiers"] -= p["amount"]
        if b["soldiers"] < 0:
            old = b["owner"]
            b["owner"] = p["team"]
            b["soldiers"] = -b["soldiers"]
            took_from = f" from {TEAM_NAMES[old]}" if old and not (b["kind"] == "home" and b["id"][0] == old) else ""
            line = f"{TEAM_NAMES[p['team']]} captured {self.label(b)}{took_from}!"
            short = f"captured {self.label(b)}{took_from}"
            if p.get("pid"):
                self.say(line, p["team"], kind="capture", pid=p["pid"], msg=short)
            else:                                           # fortress reinforcements: no one sent them
                self.say(line, p["team"], kind="capture", name=TEAM_NAMES[p["team"]], icon="tower", msg=short)
            self.shout("capture", line, p["team"], building=b["id"])
            self._captured(b, p["team"], p.get("pid"), "soldiers", f"took {self.label(b)} with {p['amount']} soldiers")

    def label(self, b):
        if b["kind"] == "home":
            return f"{TEAM_NAMES[b['id'][0]]}'s {b['router']} server"
        if b["kind"] == "exam":
            return "the Exam tower"
        return "the Barracks" if b["id"] == "C-top" else "the Archery range"

    # ---- actions
    def send(self, pid, src, dst):
        team = self.team_of(pid)
        a, b = self.bmap.get(src), self.bmap.get(dst)
        if self.status != "running" or not a or not b or a is b or a["owner"] != team:
            return
        amount = int(a["soldiers"] // 2)
        if amount < 1:
            return
        self._launch(pid, team, a, b, amount)
        s = self.stat(pid)
        s["sent"] += amount
        s["sent_t"] = now()

    def claim(self, pid, tid):
        team_key = self.team_of(pid)
        if self.status != "running" or tid not in TASK_BY_ID or team_key is None:
            return {"ok": False, "why": "not now"}
        team = self.teams[team_key]
        if tid in team["passing"]:
            return {"ok": False, "why": "your team has already built this one"}
        c = team["claims"].get(tid)
        if c and c["pid"] != pid:
            return {"ok": False, "why": f"{self.game.name(c['pid'])} is working on it"}
        if c:
            return {"ok": True, "task": tid, "until": c["until"], "poach": bool(c.get("poach"))}
        if self.missing_needs(team_key, tid):
            missing = [n for n in TASK_BY_ID[tid]["needs"] if n not in team["passing"]]
            return {"ok": False, "why": "locked: your team must build " + " and ".join(TASK_BY_ID[n]["title"] for n in missing) + " first"}
        for other_tid, other in team["claims"].items():
            if other["pid"] == pid and other_tid != tid:
                return {"ok": False, "why": "finish or drop your current task first"}
        minutes = TIERS[TASK_BY_ID[tid]["tier"]][2]
        t = now()
        until = t + minutes * 60
        poach = team["poach"].get(tid, 0) > t
        team["claims"][tid] = {"pid": pid, "until": until, "poach": poach}
        self.say(f"{self.game.name(pid)} {'is poaching' if poach else 'took'} {TASK_BY_ID[tid]['title']}.", team_key,
                 kind="took", pid=pid, msg=f"{'is poaching' if poach else 'took'} {TASK_BY_ID[tid]['title']}")
        self.game.store.log("claim", match=self.id, pid=pid, task=tid, poach=poach)
        return {"ok": True, "task": tid, "until": until, "poach": poach}

    def unclaim(self, pid, tid):
        team = self.teams.get(self.team_of(pid) or "")
        if team and team["claims"].get(tid, {}).get("pid") == pid and not team["claims"][tid].get("checking"):
            del team["claims"][tid]
            self.game.store.log("unclaim", match=self.id, pid=pid, task=tid)

    def cooldown_left(self, pid):
        return max(0.0, CONFIG["submit_cooldown"] - (now() - self.cooldown.get(pid, 0)))

    async def submit_task(self, pid, tid, code):
        team_key = self.team_of(pid)
        team = self.teams.get(team_key or "")
        claim = team["claims"].get(tid) if team else None
        if self.status != "running" or not claim or claim["pid"] != pid:
            return {"ok": False, "why": "you do not hold this task (time is up?)"}
        if claim.get("checking"):
            return {"ok": False, "why": "already checking"}
        if self.cooldown_left(pid) > 0:
            return {"ok": False, "why": f"wait {math.ceil(self.cooldown_left(pid))} s"}
        if len(code) > 6000:
            return {"ok": False, "why": "the code is too long"}
        self.cooldown[pid] = now()
        claim["checking"] = True
        before = set(team["passing"])
        code_by_task = {t: team["code"][t]["code"] for t in before}
        code_by_task[tid] = code
        self.game.store.log("submit", match=self.id, pid=pid, task=tid, code=code)
        try:
            res = await referee.run_job(content.api_job(code_by_task, sorted(before | {tid})))
        finally:
            claim.pop("checking", None)
        mine = [r for r in res["results"] if r["task"] == tid]
        broken = sorted({r["task"] for r in res["results"] if r["task"] != tid and not r["ok"]})
        passed = res["build_error"] is None and mine and all(r["ok"] for r in mine) and not broken
        visible = set(content.visible_tests(tid))
        report = [{"name": r["name"] if r["name"] in visible else "hidden test", "ok": r["ok"], "msg": r["msg"]} for r in mine]
        title = TASK_BY_ID[tid]["title"]
        if passed and self.status == "running":
            team["code"][tid] = {"code": code, "author": pid, "t": now()}
            team["passing"].add(tid)
            team["claims"].pop(tid, None)
            tier = TASK_BY_ID[tid]["tier"]
            got = self.award(pid, f"task:{tid}", TIERS[tier][0], f"built {title}")
            self.stat(pid)["built"].append(title)
            self.say(f"{self.game.name(pid)} built {title}: +{TIERS[tier][1]} soldiers/min.", team_key, kind="build",
                     pid=pid, msg=f"built {title}: +{TIERS[tier][1]}/min")
            self.game.store.log("task_pass", match=self.id, pid=pid, task=tid, points=got)
            if not self.first_build:
                self.first_build = True
                self.shout("first_build", f"First build: {self.game.name(pid)} built {title}!", team_key)
            poach_points = 0
            if claim.get("poach"):
                hb = self.home(team_key, TASK_BY_ID[tid]["building"])
                if hb["owner"] == team_key:
                    hb["soldiers"] += CONFIG["poach_soldiers"]
                poach_points = self.award(pid, f"poach:{self.id}:{tid}", CONFIG["poach_points"], f"poached {title}")
                line = f"Poached! {self.game.name(pid)} built {title} for {TEAM_NAMES[team_key]}: +{CONFIG['poach_soldiers']} soldiers."
                self.say(line, team_key, kind="poach", pid=pid,
                         msg=f"poached {title} for {TEAM_NAMES[team_key]}: +{CONFIG['poach_soldiers']} soldiers")
                self.shout("poach", line, team_key)
                self.game.store.log("poach", match=self.id, pid=pid, task=tid, points=poach_points)
            team["poach"].pop(tid, None)
            return {"ok": True, "passed": True, "points": got, "poach": bool(claim.get("poach")),
                    "poach_points": poach_points, "report": report}
        why = res["build_error"] or ("it breaks " + ", ".join(TASK_BY_ID[b]["title"] for b in broken) if broken else "")
        for b in self.buildings:
            if b["owner"] == team_key and b["kind"] == "home" and b["router"] == TASK_BY_ID[tid]["building"]:
                b["paused_until"] = now() + CONFIG["fail_pause"]
                self.say(f"500! {self.game.name(pid)}'s {title} failed. {self.label(b)} is down for {CONFIG['fail_pause']} s.", team_key, kind="fail",
                         pid=pid, msg=f"500 on {title}. {self.label(b)} is down for {CONFIG['fail_pause']} s")
                self.shout("down", f"500! {self.label(b)} is down.", team_key)
        self.game.store.log("task_fail", match=self.id, pid=pid, task=tid, why=why[:300])
        return {"ok": True, "passed": False, "why": why, "report": report}

    async def submit_puzzle(self, pid, bid, code):
        team_key = self.team_of(pid)
        b = self.bmap.get(bid)
        if self.status != "running" or not b or b["kind"] != "puzzle" or team_key is None:
            return {"ok": False, "why": "not now"}
        if b["owner"] == team_key:
            return {"ok": False, "why": "your team already holds this building"}
        if self.cooldown_left(pid) > 0:
            return {"ok": False, "why": f"wait {math.ceil(self.cooldown_left(pid))} s"}
        if len(code) > 6000:
            return {"ok": False, "why": "the code is too long"}
        self.cooldown[pid] = now()
        puzzle_id = b["puzzle"]
        self.game.store.log("puzzle_submit", match=self.id, pid=pid, puzzle=puzzle_id, code=code)
        res = await referee.run_job(content.puzzle_job(puzzle_id, code))
        p = PUZZLE_BY_ID[puzzle_id]
        n_vis = len(p["visible"])
        report = [{"name": r["name"] if i < n_vis else "hidden case", "ok": r["ok"], "msg": r["msg"]} for i, r in enumerate(res["results"])]
        passed = res["build_error"] is None and res["results"] and all(r["ok"] for r in res["results"])
        if not passed:
            self.game.store.log("puzzle_fail", match=self.id, pid=pid, puzzle=puzzle_id)
            return {"ok": True, "passed": False, "why": res["build_error"] or "", "report": report}
        got = self.award(pid, f"puzzle:{puzzle_id}", CONFIG["puzzle_points"], f"solved {p['title']}")
        captured = self.status == "running" and b["puzzle"] == puzzle_id and b["owner"] != team_key
        if captured:
            self.stat(pid)["solved"].append(p["title"])
            b["owner"] = team_key
            b["soldiers"] = float(CONFIG["capture_garrison"])
            b["puzzle"] = self._next_puzzle()
            line = f"{self.game.name(pid)} solved \"{p['title']}\" and took {self.label(b)}!"
            self.say(line, team_key, kind="capture", pid=pid, msg=f"solved \"{p['title']}\" and took {self.label(b)}")
            self.shout("capture", line, team_key, building=bid)
            self._captured(b, team_key, pid, "puzzle", f"solved \"{p['title']}\" and took {self.label(b)}")
        return {"ok": True, "passed": True, "points": got, "captured": captured, "report": report}

    def quiz_start(self, pid, bid):
        team_key = self.team_of(pid)
        b = self.bmap.get(bid)
        if self.status != "running" or not b or b["kind"] != "exam" or team_key is None:
            return {"ok": False, "why": "not now"}
        if b["owner"] == team_key:
            return {"ok": False, "why": "your team already holds the Exam tower"}
        q = self.quiz.setdefault(pid, {"qid": None, "until": 0, "streak": 0, "locked_until": 0, "asked": set()})
        if q["locked_until"] > now():
            return {"ok": False, "why": f"locked for {math.ceil(q['locked_until'] - now())} s"}
        if q["qid"]:
            question = QUIZ_BY_ID[q["qid"]]
        else:
            fresh = [x for x in QUIZ if x["id"] not in q["asked"] and not self.game.store.has(pid, f"quiz:{x['id']}")]
            pool = fresh or [x for x in QUIZ if x["id"] not in q["asked"]] or QUIZ
            question = random.choice(pool)
            q["qid"] = question["id"]
            q["asked"].add(question["id"])
            q["until"] = now() + CONFIG["quiz_seconds"]
        return {"ok": True, "qid": question["id"], "q": question["q"], "options": question["options"],
                "until": q["until"], "streak": q["streak"], "need": CONFIG["quiz_streak"]}

    def _quiz_wrong(self, pid, q, timeout=False, choice=None):
        question = QUIZ_BY_ID[q["qid"]]
        q.update(qid=None, streak=0, locked_until=now() + CONFIG["quiz_lock"])
        self.game.store.log("quiz_wrong", match=self.id, pid=pid, q=question["id"], choice=choice, timeout=timeout)
        self.game.notify(pid, {"type": "quiz_result", "right": False, "timeout": timeout,
                               "answer": question["answer"], "locked_until": q["locked_until"]})

    def quiz_answer(self, pid, qid, choice):
        team_key = self.team_of(pid)
        q = self.quiz.get(pid)
        b = self.bmap["C-mid"]
        if not q or q["qid"] != qid:
            return
        if q["until"] < now():
            self._quiz_wrong(pid, q, timeout=True)
            return
        question = QUIZ_BY_ID[qid]
        if choice != question["answer"]:
            self._quiz_wrong(pid, q, choice=choice)
            return
        got = self.award(pid, f"quiz:{qid}", CONFIG["quiz_points"], f"answered {qid}")
        self.stat(pid)["answers"] += 1
        q["qid"] = None
        q["streak"] += 1
        self.game.store.log("quiz_right", match=self.id, pid=pid, q=qid, points=got)
        captured = False
        if q["streak"] >= CONFIG["quiz_streak"] and self.status == "running" and b["owner"] != team_key:
            b["owner"] = team_key
            b["soldiers"] = float(CONFIG["capture_garrison"])
            q["streak"] = 0
            captured = True
            line = f"{self.game.name(pid)} passed the exam and took the Exam tower!"
            self.say(line, team_key, kind="capture", pid=pid, msg="passed the exam and took the Exam tower")
            self.shout("capture", line, team_key, building="C-mid")
            self._captured(b, team_key, pid, "quiz", "passed the exam and took the Exam tower")
        self.game.notify(pid, {"type": "quiz_result", "right": True, "points": got, "streak": q["streak"],
                               "captured": captured, "answer": question["answer"]})

    def draft(self, pid, kind, item, code):
        d = self.drafts.get(pid)
        t = now()
        self.drafts[pid] = {"kind": kind, "id": item, "code": code[:6000], "t": t}
        if not d or d["code"] != code and t - d.get("logged", 0) > 3:
            self.drafts[pid]["logged"] = t
            self.game.store.log("draft", match=self.id, pid=pid, item=item, code=code[:6000])
        else:
            self.drafts[pid]["logged"] = d.get("logged", 0)

    # ---- views
    def snapshot(self, teacher=False):
        t = now()
        teams = {}
        for key, team in self.teams.items():
            teams[key] = {
                "name": TEAM_NAMES[key],
                "members": [{"id": p, "name": self.game.name(p), "online": self.game.online(p),
                             "hero": self.game.hero(p),
                             **({"points": self.game.store.player(p)["points"],
                                  **dict(zip(("act", "doing"), self.activity(p, t)))} if teacher else {})}
                            for p in team["members"]],
                "passing": sorted(team["passing"]),
                "authors": {tid: self.game.name(c["author"]) for tid, c in team["code"].items()},
                "claims": {tid: {"pid": c["pid"], "name": self.game.name(c["pid"]), "until": c["until"],
                                 "checking": bool(c.get("checking")), "poach": bool(c.get("poach"))}
                           for tid, c in team["claims"].items()},
                "poach": {tid: until for tid, until in team["poach"].items() if until > t},
            }
        snap = {
            "id": self.id, "status": self.status, "now": t, "ends_at": self.ends_at, "started_at": self.started_at,
            "buildings": [{"id": b["id"], "kind": b["kind"], "owner": b["owner"], "router": b["router"],
                           "x": b["x"], "y": b["y"], "soldiers": int(b["soldiers"]), "rate": self.rate(b),
                           "paused": b["paused_until"] > t, "puzzle": b["puzzle"], "fortress": b["fortress"]}
                          for b in self.buildings],
            "packets": [{**{k: p[k] for k in ("id", "team", "amount", "from", "to", "depart", "arrive", "hero")},
                         "k": p["held"]["k"] if p["held"] else None, "duel": p["duel"]} for p in self.packets],
            "duels": [self.duel_view(d, t) for d in self.duels.values()],
            "fights": self.fights,
            "teams": teams,
            "feed": self.log_for(None, t) if teacher else [],
            "result": self.result,
        }
        if teacher:
            snap["announce"] = list(self.announce)
        return snap

    def team_code(self, team_key):
        team = self.teams[team_key]
        return {tid: c["code"] for tid, c in team["code"].items()}


# ---------------------------------------------------------------------------- game

def team_sizes(n):
    """Team sizes for n players (n even, at least 4): as many 3 vs 3 matches as fit, the rest 2 vs 2.
    Returns one size per team, two teams per match: 22 -> [3, 3, 3, 3, 3, 3, 2, 2]."""
    a = n // 6
    while a >= 0 and (n - 6 * a) % 4:
        a -= 1
    return [3] * (2 * a) + [2] * (2 * ((n - 6 * a) // 4))


def snake_draft(players, sizes):
    """Deal players (strongest first) to teams of the given sizes: 1, 2, ..., k, k, ..., 2, 1, ...,
    skipping full teams, so each team gets one player from every band of strength."""
    teams = [[] for _ in sizes]
    order = list(range(len(sizes)))
    forward, i = True, 0
    for pid in players:
        while True:
            line = order if forward else order[::-1]
            if i >= len(line):
                forward, i = not forward, 0
                continue
            k = line[i]
            i += 1
            if len(teams[k]) < sizes[k]:
                teams[k].append(pid)
                break
    return teams

class Game:
    def __init__(self, roster: list):
        self.roster = {p["id"]: p for p in roster}
        self.store = Store()
        self.sessions = {}         # token -> pid
        self.sockets = {}          # pid -> websocket
        self.teachers = set()
        self.round_no = 0
        self.round_status = "lobby"   # lobby | setup | running | ended
        self.matches: dict[str, Match] = {}
        self.watch = {}            # teacher websocket -> pid being watched
        self.sitting_out = set()    # the teacher's "Out" button: left out of every draw
        self.minutes = CONFIG["round_minutes"]
        self.round_sitters = []     # who sits out the round just formed, by rotation
        self.sat_count = {}         # pid -> rounds sat out (counted when a round starts)
        self.last_sat_out = set()   # sat out the last started round: they always play the next one
        self._counted_round = 0
        self._seq = 0
        self.duel_seen = {}         # pid -> duel questions already asked this lesson
        self.store.ledger.setdefault("heroes", {})

    # ---- heroes (picked once per lesson, kept in the ledger)
    def hero(self, pid):
        return self.store.ledger["heroes"].get(pid)

    def pick_hero(self, pid, hero):
        if hero not in HEROES:
            return {"ok": False, "why": "unknown hero"}
        if self.hero(pid):
            return {"ok": False, "why": "you already picked your hero for this lesson"}
        self.store.ledger["heroes"][pid] = hero
        self.store.save()
        self.store.log("hero", pid=pid, hero=hero)
        return {"ok": True, "hero": hero}

    def next_seq(self):
        self._seq += 1
        return self._seq

    # ---- people
    def name(self, pid):
        p = self.roster.get(pid)
        return p["name"] if p else pid

    def online(self, pid):
        return pid in self.sockets

    def match_of(self, pid):
        for m in self.matches.values():
            if m.team_of(pid):
                return m
        return None

    def notify(self, pid, msg):
        ws = self.sockets.get(pid)
        if ws:
            asyncio.ensure_future(self._send(ws, msg))

    async def _send(self, ws, msg):
        try:
            await ws.send_text(json.dumps(msg, ensure_ascii=False))
        except Exception:  # noqa: BLE001  (socket closed)
            pass

    # ---- rounds
    def form_round(self):
        """As many 3 vs 3 matches as fit, the rest 2 vs 2, so at most one player sits out (an odd
        number online). 22 online: three 3 vs 3 and one 2 vs 2. Both teams of a match are always
        the same size. With 2 or 3 online: one match, split as evenly as possible. The one who sits
        out: whoever sat out least so far (random tie-break), never someone who sat out the last round."""
        players = [pid for pid in self.sockets if pid not in self.sitting_out and pid in self.roster]
        n = len(players)
        if n < 2:
            return "need at least 2 players online"
        if n < 4:
            sizes, sitters = [(n + 1) // 2, n // 2], []
        else:
            sitters = self.pick_sitters(players, n % 2)
            sizes = team_sizes(n - n % 2)
        n_matches = len(sizes) // 2
        playing = [p for p in players if p not in sitters]
        for p in playing:
            if not self.hero(p):                   # did not pick in time: a random hero
                self.store.ledger["heroes"][p] = random.choice(HEROES)
                self.store.log("hero", pid=p, hero=self.hero(p), auto=True)
                self.notify(p, self.me(p))
        self.store.save()
        playing.sort(key=lambda p: -self.roster[p]["avg"])
        teams = snake_draft(playing, sizes)        # by journal average, so every team is about as strong
        # neighbouring teams of the draft are the closest in strength and the same size: they meet.
        # The order of the matches and which team is Blue are random.
        pairs = [random.sample(teams[i:i + 2], 2) for i in range(0, len(teams), 2)]
        random.shuffle(pairs)
        teams = [t for pair in pairs for t in pair]
        self.round_no += 1
        self.matches = {}
        for k in range(n_matches):
            mid = f"R{self.round_no}M{k + 1}"
            self.matches[mid] = Match(self, mid, teams[2 * k], teams[2 * k + 1])
        self.round_sitters = sitters
        self.round_status = "setup"
        self.store.log("round_formed", round=self.round_no, sitting_out=sitters,
                       matches={m.id: {k: t["members"] for k, t in m.teams.items()} for m in self.matches.values()})
        return None

    def pick_sitters(self, players, k):
        if k <= 0:
            return []
        count = lambda p: self.sat_count.get(p, 0)  # noqa: E731
        free = [p for p in players if p not in self.last_sat_out]
        random.shuffle(free)
        free.sort(key=count)                       # stable: the shuffle breaks ties
        pick = free[:k]
        if len(pick) < k:                          # only if almost everyone sat out last time
            rest = [p for p in players if p in self.last_sat_out]
            random.shuffle(rest)
            rest.sort(key=count)
            pick += rest[:k - len(pick)]
        return pick

    def move(self, pid, mid, team_key):
        for m in self.matches.values():
            for t in m.teams.values():
                if pid in t["members"]:
                    t["members"].remove(pid)
                    for tid, c in list(t["claims"].items()):
                        if c["pid"] == pid:
                            del t["claims"][tid]
        if mid in self.matches and team_key in ("A", "B"):
            self.matches[mid].teams[team_key]["members"].append(pid)
            if pid in self.round_sitters:
                self.round_sitters.remove(pid)
        self.store.log("move", pid=pid, match=mid, team=team_key)

    def start_round(self, minutes):
        if not self.matches:
            return "form the teams first"
        self.minutes = minutes
        for m in self.matches.values():
            if m.status == "setup":
                m.start(minutes)
        if self._counted_round != self.round_no:    # count the sit-outs once, when the round really starts
            self._counted_round = self.round_no
            for p in self.round_sitters:
                self.sat_count[p] = self.sat_count.get(p, 0) + 1
            self.last_sat_out = set(self.round_sitters)
        self.round_status = "running"
        self.store.log("round_start", round=self.round_no, minutes=minutes)
        return None

    def end_round(self):
        for m in self.matches.values():
            m.end()
        self.round_status = "ended"

    def tick(self, dt):
        for m in self.matches.values():
            m.tick(dt)
        if self.round_status == "running" and all(m.status == "ended" for m in self.matches.values()):
            self.round_status = "ended"

    # ---- views
    def me(self, pid):
        m = self.match_of(pid)
        return {
            "type": "me", "id": pid, "name": self.name(pid), "points": self.store.player(pid)["points"],
            "hero": self.hero(pid),
            "round": self.round_no, "round_status": self.round_status,
            "match": m.id if m else None, "team": m.team_of(pid) if m else None,
        }

    def unassigned(self):
        """Online students in no match: sitting out by rotation, or logged in after the draw."""
        rows = []
        for pid in self.sockets:
            if pid in self.roster and not self.match_of(pid) and pid not in self.sitting_out:
                rows.append({"id": pid, "name": self.name(pid), "rotation": pid in self.round_sitters,
                             "hero": self.hero(pid)})
        return rows

    def scoreboard(self):
        rows = []
        for pid, p in self.roster.items():
            pts = self.store.player(pid)["points"] if pid in self.store.ledger["players"] else 0
            rows.append({"id": pid, "name": p["name"], "group": p["group"], "points": pts,
                         "bonus": bonus(pts), "online": self.online(pid), "out": pid in self.sitting_out,
                         "hero": self.hero(pid)})
        return rows


def bonus(points: int) -> int:
    return min(CONFIG["bonus_max"], points // CONFIG["bonus_per"])
