# the calm song + quiet effects + mastering -> opening.wav (48 kHz)
import numpy as np, subprocess
from synth import SR, lufs, lp, hp
from scipy.signal import butter, sosfilt
from scipy.ndimage import maximum_filter1d, uniform_filter1d
FPS=30; END=2160/FPS; N=int(END*SR); rng=np.random.default_rng(5); mus=np.load('theme.npy')[:N].astype(float); fx=np.zeros((N+SR*4,2))
def wav(n):
    r=subprocess.run(['ffmpeg','-loglevel','error','-i',n,'-f','f32le','-ar',str(SR),'-ac','2','-'],capture_output=True).stdout; return np.frombuffer(r,'<f4').reshape(-1,2).copy()
C={}
def put(name,frame,g=1.,pan=0.,rate=1.,rev=False,d='sfx1'):
    x=C.setdefault((d,name),wav(f'../music/{d}/{name}.wav')); 
    if rate!=1: i=np.arange(0,len(x)-1,rate); j=i.astype(int); w=(i-j)[:,None]; x=x[j]*(1-w)+x[j+1]*w
    if rev: x=x[::-1]
    p=int(frame/FPS*SR); x=x*g*np.array([min(1,1-pan),min(1,1+pan)])
    if rev: p-=len(x)
    if p<0: x=x[-p:]; p=0
    e=min(len(fx),p+len(x)); fx[p:e]+=x[:e-p]
def band(n,a,b): return sosfilt(butter(2,[a,b],'band',fs=SR,output='sos'),rng.standard_normal((n,2)),axis=0)
def add(x,f): p=int(f/FPS*SR); e=min(len(fx),p+len(x)); fx[p:e]+=x[:e-p]
def whoosh(f,dur,a,b,g,pan0=-.6,pan1=.6,peak=.6):      # air rushing past
    n=int(dur*SR); t=np.arange(n)/n; env=np.where(t<peak,(t/peak)**2.2,((1-t)/(1-peak))**1.6); x=band(n,a,b); x/=abs(x).max(); p=pan0+(pan1-pan0)*t; add(x*env[:,None]*g*np.stack([np.minimum(1,1-p),np.minimum(1,1+p)],1),f)
def wind(f0,f1,g,a=180,b=900):
    n=int((f1-f0)/FPS*SR); t=np.arange(n)/SR; x=band(n,a,b); x/=x.std()*4; e=np.minimum(1,np.minimum(t/.8,(t[-1]-t)/.5))*(.6+.4*np.sin(t*1.9)*np.sin(t*.7+1)); add(x*(e*g)[:,None],f0)
def ice(f,g):                    # brittle clicks and a high shimmer
    n=int(.5*SR); x=np.zeros((n,2)); t=np.arange(n)/SR
    for k in range(9): q=int(rng.uniform(0,.22)*SR); fr=rng.uniform(2400,7200); m=n-q; s=np.sin(2*np.pi*fr*t[:m])*np.exp(-t[:m]*rng.uniform(25,70)); pn=rng.uniform(-.8,.8); x[q:]+=(s*rng.uniform(.3,1))[:,None]*np.array([min(1,1-pn),min(1,1+pn)])
    add(x*g/3,f)
def flame(f0,f1,g):              # soft crackle of the foxfire
    n=int((f1-f0)/FPS*SR); x=band(n,300,1600); x/=x.std()*4; t=np.arange(n)/SR; x*=(np.minimum(1,np.minimum(t/.2,(t[-1]-t)/.1))*g)[:,None]
    for _ in range(int((f1-f0)*.7)): p=int(rng.uniform(0,n-900)); x[p:p+900]+=(rng.standard_normal(900)*np.exp(-np.arange(900)/90)*g*rng.uniform(.3,1.1))[:,None]*.5
    add(x,f0)
def sub(f,g,fr=46,dur=1.1):      # weight under the biggest blows
    n=int(dur*SR); t=np.arange(n)/SR; x=np.sin(2*np.pi*(fr*t+14*(1-np.exp(-t*22))/22*2))*np.exp(-t*3.6); add(np.stack([x,x],1)*g,f)

wind(0,216,.10); wind(216,432,.045,120,500)
for i in range(5): put(f'tap{i%4}',108+12*i,.22,[-.4,.4][i%2],.55)
put('enemyShot0',182,.20,-.3,.6)
flame(228,384,.085); put('stomp0',250,.10,.1,1.4); whoosh(372,.5,500,3000,.09,-.7,0,.9); put('special0',384,.26,0,.95)
whoosh(432,2.4,220,2400,.15,-.7,.7,.55); [put('orb%d'%(i%3),436+i*8,.055,[-.7,.7][i%2],1+.04*i) for i in range(8)]
G=.46/.56*30                       # the fox's paws, exactly where each one lands
for n in range(4):
    for k,(ph,g) in enumerate([(0,.15),(.10,.12),(.46,.17),(.57,.13)]):
        f=(ph-.02+n)*G
        if 0<=f<72: put(f'tap{k}',648+f,g*1.5,[-.15,.15][k%2],.62); put('stomp0',648+f,g*.30,0,1.7)
