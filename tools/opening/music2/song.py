# 「灯りの帰り道」 75 BPM, three beats a bar, 30 bars, for the opening film (1 bar = 72 frames = 2.4 s)
import numpy as np, sys
from synth import *
B = .8; BAR = 3 * B; BARS = 30; END = BARS * BAR; S = END + 5; at = lambda bar, beat=0: bar * BAR + beat * B; H = np.random.default_rng(4); jit = lambda s=.007: H.normal(0, s)
def melody(src, bar0, tr=0, v=1., opt={}):      # "A5:2 G5:1" beats; "-" rest; / slide in, \ fall, ' new breath
    out = []; b = 0
    for bar in src.split('|'):
        s0 = b
        for tk in bar.split():
            n, L = tk.split(':'); o = {'v': v}
            for c in '/\\': 
                if c in L: o[c] = 1; L = L.replace(c, '')
            if "'" in L: o['s'] = 1; L = L.replace("'", '')
            if n != '-': out.append((at(bar0) + b * B + (0 if len(out) == 0 else 0), float(L) * B, midi(n) + tr, o))
            b += float(L)
        assert abs(b - s0 - 3) < 1e-6, (bar, b - s0)
    return out
V = {}   # stems
st = lambda k: V.setdefault(k, Track(S))
# ---- harmony, bar by bar (half bars allowed)
CH = {'Am': ('A2', ['A3', 'C4', 'E4'], ['A3', 'E4', 'A4', 'C5', 'E5', 'C5']), 'Am9': ('A2', ['A3', 'B3', 'E4'], ['A3', 'E4', 'A4', 'B4', 'E5', 'C5']), 'F': ('F2', ['A3', 'C4', 'F4'], ['F3', 'C4', 'A4', 'C5', 'F5', 'C5']), 'Fmaj': ('F2', ['A3', 'C4', 'E4'], ['F3', 'C4', 'G4', 'A4', 'E5', 'C5']), 'G': ('G2', ['G3', 'B3', 'D4'], ['G3', 'D4', 'G4', 'B4', 'D5', 'B4']), 'G6': ('G2', ['G3', 'D4', 'E4'], ['G3', 'D4', 'G4', 'A4', 'D5', 'E5']),
  'C': ('C2', ['G3', 'C4', 'E4'], ['C4', 'G4', 'C5', 'D5', 'E5', 'G5']), 'C/G': ('G2', ['G3', 'C4', 'E4'], ['G3', 'C4', 'G4', 'C5', 'E5', 'C5']), 'C/E': ('E2', ['G3', 'C4', 'E4'], ['E3', 'C4', 'G4', 'C5', 'E5', 'C5']), 'Em': ('E2', ['G3', 'B3', 'E4'], ['E3', 'B3', 'G4', 'B4', 'E5', 'B4']), 'Dm': ('D2', ['A3', 'D4', 'F4'], ['D3', 'A3', 'F4', 'A4', 'D5', 'A4']), 'Esus': ('E2', ['A3', 'B3', 'E4'], ['E3', 'B3', 'E4', 'A4', 'B4', 'E5']), 'E': ('E2', ['G#3', 'B3', 'E4'], ['E3', 'B3', 'G#4', 'B4', 'E5', 'B4']) }
