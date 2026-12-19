"""Breakcore-style video: background flows/melts, colorful pixels push forward as mosaic
over the figure, all driven by the ORIGINAL music. Audio copied untouched.
No camera moves, no flashes, no darkening/glow."""
import sys, subprocess, glob
import numpy as np, cv2, librosa

W, SRC, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
FPS = 30
D = 12.03

# ---------- audio analysis
y, sr = librosa.load(f"{W}/src.wav", sr=22050, mono=True)
HOP = 128
S = np.abs(librosa.stft(y, n_fft=1024, hop_length=HOP)); f = librosa.fft_frequencies(sr=sr, n_fft=1024)
ft = librosa.frames_to_time(np.arange(S.shape[1]), sr=sr, hop_length=HOP)

def flux(lo, hi):
    e = np.log1p(S[(f >= lo) & (f < hi)].sum(0)); d = np.maximum(0, np.diff(e, prepend=e[0]))
    return d / d.max()

def hits(d):
    pk = librosa.util.peak_pick(d, pre_max=8, post_max=8, pre_avg=20, post_avg=20, delta=0.12, wait=20)
    v = d[pk]; return ft[pk], v / v.max()

hi_t, hi_v = hits(flux(2500, 9000))
lo_t, lo_v = hits(flux(30, 150))
rms = librosa.feature.rms(y=y, hop_length=HOP)[0]; rms /= rms.max()
low = np.log1p(S[f < 150].sum(0)); low = (low - low.min()) / (low.max() - low.min())

def at(a, tm): return a[min(len(a) - 1, int(tm * sr / HOP))]

def env(ts, vs, tm, tau):
    m = ts <= tm + 1e-6
    if not m.any(): return 0.0, -1
    i = np.where(m)[0][-1]
    return vs[i] * np.exp(-(tm - ts[i]) / tau), i

# ---------- frames & masks
files = sorted(glob.glob(f"{W}/frames/*.jpg"))
frames = [cv2.imread(p) for p in files]
NF = len(frames); H, Wd = frames[0].shape[:2]

poly = np.array([(380, 305), (700, 305), (700, 975), (185, 975), (200, 880), (265, 800),
                 (295, 640), (330, 500), (380, 400)], np.int32)
subj = np.zeros((H, Wd), np.uint8); cv2.fillPoly(subj, [poly], 255)
dist = cv2.distanceTransform(subj, cv2.DIST_L2, 5)          # px inside figure from its edge
subj_soft = cv2.GaussianBlur(subj, (21, 21), 0).astype(np.float32)[..., None] / 255

# colorful pixel plate: tile the glitchy colour band over the whole frame
band = frames[0][90:300, 400:720]
row = np.hstack([band, band[:, ::-1]] * 3)
plate = np.vstack([row, row[::-1]] * 4)[:H, :Wd].copy()

yy, xx = np.mgrid[0:H, 0:Wd].astype(np.float32)
C = 24                                           # mosaic cell
gy, gx = H // C + 1, Wd // C + 1
cell_dist = cv2.resize(dist, (gx, gy), interpolation=cv2.INTER_AREA)

