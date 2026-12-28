// node same.mjs file section : hash of a render with a fixed random source
import crypto from 'crypto';import {Tone} from './env.mjs'; import fs from 'fs';
let s=1;Math.random=()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296};
(0,eval)(fs.readFileSync(process.argv[2],'utf8'));const B=globalThis.BattleBGM;
const buf=await Tone.Offline(async({transport})=>{const g=B.create(Tone,{volume:1,transport});await g.ready();s=7;g.start(process.argv[3],0.02)},8,2,44100);
const h=crypto.createHash('sha1');h.update(Buffer.from(buf.getChannelData(0).buffer));h.update(Buffer.from(buf.getChannelData(1).buffer));console.log(process.argv[3],h.digest('hex').slice(0,16),process.argv[2]);process.exit(0)
