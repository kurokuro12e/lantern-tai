# one.sh name rigscript glbname
cd /tmp/w/js && node bakeg.mjs $1 /tmp/w/out_$1/rig.glb /tmp/w/out_$1/anims.json && python3 $2 /tmp/w/game/$1.glb /tmp/w/out_$1/anims.json
