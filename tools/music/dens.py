# thickness: how full the spectrum stays between hits, and stereo width
import numpy as np,sys
from an import *
from scipy.signal import butter,sosfilt
B=[(40,90),(90,180),(180,350),(350,700),(700,1400),(1400,2800),(2800,5600)]
for p in sys.argv[1:]:
    x=np.fromfile(p,'<f4').reshape(-1,2)[:int(12.9*SR)];m=x.mean(1);o=[]
    for a,b in B:
        z=sosfilt(butter(4,[a,b],'band',fs=SR,output='sos'),m);e=np.sqrt(np.convolve(z**2,np.ones(2205)/2205,'same'))[::441];o.append(20*np.log10(np.percentile(e,20)+1e-6))
    sd=(x[:,0]-x[:,1])/2;print('%-20s floor by octave '%p,' '.join('%6.1f'%v for v in o),' side/mid %.1f dB  >.6 %.2f%% >.85 %.2f%%'%(20*np.log10(sd.std()/m.std()),100*(abs(x)>.6).mean(),100*(abs(x)>.85).mean()))
