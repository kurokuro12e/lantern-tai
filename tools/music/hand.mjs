// node hand.mjs from callAt out [secs] : plays a battle section, calls toWin() at callAt, logs when the fanfare enters
import {Tone} from './env.mjs'; import fs from 'fs';
(0,eval)(fs.readFileSync(new URL('../../source/vendor/battle-bgm.js',import.meta.url),'utf8'));const B=globalThis.BattleBGM;const [,,from,at,out,secs='16']=process.argv;const log=[];let said;
const buf=await Tone.Offline(async({transport})=>{const TT=Object.create(Tone,{now:{value:()=>transport.now()}});const g=B.create(TT,{volume:1,transport});await g.ready();g.start(from,0.02);
 const sec=[...Object.values(B.songs).flatMap(s=>s.sections),B.bridge].find(s=>s.id===from);
 transport.on('loop',t=>log.push('jump @'+t.toFixed(3)));for(const b of [B.songs.win.loop])transport.schedule(t=>log.push('loop part @'+t.toFixed(3)),`${b}:0:0`);transport.schedule(t=>log.push('big stroke @'+t.toFixed(3)),`${B.songs.win.first+2}:0:0`);
 const q=Math.round((+at-.02)/B.BAR*64);transport.schedule(t=>{const w=g.toWin();said=[t,w]},`${sec.bar}:0:${q/4}`);},+secs,2,44100);
console.log(from,'called @'+said[0].toFixed(3),'expects big stroke @'+(said[0]+said[1]).toFixed(3),log.join(', '));
const L=buf.getChannelData(0),R=buf.getChannelData(1),o=new Float32Array(L.length*2);for(let i=0;i<L.length;i++){o[2*i]=L[i];o[2*i+1]=R[i]}fs.writeFileSync(out,Buffer.from(o.buffer));process.exit(0)
