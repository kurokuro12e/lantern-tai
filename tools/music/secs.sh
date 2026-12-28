#!/bin/bash
mkdir -p $1; printf '%s\n' "w_fan 10" "w_a 17.5" "w_a2 17.5" "w_b 17.5" "w_c 17.5" "w_tag 10" | SEC=1 xargs -P4 -L1 bash -c 'timeout 300 node render.mjs '$1'/$0.raw "" "$0" "$1" 2>&1 | tail -3 | sed "s/^/$0 /"'