wind(648,792,.10,300,1500); put('tap0',721,.2,0,.62); put('tap1',724.5,.2,0,.62); whoosh(728,1.9,260,2600,.20,.5,-.6,.35); put('stomp0',793,.22,0,1.4); whoosh(792,.5,500,4000,.10,-.4,.4,.3)
whoosh(866,.72,180,2000,.16,0,0,.95); put('stomp0',888,.50); put('break0',888,.20); [put('stomp%d'%(k%4),937+24*k,.14,0,1.25) for k in range(3)]
for k in range(5): put('wave0',1010+k*7,.07,-.3+.12*k,1.7+.1*k)
put('wave0',1044,.24,0,1.05); put('heal0',1062,.20); put('wave0',1080,.20,.2,1.2); put('heal1',1116,.14)
whoosh(1154,1.7,300,2200,.15,-.8,.8,.6); put('stomp2',1200,.18,0,1.3); whoosh(1240,.8,400,3600,.15,-.7,.8,.35)
put('stomp0',1296.6,.55); put('stomp1',1320.6,.55); put('roar0',1342,.42,0,.80); wind(1404,1512,.13,450,2200); [ice(1406+i*5,.09) for i in range(6)]; put('heal1',1442,.10,0,.8)
whoosh(1586,.4,500,3600,.13,-.5,.4); put('slash0',1592,.30,-.3,.85); put('slash1',1606,.28,.3,.8); put('hit1',1598,.16,.3); put('hit3',1609,.16,-.3)
whoosh(1622,.6,500,4000,.17,-.8,.8,.4); put('wave0',1641,.26,0,1.2)
whoosh(1657,.38,150,1500,.14,0,0,.95); put('heavy0',1668,.50); put('stomp3',1668,.40); whoosh(1692,.4,600,4500,.12,.6,-.2,.95); put('slash0',1703,.34,0,.9); ice(1704,.28); put('break1',1704,.22)
whoosh(1728,2.0,250,2600,.16,-.6,.6,.4); whoosh(1802,.75,300,4000,.19,0,0,.97); put('special0',1824,.40,0,.9); put('heavy2',1824,.45); sub(1824,.30,40,1.6)
for i,f in enumerate([1872,1896,1920]): put('stomp%d'%i,f,[.24,.26,.42][i]); sub(f,[.14,.15,.26][i],[48,46,40][i],1.4)
put('special1',1920,.20); [put('orb%d'%(i%3),1928+i*12,.04,[-.7,.7][i%2],1+.04*i) for i in range(6)]
fx=fx[:N]
t=np.arange(N)/SR; br=lambda *K: np.interp(t,[k[0]/FPS for k in K],[k[1] for k in K])
m=mus*br((0,1.10),(216,1.25),(384,1.05),(648,1.0),(1290,1.0),(1300,1.12),(1505,1.12),(1520,.86),(1846,.86),(1850,.20),(1868,.16),(1871.5,.92),(2160,.95))[:,None]      # one breath of dark before the title
m=m*.50; y=m+hp(fx,40)*.95
env=np.sqrt(uniform_filter1d((y**2).mean(1),int(.12*SR))); th=.20; g=np.where(env>th,(th/np.maximum(env,1e-9))**.35,1); g=uniform_filter1d(g,int(.10*SR)); y*=g[:,None]          # a slow, light levelling
y*=10**((-14.2-lufs(y))/20); L=.80; pk=np.abs(y).max(1); w=int(.004*SR); need=np.minimum(1,L/np.maximum(maximum_filter1d(pk,2*w+1),1e-9)); rel=need.copy(); c=np.exp(-1/(.12*SR)); s=1.
for i in range(N): s=min(need[i],1-(1-s)*c); rel[i]=s
y*=uniform_filter1d(rel,w)[:,None]; f=int(1.3*SR); y[-f:]*=np.linspace(1,0,f)[:,None]**1.2
print('LUFS %.1f peak %.2f min gain %.2f, limited share %.2f%%'%(lufs(y),abs(y).max(),rel.min(),100*(rel<.97).mean()))
for b in range(30): p,q=int(b*2.4*SR),int((b+1)*2.4*SR); print(b,'%.1f/%.1f'%(lufs(y[p:q]),lufs(fx[p:q]*.95)),end='  ')
print(); y.astype('<f4').tofile('mix.raw'); subprocess.run(f'ffmpeg -y -loglevel error -f f32le -ar {SR} -ac 2 -i mix.raw -ar 48000 opening.wav',shell=True,check=True)
