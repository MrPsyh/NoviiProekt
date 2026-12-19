"""Drain-core style edit: snares + snare rolls, chopped/stuttered vocal, strobe & half-screen flashes."""
import sys, subprocess, glob
import numpy as np, soundfile as sf, cv2

W = sys.argv[1]  # work dir
OUT = sys.argv[2]
SR = 44100
FPS = 30
BPM = 152.05
P = 60 / BPM          # beat
S16 = P / 4           # 1/16
D = 12.03             # drop downbeat
g = lambda k: D + k * S16   # grid time of 16th k relative to drop

src, sr = sf.read(f"{W}/src.wav")
assert sr == SR
N = len(src)
DUR = N / SR
t = np.arange(N) / SR

# ---------------------------------------------------------------- time remap
smap = t.copy()            # source time for each output sample
gain = np.ones(N)
stutter = np.zeros(N)      # marks stutter regions (for RGB split)
black = np.zeros(N)

def idx(a, b):
    return slice(int(round(a * SR)), int(round(b * SR)))

def ramp_env(local, L, r=0.003):
    return np.clip(local / r, 0, 1) * np.clip((L - local) / r, 0, 1)

def repeat(k0, k1, src0, L, rate=1.0, gate=False):
    a, b = g(k0), g(k1); s = idx(a, b)
    loc = (t[s] - a) % L
    n = ((t[s] - a) // L).astype(int)
    smap[s] = src0 + loc * rate
    e = ramp_env(loc, L)
    if gate:
        e = e * np.where(n % 2 == 0, 1.0, 0.0)
    gain[s] = e; stutter[s] = 1

def reverse(k0, k1, src0):
    a, b = g(k0), g(k1); s = idx(a, b); L = b - a
    loc = t[s] - a
    smap[s] = src0 + (L - loc); gain[s] = ramp_env(loc, L); stutter[s] = 1

def tapestop(k0, k1):
    a, b = g(k0), g(k1); s = idx(a, b); L = b - a
    loc = t[s] - a
    smap[s] = a + loc - loc ** 2 / (2 * L)
    gain[s] = np.clip((L - loc) / (0.15 * L), 0, 1) ** 0.5; stutter[s] = 1

def mute(k0, k1):
    s = idx(g(k0), g(k1)); gain[s] = 0; black[s] = 1

# intro vocal chops
repeat(-88, -84, g(-88), S16)              # 1/16 x4
reverse(-84, -82, g(-84))                  # reverse 1/8
repeat(-60, -56, g(-60), 2 * S16)          # 1/8 x2
repeat(-52, -50, g(-52), S16 / 2, 1.0)     # 1/32 flick
repeat(-24, -18, g(-24), S16, gate=True)   # gated 1/16
reverse(-18, -16, g(-18))
# pre-drop build: stutter accelerates & pitches up, then a gap
repeat(-8, -4, g(-8), S16)
repeat(-4, -2, g(-8), S16 / 2, 1.06)
repeat(-2, -1, g(-8), S16 / 4, 1.12)
mute(-1, 0)
# drop: bar-end edits
repeat(28, 32, g(28), S16)
repeat(44, 46, g(44), S16 / 2)
repeat(46, 48, g(44), S16 / 4, 1.1)
reverse(60, 62, g(60)); repeat(62, 64, g(62), S16 / 2)
last = int((DUR - D) / S16)
tapestop(last - 4, last)
gain[idx(g(last), DUR + 1)] = 0

def remap(x, m):
    m = np.clip(m, 0, (len(x) - 1) / SR) * SR
    return np.stack([np.interp(m, np.arange(len(x)), x[:, c]) for c in range(x.shape[1])], 1)

mix = remap(src, smap) * gain[:, None]

# ---------------------------------------------------------------- drums
rng = np.random.default_rng(7)

def reverb_ir(L=0.45, decay=0.12):
    n = int(L * SR); tt = np.arange(n) / SR
    ir = rng.standard_normal((n, 2)) * np.exp(-tt / decay)[:, None]
    ir[: int(0.008 * SR)] = 0
    return ir / np.abs(ir).sum(0) * 6

IR = reverb_ir()

def bandpass(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR)
    X[(f < lo) | (f > hi)] = 0
    return np.fft.irfft(X, len(x))

def snare(pitch=1.0, tail=1.0):
    n = int(0.5 * SR); tt = np.arange(n) / SR
    f = 190 * pitch * (1 + 0.6 * np.exp(-tt / 0.012))
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt / 0.045)
    noise = bandpass(rng.standard_normal(n), 900 * pitch, 11000) * np.exp(-tt / (0.11 * tail))
    noise /= np.abs(noise).max()
    crack = rng.standard_normal(n) * np.exp(-tt / 0.004) * 0.6
    x = 0.9 * body + 0.8 * noise + crack
    x = np.tanh(2.2 * x)
    st = np.stack([x, x], 1)
    wet = np.stack([np.convolve(x, IR[:, c])[:n] for c in range(2)], 1)
    return st + 0.35 * tail * wet

