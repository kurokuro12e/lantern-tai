import fs from 'fs';(0,eval)(fs.readFileSync(new URL('../../source/vendor/battle-bgm.js',import.meta.url),'utf8'));const B=globalThis.BattleBGM;
const N=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'],nm=n=>N[n%12]+(Math.floor(n/12)-1);
for(const s of B._score.slice(19)){const w=s.events.filter(e=>e.k==='wind');const c={};
 for(const e of w){const at=x=>`${s.id} b${Math.floor(x/16)-s.bar+1}.${x%16}`;
  for(const o of s.events){if(o===e||o.k==='hit')continue;const a=Math.max(e.s,o.s),b=Math.min(e.s+e.len,o.s+(o.k==='pad'||o.k==='wind'||o.k==='bass'?o.len:o.k==='koto'?3:1));const d=Math.abs(e.n-o.n)%12;if(b-a<(o.k==='pad'||o.k==='wind'?4:o.k==='bass'?4:o.k==='koto'?3:99)||!(d===1||d===11))continue;
   (c[at(e.s)+' '+e.who+' '+nm(e.n)+':'+e.len]??=new Set()).add(o.k+' '+nm(o.n))}}
 for(const k in c)console.log(k,'~',[...c[k]].join(', '))}
// note counts
for(const s of B._score.slice(19)){const h={};s.events.forEach(e=>h[e.k]=(h[e.k]||0)+1);console.log(s.id,JSON.stringify(h))}