PLAN = {6: 'Fmaj', 7: 'G6', 8: 'Am9', 9: 'Am', 10: 'Fmaj', 11: 'G', 12: 'Am', 13: 'Em', 14: 'F', 15: 'C/E', 16: 'Dm', 17: 'Esus', 21: 'F', 22: 'G', 23: ['Am', 'Em'], 24: 'F', 25: 'C/G', 27: 'F', 28: 'G6', 29: 'C'}
# ---- melody: the flute first, then everyone
FL = melody("-:1.5 A4:.75 C5:.75 | D5:1.5/ E5:1.5 | -:.5 A4:.5' C5:.5 D5:.5 E5:1", 6 - 6, 0, .55)            # a hint of the tune over the sleeping town (bars 0-2)
FL = melody("A4:1.5'/ C5:.5 D5:1 | E5:2.5\\ -:.5", 0, 0, .55)
TUNE = "A5:2'/ G5:.5 E5:.5 | E5:1.5 D5:.5 C5:1 | D5:2 E5:.5' G5:.5 | A5:1.5/ C6:.5 D6:1 | E6:2'/ D6:.5 C6:.5 | C6:1.5 A5:.5 G5:1 | G5:2/ E5:.5' G5:.5 | A5:1 G5:.5 E5:.5 D5:1 | E5:2.6\\ -:.4"
FL += melody("-:3 | -:1 C5:.5' D5:.5 E5:1 | D5:.75 C5:.25 A4:1 E5:.5' G5:.5", 6, 0, .72) + melody(TUNE, 9, 0, .95)
HIGH = "A5:1' C6:1 D6:1 | E6:1.5'/ D6:.5 C6:.5 D6:.5 | E6:2 G6:1 | A6:1.5'/ G6:.5 E6:1 | D6:1' E6:1 -:1"
END_ = "-:2 C6:1' | E6:1.5'/ D6:.5 C6:1 | A5:1 G5:1 E5:.5 G5:.5 | C6:3'"
FL2 = melody(HIGH, 21, -12, .9) + melody("-:3 | E5:1.5'/ D5:.5 C5:1 | A4:1 G4:1 E4:.5 G4:.5 | C5:3'", 26, 12, .82)
st('shaku').add(shaku(sorted(FL + FL2), S), .012)
lead = melody(HIGH, 21, 0, .95) + melody("A5:1' B5:1' C6:1' | E6:1.5' D6:.5 C6:1 | A5:1 G5:1 E5:.5 G5:.5 | C6:3'", 26, 0, .8)
st('vln').add(ens(lead, S, BOW, 11, 15, .17, 20, .10), 0, .60); st('vln').add(ens([(a, b, m - 12, o) for a, b, m, o in lead], S, BOW, 9, 13, .16, 22, .10), 0, .62)
st('vln').add(ens(melody("C5:3 | C5:2 B4:1 | A4:2 C5:1 | B4:2 D5:1 | C5:2 E5:1 | G5:2 E5:1 | F5:2 C5:1 | E5:2 C5:1 | F5:1.5 E5:.5 D5:1 | A4:2 B4:1", 8, 0, .5), S, BOW, 9, 13, .14, 22, .14), 0, .50)     # a quiet answer under the flute
CE = {}; 
def chords():
    for b, c in PLAN.items():
        L = c if isinstance(c, list) else [c]
        for i, n in enumerate(L): yield at(b, i * 1.5), (BAR * .62 if b == 25 else BAR / len(L)), n, b
sec = lambda b: 'a' if b < 9 else 'b' if b < 12 else 'c' if b < 18 else 'd' if b < 26 else 'e'
P, Q, K = [], [], []
for t, L, n, b in chords():
    r, v3, ar = CH[n]; s = sec(b); P.append((t, L, v3, dict(a=.62, b=.55, c=.72, d=1.0, e=.8)[s])); 
    if s in 'de' or b >= 13: Q.append((t, L, [v3[0], v3[1], v3[2]] + ([v3[0][:-1] + str(int(v3[0][-1]) + 1)] if s == 'd' else []), dict(b=.3, c=.45, d=1, e=.7)[s]))
    m = midi(r); st('bass').add(bass(m, L, dict(a=.5, b=.62, c=.72, d=.9, e=.8)[s]), t); 
    if s in 'cd' and L > 2: st('bass').add(bass(m + (7 if n not in ('C/E',) else 3), B * .9, .42), t + 2 * B)
    # koto: a slow broken chord, thumb a little late, more notes as the light returns
    ar = [midi(x) for x in ar]; steps = 6 if L > 2 else 3; pat = {'a': [0, None, 2, 3, 4, None], 'b': [0, 1, 2, 3, 4, 3], 'c': [0, 1, 2, 3, 4, 2], 'd': [0, 1, 2, 4, 3, 5], 'e': [0, 1, 2, 3, 4, 5]}[s]
    for i in range(steps):
        if pat[i] is None or (b == 29 and i > 0) or (b == 25 and i > 3): continue
        st('koto').add(koto(ar[pat[i]], [.78, .5, .56, .52, .62, .46][i] * dict(a=.8, b=.85, c=.95, d=1.05, e=.85)[s]), t + i * B / 2 + jit(), 1, -.35 + .12 * pat[i])
    if s == 'd' and L > 2:
        for i, k in enumerate([2, 3, 4, 5, 4, 3]): st('koto').add(koto(ar[k] + 12 if ar[k] < 76 else ar[k], .26, 2.0), t + (i + .5) * B / 2 + jit(), 1, .45)
    if s in 'cde': st('glass').add(glass(ar[4] + 12, .16), t + B * 1.5 + jit(), 1, .5)
