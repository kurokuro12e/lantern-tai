#!/bin/bash
# all.sh outdir  : every section on its own, in parallel
mkdir -p $1; printf '%s\n' "chorus2 28.5" "chorus 28.5" "main 28.5" "clash 15.5" "hook 15.5" "taiko 15.5" "intro 15.5" "haunt 15.5" "hook2 9" "rise 9" | SEC=1 xargs -P4 -L1 bash -c 'timeout 110 node render.mjs '$1'/$0.raw "" $0 $1 >'$1'/$0.log 2>&1'
