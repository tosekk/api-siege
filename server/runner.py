"""Runs one check job. The same file runs in two places:

* in the student's browser (Pyodide), for the Run button, with visible tests only;
* on the teacher's Mac (CPython, inside sandbox-exec), as the referee, with all tests.

Job kinds:
  {"kind": "api", "base": str, "blocks": [[task_id, code], ...], "footer": str,
   "tests_src": str, "tests": [test names]}
  {"kind": "func", "code": str, "func": str, "cases": [[args, expected], ...]}
"""

import asyncio
import copy
import io
import json
import sys
import traceback
from contextlib import redirect_stdout

IN_BROWSER = sys.platform == "emscripten"

if IN_BROWSER:
    # Pyodide cannot start threads. FastAPI runs plain `def` routes and `yield`
    # dependencies through anyio.to_thread.run_sync; run them inline instead.
    import anyio.to_thread

    async def _inline(func, *args, abandon_on_cancel=False, cancellable=None, limiter=None):
        return func(*args)

    anyio.to_thread.run_sync = _inline

FILE_NAME = "team_api.py"
MAX_MSG = 600


def assemble(base: str, blocks: list, footer: str) -> str:
    parts = [base]
    for task_id, code in blocks:
        parts.append(f"\n# ----- task {task_id} -----\n{code.rstrip()}\n")
    parts.append(footer)
    return "".join(parts)


def short_tb(exc: BaseException) -> str:
    """The traceback frames from the team file only, plus the error line."""
    lines = []
    for fr in traceback.extract_tb(exc.__traceback__):
        if fr.filename == FILE_NAME:
            lines.append(f'  line {fr.lineno}, in {fr.name}: {fr.line or ""}'.rstrip())
    lines.append(f"{type(exc).__name__}: {exc}")
    return "\n".join(lines[-6:])[:MAX_MSG]


def build_namespace(source: str) -> dict:
    ns = {"__name__": "team_api"}
    exec(compile(source, FILE_NAME, "exec"), ns)
    return ns


class Helpers:
    """What a test sees as `t`."""

    def __init__(self, ns, client):
        self.ns = ns
        self.c = client
        self.app = ns["app"]

    def __getattr__(self, name):
        if name in ("select", "func"):
            return self.ns[name]
        if name in ("User", "Room", "Message"):
            return self.ns[name]
        raise AttributeError(name)

    def _session(self):
        return self.ns["SessionLocal"]()

    def session(self):
        return self._session()

    def add_user(self, name, password="secret123"):
        with self._session() as s:
            u = self.ns["User"](name=name, password_hash=self.ns["hash_password"](password))
            s.add(u)
            s.commit()
            return u.id

    def add_room(self, title):
        with self._session() as s:
            r = self.ns["Room"](title=title)
            s.add(r)
            s.commit()
            return r.id

    def add_message(self, room_id, user_id, text, pinned=False):
        with self._session() as s:
            m = self.ns["Message"](room_id=room_id, user_id=user_id, text=text, pinned=pinned)
            s.add(m)
            s.commit()
            return m.id

    def auth(self, name):
        return {"Authorization": "Bearer " + self.ns["create_access_token"](name)}

    def scalar(self, stmt):
        with self._session() as s:
            return s.scalar(stmt)


async def run_api(job: dict) -> dict:
    import httpx

    source = assemble(job["base"], job["blocks"], job["footer"])
    out = io.StringIO()
    try:
        with redirect_stdout(out):
            build_namespace(source)
    except BaseException as e:  # noqa: BLE001  (student code may raise anything)
        return {"build_error": short_tb(e), "results": [], "stdout": out.getvalue()[-2000:]}

    tests_ns: dict = {}
    exec(compile(job["tests_src"], "tests.py", "exec"), tests_ns)

    results = []
    for name in job["tests"]:
        task = name.split("_")[1]
        fn = tests_ns.get(name)
        if fn is None:
            results.append({"name": name, "task": task, "ok": False, "msg": "test not found"})
            continue
        try:
            with redirect_stdout(out):
                ns = build_namespace(source)  # a fresh app and an empty database for every test
                transport = httpx.ASGITransport(app=ns["app"])  # a crash in a route shows its traceback
                async with httpx.AsyncClient(transport=transport, base_url="http://team") as client:
                    await asyncio.wait_for(fn(Helpers(ns, client)), timeout=8)
            results.append({"name": name, "task": task, "ok": True, "msg": ""})
        except AssertionError as e:
            last = traceback.extract_tb(e.__traceback__)[-1:]
            if last and last[0].filename != "tests.py":
                # not a test's assert: httpx found that the app never answered
                msg = ("The app sent no answer. Does every error handler return a JSONResponse?"
                       if "asgi" in last[0].filename else short_tb(e))
            else:
                msg = str(e) or "assert failed"
            results.append({"name": name, "task": task, "ok": False, "msg": msg[:MAX_MSG]})
        except BaseException as e:  # noqa: BLE001
            msg = short_tb(e)
            if type(e).__module__ == "team_api" and isinstance(e, Exception):
                # an error class from the team file got out of the app: no handler for it
                msg = f"{type(e).__name__} was raised, but no exception handler answered it.\n" + msg
            results.append({"name": name, "task": task, "ok": False, "msg": msg[:MAX_MSG]})
    return {"build_error": None, "results": results, "stdout": out.getvalue()[-2000:]}


def run_func(job: dict) -> dict:
    out = io.StringIO()
    ns: dict = {"__name__": "puzzle"}
    try:
        with redirect_stdout(out):
            exec(compile(job["code"], "solution.py", "exec"), ns)
    except BaseException as e:  # noqa: BLE001
        return {"build_error": f"{type(e).__name__}: {e}"[:MAX_MSG], "results": [], "stdout": out.getvalue()[-2000:]}
    fn = ns.get(job["func"])
    if not callable(fn):
        return {"build_error": f"define a function named {job['func']}", "results": [], "stdout": ""}
    results = []
    for i, (args, expected) in enumerate(job["cases"]):
        shown = ", ".join(repr(a) for a in args)
        try:
            with redirect_stdout(out):
                got = fn(*copy.deepcopy(args))
            ok = got == expected
            msg = "" if ok else f"{job['func']}({shown}) returned {got!r}, expected {expected!r}"
        except BaseException as e:  # noqa: BLE001
            ok, msg = False, f"{job['func']}({shown}) raised {type(e).__name__}: {e}"
        results.append({"name": f"case {i + 1}", "task": "puzzle", "ok": ok, "msg": msg[:MAX_MSG]})
    return {"build_error": None, "results": results, "stdout": out.getvalue()[-2000:]}


async def run_job(job: dict) -> dict:
    if job["kind"] == "api":
        return await run_api(job)
    return run_func(job)


async def run_job_json(text: str) -> str:
    """Entry point for the browser worker."""
    return json.dumps(await run_job(json.loads(text)))


if __name__ == "__main__" and not IN_BROWSER:
    job = json.loads(sys.stdin.read())
    result = asyncio.run(run_job(job))
    sys.stdout.write("\n@@RESULT@@" + json.dumps(result))
