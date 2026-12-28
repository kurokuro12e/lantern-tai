# soft instruments written from scratch: koto, shakuhachi, strings, choir, bass, taiko, bells, hall
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, lfilter
SR = 48000; R = np.random.default_rng(11); TAU = 2 * np.pi
PC = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
def midi(n):
    a = 1; p = PC[n[0]]
    while n[a] in '#b': p += 1 if n[a] == '#' else -1; a += 1
    return p + 12 * (int(n[a:]) + 1)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
bp = lambda x, a, b, o=2: sosfilt(butter(o, [a, b], 'band', fs=SR, output='sos'), x, axis=0)
lp = lambda x, a, o=2: sosfilt(butter(o, a, 'low', fs=SR, output='sos'), x, axis=0)
hp = lambda x, a, o=2: sosfilt(butter(o, a, 'high', fs=SR, output='sos'), x, axis=0)
res = lambda f, L, fl: fl + sum(g / (1 + ((f - c) / w) ** 2) for c, w, g in L)
class Track:
    def __init__(s, secs): s.x = np.zeros((int(secs * SR), 2))
    def add(s, y, t, g=1., pan=0.):
        if y.ndim == 1: y = np.stack([y * np.sqrt((1 - pan) / 2), y * np.sqrt((1 + pan) / 2)], 1) * 1.414
        p = int(round(t * SR));
        if p < 0: y = y[-p:]; p = 0
        e = min(len(s.x), p + len(y));
        if e > p: s.x[p:e] += y[:e - p] * g
# plucked string: stiff partials, the pluck point thins some of them, two polarisations beat softly
_K = {}
def koto(m, v=.7, dur=3.6, bend=None):
    b = round(v * 6) / 6; key = (m, b, dur, bend)
    if key in _K: return _K[key]
    f = hz(m); n = int(dur * SR); t = np.arange(n) / SR; y = np.zeros(n); ph = np.zeros(n) + t
    if bend: # 押し手: the left hand presses the string and lets go
        a, d, r = bend; c = np.interp(t, [0, a, a + .12, a + d, a + d + .2, 99], [0, 0, r, r, 0, 0]); ph = np.cumsum(2 ** (c / 12)) / SR
    drop = .0035 * v * .03 * (1 - np.exp(-t / .03))
    for k in range(1, 30):
        fk = k * f * np.sqrt(1 + .00005 * k * k)
        if fk > 9500: break
        a = np.sin(np.pi * k * .155) / k ** 1.12 * res(fk, [(250, 170, .8), (540, 260, .9), (1150, 480, .6), (2500, 900, .3)], .35) * np.exp(-fk / (1800 + 4200 * b)); T = 4.2 / (1 + .11 * k + fk / 1500)
        e = np.exp(-6.9 * t / T); y += a * e * np.sin(TAU * fk * (ph + drop)) + a * .35 * np.exp(-6.9 * t / (T * 1.4)) * np.sin(TAU * fk * 1.0007 * ph + k)
    nail = bp(R.standard_normal(int(.03 * SR)), 1800, 5200) * np.exp(-np.arange(int(.03 * SR)) / 180); pk = abs(y[:4000]).max(); y[:len(nail)] += nail / abs(nail).max() * pk * .16 * b
    y[:48] *= np.arange(48) / 48; y[-2400:] *= np.linspace(1, 0, 2400); y = y / pk * v; _K[key] = y; return y
