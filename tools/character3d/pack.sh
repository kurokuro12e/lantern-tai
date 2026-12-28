cd /tmp/w; for c in $*; do node js/node_modules/gltfpack/cli.js -i game/$c.glb -o pk/$c.glb -c -kn -vp 16 -vt 14 -vn 9 -at 14 -ar 12; ls -la pk/$c.glb | cut -d' ' -f5-; done
