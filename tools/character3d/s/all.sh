cd /tmp/w; python3 -I s/stage1.py ${1:-11000} 2048 2>&1 | grep -E "LOW|islands|done|Error"; python3 s/stage2.py && python3 s/mkglb.py out/low.npz out/tex.jpg out/prev.glb
