# python3 an.py file.wav... : length, loudest 200 ms, peak, time of peak, time to -20/-40 dB, share of energy per band
import numpy as np,sys,os
from scipy.signal import lfilter,butter
def rd(p):
    b=open(p,'rb').read();c=int.from_bytes(b[22:24],'little');return np.frombuffer(b[44:],'<f4').reshape(-1,c)
SR=44100
def loud(x):
    y=lfilter([1,-2,1],[1,-1.98917,.98920],lfilter([1.53084,-2.65098,1.16918],[1,-1.66365,.7126],x,axis=0),axis=0)
    if x.shape[1]==1:y=np.repeat(y,2,1)
    e=np.concatenate([[0],np.cumsum((y**2).sum(1))]);w=int(.2*SR);w=min(w,len(e)-1);return -.691+10*np.log10((e[w:]-e[:-w]).max()/int(.2*SR)+1e-12)
B=[('<90',20,90),('90-250',90,250),('250-600',250,600),('.6-2k',600,2000),('2-6k',2000,6000),('6k+',6000,20000)]
def row(p):
    x=rd(p);m=x.mean(1);S=np.abs(np.fft.rfft(m,max(len(m),65536)))**2;f=np.fft.rfftfreq(max(len(m),65536),1/SR);t=S.sum()
    w=220;r=np.array([np.sqrt((x[i:i+w]**2).mean()) for i in range(0,len(x)-w,w)]);i=r.argmax();d=20*np.log10(r/r.max()+1e-9)
    def last(th):
        q=np.where(d>th)[0];return q[-1]*w/SR
    return f"{os.path.basename(p)[:-4]:12s} L {loud(x):6.1f} phone {loud(lfilter(*butter(2,450/22050,"high"),x,axis=0)):6.1f} pk {np.abs(x).max():.2f} @{i*w/SR*1000:4.0f}ms  -20 {last(-20):.2f}s -40 {last(-40):.2f}s  "+' '.join(f'{n} {100*S[(f>=a)&(f<b)].sum()/t:3.0f}' for n,a,b in B)
if __name__=='__main__':
    for p in sys.argv[1:]:print(row(p))