# one held breath: list of (start s, length s, midi, options); notes that touch slide into one another
def curve(notes, secs, glide=.07):
    n = int(secs * SR); f = np.zeros(n); a = np.zeros(n); dep = np.zeros(n); att = np.zeros(n); prev = None
    for i, (t, L, m, o) in enumerate(notes):
        p, e = int(t * SR), int((t + L) * SR); q = np.arange(e - p) / SR; tie = prev and abs(prev[0] - t) < .02 and 's' not in o; g0 = prev[1] if tie else m - (1.8 if '/' in o else .35); gl = (.16 if '/' in o else glide) * (1. if tie else .8)
        c = m + (g0 - m) * np.exp(-(q / gl) ** 1.6 * 2.2)
        if '\\' in o: c -= 2.0 * np.clip((q - (L - .45)) / .45, 0, 1) ** 1.6
        f[p:e] = c; nx = i + 1 < len(notes) and abs(notes[i + 1][0] - (t + L)) < .02 and 's' not in notes[i + 1][3]
        lv = float(o.get('v', 1)); en = np.ones(e - p) * lv; 
        if not tie: en *= 1 - np.exp(-q / (.05 if L < .5 else .09)); att[p:e] = np.exp(-q / .07) * lv
        else: en *= 1 - .22 * np.exp(-q / .05)
        if L > .9: en *= .80 + .28 * np.sin(np.pi * np.clip(q / L, 0, 1) ** .8)
        if not nx: r = min(.40, L * .4); en *= np.clip((L - q) / r, 0, 1) ** 1.3
        a[p:e] = en; dep[p:e] = np.clip((q - .32) / .7, 0, 1) * (1 if L > .7 else 0); prev = (t + L, m)
    k = int(.012 * SR); w = np.hanning(k); w /= w.sum(); a = np.convolve(a, w, 'same'); hold = f.copy(); last = 60
    idx = np.where(f > 0, np.arange(n), 0); np.maximum.accumulate(idx, out=idx); f = f[idx]; f[f == 0] = 69
    return f, a, dep, att
slow = lambda n, fr: np.interp(np.arange(n) / SR * fr, np.arange(int(n / SR * fr) + 3), R.standard_normal(int(n / SR * fr) + 3))
def shaku(notes, secs):
    f, a, dep, att = curve(notes, secs); n = len(f); t = np.arange(n) / SR; vr = np.cumsum(4.7 + .5 * slow(n, 1.2)) / SR * TAU; vib = np.sin(vr) * dep; F = hz(f + .20 * vib + .035 * slow(n, 6) + .25 * att * 0); ph = np.cumsum(F) / SR * TAU; A = a * (1 + .13 * vib + .04 * slow(n, 9)); br = np.clip(A, 0, 1.3)
    y = np.sin(ph) + (.30 + .22 * br) * np.sin(2 * ph + .4) + (.10 + .20 * br ** 2) * np.sin(3 * ph + 1) + .10 * br ** 2 * np.sin(4 * ph) + .05 * br ** 3 * np.sin(5 * ph + 2) + .02 * br ** 3 * np.sin(6 * ph); y *= A * .55
    N = lp(R.standard_normal(n), 260); N /= N.std(); N2 = lp(R.standard_normal(n), 900); N2 /= N2.std(); air = N * np.sin(ph) * .045 + N2 * np.sin(2 * ph) * .030 + bp(R.standard_normal(n), 2500, 7000) * .05; y += air * (A * .7 + att * 1.5)
    return lp(y, 7500)
