// node render.mjs out.raw [only] [startSection] [seconds]
import {Tone} from './env.mjs'; import fs from 'fs';
(0,eval)(fs.readFileSync(new URL('../../source/vendor/battle-bgm.js',import.meta.url),'utf8'));
const [,,out,only='',where='intro',secs='']=process.argv; const B=globalThis.BattleBGM;
const dur=+secs||((B.TOTAL-B.LOOP_BAR+B.TOTAL)*0+B.TOTAL*B.BAR+20); let peakV=0;
const t0=Date.now(); let gen=0;
if(process.env.SEC)for(const s of B._score)if(s.id!==where)s.events.length=0;
if(process.env.K)for(const s of B._score)s.events.splice(0,1e9,...s.events.filter(e=>process.env.K.split(",").includes(e.k)));
const buf=await Tone.Offline(async ({transport})=>{ const g=B.create(Tone,{volume:1,transport,only:only?only.split(','):null}); await g.ready(); gen=Date.now()-t0; const id=transport.scheduleRepeat(()=>{},1); g.start(where,0.02); globalThis.G=g; },dur,2,44100);
console.log(only||'mix','gen ms',gen,'render ms',Date.now()-t0-gen,'dur',dur.toFixed(2));
const L=buf.getChannelData(0),R=buf.getChannelData(1),o=new Float32Array(L.length*2);for(let i=0;i<L.length;i++){o[2*i]=L[i];o[2*i+1]=R[i]} fs.writeFileSync(out,Buffer.from(o.buffer));process.exit(0);
