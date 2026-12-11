"""Runs every reference answer before the game: python server/verify.py

1. the task table: needs exist, come earlier in the file, depth at most 2; starters are
   valid Python and endpoint starters have no decorator;
2. each task's solution, with only the foundations it needs, passes all its tests;
   its starter (with the same foundations) does not;
3. all 19 solutions together pass all tests (route order, name clashes);
4. each puzzle's solution passes all cases; its starter does not;
5. quiz questions with code print exactly the marked option;
6. every duel question (duel.py) runs its check, which must print exactly the marked option.
"""

import asyncio
import contextlib
import io
import sys

from content import TESTS_BY_TASK, api_job, puzzle_job
from duel import CHECK_PRELUDE, DUEL
from puzzles import PUZZLES
from quiz import QUIZ
from referee import run_job
from tasks import TASK_BY_ID, TASKS, all_needs

problems = []


def ok_all(res):
    return res["build_error"] is None and res["results"] and all(r["ok"] for r in res["results"])


def depth(tid):
    needs = TASK_BY_ID[tid]["needs"]
    return 0 if not needs else 1 + max(depth(n) for n in needs)


def check_table():
    for t in TASKS:
        for n in t["needs"]:
            if n not in TASK_BY_ID:
                problems.append(f"{t['id']} needs unknown task {n}")
            elif TASK_BY_ID[n]["order"] >= t["order"]:
                problems.append(f"{t['id']} needs {n}, but {n} comes later in the file")
        if depth(t["id"]) > 2:
            problems.append(f"{t['id']} dependency depth {depth(t['id'])} > 2")
        if t["kind"] == "foundation" and any(TASK_BY_ID[x]["kind"] == "endpoint" for x in t["needs"]):
            problems.append(f"{t['id']} is a foundation that needs an endpoint")
        if t["kind"] == "endpoint" and not t["needs"]:
            problems.append(f"{t['id']} needs no foundation")
        try:
            compile(t["starter"], t["id"], "exec")
        except SyntaxError as e:
            problems.append(f"{t['id']} starter is not valid Python: {e}")
        if t["kind"] == "endpoint" and any(line.lstrip().startswith("@") for line in t["starter"].splitlines()):
            problems.append(f"{t['id']} starter still has a decorator")
        if t["id"] not in TESTS_BY_TASK:
            problems.append(f"{t['id']} has no tests")
    print(f"table: {len(TASKS)} tasks, max depth {max(depth(t['id']) for t in TASKS)}")


async def check_tasks():
    jobs = []
    for t in TASKS:
        base = {n: TASK_BY_ID[n]["solution"] for n in all_needs(t["id"])}
        jobs.append(("solution", t, run_job(api_job({**base, t["id"]: t["solution"]}, [t["id"]]))))
        jobs.append(("starter", t, run_job(api_job({**base, t["id"]: t["starter"]}, [t["id"]]))))
    results = await asyncio.gather(*(j[2] for j in jobs))
    for (kind, t, _), res in zip(jobs, results):
        if kind == "solution" and not ok_all(res):
            bad = res["build_error"] or [r for r in res["results"] if not r["ok"]]
            problems.append(f"{t['id']} solution fails with only its needs {all_needs(t['id'])}: {bad}")
        if kind == "starter":
            if ok_all(res):
                problems.append(f"{t['id']} starter already passes")
            elif res["build_error"] and "crashed" in res["build_error"]:
                problems.append(f"{t['id']} starter crashes the checker: {res['build_error']}")
    print(f"tasks: {len(TASKS)} solutions (each with only its needs) and starters checked")

    every = {t["id"]: t["solution"] for t in TASKS}
    res = await run_job(api_job(every, list(TESTS_BY_TASK)))
    n = len(res["results"])
    if not ok_all(res):
        problems.append(f"all-together fails: {res['build_error'] or [r for r in res['results'] if not r['ok']]}")
    print(f"all {len(TASKS)} together: {sum(r['ok'] for r in res['results'])}/{n} tests pass")


async def check_puzzles():
    for p in PUZZLES:
        res = await run_job(puzzle_job(p["id"], p["solution"]))
        if not ok_all(res):
            problems.append(f"{p['id']} solution fails: {res['build_error'] or [r for r in res['results'] if not r['ok']]}")
        res = await run_job(puzzle_job(p["id"], p["starter"]))
        if ok_all(res):
            problems.append(f"{p['id']} starter already passes")
    print(f"puzzles: {len(PUZZLES)} checked")


def check_quiz():
    ids = set()
    for q in QUIZ:
        assert q["id"] not in ids
        ids.add(q["id"])
        if len(q["options"]) != 5 or not 0 <= q["answer"] < 5:
            problems.append(f"{q['id']} needs 5 options and an answer index 0..4")
        if len(set(q["options"])) != 5:
            problems.append(f"{q['id']} has repeated options")
        if "check" in q:
            buf = io.StringIO()
            try:
                with contextlib.redirect_stdout(buf):
                    exec(q["check"], {})
                got = buf.getvalue().strip()
            except Exception as e:  # noqa: BLE001
                got = type(e).__name__
            if got != q["options"][q["answer"]]:
                problems.append(f"{q['id']} prints {got!r} but the key says {q['options'][q['answer']]!r}")
    print(f"quiz: {len(QUIZ)} checked")


def check_duel():
    ids = set()
    quiz_texts = {q["q"] for q in QUIZ}
    for q in DUEL:
        if q["id"] in ids:
            problems.append(f"{q['id']} is used twice")
        ids.add(q["id"])
        if len(q["options"]) != 5 or not 0 <= q["answer"] < 5:
            problems.append(f"{q['id']} needs 5 options and an answer index 0..4")
        if len(set(q["options"])) != 5:
            problems.append(f"{q['id']} has repeated options")
        if q["q"] in quiz_texts:
            problems.append(f"{q['id']} repeats an Exam tower question")
        if not q.get("check"):
            problems.append(f"{q['id']} has no check")
            continue
        buf = io.StringIO()
        try:
            with contextlib.redirect_stdout(buf):
                exec(CHECK_PRELUDE + "\n" + q["check"], {"__name__": "duel_check"})
            got = buf.getvalue().strip()
        except Exception as e:  # noqa: BLE001
            got = f"{type(e).__name__}: {e}"
        if got != q["options"][q["answer"]]:
            problems.append(f"{q['id']} prints {got!r} but the key says {q['options'][q['answer']]!r}")
    print(f"duel: {len(DUEL)} checked")


async def main():
    check_table()
    await check_tasks()
    await check_puzzles()
    check_quiz()
    check_duel()
    if problems:
        print("\nPROBLEMS:")
        for p in problems:
            print(" -", p)
        sys.exit(1)
    print("\nall good")


asyncio.run(main())
