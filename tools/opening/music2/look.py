import numpy as np; from synth import *; import subprocess
from scipy.signal import stft
from PIL import Image
m=np.load('theme.npy').mean(1); f,t,Z=stft(m,SR,nperseg=8192,noverlap=8192-1200); Z=20*np.log10(abs(Z)+1e-7)
fr=np.geomspace(50,8000,520); idx=np.searchsorted(f,fr); I=np.clip((Z[idx][::-1]+95)/70,0,1); I=I[:,:int(72*SR/1200)]; Image.fromarray((np.stack([I**.6,I**1.4,I**3],2)*255).astype('u1')).resize((2000,780)).save('spec.png')
# lead pitch against the written notes
s=np.load('stem_shaku.npy').mean(1); import song
bad=0
for a,L,mm,o in sorted(song.FL+song.FL2):
    x=s[int((a+.55*L)*SR):int((a+.85*L)*SR)]; 
    if len(x)<2000: continue
    w=np.abs(np.fft.rfft(x*np.hanning(len(x)),1<<19)); ff=np.fft.rfftfreq(1<<19,1/SR); k=(ff>hz(mm)*.8)&(ff<hz(mm)*1.25); c=1200*np.log2(ff[k][w[k].argmax()]/hz(mm)); bad+=abs(c)>35; 
    if abs(c)>35: print(round(a,2),mm,L,o,round(c))
print('off notes',bad); d=np.abs(np.diff(np.load('theme.npy')[:,0])); print('largest step',d.max(), 'at', d.argmax()/SR)
