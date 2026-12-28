#!/bin/bash
mkdir -p $1; printf '%s\n' "n_a 28.5" "n_c 28.5" "n_b 15.5" "n_d 15.5" "n_a2 15.5" "n_c2 15.5" "n_t 9" "n_in 9" "bridge 5.8" | SEC=1 xargs -P4 -L1 bash -c 'timeout 110 node render.mjs '$1'/$0.raw "" $0 $1 >'$1'/$0.log 2>&1'
