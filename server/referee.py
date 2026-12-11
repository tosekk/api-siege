"""The referee: runs a check job on the teacher's Mac, isolated.

Student code runs in a separate Python process under sandbox-exec: no network, writes
only to its own temp folder, killed after a time limit. Results come back as JSON.
"""

import asyncio
import json
import os
import shutil
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
RUNNER = HERE / "runner.py"
PYTHON = sys.executable
TIMEOUT = 20
MARK = "@@RESULT@@"

PROFILE = """(version 1)
(allow default)
(deny network*)
(deny file-write*)
(allow file-write* (subpath "{tmp}") (literal "/dev/null") (literal "/dev/dtracehelper"))
"""

_slots = asyncio.Semaphore(4)


def _run_windows(job: dict, timeout: int) -> dict:
    """Windows (a lab PC as the server): no sandbox-exec there, so the code runs in a plain child
    process in a temp folder, with the same time limit. It can reach the network and that PC's files."""
    import subprocess
    tmp = Path(tempfile.mkdtemp(prefix="siege-")).resolve()
    try:
        env = {k: v for k, v in os.environ.items() if k.upper() in ("SYSTEMROOT", "WINDIR", "PATH", "PATHEXT", "COMSPEC")}
        env.update({"TEMP": str(tmp), "TMP": str(tmp), "USERPROFILE": str(tmp), "HOME": str(tmp),
                    "PYTHONDONTWRITEBYTECODE": "1", "PYTHONIOENCODING": "utf-8"})
        try:
            p = subprocess.run([PYTHON, "-I", "-B", "-X", "utf8", str(RUNNER)], input=json.dumps(job).encode(),
                               capture_output=True, cwd=str(tmp), env=env, timeout=timeout,
                               creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        except subprocess.TimeoutExpired:
            return {"build_error": f"Time limit: the code ran longer than {timeout} s (an endless loop?)",
                    "results": [], "stdout": ""}
        text = p.stdout.decode("utf-8", "replace")
        if MARK not in text:
            tail = p.stderr.decode("utf-8", "replace")[-800:]
            return {"build_error": f"The checker crashed.\n{tail}", "results": [], "stdout": text[-1000:]}
        return json.loads(text.split(MARK, 1)[1])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


async def run_job(job: dict, timeout: int = TIMEOUT) -> dict:
    if sys.platform == "win32":
        async with _slots:
            return await asyncio.to_thread(_run_windows, job, timeout)
    async with _slots:
        tmp = Path(tempfile.mkdtemp(prefix="siege-")).resolve()
        try:
            profile = PROFILE.format(tmp=str(tmp))
            env = {
                "HOME": str(tmp), "TMPDIR": str(tmp), "PATH": "/usr/bin:/bin",
                "PYTHONDONTWRITEBYTECODE": "1", "PYTHONIOENCODING": "utf-8", "LANG": "en_US.UTF-8",
            }
            proc = await asyncio.create_subprocess_exec(
                "/usr/bin/sandbox-exec", "-p", profile, PYTHON, "-I", "-B", str(RUNNER),
                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.PIPE, cwd=str(tmp), env=env,
            )
            try:
                out, err = await asyncio.wait_for(proc.communicate(json.dumps(job).encode()), timeout)
            except asyncio.TimeoutError:
                proc.kill()
                await proc.wait()
                return {"build_error": f"Time limit: the code ran longer than {timeout} s (an endless loop?)",
                        "results": [], "stdout": ""}
            text = out.decode("utf-8", "replace")
            if MARK not in text:
                tail = err.decode("utf-8", "replace")[-800:]
                return {"build_error": f"The checker crashed.\n{tail}", "results": [], "stdout": text[-1000:]}
            return json.loads(text.split(MARK, 1)[1])
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    # quick self-test: python referee.py
    async def _main():
        r = await run_job({"kind": "func", "code": "import socket\ndef f():\n    s = socket.create_connection(('example.com', 80), timeout=3)\n    return 'net'\n",
                           "func": "f", "cases": [[[], "net"]]})
        print("network blocked:", not r["results"][0]["ok"], r["results"][0]["msg"][:80])
        r = await run_job({"kind": "func", "code": "def f():\n    open(" + repr(os.path.expanduser("~/siege-escape.txt")) + ", 'w').write('x')\n    return 1\n",
                           "func": "f", "cases": [[[], 1]]})
        print("home write blocked:", not r["results"][0]["ok"], r["results"][0]["msg"][:80])
        r = await run_job({"kind": "func", "code": "def f():\n    while True: pass\n", "func": "f", "cases": [[[], 1]]}, timeout=3)
        print("loop killed:", r["build_error"])
    asyncio.run(_main())