st('str').x = pad(P, S, BOW, 7, 1., .55, .9); st('choir').x = pad(Q, S, OO, 7, .55, .6, .9, .22, 16) + pad([q for q in Q if q[3] >= .95], S, AH, 7, .65, .5, .9, .22, 16)
low = [(t, L, [CH[n][0][:-1] + str(int(CH[n][0][-1]) + 1)], dict(a=.4, b=.4, c=.6, d=.9, e=.7)[sec(b)]) for t, L, n, b in chords()]; st('str').x += pad(low, S, BOW, 6, .8, .35, .7, .09, 9)
# ---- 0-2: the town asleep
st('bell').add(bell(523.25, .42, 7), 0.02); st('str').x += pad([(0, 2.4, ['A3', 'E4'], .5), (2.4, 1.4, ['A3', 'E4', 'B4'], .5)], S, BOW, 7, .9, 1.4, 1.0)
for i, (b, n) in enumerate([(0, 'A3'), (.5, 'E4'), (1, 'A4'), (2, 'B4'), (2.5, 'E5'), (3, 'C5'), (3.5, 'B4'), (4, 'A4')]): st('koto').add(koto(midi(n), .55 if i else .7), at(0, b) + jit(), 1, -.2 + .05 * i)
for i, (a, b) in enumerate([('E5', 'E4'), ('D5', 'D4'), ('C5', 'C4'), ('A4', 'A3'), ('E4', 'E3')]):       # five lanterns go out, half a beat apart
    t = 3.6 + i * .4; st('koto').add(koto(midi(a), .62), t, 1, -.3 + .15 * i); st('koto').add(koto(midi(b), .5), t + .012, 1, -.3 + .15 * i); st('taiko').add(taiko(72, .16 + .03 * i, 1.4), t)
