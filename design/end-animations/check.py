"""Photosensitivity and format check of out/*.mp4 (and GIF sizes).

    uv run --with numpy python check.py

Per clip: the largest one-frame change of the screen's mean relative luminance, the share of the
screen that turns brighter or darker by 0.1 or more in a single frame (a WCAG flash needs such a change
both ways, more than 3 times a second, over about a tenth of the screen), how many brightening
reversals there are, and how long the final frame is held.
"""
import glob
import subprocess

import numpy as np

FF = "/opt/homebrew/bin/ffmpeg"
for f in sorted(glob.glob("out/*.mp4")):
    w, h = 320, 180
    raw = subprocess.run([FF, "-v", "error", "-i", f, "-vf", f"scale={w}:{h}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                         capture_output=True, check=True).stdout
    fr = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).astype(np.float32) / 255
    lin = np.where(fr <= 0.04045, fr / 12.92, ((fr + 0.055) / 1.055) ** 2.4)
    L = lin @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    mean = L.mean((1, 2))
    d = np.diff(L, axis=0)
    up, down = (d >= 0.1).mean((1, 2)), (d <= -0.1).mean((1, 2))
    # frames where a pixel area brightens >=0.1 right after it darkened >=0.1 (or the reverse): a flash pair
    pairs = 0
    for i in range(1, len(d)):
        both = ((d[i - 1] <= -0.1) & (d[i] >= 0.1)) | ((d[i - 1] >= 0.1) & (d[i] <= -0.1))
        if both.mean() > 0.001:
            pairs += 1
    held = 1
    for i in range(len(L) - 2, -1, -1):
        if np.abs(L[i] - L[-1]).mean() < 0.0015:
            held += 1
        else:
            break
    gif = f[:-4] + ".gif"
    gsize = subprocess.run(["stat", "-f", "%z", gif], capture_output=True, text=True).stdout.strip()
    print(f"{f[4:]}: {len(L)} frames ({len(L) / 30:.2f} s), mean luminance {mean[0]:.3f} -> {mean[-1]:.3f}, "
          f"biggest one-frame change {np.abs(np.diff(mean)).max():.4f}, "
          f"max area brighter by 0.1 in one frame {up.max() * 100:.2f}%, darker {down.max() * 100:.2f}%, "
          f"flash pairs {pairs}, held end {held / 30:.2f} s, GIF {int(gsize) / 1e6:.2f} MB")
