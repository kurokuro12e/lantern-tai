c=$1; O=/tmp/w/out_$c; mkdir -p $O
[ "$2" = tex ] || { python3 -I /tmp/w/s/stage1g.py $c 2>&1 | grep -E "LOW|islands|done|Error|error"; python3 -I /tmp/w/s/view.py $(python3 -c "import sys;sys.path.insert(0,'/tmp/w/s');from cfg import CH;print(CH['$c'].src)") $O/front.png flat "0,0,0,0,.5,1.0714286" 1500 1500 >/dev/null 2>&1; python3 /tmp/w/s/flowg.py $c; }
python3 /tmp/w/s/stage2g.py $c && python3 /tmp/w/s/mkglb.py $O/low.npz $O/tex.jpg $O/prev.glb
python3 -I /tmp/w/s/view.py $O/prev.glb $O/prev.png flat "0,5,0,0,.5,${SC:-1.08};90,5,0,0,.5,${SC:-1.08};180,5,0,0,.5,${SC:-1.08};35,20,0,0,.5,${SC:-1.08}" ${WD:-440} 640 2>&1 | grep -E "Error"
