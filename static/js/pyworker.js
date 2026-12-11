// Web Worker: runs the student's code in Pyodide for the Run button.
// Everything is loaded from the teacher's Mac, so 20 PCs do not hit the internet.
import { loadPyodide } from "/static/vendor/pyodide/pyodide.mjs";

let py = null;

async function boot() {
  postMessage({ type: "status", text: "Loading Python..." });
  py = await loadPyodide({ indexURL: "/static/vendor/pyodide/" });
  await py.loadPackage(["micropip", "fastapi", "pydantic", "sqlalchemy", "httpx", "argon2-cffi"], { messageCallback: () => {} });
  const wheels = ["pyjwt-2.15.1-py3-none-any.whl", "pwdlib-0.3.1-py3-none-any.whl", "python_multipart-0.0.33-py3-none-any.whl"];
  const base = new URL("/static/wheels/", self.location.origin).href;
  py.globals.set("WHEELS", wheels.map((w) => base + w));
  await py.runPythonAsync("import micropip\nawait micropip.install(list(WHEELS), deps=False)");
  const src = await (await fetch("/api/runner.py")).text();
  py.FS.writeFile("/home/pyodide/runner.py", src);
  await py.runPythonAsync("import sys\nsys.path.insert(0, '/home/pyodide')\nimport runner");
  postMessage({ type: "status", text: "Python ready" });
}

const ready = boot().catch((e) => postMessage({ type: "status", text: "Python failed to load: " + e }));

onmessage = async (e) => {
  const { id, job } = e.data;
  await ready;
  try {
    py.globals.set("JOB", JSON.stringify(job));
    const out = await py.runPythonAsync("await runner.run_job_json(JOB)");
    postMessage({ type: "result", id, result: JSON.parse(out) });
  } catch (err) {
    postMessage({ type: "result", id, result: { build_error: String(err).slice(-800), results: [], stdout: "" } });
  }
};
