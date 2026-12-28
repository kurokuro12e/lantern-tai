# quick look at a texture: pv.sh char views out [w h]
cd /tmp/w; python3 s/stage2g.py $1 && python3 s/mkglb.py out_$1/low.npz out_$1/tex.jpg out_$1/prev.glb && python3 -I s/view.py out_$1/prev.glb $3 flat "$2" ${4:-440} ${5:-440} 2>&1 | grep Error
