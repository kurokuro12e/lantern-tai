#!/bin/bash
# stems.sh outdir : loudness of each part alone, per section
mkdir -p $1; for s in w_fan:10 w_a:17.5 w_a2:17.5 w_b:17.5 w_c:17.5 w_tag:10; do for k in shami koto biwa drums str bass sub shaku fue chord vln horn; do echo "${s%%:*} ${s##*:} $k"; done; done | SEC=1 xargs -P4 -L1 bash -c 'node render.mjs '$1'/$0.$2.raw $2 $0 $1 >/dev/null 2>&1'
python3 - $1 <<'P'
import sys,numpy as np;from an import *
K='shami koto biwa drums str bass sub shaku fue chord vln horn'.split();print('%8s'%''+''.join('%7s'%k for k in K))
for s in 'w_fan w_a w_a2 w_b w_c w_tag'.split():
  r=[lufs(np.fromfile(f'{sys.argv[1]}/{s}.{k}.raw','<f4').reshape(-1,2)) for k in K]
  print('%8s'%s+''.join('%7.1f'%v if v>-90 else '      -' for v in r))
P
