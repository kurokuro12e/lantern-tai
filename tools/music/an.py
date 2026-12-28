import numpy as np,sys,glob,os
from scipy.signal import lfilter,butter,sosfilt
SR=44100
def kw(x):
    b=[1.53084,-2.65098,1.16918];a=[1,-1.66365,0.71260]; b2=[1,-2,1];a2=[1,-1.98917,0.98920]
    return lfilter(b2,a2,lfilter(b,a,x,axis=0),axis=0)
def lufs(x): 
    y=kw(x);n=int(.4*SR);h=n//4;p=np.array([np.mean(y[i:i+n]**2,axis=0).sum() for i in range(0,len(y)-n,h)])
    l=-.691+10*np.log10(p+1e-12);g=p[l>-70]; 
    if len(g)==0:return -99
    r=-.691+10*np.log10(g.mean())-10; g=p[l>r]; return -.691+10*np.log10(g.mean())
def bands(x):
    m=x.mean(1);S=np.abs(np.fft.rfft(m*np.hanning(len(m))))**2;f=np.fft.rfftfreq(len(m),1/SR);t=S.sum()
    return ' '.join('%s:%5.1f'%(n,10*np.log10(S[(f>=a)&(f<b)].sum()/t+1e-12)) for n,a,b in [('sub',20,90),('low',90,250),('lomid',250,600),('mid',600,2000),('hi',2000,6000),('air',6000,16000)])
if __name__=='__main__':
  dur=dict(intro=8,hook=8,main=16,rise=4,chorus=16,hook2=4,haunt=8,taiko=8,chorus2=16,clash=8,n_in=4,n_a=16,n_b=8,n_c=16,n_d=8,n_a2=8,n_c2=8,n_t=4,bridge=2)
  for d in sys.argv[1:]:
    print(d)
    for s in dur:
      p=f'{d}/{s}.raw'
      if not os.path.exists(p):continue
      x=np.fromfile(p,'<f4').reshape(-1,2);n=int(dur[s]*4*60/148*SR);x=x[int(.02*SR):int(.02*SR)+n]
      pk=np.abs(x).max();print(f'{s:8s} LUFS {lufs(x):6.1f} peak {20*np.log10(pk+1e-9):5.1f} rms {20*np.log10(x.std()+1e-9):5.1f} clip>.93 {int((abs(x)>.93).sum())}  {bands(x)}')