st('str').x += pad([(3.6, 2.0, ['A3', 'E3'], .45), (5.7, 1.5, ['A2', 'Bb3', 'E4'], .75)], S, BOW, 7, .9, .7, .8); st('taiko').add(taiko(52, .5), 6.0); st('glass').add(glass(midi('Bb5'), .22), 6.0); st('glass').add(glass(midi('E6'), .15), 6.18)
# ---- 3-5: the foxfire
for b in (3, 4): [st('taiko').add(taiko(56, v, 2.2), at(b, q)) for q, v in ((0, .42), (.42, .24))]
st('str').x += pad([(at(3), 2.4, ['A3', 'E4'], .5), (at(4), 2.4, ['F3', 'C4', 'E4'], .6), (at(5), .9, ['D3', 'A3', 'E4'], .7), (at(5, 1), 1.9, ['C3', 'G3', 'E4', 'G4'], .95)], S, BOW, 7, 1., .5, .9); st('choir').x += pad([(at(4), 2.6, ['A4', 'C5'], .5), (at(5, 1), 2.0, ['G4', 'C5', 'E5'], .9)], S, OO, 7, .6, .8, .9, .2, 15)
for q, n, v in [(0, 'A4', .5), (1, 'E5', .45), (2, 'D5', .45), (3, 'F4', .5), (3.5, 'C5', .45), (4, 'E5', .5), (5, 'G5', .5)]: st('koto').add(koto(midi(n), v, bend=(.25, .5, 1) if n == 'D5' else None), at(3, q) + jit(), 1, -.1)
for i, n in enumerate('A4 C5 D5 E5 G5 A5 C6'.split()): st('koto').add(koto(midi(n), .30 + .05 * i, 2.4), at(5, 0) + .24 + i * .08, 1, -.4 + .12 * i)
T1 = at(5, 1); st('taiko').add(taiko(54, .85), T1); [st('koto').add(koto(midi(n), .8), T1 + .015 * i, 1, -.2 + .15 * i) for i, n in enumerate(['C4', 'G4', 'C5', 'E5'])]; st('bass').add(bass(midi('C2'), 1.6, .8), T1); st('bell').add(suzu(.30, 1.4), T1); st('glass').add(glass(midi('C6'), .22), T1)
# ---- drums through the song: one deep stroke a bar, an answer, a brush
for b in range(6, 30):
    s = sec(b)
    if 18 <= b < 21 or b in (26, 29): continue
    g = dict(a=.55, b=.60, c=.70, d=.95, e=.60)[s]; st('taiko').add(taiko(56, g), at(b)); 
    if s != 'a': st('taiko').add(taiko(74, g * .45, 1.6), at(b, 1.5) + jit()); st('taiko').add(taiko(74, g * .32, 1.6), at(b, 2.5) + jit())
    if s in 'cd': [st('perc').add(shime(v * (1.4 if s == 'd' else 1)), at(b, q) + jit(), 1, .3) for q, v in ((1, .10), (2, .13), (2.5, .07))]
    if s == 'd': st('taiko').add(taiko(64, .55, 2.), at(b, 2) + jit()); st('taiko').add(taiko(92, .3, 1.2), at(b, 1)); st('taiko').add(taiko(92, .26, 1.2), at(b, 2.5))
    if b in (6, 9, 12, 14, 16, 21, 24, 27): st('bell').add(suzu(.18 if s in 'ab' else .24), at(b))
st('taiko').add(taiko(50, .95), at(12, 1)); st('taiko').add(taiko(50, .5), at(13, 1))             # ドンベエ lands
for b, up in ((8, 'E4 G4 A4 C5 D5 E5 G5'), (20, 'E4 G4 A4 B4 D5 E5 G5'), (23, 'A4 C5 D5 E5 G5 A5 C6')): [st('koto').add(koto(midi(n), .28 + .05 * i, 2.2), at(b, 2.02) + i * .105, 1, -.4 + .12 * i) for i, n in enumerate(up.split())]
[st('taiko').add(taiko(80, v, 1.3), at(20, q)) for q, v in ((1.5, .2), (2, .28), (2.33, .34), (2.66, .42))]
# ---- 18-20: the red ogre and the snow lady: the tune falls silent, low drums, cold glass
for t, v in ((at(18), .95), (at(18, 1), .9), (at(18, 1.5), .8), (at(19, .5), .5), (at(20), .55)): st('taiko').add(taiko(46, v, 3.2), t)
st('str').x += pad([(at(18), 1.3, ['A2', 'E3', 'A3'], .9), (at(18, 1.5), 2.5, ['A2', 'F3', 'Bb3', 'D4'], 1.0), (at(19, 1.5), 1.4, ['A3', 'E4', 'F4', 'B4'], .75), (at(20), 2.3, ['E3', 'B3', 'E4', 'A4'], .8)], S, BOW, 8, 1., .35, .8); st('choir').x += pad([(at(18, 1.5), 2.3, ['A3', 'D4', 'F4'], .8), (at(19, 1.5), 1.4, ['E5', 'F5'], .55), (at(20), 2.2, ['E5', 'B4'], .6)], S, OO, 7, .6, .4, .9, .2, 15)
st('bass').add(bass(midi('A1') + 12, 1.2, .8), at(18)); st('bass').add(bass(midi('Bb1'), 2.2, .85), at(18, 1.5)); st('bass').add(bass(midi('E2'), 2.2, .7), at(20))
for i, n in enumerate('F6 E6 B5 A5 F5 E5'.split()): st('glass').add(glass(midi(n), .22), at(19, 1.5) + i * .2, 1, -.6 + .22 * i)
for q, n in ((0, 'B5'), (.5, 'E6'), (1, 'A5'), (1.5, 'E5')): st('koto').add(koto(midi(n), .42, bend=(.2, .4, 1) if n == 'A5' else None), at(20, q), 1, .2)
st('shaku').add(shaku([(0, 1.5, midi('F5'), {'/': 1, 'v': .5}), (1.5, 1.9, midi('E5'), {'v': .5, '\\': 1})], 4), at(19, 1.4))
# ---- the blows of the fight, softened: they lean on the beat, not on the ear
for t, v in ((at(23, .5), .8), (at(23, 2), .75), (at(25, 1), 1.0)): st('taiko').add(taiko(50, v, 3.), t)
st('str').x += pad([(at(25, 1), .95, ['G3', 'C4', 'E4', 'G4'], 1.)], S, BOW, 8, 1., .06, .5); st('bell').add(bell(1046.5, .22, 4), at(25, 1))
st('koto').add(koto(midi('G5'), .5), at(25, 2), 1, 0)                                                 # one small flame
# ---- 26: ラン / タン / 隊
for i, (c, n) in enumerate([('F', 'F2'), ('G', 'G2'), ('C', 'C2')]):
    t = at(26, i); L = B * (.95 if i < 2 else 1.6); st('taiko').add(taiko(52 - 2 * i, [.8, .85, 1.][i], 3.2), t); st('taiko').add(taiko(70, .5, 2), t); st('bass').add(bass(midi(n), L, .9), t); st('bell').add(suzu([.22, .24, .34][i], 1.5), t)
    st('str').x += pad([(t, L, CH[c][1] + [CH[c][1][1][:-1] + '5'], 1.05)], S, BOW, 8, 1.1, .08, .6); st('choir').x += pad([(t, L, CH[c][1], .95)], S, AH, 7, .7, .10, .8, .2, 15)
    for k, m in enumerate(CH[c][2][:5]): st('koto').add(koto(midi(m), .72), t + k * .022, 1, -.4 + .2 * k)
