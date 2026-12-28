#!/bin/sh
# Copies the whole self-hosted build into the repository root. Run from source/ after `node build.mjs`, then commit and push.
# index.html, sw.js and version.json belong together: always copy all of them.
set -e
cd "$(dirname "$0")"
for f in index.html sw.js version.json manifest.webmanifest; do cp "dist/standalone/$f" "../$f"; done
mkdir -p ../icons ../models
cp dist/standalone/icons/*.png ../icons/
for f in dist/standalone/models/*.glb; do cmp -s "$f" "../models/$(basename "$f")" || cp "$f" ../models/; done
echo "copied: $(cat ../version.json)"
