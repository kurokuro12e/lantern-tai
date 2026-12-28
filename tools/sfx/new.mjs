// node new.mjs outdir : renders every take of every new sound to 32-bit float wav, prints length, level and time taken
import fs from 'fs'; import {wav} from './wav.mjs'; (0,eval)(fs.readFileSync(new URL('../../source/vendor/game-sfx.js',import.meta.url),'utf8'));
const S=globalThis.GameSFX._synth(),dir=process.argv[2]; let sec=0,ms=0,kb=0;
for(const k of S.names)for(let i=0;i<S.count(k);i++){const t=performance.now(),r=S.render(k,i),d=performance.now()-t;const bad=r.ch.some(c=>c.some(x=>!Number.isFinite(x)));const L=r.ch[0].length/r.sr;sec+=L;ms+=d;kb+=r.ch.length*r.ch[0].length*4/1024;let pk=0;for(const c of r.ch)for(const x of c)pk=Math.max(pk,Math.abs(x)*r.gain);console.log(k.padEnd(10),i,L.toFixed(2)+'s','gain',r.gain.toFixed(2),'peak',pk.toFixed(2),d.toFixed(0)+'ms',bad?'BAD':'');wav(`${dir}/${k}${i}.wav`,r.ch.map(c=>c.map(x=>x*r.gain)),r.sr)}
console.log('total',sec.toFixed(1),'s',ms.toFixed(0),'ms',(kb/1024).toFixed(1),'MB');