st('bell').add(bell(523.25, .35, 7), at(26, 2))
for i, n in enumerate('C4 G4 C5 E5 G5 C6'.split()): st('koto').add(koto(midi(n), .55 - .03 * i, 4.5), at(29) + i * .16, 1, -.4 + .16 * i)
for i, n in enumerate('E6 G6 C7'.split()): st('glass').add(glass(midi(n), .14, 3.5), at(29, 1.25) + i * .3, 1, .3)
st('choir').x += pad([(at(29), 2.4, ['G4', 'C5', 'E5'], .5)], S, OO, 7, .6, .6, 1.2, .2, 15); st('taiko').add(taiko(52, .45, 3.2), at(29)); st('bell').add(bell(1046.5, .16, 5), at(29))
# ---- mix
MIX = dict(shaku=(.28, .42), vln=(.21, .36), str=(.135, .34), choir=(.17, .55), koto=(.42, .28), bass=(.22, .04), taiko=(.44, .26), perc=(1.5, .25), bell=(.42, .5), glass=(.46, .55))
if __name__ == '__main__':
    dry = np.zeros((int(S * SR), 2)); wet = dry.copy(); info = []
    for k, (g, w) in MIX.items():
        x = V[k].x * g
        if k in ('str', 'choir', 'vln'): x = hp(x, 110)
        if k in ('koto', 'glass', 'shaku'): x = hp(x, 150)
        dry += x; wet += x * w; info.append((k, round(lufs(x), 1))); np.save(f'stem_{k}.npy', x.astype('f4'))
    m = dry + hp(hall(wet), 140) * 1.0; m = hp(m, 28)
    m += lp(hp(m, 3000), 11000) * .35                                              # air
    np.save('theme.npy', m.astype('f4')); print(info); print('LUFS', round(lufs(m), 1), 'peak', round(abs(m).max(), 2))
    for b in range(30): print(b, '%.1f' % lufs(m[int(at(b) * SR):int(at(b + 1) * SR)]), end='  ')
    print()
