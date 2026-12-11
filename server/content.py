"""Builds check jobs from the content files. Used by the game server and verify.py."""

import inspect

import task_tests
from puzzles import PUZZLE_BY_ID
from skeleton import BASE, FOOTER
from tasks import TASK_BY_ID, TASKS, all_needs

ALL_TESTS = sorted(
    (name for name, fn in vars(task_tests).items() if name.startswith("test_") and inspect.iscoroutinefunction(fn)),
    key=lambda n: (n.split("_")[1], int(n.split("_")[2])),
)
TESTS_BY_TASK: dict[str, list[str]] = {}
for _name in ALL_TESTS:
    TESTS_BY_TASK.setdefault(_name.split("_")[1], []).append(_name)

ALL_TESTS_SRC = inspect.getsource(task_tests)


def visible_tests(task_id: str) -> list[str]:
    return [n for n in TESTS_BY_TASK[task_id] if int(n.split("_")[2]) <= 2]


def tests_source(names: list[str]) -> str:
    return "\n\n".join(inspect.getsource(getattr(task_tests, n)) for n in names)


def ordered_blocks(code_by_task: dict[str, str]) -> list[list[str]]:
    """Task blocks in their fixed place in the file."""
    ids = sorted(code_by_task, key=lambda tid: TASK_BY_ID[tid]["order"])
    return [[tid, code_by_task[tid]] for tid in ids]


def api_job(code_by_task: dict[str, str], test_tasks: list[str], visible_only: bool = False) -> dict:
    names = []
    for tid in test_tasks:
        names += visible_tests(tid) if visible_only else TESTS_BY_TASK[tid]
    return {
        "kind": "api", "base": BASE, "footer": FOOTER,
        "blocks": ordered_blocks(code_by_task),
        "tests_src": tests_source(names) if visible_only else ALL_TESTS_SRC,
        "tests": names,
    }


def puzzle_job(puzzle_id: str, code: str, visible_only: bool = False) -> dict:
    p = PUZZLE_BY_ID[puzzle_id]
    cases = p["visible"] if visible_only else p["visible"] + p["hidden"]
    return {"kind": "func", "code": code, "func": p["func"], "cases": cases}


def task_public(task: dict) -> dict:
    """What a student's browser may see about a task: no solution, no hidden tests."""
    names = visible_tests(task["id"])
    return {
        "id": task["id"], "building": task["building"], "tier": task["tier"],
        "kind": task["kind"], "order": task["order"], "needs": task["needs"],
        "all_needs": all_needs(task["id"]),
        "title": task["title"], "brief": task["brief"], "starter": task["starter"],
        "visible_tests": tests_source(names), "visible_names": names,
        "hidden_count": len(TESTS_BY_TASK[task["id"]]) - len(names),
    }


def puzzle_public(p: dict) -> dict:
    return {
        "id": p["id"], "level": p["level"], "func": p["func"], "title": p["title"],
        "brief": p["brief"], "starter": p["starter"], "visible": p["visible"],
        "hidden_count": len(p["hidden"]),
    }


def tasks_public() -> list[dict]:
    return [task_public(t) for t in TASKS]
