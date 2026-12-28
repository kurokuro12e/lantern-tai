cd /tmp/op; : > fonts.css
for f in yuji-boku yuji-syuku dela-gothic-one reggae-one potta-one rampart-one; do sed "s#url(./files/#url(node_modules/@fontsource/$f/files/#g" node_modules/@fontsource/$f/index.css >> fonts.css; done
sed "s#url(./files/#url(node_modules/@fontsource/shippori-mincho-b1/files/#g" node_modules/@fontsource/shippori-mincho-b1/800.css >> fonts.css
