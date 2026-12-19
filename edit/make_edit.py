#!/usr/bin/env python3
"""Rebuild a music edit with a different character.

Keeps the original audio, cut timing and flash rhythm, but every shot shows
one of the character images (with punch-in zoom, slow push, shake and flashes
driven by the original video's brightness).

Usage: python3 make_edit.py VIDEO OUT.mp4 IMG1 IMG2 IMG3
"""
import subprocess
import sys

import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

SIZE = 1080
FPS = 30
MIN_SHOT = 0.25  # merge cuts closer than this (seconds)


def probe_duration(path):
    out = subprocess.check_output([
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=nw=1:nk=1", path])
    return float(out)


def scene_cuts(path):
    p = subprocess.run(
        ["ffmpeg", "-i", path, "-vf", "select='gt(scene,0.3)',showinfo",
         "-f", "null", "-"], capture_output=True, text=True)
    cuts = []
    for tok in p.stderr.split():
        if tok.startswith("pts_time:"):
            cuts.append(float(tok[9:]))
    merged = [0.0]
    for c in cuts:
        if c - merged[-1] >= MIN_SHOT:
            merged.append(c)
    return merged


def brightness_track(path, n_frames):
    """Mean luma of each original frame (0..1), at FPS."""
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", path, "-vf",
        f"fps={FPS},scale=32:32,format=gray", "-f", "rawvideo", "-"])
    arr = np.frombuffer(raw, np.uint8).reshape(-1, 32 * 32).mean(1) / 255.0
    if len(arr) < n_frames:
        arr = np.pad(arr, (0, n_frames - len(arr)), mode="edge")
    return arr[:n_frames]


def make_canvas(path):
    """Square canvas: image centered over a blurred, darkened fill."""
    im = Image.open(path).convert("RGB")
    w, h = im.size
    s = max(w, h)
    k = s / min(w, h)
    bg = im.resize((int(w * k) + 1, int(h * k) + 1), Image.LANCZOS)
    bg = bg.crop(((bg.width - s) // 2, (bg.height - s) // 2,
                  (bg.width - s) // 2 + s, (bg.height - s) // 2 + s))
    bg = ImageEnhance.Brightness(bg.filter(ImageFilter.GaussianBlur(s / 25))).enhance(0.45)
    bg.paste(im, ((s - w) // 2, (s - h) // 2))
    return bg, (s - w) // 2, (s - h) // 2


def main():
    video, out, *imgs = sys.argv[1:]
    canvases = [make_canvas(p) for p in imgs]

    # Shots: (image index, centre x, centre y, square side) in ORIGINAL image px.
    shots = [
        (0, 368, 552, 1104),  # img1 full body
        (2, 380, 200, 414),   # img3 face
        (1, 368, 460, 921),   # img2 full body
        (0, 450, 190, 360),   # img1 face close
        (1, 120, 330, 380),   # img2 glowing staff
        (2, 395, 175, 230),   # img3 eyes extreme close
        (0, 200, 460, 430),   # img1 axe
        (1, 455, 220, 420),   # img2 face + hat
        (0, 420, 600, 700),   # img1 torso / armor
        (1, 420, 640, 520),   # img2 glowing knee armour
    ]

    dur = probe_duration(video)
    n = int(dur * FPS)
    cuts = scene_cuts(video) + [dur]
    lum = brightness_track(video, n)
    base = np.convolve(lum, np.ones(15) / 15, mode="same")
    flash = np.clip((lum - base) * 4 + (lum - 0.75) * 2, 0, 1)

    rng = np.random.default_rng(7)
    enc = subprocess.Popen([
        "ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
        "-s", f"{SIZE}x{SIZE}", "-r", str(FPS), "-i", "-", "-i", video,
        "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-preset", "medium",
        "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy",
        "-shortest", out], stdin=subprocess.PIPE)

    seg = 0
    for f in range(n):
        t = f / FPS
        while seg + 1 < len(cuts) - 1 and t >= cuts[seg + 1]:
            seg += 1
        t0, t1 = cuts[seg], cuts[seg + 1]
        p = (t - t0) / max(t1 - t0, 1e-3)
        dt = t - t0
        img_i, cx, cy, side = shots[seg % len(shots)]
        canvas, ox, oy = canvases[img_i]

        # punch-in at the cut, then slow push
        zoom = 1.0 + 0.18 * np.exp(-dt * 12) + 0.06 * p
        s = side / zoom
        # shake: strong right after cut and during fast sections
        short = (t1 - t0) < 0.6
        amp = (0.035 * np.exp(-dt * 10) + (0.012 if short else 0.0)) * s
        jx, jy = rng.normal(0, 1, 2) * amp
        x = cx + ox + jx
        y = cy + oy + jy
        box = (x - s / 2, y - s / 2, x + s / 2, y + s / 2)
        frame = canvas.transform((SIZE, SIZE), Image.EXTENT, box, Image.BICUBIC)

        a = np.asarray(frame, np.float32)
        # flash at the cut + flashes mirrored from the original video
        fl = max(flash[f], 0.8 * np.exp(-dt * 25))
        a = a + (255 - a) * fl
        # cold grade like the original (lift blues in shadows)
        a[..., 2] = a[..., 2] * 1.05 + 8
        a[..., 0] = a[..., 0] * 0.95
        # vignette
        if f == 0:
            yy, xx = np.mgrid[0:SIZE, 0:SIZE] / SIZE - 0.5
            vig = (1 - 0.6 * (xx ** 2 + yy ** 2) * 2)[..., None]
        a *= vig
        enc.stdin.write(np.clip(a, 0, 255).astype(np.uint8).tobytes())

    enc.stdin.close()
    enc.wait()
    print(f"done: {out}  ({len(cuts) - 1} shots, {n} frames)")


if __name__ == "__main__":
    main()
