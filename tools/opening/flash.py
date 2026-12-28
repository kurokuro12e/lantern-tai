import numpy as np,sys
x=np.fromfile(sys.argv[1],np.uint8).reshape(-1,96,54,3)/255.; lin=np.where(x<=.04045,x/12.92,((x+.055)/1.055)**2.4); L=(lin@[.2126,.7152,.0722]).reshape(len(x),-1)
# frame to frame-window changes: share of picture brighter / darker by .1 within 3 frames
ev=[];last=0
for i in range(1,len(L)):
    a=L[max(0,i-3)];b=L[i];u=((b-a>=.1)&(a<.8)).mean();d=((a-b>=.1)&(b<.8)).mean()
    s=1 if u>.25 and u>d else -1 if d>.25 else 0
    if s and s!=last: ev.append((i,s,round(max(u,d),2))); last=s
print(ev); f=[e[0] for e in ev]
print('most opposing changes in 1 s:',max(sum(1 for q in f if g<=q<g+30) for g in f),'(6 = 3 flashes)')
for g in f:
    k=sum(1 for q in f if g<=q<g+30)
    if k>5: print(g,k,end=' ')