def boom():
    n = int(1.6 * SR); tt = np.arange(n) / SR
    f = 45 + 120 * np.exp(-tt / 0.05)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt / 0.6)
    nz = bandpass(rng.standard_normal(n), 2000, 16000) * np.exp(-tt / 0.35) * 0.25
    x = np.tanh(1.8 * (x + nz))
    return np.stack([x, x], 1)

drums = np.zeros_like(mix)
hits = []   # (time, velocity) -> drives visuals

def place(buf, sample, tm, vel):
    i = int(round(tm * SR))
    if i >= len(buf): return
    j = min(len(buf), i + len(sample))
    buf[i:j] += sample[: j - i] * vel

def snr(k, vel=1.0, pitch=1.0, tail=1.0, flash=True):
    tm = g(k)
    if tm < 0 or tm >= DUR: return
    place(drums, snare(pitch, tail), tm, vel)
    if flash: hits.append((tm, vel))

# intro: half-time drain snare on beat 3, ghost on the "a" of 4
for bar in range(-4, -1):
    b = bar * 16
    snr(b + 8, 0.55)
    if bar % 2: snr(b + 14, 0.25, 1.1, 0.5)
# pre-drop roll: 1/8 -> 1/16 -> 1/32, rising pitch & velocity
for k in range(-16, -8, 2):  snr(k, 0.35 + 0.02 * (k + 16), 1.0)
for k in range(-8, -4):      snr(k, 0.45 + 0.03 * (k + 8), 1.05, 0.6)
for i in range(6):           snr(-4 + i * 0.5, 0.6 + 0.05 * i, 1.1 + 0.03 * i, 0.4)
place(drums, boom(), g(0), 0.9); hits.append((g(0), 2.0))
# drop: backbeat on 2 & 4, rolls into bar ends
for bar in range(0, 5):
    b = bar * 16
    for k in (b + 4, b + 12):
        snr(k, 0.7)
    if bar % 2 == 1:
        for i in range(8): snr(b + 12 + 2 + i * 0.25, 0.3 + 0.05 * i, 1.15, 0.3)
    else:
        snr(b + 15, 0.35, 1.1, 0.5)

# ---------------------------------------------------------------- vocal chops over the drop
def hp(x, fc=350):
    X = np.fft.rfft(x, axis=0); f = np.fft.rfftfreq(len(x), 1 / SR)
    X[f < fc] = 0
    return np.fft.irfft(X, len(x), axis=0)

def chop(src0, L, rate):
    n = int(L / rate * SR) + 1
    s = src0 + np.arange(n) / SR * rate
    x = remap(src, s)
    e = ramp_env(np.arange(n) / SR, n / SR, 0.004)
    return hp(x * e[:, None])

slices = [(g(-60), 1.0), (g(-8), 1.26), (g(-24), 1.0), (g(-88), 1.335)]
vox = np.zeros_like(mix)
pat = [3, 6, 10, 11, 14]
for bar in range(0, 5):
    for j, k16 in enumerate(pat):
        s0, r = slices[(bar + j) % len(slices)]
        L = S16 * (2 if k16 in (6, 14) else 1)
        place(vox, chop(s0, L, r), g(bar * 16 + k16), 0.8)
