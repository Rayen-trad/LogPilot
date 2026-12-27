"""Synthesises the soundtrack (no samples, so no licence): python record/music.py
promo.wav: 57 s at 120 BPM, one bar = 2 s, hits on the promo's cuts. bed.wav: light 32 s groove under the narration."""
import wave, numpy as np
from pathlib import Path
SR = 44100
OUT = Path(__file__).resolve().parents[1] / "public" / "audio"; OUT.mkdir(parents=True, exist_ok=True)
rng = np.random.default_rng(7)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
def T(d): return np.arange(int(SR * d)) / SR
def add(buf, x, at, g=1.0, pan=0.0):
    i = int(at * SR); n = min(len(x), len(buf) - i)
    if n > 0:
        buf[i:i+n, 0] += x[:n] * g * (1 - max(0, pan)); buf[i:i+n, 1] += x[:n] * g * (1 + min(0, pan))
def lp(x, a):  # smooth low-pass through FFT; a = cutoff in Hz
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); return np.fft.irfft(X / (1 + (f / a) ** 4), len(x))
def hp(x, a): return x - lp(x, a)
def saw(f, t): return sum(np.sin(2*np.pi*f*k*t) / k for k in range(1, 9)) * .6
def kick(): t = T(.4); return np.sin(2*np.pi*(45*t + 14*(1-np.exp(-t*32)))) * np.exp(-t*9)
def hat(d=.06): t = T(d); return hp(rng.standard_normal(len(t)), 7000) * np.exp(-t*60)
def clap(): t = T(.25); return hp(lp(rng.standard_normal(len(t)), 5000), 900) * np.exp(-t*18)
def boom(): t = T(2.6); return (np.sin(2*np.pi*(32*t + 9*(1-np.exp(-t*12)))) + .25*lp(rng.standard_normal(len(t)), 500)*np.exp(-t*5)) * np.exp(-t*1.7)
def riser(d): t = T(d); return hp(rng.standard_normal(len(t)), 1500) * (t/d)**3 * .5 + np.sin(2*np.pi*(200*t + 300*t**2/d)) * (t/d)**3 * .15
def whoosh(d=.6): t = T(d); return lp(hp(rng.standard_normal(len(t)), 400), 4000) * np.sin(np.pi*t/d)**2
def pluck(m, d=.35): t = T(d); return saw(hz(m), t) * np.exp(-t*11)
def bass(m, d=.24): t = T(d); return lp(saw(hz(m), t), 500) * np.minimum(1, t*200) * np.exp(-t*4)
def pad(ms, d):
    t = T(d); e = np.minimum(1, np.minimum(t/.6, (d-t)/.6)); return lp(sum(saw(hz(m)*(1+x), t) for m in ms for x in (-.003, .003)), 1100) * e / len(ms)
CH = [(57, 60, 64), (53, 57, 60), (48, 55, 64), (55, 59, 62)]  # Am F C G
def save(name, b, peak=.85):
    b = np.tanh(b * 1.1); b *= peak / np.abs(b).max()
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((b * 32767).astype("<i2").tobytes())
    print(name, round(len(b) / SR, 1), "s")

p = np.zeros((SR * 58, 2))
# 0-8 s tension: pulse + ticking hats + riser, silence, then the logo hit at 8 s
for i in range(14): add(p, kick(), i * .5, .30 + .03 * i)
for i in range(52): add(p, hat(), i * .125 + .5, .05 + .004 * i, .4 * (-1) ** i)
add(p, pad((45, 52, 57), 7), 0, .35); add(p, riser(5), 2, .55)
add(p, boom(), 8, 1.0); add(p, whoosh(.8), 7.6, .5)
for i, m in enumerate((69, 72, 76, 81)): add(p, pluck(m, .9), 8 + i * .25, .22, .5 * (-1) ** i)
add(p, pad(CH[0], 4), 8, .4); add(p, riser(2), 10, .4)
# 12-58 s: the beat
for bar in range(20):
    t0 = 12 + bar * 2; ch = CH[bar % 4]; calm = 10 <= bar < 13  # breath while the answer is read
    add(p, pad(ch, 2.2), t0, .30)
    for b in range(4):
        if not calm: add(p, kick(), t0 + b * .5, .75)
        if b % 2 and not calm: add(p, clap(), t0 + b * .5, .28)
        for e in (0, .125, .25, .375):
            add(p, hat(), t0 + b * .5 + e, .10 if e == .25 else .045, .3)
        add(p, bass(ch[0] - 12 - (12 if ch[0] > 56 else 0)), t0 + b * .5 + .25, .5)
    if bar >= 4:
        for k in range(8): add(p, pluck((ch * 3)[k] + 12 + 12 * (k // 3 % 2)), t0 + k * .25, .10, .6 * (-1) ** k)
for c in (12, 26, 32, 44): add(p, boom(), c, .55); add(p, whoosh(), c - .35, .5); 
add(p, riser(2), 42, .5); add(p, riser(2), 50, .5)
add(p, boom(), 52, 1.0); add(p, pad(CH[0] + (69,), 5.5), 52, .5)
save("promo.wav", p)

b = np.zeros((SR * 32, 2))
for bar in range(16):
    t0 = bar * 2; ch = CH[bar % 4]; add(b, pad(ch, 2.3), t0, .34)
    for k in range(4):
        add(b, lp(kick(), 180), t0 + k * .5, .5); add(b, hat(), t0 + k * .5 + .25, .09, .3)
        if k % 2: add(b, clap(), t0 + k * .5, .07)
    for k in range(8): add(b, pluck((ch * 3)[(k * 2) % 9] + 12, .5), t0 + k * .25, .06, .5 * (-1) ** k)
    for k in (0, .75, 1.25): add(b, bass(ch[0] - 12 - (12 if ch[0] > 56 else 0)), t0 + k, .3)
save("bed.wav", b, .6)
w = np.zeros((int(SR * .7), 2)); add(w, whoosh(), 0, 1); save("whoosh.wav", w, .5)
