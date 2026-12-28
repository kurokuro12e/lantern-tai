// normal -> toBoss() -> bridge -> boss, offline; events are logged with their time
import {Tone} from './env.mjs'; import fs from 'fs';
(0,eval)(fs.readFileSync(new URL('../../source/vendor/battle-bgm.js',import.meta.url),'utf8'));const B=globalThis.BattleBGM;const log=[];
const buf=await Tone.Offline(async({transport})=>{const g=B.create(Tone,{volume:1,transport});await g.ready();g.start('normal',0.02);
 let done=0;transport.scheduleRepeat(t=>{const p=transport.ticks/transport.PPQ/4;log.push([t.toFixed(2),p.toFixed(2)]);if(!done&&t>6.3){done=1;console.log('toBoss at',t.toFixed(3),'wait',g.toBoss().toFixed(3))}},'2n');},30,2,44100);
console.log(log.map(x=>x.join('>')).join(' '));const L=buf.getChannelData(0),R=buf.getChannelData(1),o=new Float32Array(L.length*2);for(let i=0;i<L.length;i++){o[2*i]=L[i];o[2*i+1]=R[i]}fs.writeFileSync('hand.raw',Buffer.from(o.buffer));process.exit(0)
