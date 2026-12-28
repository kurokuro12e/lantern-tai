// node fight.mjs trace.json from seconds out.wav [music.wav] : plays a recorded fight through the real player and buses, offline
import fs from 'fs'; import * as W from 'node-web-audio-api'; import {wav} from './wav.mjs';
(0,eval)(fs.readFileSync(new URL('../../source/vendor/game-sfx.js',import.meta.url),'utf8')); const [,,tr,from,secs,out,music]=process.argv;
const ev=(tr==='burst'?Array.from({length:60},(_,i)=>[1+(i>>4)*.0165,['stomp','heavy','hit','crit','special','break','roar','slash','heal','orb','shoot','enemyShot'][i%12]]):JSON.parse(fs.readFileSync(tr))).filter(e=>e[0]>=+from&&e[0]<+from+ +secs).map(e=>[e[0]-from+.05,e[1]]),SR=44100,c=new W.OfflineAudioContext(2,SR*(+secs+2),SR);
const master=c.createGain(),bus=c.createGain();master.gain.value=.8;bus.gain.value=.7;bus.connect(master).connect(c.destination);let play,vmax=0;
{await globalThis.GameSFX.prepare();const s=globalThis.GameSFX.create(c,bus);play=n=>{s.play(n);vmax=Math.max(vmax,s.voices)}}
if(music){const b=fs.readFileSync(music),i=b.indexOf('data')+8,n=(b.length-i)>>3,B=c.createBuffer(2,n,SR);for(let j=0;j<2;j++){const d=new Float32Array(n);for(let k=0;k<n;k++)d[k]=b.readFloatLE(i+(k*2+j)*4);B.copyToChannel(d,j)}const s=c.createBufferSource(),g=c.createGain();g.gain.value=.8*.42;s.buffer=B;s.connect(g).connect(master);s.start()}
const by=new Map();for(const[t,n]of ev){const q=Math.round(t*SR/128);by.set(q,[...(by.get(q)||[]),n])}
for(const[q,l]of by)c.suspend((q*128+1)/SR).then(()=>{l.forEach(play);return c.resume()});
const r=await c.startRendering();wav(out,[r.getChannelData(0),r.getChannelData(1)],SR);console.log('events',ev.length,'voices max',vmax);process.exit(0);
