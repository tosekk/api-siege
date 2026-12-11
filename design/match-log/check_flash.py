"""Per-pixel flash count for out/*.mp4 (stricter than ../end-animations/check.py).

    uv run --with numpy python check_flash.py

A WCAG general flash is a pair of opposing changes in relative luminance of 0.1 or more (the darker state
below 0.8), and it fails when more than 3 flashes happen in any one second over a combined area of about
a tenth of the screen (25% of a 10 degree field). Here each pixel of a 320x180 copy is followed with
hysteresis: a transition counts when its luminance moves 0.1 or more against the last extreme. A pixel
"flashes too often" in a 1 s window when it has 7 or more transitions there (more than 3 flashes).
Printed: the largest share of the screen that flashes too often in any 1 s window, and where it is.
"""
import glob
import subprocess

import numpy as np

FF = "/opt/homebrew/bin/ffmpeg"
W, H, FPS = 320, 180, 30
for f in sorted(glob.glob("out/*.mp4")):
    raw = subprocess.run([FF, "-v", "error", "-i", f, "-vf", f"scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True, check=True).stdout
    fr = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3).astype(np.float32) / 255
    lin = np.where(fr <= 0.04045, fr / 12.92, ((fr + 0.055) / 1.055) ** 2.4)
    L = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    n = len(L)
    ext = L[0].copy()                      # last extreme
    dirn = np.zeros((H, W), np.int8)       # +1 rising, -1 falling, 0 unknown
    trans = np.zeros((n, H, W), bool)
    for i in range(1, n):
        x = L[i]
        up = (x - ext >= 0.1) & (dirn <= 0) & (np.minimum(x, ext) < 0.8)
        down = (ext - x >= 0.1) & (dirn >= 0) & (np.minimum(x, ext) < 0.8)
        t = up | down
        trans[i] = t
        dirn = np.where(up, 1, np.where(down, -1, dirn)).astype(np.int8)
        ext = np.where(t, x, np.where(dirn > 0, np.maximum(ext, x), np.where(dirn < 0, np.minimum(ext, x), ext)))
    c = np.cumsum(trans, 0)
    worst, at, box = 0.0, 0, None
    for i in range(FPS, n):
        cnt = c[i] - c[i - FPS]
        bad = cnt >= 7
        share = bad.mean()
        if share > worst:
            ys, xs = np.nonzero(bad)
            worst, at, box = share, i, (xs.min() * 6, ys.min() * 6, xs.max() * 6, ys.max() * 6)
    total = trans.sum(0)
    print(f"{f[4:]}: flashing too often (>3 per s) at most {worst * 100:.3f}% of the screen"
          + (f" at {at / FPS:.1f} s, around x {box[0]}..{box[2]}, y {box[1]}..{box[3]} (1920-wide units)" if box else "")
          + f"; most transitions of any pixel in 18 s: {total.max()}")
