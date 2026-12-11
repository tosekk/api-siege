"""Backdrops for the grid win card mockup: the real teacher page at 1920x1080 with every match ended.

    uv run --with playwright python capture.py 8091 grid4   # demo with --players 24 (4 matches)
    uv run --with playwright python capture.py 8092 grid2   # demo with --players 12 (2 matches)

Opens the demo's teacher page, turns on projector mode, forms teams, plays about 40 s, ends the
round, hides the current win card and its dim layer, shows the scenario scores in the title bars
and saves backdrops/<name>.png plus backdrops/<name>.json (the map boxes in page pixels).
The game itself is not changed; this only styles the page in the headless browser.
"""
import glob
import json
import os
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

from scenarios import SCENARIOS

HERE = Path(__file__).resolve().parent
SHELL = sorted(glob.glob(os.path.expanduser(
    "~/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell")))

port, name = sys.argv[1], sys.argv[2]
scen = SCENARIOS[name]
out = HERE / "backdrops"
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    br = pw.chromium.launch(executable_path=SHELL[-1])
    p = br.new_page(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
    errors = []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.on("dialog", lambda d: d.accept())
    p.goto(f"http://127.0.0.1:{port}/teacher?key=demo")
    p.wait_for_timeout(2500)
    p.click("#btn-form")
    p.wait_for_timeout(1500)
    p.fill("#minutes", "3")
    p.click("#btn-start")
    p.wait_for_timeout(45000)
    p.click("#btn-end")
    p.wait_for_timeout(3000)
    p.click("#btn-proj")
    p.wait_for_timeout(800)
    n = p.evaluate("document.querySelectorAll('.t-map').length")
    assert n == len(scen), f"{n} maps, expected {len(scen)}"
    p.add_style_tag(content=".t-mvp, .endfx, .announce, .duel-cards { display: none !important; }")
    boxes = p.evaluate("""(scen) => [...document.querySelectorAll('.t-map')].map((m, i) => {
        const s = scen[i], r = m.querySelector('.canvas-box').getBoundingClientRect();
        // the page rewrites .score 4 times a second: hide it and show the scenario's score next to it
        const sc = m.querySelector('h3 .score');
        sc.style.display = 'none';
        sc.insertAdjacentHTML('afterend', `<span><span style="color:#4da3ff">Blue ${s.A}</span> : <span style="color:#ff5a52">${s.B} Red</span></span>`);
        return { x: r.x, y: r.y, w: r.width, h: r.height };
    })""", scen)
    p.wait_for_timeout(600)
    p.screenshot(path=str(out / f"{name}.png"))
    (out / f"{name}.json").write_text(json.dumps(boxes, indent=1))
    print(name, boxes, "errors:", errors)
    br.close()
