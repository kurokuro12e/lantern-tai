# python3 join.py dir : joins the boss sections made by secs-boss.sh into battle-boss.mp3
import numpy as np,subprocess,sys
from an import *
D=sys.argv[1];BAR=240/148;O=[('intro',8),('hook',8),('main',16),('rise',4),('chorus',16),('hook2',4),('haunt',8),('taiko',8),('chorus2',16),('clash',8)]
y=np.zeros((int((96*BAR+2.6)*SR),2));b=0
for n,k in O:
    x=np.fromfile(f'{D}/{n}.raw','<f4').reshape(-1,2)[int(.02*SR):];i=int(round(b*BAR*SR));m=min(len(x),len(y)-i);y[i:i+m]+=x[:m];b+=k
pk=abs(y).max();print('peak',20*np.log10(pk),'LUFS',lufs(y),'len',len(y)/SR,'nan',np.isnan(y).sum(),'dc',y.mean())
y*=.89/pk;y.astype('<f4').tofile('rec.raw')
subprocess.run('ffmpeg -y -loglevel error -f f32le -ar 44100 -ac 2 -i rec.raw -c:a libmp3lame -b:a 160k -metadata title=wafu-battle battle-boss.mp3',shell=True,check=True)
# short-term loudness per 4 bars
print([round(lufs(y[int(i*BAR*SR):int((i+4)*BAR*SR)]),1) for i in range(0,96,4)])
