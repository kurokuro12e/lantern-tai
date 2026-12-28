# go.sh char "framespec" out scale : bake + measure + render in two halves
cd /tmp/w; bash one.sh $1 /tmp/w/s/rig_$1.py | tail -4; python3 s/stretch.py game/$1.glb | head -${5:-7} 2>/dev/null
IFS=';' read -ra A <<< "$2"; n=${#A[@]}; h=$(( (n+1)/2 )); a=$(IFS=';'; echo "${A[*]:0:h}"); b=$(IFS=';'; echo "${A[*]:h}")
(python3 -I s/frames.py game/$1.glb r/ga.png "$a" $4 2>&1 | grep Error) & (python3 -I s/frames.py game/$1.glb r/gb.png "$b" $4 2>&1 | grep Error) & wait
python3 - <<P
from PIL import Image; import glob
L=[]
for f in ('ga','gb'):
    a=Image.open(f'/tmp/w/r/{f}.png').convert('RGB')
    for y in range(0,a.height,320):
        for x in range(0,a.width,300):
            c=a.crop((x,y,x+300,y+320))
            if c.getextrema()[0][1]>10: L.append(c)
k=6; W=Image.new('RGB',(k*300,(len(L)+k-1)//k*320))
for i,c in enumerate(L): W.paste(c,(i%k*300,i//k*320))
W.save('$3'); print(W.size)
P
