# deliver.sh char repo : the small file without baked clips goes to <repo>/models, and the motions to <repo>/source/src/03b_texbodies.js
cd /tmp/w; c=$1; R=$2; n=$c; [ $c = yuki ] && n=hisame   # hisame: the ally ユキメ already has the inner name yuki
mkdir -p slim; python3 s/rig_$c.py slim/$c.glb >/dev/null; node js/node_modules/gltfpack/cli.js -i slim/$c.glb -o slim/$c.p.glb -c -kn -vp 14 -vt 12 -vn 8; cp slim/$c.p.glb $R/models/$n.glb
bash game/mk.sh
sed "s/^export //; s/^  yuki: { ...YUKI, file: 'yuki.glb'/  hisame: { ...YUKI, file: 'hisame.glb'/" js/lantern_bodies.mjs | sed "1i // ===== textured characters made from the user's own pictures (loaded from .glb with their painted texture) =====" > /tmp/w/03b_new.js
diff /tmp/w/03b_new.js $R/source/src/03b_texbodies.js > /tmp/w/03b.diff; echo "look at /tmp/w/03b.diff, then copy /tmp/w/03b_new.js over $R/source/src/03b_texbodies.js"
