"""Record the grid win card mockups frame by frame and encode them with ffmpeg
(modelled on design/end-animations/record.py).

    uv run --with playwright python record.py            # every clip -> out/*.mp4, out/*.gif, out/*-final.png
    uv run --with playwright python record.py grid4-a    # one clip

Serves teaching/api-siege/ on a free local port (the pages import /static/js/art.js and the packed
UI sheets in place), opens grid.html with ?rec, calls window.renderAt(ms) for every frame at 30 fps and
screenshots the canvas. The clip starts 400 ms before the matches end, so the dim is seen coming in.
Local only: the frames contain the Tiny Swords art, which must not be published.
"""
import argparse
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
    "grid4-a": "grid.html?n=4&opt=a",
    "grid4-b": "grid.html?n=4&opt=b",
    "grid2-a": "grid.html?n=2&opt=a",
    "grid2-b": "grid.html?n=2&opt=b",
}


def serve():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    h = functools.partial(Quiet, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), h)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return port


def encode(name, folder):
    out = HERE / "out"
    mp4, gif = out / f"{name}.mp4", out / f"{name}.gif"
    subprocess.run([FFMPEG, "-v", "error", "-y", "-framerate", str(FPS), "-i", f"{folder}/f%04d.png",
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-preset", "slow",
                    "-movflags", "+faststart", str(mp4)], check=True)
    for gw, fps in [(1920, 30), (1920, 20), (1440, 20), (960, 15)]:
        vf = (f"fps={fps},scale={gw}:-1:flags=lanczos,split[a][b];"
              f"[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle")
        subprocess.run([FFMPEG, "-v", "error", "-y", "-framerate", str(FPS), "-i", f"{folder}/f%04d.png",
                        "-vf", vf, "-loop", "0", str(gif)], check=True)
        if gif.stat().st_size < 7_900_000:
            break
    print(f"{name}: mp4 {mp4.stat().st_size / 1e6:.2f} MB, gif {gif.stat().st_size / 1e6:.2f} MB ({gw}px, {fps} fps)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("clips", nargs="*")
    a = ap.parse_args()
    names = a.clips or list(CLIPS)
    port = serve()
    (HERE / "out").mkdir(exist_ok=True)
    with sync_playwright() as pw:
        br = pw.chromium.launch(executable_path=SHELL[-1]) if SHELL else pw.chromium.launch()
        for name in names:
            page = br.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(f"http://127.0.0.1:{port}/design/grid-win-card/{CLIPS[name]}&rec=1")
            page.wait_for_function("window.isReady === true", timeout=20000)
            dur = page.evaluate("window.DUR")
            tmp = tempfile.mkdtemp(prefix=f"gridcard-{name}-")
            n = int(dur * FPS / 1000) + 1
            for i in range(n):
                page.evaluate(f"window.renderAt({i * 1000 / FPS:.2f})")
                page.locator("canvas").screenshot(path=f"{tmp}/f{i:04d}.png")
            shutil.copy(f"{tmp}/f{n - 1:04d}.png", HERE / "out" / f"{name}-final.png")
            encode(name, tmp)
            text = page.evaluate("document.body.innerText")
            if text.strip() or errors:
                print("PAGE:", text, errors, file=sys.stderr)
            page.close()
            shutil.rmtree(tmp, ignore_errors=True)
        br.close()


if __name__ == "__main__":
    main()