def ens(notes, secs, amp, voices=7, cents=11, vib=.16, parts=22, glide=.09, spread=.9, late=.018, rate=5.3):       # section: strings or voices sharing one line
    f, a, dep, att = curve(notes, secs, glide); n = len(f); out = np.zeros((n, 2)); tab_n = 4096; act = a > 1e-4
    ms = sorted({round(m) for _, _, m, _ in notes}); tabs = {}
    for m in ms:
        w = np.zeros(tab_n + 1); x = np.arange(tab_n + 1) / tab_n * TAU; f0 = hz(m)
        for k in range(1, parts):
            if k * f0 > 9000: break
            w += amp(k, k * f0) * np.sin(k * x + k * k * .6)
        tabs[m] = w / np.sqrt((w ** 2).mean())
    seg = np.zeros(n, int); 
    for i, (t, L, m, o) in enumerate(notes): seg[int(t * SR):] = i
    nm = [round(q[2]) for q in notes]; cut = [0] + [int(q[0] * SR) for q in notes[1:]] + [n]
    for v in range(voices):
        d = cents / 100 * ((v + .5) / voices * 2 - 1) + .01 * R.standard_normal(); s = int((R.random() * late) * SR); vb = np.sin(np.cumsum(rate + .5 * R.standard_normal() + .4 * slow(n, 1)) / SR * TAU + R.random() * 6) * (.35 + .65 * dep) * vib; ph = np.cumsum(hz(np.roll(f, s) + d + vb + .03 * slow(n, 5))) / SR + R.random(); ph -= np.floor(ph); y = np.zeros(n); Xp = 0; xx = ph * tab_n; j = xx.astype(int); fr = xx - j
        for i in range(len(notes)):
            p, e = cut[i], cut[i + 1]; X = min(1900, e - p, (cut[i + 2] - e) if i + 2 < len(cut) else 0); q = e + X; T = tabs[nm[i]]; z = T[j[p:q]] * (1 - fr[p:q]) + T[j[p:q] + 1] * fr[p:q]; z[:Xp] *= np.linspace(0, 1, Xp); z[len(z) - X:] *= np.linspace(1, 0, X) if X else 1; y[p:q] += z; Xp = X
        y *= np.roll(a, s) * (1 + .06 * slow(n, 4)); pan = spread * ((v * 2.0 / (voices - 1) - 1) if voices > 1 else 0) * (1 if v % 2 else -1); out += np.stack([y * np.sqrt((1 - pan) / 2), y * np.sqrt((1 + pan) / 2)], 1) / np.sqrt(voices)
    return out
BOW = lambda k, f: k ** -1.15 * res(f, [(290, 170, .8), (560, 260, .8), (1200, 500, .55), (2600, 900, .3)], .30) * np.exp(-f / 3600)
AH = lambda k, f: k ** -.8 * res(f, [(640, 130, 1), (1080, 160, .55), (2700, 350, .12)], .03)
OO = lambda k, f: k ** -.9 * res(f, [(360, 110, 1), (760, 150, .35), (2500, 350, .04)], .03)
def pad(chords, secs, amp, voices=6, g=1., att=.5, rel=.9, vib=.12, cents=12):      # chords: (t, L, [names], v): slow swells that overlap
    T = Track(secs)
    for t, L, ns, v in chords:
        for q in ns:
            m = midi(q); y = ens([(0, L + rel, m, {})], L + rel + .1, amp, voices, cents, vib, glide=.02); n = len(y); u = np.arange(n) / SR; e = np.clip(u / att, 0, 1) ** 1.4 * np.clip((L + rel - u) / rel, 0, 1) ** 1.5; T.add(y * e[:, None], t - att * .35, v * g / np.sqrt(len(ns)))
    return T.x
def bass(m, L, v=.8):
    n = int((L + .5) * SR); t = np.arange(n) / SR; f = hz(m); y = sum(a * np.sin(TAU * f * k * t) * np.exp(-t * d) for k, a, d in [(1, 1, .5), (2, .45, 1.1), (3, .22, 2), (4, .1, 3), (5, .05, 4)]); y *= (1 - np.exp(-t / .018)) * np.clip((L + .5 - t) / .5, 0, 1); return y * v
