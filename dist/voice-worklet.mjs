import {feature} from './voice.mjs';
class VoiceFeatures extends AudioWorkletProcessor{
 constructor(){super();this.n=Math.ceil(sampleRate*.025);this.hop=Math.max(64,Math.round(sampleRate*.020));this.ring=new Float32Array(this.n);this.linear=new Float32Array(this.n);this.i=0;this.total=0;this.postAt=this.n;this.active=false;this.port.onmessage=e=>{this.active=!!e.data?.active;};}
 process(inputs,outputs){const input=inputs[0]?.[0];if(!input)return true;
 for(let k=0;k<input.length;k++){this.ring[this.i]=input[k];this.i=(this.i+1)%this.n;this.total++;
 if(this.total>=this.postAt){this.postAt=this.total+this.hop;if(!this.active)continue;let sum=0;for(let j=0;j<this.n;j++){let v=this.ring[(this.i+j)%this.n];this.linear[j]=v;sum+=v*v;}let rms=Math.sqrt(sum/this.n),f=rms>.0001?feature(this.linear,sampleRate):null;this.port.postMessage({f:f||Array(14).fill(0),rms,time:(currentFrame+k+1)/sampleRate*1000});}}
 // No microphone monitoring or audio output, even if a browser connects this to speakers.
 for(let bus of outputs)for(let channel of bus)channel.fill(0);return true;
 }
}
registerProcessor('dao-voice-features',VoiceFeatures);
