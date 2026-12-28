import sys,os,numpy as np
from an import *
D=dict(w_fan=4*60/148*5+60/148,w_a=8*240/126,w_a2=8*240/126,w_b=8*240/126,w_c=8*240/126,w_tag=4*240/126)
for d in sys.argv[1:]:
  for s in D:
    p=f'{d}/{s}.raw'
    if os.path.exists(p):
      x=np.fromfile(p,'<f4').reshape(-1,2)[int(.02*SR):];x=x[:int(D[s]*SR)]
      print(f'{d} {s:6s} LUFS {lufs(x):6.1f} peak {20*np.log10(abs(x).max()+1e-9):5.1f} >.6 {100*(abs(x)>.6).mean():.2f}%  {bands(x)}')
