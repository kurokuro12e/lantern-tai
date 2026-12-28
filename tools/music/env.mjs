import * as W from 'node-web-audio-api';
import {createRequire} from 'module';
const g=globalThis; g.window=g; g.self=g;
for(const k in W) if(k!=='default') g[k]=W[k];
g.AudioContext=class extends W.AudioContext{constructor(o={}){super({...o,sinkId:{type:'none'}});this.suspend().then(()=>this.resume())}};
const fake=()=>({setValueAtTime(){},value:0,cancelScheduledValues(){}});
Object.defineProperty(W.BaseAudioContext.prototype,'listener',{configurable:true,get(){return this._l||(this._l=Object.fromEntries(['positionX','positionY','positionZ','forwardX','forwardY','forwardZ','upX','upY','upZ'].map(k=>[k,this.createGain().gain])))}});
g.document={createElement:()=>({}),addEventListener(){},body:{}};
export const Tone=createRequire(import.meta.url)('tone/build/Tone.js');
