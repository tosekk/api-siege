"""Record the match-log mockups frame by frame and encode them with ffmpeg.

    uv run --with playwright python record.py              # every clip -> out/*.mp4 and out/*.gif
    uv run --with playwright python record.py column-teacher # one clip
    uv run --with playwright python record.py --stills 0,3000,9000,17000 column-student

Serves teaching/api-siege/ on a free local port (the pages import /static/js/art.js and the
Tiny Swords sheets in place), opens each page with ?rec, calls window.renderAt(ms) for every
frame at 30 fps and screenshots the canvas. Local only: the art must not be published.
"""
import argparse
import base64
import concurrent.futures
import functools
import glob
import http.server
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent                      # teaching/api-siege
FFMPEG = "/opt/homebrew/bin/ffmpeg"
FPS = 30
SHELL = sorted(glob.glob(os.path.expanduser(
    "~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell")))

CLIPS = {
    "column-teacher": ("column-teacher.html", 1920, 1080),
    "column-student": ("column-student.html", 1280, 720),
    "column-student-blue": ("column-student.html?blue", 1280, 720),
    "column-grid": ("column-grid.html", 1920, 1080),
    "column-grid-nolog": ("column-grid.html?nolog", 1920, 1080),
    "sides-teacher": ("sides-teacher.html", 1920, 1080),
    "sides-student": ("sides-student.html", 1280, 720),
    "band-teacher": ("band-teacher.html", 1920, 1080),
    "band-student": ("band-student.html", 1280, 720),
}
# GIF width: full size if it fits 8 MB, else smaller steps (see encode()).
GIF_W = {}


def serve():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    h = functools.partial(Quiet, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return port


def frames(page, times, folder):
    # The canvas is read directly (toDataURL), much faster than a page screenshot at 1920x1080.
    for i, ms in enumerate(times):
        url = page.evaluate(f"(window.renderAt({ms}), document.querySelector('canvas').toDataURL('image/png'))")
        Path(f"{folder}/f{i:04d}.png").write_bytes(base64.b64decode(url.split(",", 1)[1]))


def open_page(br, port, url, w, h):
    p = br.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
    p.goto(f"http://127.0.0.1:{port}/design/match-log/{url}{'&' if '?' in url else '?'}rec=1")
    p.wait_for_function("window.isReady === true", timeout=20000)
    return p


def encode(name, folder, w):
    out = HERE / "out"
    out.mkdir(exist_ok=True)
    mp4, gif = out / f"{name}.mp4", out / f"{name}.gif"
    subprocess.run([FFMPEG, "-v", "error", "-y", "-framerate", str(FPS), "-i", f"{folder}/f%04d.png",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow",
                    "-movflags", "+faststart", str(mp4)], check=True)
    for gw, fps in [(GIF_W.get(name, w), 30), (GIF_W.get(name, w), 20), (int(GIF_W.get(name, w) * 0.75), 20), (640, 15)]:
        vf = (f"fps={fps},scale={gw}:-1:flags=lanczos,split[a][b];"
              f"[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle")
        subprocess.run([FFMPEG, "-v", "error", "-y", "-framerate", str(FPS), "-i", f"{folder}/f%04d.png",
                        "-vf", vf, "-loop", "0", str(gif)], check=True)
        if gif.stat().st_size < 7_900_000:
            break
    print(f"{name}: mp4 {mp4.stat().st_size / 1e6:.2f} MB, gif {gif.stat().st_size / 1e6:.2f} MB ({gw}px, {fps} fps)")


def record(name, stills=None):
    url, w, h = CLIPS[name]
    port = serve()
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=SHELL[-1]) if SHELL else pw.chromium.launch()
        page = open_page(br, port, url, w, h)
        dur = page.evaluate("window.DUR")
        tmp = tempfile.mkdtemp(prefix=f"log-{name}-")
        if stills:
            frames(page, stills, tmp)
            sd = HERE / "out" / "stills"
            sd.mkdir(parents=True, exist_ok=True)
            for i, ms in enumerate(stills):
                shutil.copy(f"{tmp}/f{i:04d}.png", sd / f"{name}-{ms:05d}.png")
            print("stills", name, stills, flush=True)
        else:
            n = int(dur * FPS / 1000)
            frames(page, [round(i * 1000 / FPS, 2) for i in range(n)], tmp)
            encode(name, tmp, w)
        errs = page.evaluate("document.body.innerText")
        if errs.strip():
            print("PAGE TEXT:", errs, file=sys.stderr)
        br.close()
        shutil.rmtree(tmp, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("clips", nargs="*")
    ap.add_argument("--stills", help="comma-separated ms; writes out/stills/<clip>-<ms>.png")
    ap.add_argument("-j", type=int, default=4, help="clips recorded at the same time")
    a = ap.parse_args()
    names = a.clips or list(CLIPS)
    stills = [int(x) for x in a.stills.split(",")] if a.stills else None
    with concurrent.futures.ProcessPoolExecutor(a.j) as ex:
        for f in [ex.submit(record, n, stills) for n in names]:
            f.result()


if __name__ == "__main__":
    main()
