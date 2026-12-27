import {feature} from './voice.mjs';
import {PackVoice} from './command-pack.mjs';
// Keep acoustic time independent of animation frames. No audio is played back.
class VoiceFeatures extends AudioWorkletProcessor{
 constructor(){
  super();
  this.n=Math.ceil(sampleRate*.025);
  this.hop=Math.max(64,Math.round(sampleRate*.020));
  this.ring=new Float32Array(this.n);
  this.linear=new Float32Array(this.n);
  this.blank=new Float32Array(24);
  this.active=false;
  this.port.onmessage=e=>{
   const {active,packed,personal,session,lang,gate}=e.data;
   this.personal=personal;this.support=null;
   this.active=active;this.packed=packed;this.gate=gate;this.session=session;
   this.missing=0;this.i=0;this.total=0;this.postAt=this.n;
   this.ring.fill(0);
   if(active&&personal)this.support=new PackVoice('zh',{
    command:e=>{if(['left','right','stop'].includes(e.id))this.supportHit=e;}
   });
   if(active&&packed){
    if(this.voice?.lang===lang)this.voice.reset();
    else this.voice=new PackVoice(lang,{
     start:e=>{this.start=e;},command:e=>{this.hit=e;},end:e=>{this.end=e;},final:e=>{this.final=e;}
    });
   }
  };
 }
 extract(time){
  let sum=0;
  for(let j=0;j<this.n;j++){
   const v=this.ring[(this.i+j)%this.n];
   this.linear[j]=v;sum+=v*v;
  }
  const rms=Math.sqrt(sum/this.n),loud=rms>this.gate;
  const f=loud?feature(this.linear,sampleRate,this.packed):null;
  const session=this.session;
  if(!this.packed){
   // Personal templates run on the main thread. Keep the built-in
   // Mandarin turns and stop (including 挺) active alongside older profiles.
   this.supportHit=null;
   if(this.support)this.support.feed(loud?feature(this.linear,sampleRate,true):this.blank,loud,time);
   this.port.postMessage({session,time,rms,f:f||new Float32Array(14),supportHit:this.supportHit});
   return;
  }
  this.hit=this.start=this.end=this.final=null;
  this.voice.feed(f||this.blank,loud,time);
  const {started,active,epoch,lastFrame,lastLoud,intent,command}=this.voice;
  const state={started,active,epoch,lastFrame,lastLoud,intent,command,loud:this.voice.loud};
  this.port.postMessage({session,time,rms,state,hit:this.hit,start:this.start,end:this.end,final:this.final});
 }
 process(inputs,outputs){
  const input=inputs[0]?.[0];
  // Quiet microphone samples still have a channel. A disconnected
  // graph has none. Never pass it off as valid silence to the motion timer.
  if(this.active&&!input){
   this.missing+=outputs[0]?.[0]?.length||128;
   if(this.missing>=sampleRate*.20){
    this.active=false;
    this.port.postMessage({session:this.session,lost:true});
   }
  }
  if(this.active&&input){
   this.missing=0;
   for(let k=0;k<input.length;k++){
    this.ring[this.i]=input[k];this.i=(this.i+1)%this.n;
    if(++this.total>=this.postAt){
     this.postAt=this.total+this.hop;
     this.extract((currentFrame+k+1)/sampleRate*1000);
    }
   }
  }
  for(const bus of outputs)for(const channel of bus)channel.fill(0);
  return true;
 }
}
registerProcessor('dao-voice-features',VoiceFeatures);