SK = [1, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.5, 3.6, 4.06, 4.6]
def taiko(f=58, v=.8, T=2.6, hard=None, dur=3.2):      # softer strokes are darker, not only quieter
    h = v if hard is None else hard; n = int(dur * SR); t = np.arange(n) / SR; y = np.zeros(n)
    for i, r in enumerate(SK): fk = f * r; d = .55 * h * .035 / (1 + i * .5); y += (.62 + .26 * h) ** i * np.exp(-6.9 * t / (T / (1 + .42 * i))) * np.sin(TAU * fk * (t + d * (1 - np.exp(-t / .035))) + .3 * i)
    k = int(.25 * SR); u = np.arange(k) / SR; y[:k] += bp(R.standard_normal(k), 90, 320) * np.exp(-u / .035) * 3.2 * h + bp(R.standard_normal(k), 500, 2400) * np.exp(-u / .014) * 1.3 * h ** 2
    y = np.tanh(y * (.8 + .8 * h)); y[:40] *= np.arange(40) / 40; return y / abs(y).max() * v
def shime(v=.4): n = int(.3 * SR); t = np.arange(n) / SR; y = sum(.8 ** i * np.sin(TAU * 330 * r * t) * np.exp(-6.9 * t / .16) for i, r in enumerate(SK)); y += bp(R.standard_normal(n), 1200, 5000) * np.exp(-t / .012) * 1.5; return y / abs(y).max() * v
def bell(f, v=.4, T=5., parts=((1, 1, 1), (1.003, .6, 1), (2.74, .45, .6), (5.3, .22, .3), (8.4, .08, .16))):
    n = int(T * SR); t = np.arange(n) / SR; y = sum(a * np.exp(-6.9 * t / (T * d)) * np.sin(TAU * f * r * t) for r, a, d in parts); y[:60] *= np.arange(60) / 60; y[-2000:] *= np.linspace(1, 0, 2000); return y / abs(y).max() * v
def glass(m, v=.3, T=2.8): return bell(hz(m), v, T, ((1, 1, 1), (1.002, .5, 1), (2.0, .25, .6), (3.01, .10, .35), (5.4, .06, .15)))
def suzu(v=.2, T=1.1):      # 神楽鈴: a handful of small bells shaken together
    n = int(T * SR); y = np.zeros((n, 2)); t = np.arange(n) / SR
    for i in range(26):
        p = int((R.random() ** 1.5) * .28 * SR); fr = R.uniform(4200, 9800); q = np.sin(TAU * fr * t[:n - p]) * np.exp(-t[:n - p] * R.uniform(9, 22)) * R.uniform(.3, 1); pn = R.uniform(-.7, .7); y[p:] += q[:, None] * [np.sqrt((1 - pn) / 2), np.sqrt((1 + pn) / 2)]
    return y / abs(y).max() * v
def hall(x, T=3.2, pre=.028, seed=3, dark=5200):
    r = np.random.default_rng(seed); n = int(T * 1.25 * SR); t = np.arange(n) / SR; ir = np.zeros((n, 2))
    for lo, hi, k in [(120, 500, 1.0), (500, 2000, .85), (2000, dark, .55)]: ir += bp(r.standard_normal((n, 2)), lo, hi) * np.exp(-6.9 * t / (T * k))[:, None]
    ir[:int(.012 * SR)] *= np.linspace(0, 1, int(.012 * SR))[:, None]; p = int(pre * SR); ir = np.concatenate([np.zeros((p, 2)), ir]); 
    for d, g in [(.011, .5), (.017, -.4), (.026, .35), (.039, -.28)]: ir[int(d * SR), 0] += g * 6; ir[int((d + .004) * SR), 1] += g * 6
    ir /= np.sqrt((ir ** 2).sum(0)); return np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], 1)
def kw(x):      # loudness weighting, 48 kHz
    return lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585], x, axis=0), axis=0)
def lufs(x):
    y = kw(x); n = int(.4 * SR); h = n // 4; p = np.array([np.mean(y[i:i + n] ** 2, 0).sum() for i in range(0, max(1, len(y) - n), h)]); l = -.691 + 10 * np.log10(p + 1e-12); g = p[l > -70]
    if len(g) == 0: return -99.
    r = -.691 + 10 * np.log10(g.mean()) - 10; return -.691 + 10 * np.log10(p[(l > r) & (l > -70)].mean())
