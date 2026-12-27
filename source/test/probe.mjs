import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
const b = await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p = await b.newPage();
await p.setContent('<canvas id=c></canvas><script>document.title=!!document.getElementById("c").getContext("webgl2")</script>');
console.log('webgl2', await p.title());
await b.close();