vox *= gain[:, None] > 0.01  # respect gaps/edits

# ---------------------------------------------------------------- master
out = mix * 0.85 + drums * 0.55 + vox * 0.7
pk = np.abs(out).max()
out = np.tanh(out / pk * 1.6) / np.tanh(1.6) * 0.97
sf.write(f"{W}/edit.wav", out.astype(np.float32), SR)
print("audio ok, hits:", len(hits))

# ---------------------------------------------------------------- video
files = sorted(glob.glob(f"{W}/frames/*.jpg"))
frames = [cv2.imread(f) for f in files]
NF = len(frames); H, Wd = frames[0].shape[:2]
ht = np.array([h[0] for h in hits]); hv = np.array([h[1] for h in hits])
beats = np.array([D + i * P for i in range(int((DUR - D) / P) + 1)])

enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24",
                        "-s", f"{Wd}x{H}", "-r", str(FPS), "-i", "-", "-i", f"{W}/edit.wav",
                        "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p",
                        "-c:a", "aac", "-b:a", "256k", "-shortest", "-movflags", "+faststart", OUT],
                       stdin=subprocess.PIPE)

def zoom(img, z, dx=0, dy=0):
    M = cv2.getRotationMatrix2D((Wd / 2, H / 2), 0, z); M[0, 2] += dx; M[1, 2] += dy
    return cv2.warpAffine(img, M, (Wd, H), borderMode=cv2.BORDER_REFLECT)

for fi in range(NF):
    tm = fi / FPS
    si = int(round(tm * SR)); si = min(si, N - 1)
    sf_i = int(np.clip(round(smap[si] * FPS), 0, NF - 1))
    img = frames[sf_i].astype(np.float32)

    if black[si]:
        img[:] = 0
        enc.stdin.write(img.astype(np.uint8).tobytes()); continue

    # most recent hit
    past = np.where(ht <= tm + 1e-6)[0]
    fl, hi = 0.0, -1
    if len(past):
        hi = past[np.argmax(ht[past])]
        dt = tm - ht[hi]
        fl = min(1.0, hv[hi]) * np.exp(-dt / 0.06)
    # beat punch + shake (drop only)
    z, dx, dy = 1.0, 0, 0
    if tm >= D:
        pb = beats[beats <= tm]
        if len(pb):
            z += 0.07 * np.exp(-(tm - pb[-1]) / 0.09)
        if fl > 0.2:
            r = np.random.default_rng(fi)
            dx, dy = r.integers(-18, 19, 2) * fl
    if hi >= 0 and abs(ht[hi] - D) < 1e-3:  # drop impact
        z += 0.15 * np.exp(-(tm - D) / 0.25)
    if z != 1.0 or dx or dy:
        img = zoom(img, z, dx, dy)

    # RGB split on stutters
    if stutter[si]:
        sh = 14
        img[:, :, 2] = np.roll(img[:, :, 2], sh, 1)
        img[:, :, 0] = np.roll(img[:, :, 0], -sh, 1)

    # flashes: alternate full white strobe / half-screen (floor/ceiling) invert
    if fl > 0.05:
        mode = hi % 3
        if hi >= 0 and abs(ht[hi] - D) < 1e-3:
            img = img + (255 - img) * min(1, 1.4 * np.exp(-(tm - D) / 0.12))
        elif mode == 0:
            img = img + (255 - img) * fl * 0.85
        else:
            half = slice(H // 2, H) if mode == 1 else slice(0, H // 2)
            inv = 255 - img[half]
            img[half] = img[half] * (1 - fl) + inv * fl
            img[half] += (255 - img[half]) * fl * 0.25
    enc.stdin.write(np.clip(img, 0, 255).astype(np.uint8).tobytes())

enc.stdin.close(); enc.wait()
print("video ok", OUT)
