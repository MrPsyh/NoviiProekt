"""Dynamic video synced to the ORIGINAL music. Audio is copied untouched."""
import sys, subprocess, glob
import numpy as np, cv2, librosa

W, SRC, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
FPS = 30
D = 12.03  # drop

# ---- analyse original audio
y, sr = librosa.load(f"{W}/src.wav", sr=22050, mono=True)
HOP = 128
S = np.abs(librosa.stft(y, n_fft=1024, hop_length=HOP)); f = librosa.fft_frequencies(sr=sr, n_fft=1024)
ft = librosa.frames_to_time(np.arange(S.shape[1]), sr=sr, hop_length=HOP)

def flux(lo, hi):
    e = np.log1p(S[(f >= lo) & (f < hi)].sum(0)); d = np.maximum(0, np.diff(e, prepend=e[0]))
    return d / d.max()

def hits(d, delta):
    pk = librosa.util.peak_pick(d, pre_max=8, post_max=8, pre_avg=20, post_avg=20, delta=delta, wait=20)
    return ft[pk], d[pk]

hi_t, hi_v = hits(flux(2500, 9000), 0.12)   # snares / hats
lo_t, lo_v = hits(flux(30, 150), 0.12)      # kicks / bass
lo_v = lo_v / lo_v.max(); hi_v = hi_v / hi_v.max()
rms = librosa.feature.rms(y=y, hop_length=HOP)[0]; rms /= rms.max()
mid = np.log1p(S[(f >= 300) & (f < 1500)].sum(0)); mid = (mid - mid.min()) / (mid.max() - mid.min())

def at(arr, tm):
    return arr[min(len(arr) - 1, int(tm * sr / HOP))]

# ---- frames
files = sorted(glob.glob(f"{W}/frames/*.jpg"))
frames = [cv2.imread(p) for p in files]
NF = len(frames); H, Wd = frames[0].shape[:2]

# framings: (zoom, cx, cy, mirror)
FACE = (540, 540); EYES = (535, 490)
SHOTS = [(1.0, Wd / 2, H / 2, False), (1.45, *FACE, False), (1.0, Wd / 2, H / 2, True),
         (2.1, *EYES, False), (1.25, 470, 700, True), (1.7, *FACE, True)]

# cut points: strong low hits in drop, every other strong hit in intro
cuts = [0.0]
for t_, v in zip(lo_t, lo_v):
    if (t_ >= D - 0.05 and v > 0.45) or (t_ < D and v > 0.75):
        if t_ - cuts[-1] > (0.18 if t_ >= D else 0.6):
            cuts.append(t_)
cuts.append(D); cuts = np.array(sorted(set(np.round(cuts, 3))))

strong_hi = [(t_, v) for t_, v in zip(hi_t, hi_v) if v > 0.6]
med_hi = [(t_, v) for t_, v in zip(hi_t, hi_v) if 0.3 < v <= 0.6]

def last(evts, tm):
    best = None
    for i, (t_, v) in enumerate(evts):
        if t_ <= tm + 1e-6: best = (i, t_, v)
        else: break
    return best

def frame_xform(img, z, cx, cy, mirror, dx=0, dy=0, rot=0):
    M = cv2.getRotationMatrix2D((cx, cy), rot, z)
    M[0, 2] += Wd / 2 - cx + dx; M[1, 2] += H / 2 - cy + dy
    out = cv2.warpAffine(img, M, (Wd, H), borderMode=cv2.BORDER_REFLECT)
    return out[:, ::-1] if mirror else out

enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
                        "-s", f"{Wd}x{H}", "-r", str(FPS), "-i", "-", "-i", SRC,
                        "-map", "0:v", "-map", "1:a", "-c:v", "libx264", "-crf", "18", "-preset", "medium",
                        "-pix_fmt", "yuv420p", "-c:a", "copy", "-shortest", "-movflags", "+faststart", OUT],
                       stdin=subprocess.PIPE)

for fi in range(NF):
    tm = fi / FPS
    drop = tm >= D
    ci = np.searchsorted(cuts, tm + 1e-6) - 1
    shot = SHOTS[(ci * (5 if drop else 1)) % len(SHOTS)] if ci > 0 else SHOTS[0]
    z, cx, cy, mir = shot

    # slow drift in intro, kick punch everywhere (stronger in drop)
    z *= 1 + 0.04 * np.sin(tm * 0.9)
    lk = last(list(zip(lo_t, lo_v)), tm)
    if lk:
        _, kt, kv = lk
        z *= 1 + (0.09 if drop else 0.035) * kv * np.exp(-(tm - kt) / 0.08)
    sh = last(strong_hi, tm)
    fl, dx, dy, rot = 0.0, 0, 0, 0
    if sh:
        si, st, sv = sh
        fl = sv * np.exp(-(tm - st) / 0.055)
        if drop and fl > 0.15:
            r = np.random.default_rng(fi)
            dx, dy = r.integers(-22, 23, 2) * fl; rot = r.uniform(-2.5, 2.5) * fl
    if abs(tm - D) < 0.5 and tm >= D:
        z *= 1 + 0.25 * np.exp(-(tm - D) / 0.2)

    # visual stutter on vocal phrases in intro: hold frame in 1/16 steps
    src_i = fi
    if not drop and at(mid, tm) > 0.75:
        step = 3
        src_i = fi - fi % step
    img = frame_xform(frames[min(src_i, NF - 1)], z, cx, cy, mir, dx, dy, rot).astype(np.float32)

    # loudness -> contrast/saturation pump
    e = at(rms, tm)
    img = (img - 128) * (1 + 0.25 * e) + 128

    # RGB split on hats/medium hits and vocal stutter
    mh = last(med_hi, tm)
    split = 0.0
    if mh: split = mh[2] * np.exp(-(tm - mh[1]) / 0.07)
    if not drop and at(mid, tm) > 0.75: split = max(split, 0.6)
    if fl > 0.2: split = max(split, fl)
    if split > 0.05:
        s = int(18 * split)
        img[:, :, 2] = np.roll(img[:, :, 2], s, 1); img[:, :, 0] = np.roll(img[:, :, 0], -s, 1)

    # flashes on snares: white strobe / invert lower half / invert upper half
    if fl > 0.05:
        mode = sh[0] % 3
        if mode == 0:
            img = img + (255 - img) * fl * 0.85
        else:
            half = slice(H // 2, H) if mode == 1 else slice(0, H // 2)
            img[half] = img[half] * (1 - fl) + (255 - img[half]) * fl
    # drop impact
    if 0 <= tm - D < 0.4:
        a = np.exp(-(tm - D) / 0.1)
        img = img + (255 - img) * min(1, 1.3 * a)

    enc.stdin.write(np.clip(img, 0, 255).astype(np.uint8).tobytes())

enc.stdin.close(); enc.wait()
print("ok", OUT, "cuts", len(cuts), "flashes", len(strong_hi))