def pixelate(img, b):
    b = max(1, int(b))
    if b == 1: return img
    sm = cv2.resize(img, (max(1, Wd // b), max(1, H // b)), interpolation=cv2.INTER_AREA)
    return cv2.resize(sm, (Wd, H), interpolation=cv2.INTER_NEAREST)

def hue_shift(img, deg):
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    hsv[..., 0] = ((hsv[..., 0].astype(np.int16) + int(deg / 2)) % 180).astype(np.uint8)
    return cv2.cvtColor(hsv, cv2.COLOR_HSV2BGR)

enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
                        "-s", f"{Wd}x{H}", "-r", str(FPS), "-i", "-", "-i", SRC,
                        "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "17", "-preset", "medium",
                        "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", "-movflags", "+faststart", OUT],
                       stdin=subprocess.PIPE)

phase = 0.0
for fi in range(NF):
    tm = fi / FPS
    drop = tm >= D
    frame = frames[fi]
    kick, ki = env(lo_t, lo_v, tm, 0.12)
    hat, hi = env(hi_t, hi_v, tm, 0.10)
    energy = at(rms, tm); lw = at(low, tm)
    phase += (0.05 + 0.25 * energy + 0.6 * kick) * (1.6 if drop else 1.0)

    # 1) background flow: smooth liquid warp, speed & depth follow the bass
    A = (5 + 14 * lw + 22 * kick) * (1.5 if drop else 1.0)
    dx = A * (np.sin(yy / 57 + phase * 1.3) + 0.6 * np.sin((xx + yy) / 91 - phase * 0.8))
    dy = A * (np.cos(xx / 63 - phase * 1.1) + 0.6 * np.cos((xx - yy) / 77 + phase * 0.7))
    dx = dx.astype(np.float32); dy = dy.astype(np.float32)
    flowed = cv2.remap(frame, xx + dx, yy + dy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    pl = cv2.remap(plate, ((xx + dx * 1.5 + phase * 20) % Wd).astype(np.float32), ((yy + dy * 1.5) % H).astype(np.float32), cv2.INTER_NEAREST)
    # trippy colour drift on background only
    flowed = hue_shift(flowed, 25 * np.sin(phase * 0.35) + (40 * kick if drop else 0))

    # 2) background pixels go mosaic on kicks
    blk = 1 + (6 + 22 * kick) * (1.0 if drop else 0.5) * (kick > 0.08)
    bg = pixelate(flowed, blk) if blk > 2 else flowed
    # Alice drifts gently (like the Rei reference): soft wobble + horizontal slice shifts + slight RGB fringe
    a = (2.0 + 4.0 * lw + 6.0 * kick) * (1.3 if drop else 1.0)
    sdx = a * np.sin(yy / 45 + phase * 1.7) + 0.5 * a * np.sin(yy / 14 - phase * 2.3)
    sdy = 0.4 * a * np.sin(xx / 55 + phase * 1.2)
    if hat > 0.15:
        rr = np.random.default_rng(1000 + hi)
        rowoff = np.zeros(H, np.float32)
        for _ in range(rr.integers(3, 8)):
            y0 = rr.integers(300, 980); h0 = rr.integers(4, 36)
            rowoff[y0:y0 + h0] = rr.choice([-1, 1]) * rr.uniform(6, 26) * hat
        sdx = sdx + rowoff[:, None]
    alice = cv2.remap(frame, (xx + sdx).astype(np.float32), (yy + sdy).astype(np.float32),
                      cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    k = int(round(1 + 4 * max(hat, kick * 0.6)))
    alice[:, :, 2] = np.roll(alice[:, :, 2], k, 1); alice[:, :, 0] = np.roll(alice[:, :, 0], -k, 1)
    out = bg.astype(np.float32) * (1 - subj_soft) + alice.astype(np.float32) * subj_soft

    # 3) colourful pixels crawl forward over the figure in blocks on hits
    cover = max(hat, kick * 0.8) * (1.0 if drop else 0.55)
    if cover > 0.05:
        seed = (hi if hat >= kick * 0.8 else ki + 1000)
        r = np.random.default_rng(seed)
        noise = r.random((gy, gx))
        reach = cover * 260
        cells = (cell_dist < reach * noise) & (cell_dist > 0)
        m = cv2.resize(cells.astype(np.uint8), (gx * C, gy * C), interpolation=cv2.INTER_NEAREST)[:H, :Wd]
        # pick per hit which pixels come forward: the flowing plate or the warped background
        srcimg = pl if seed % 2 else pixelate(cv2.remap(flowed, (xx * 0.85 + 60 * r.random()).astype(np.float32), yy,
                                                         cv2.INTER_NEAREST), 6)
        tile = pixelate(srcimg, 4 + int(8 * cover)).astype(np.float32)
        mm = m[..., None].astype(np.float32)
        out = out * (1 - mm) + tile * mm

    enc.stdin.write(np.clip(out, 0, 255).astype(np.uint8).tobytes())

enc.stdin.close(); enc.wait()
print("ok", OUT)
