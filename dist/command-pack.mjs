// Causal temporal convolutions. Each 20 ms frame is evaluated once. Only
// a bounded feature history is retained and each phrase starts from silence.
import {packs} from './voice-weights.mjs';
export const commandIds=['other','left','right','reverse','forward','stop'];
export const words={
 zh:['','左','右','倒','前进','停'],
 en:['','left','right','back','forward','stop']
};
const thresholds={zh:[1,.91,.91,.93,.91,.60],en:[1,.92,.92,.95,.94,.66]};
const silence=new Float32Array(24);
function bytes(b64){
 if(globalThis.atob)return Uint8Array.from(atob(b64),x=>x.charCodeAt(0)).buffer;
 // AudioWorkletGlobalScope does not provide Window.atob in every browser.
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
 const data=new Uint8Array(Math.floor(b64.replace(/=+$/,'').length*.75));
 let word=0,count=0,i=0;
 for(const c of b64){
  if(c==='=')break;
  word=(word<<6)|alphabet.indexOf(c);count+=6;
  if(count>=8){count-=8;data[i++]=(word>>count)&255;}
 }
 return data.buffer;
}
function layer([delay,raw,s,b]){
 const scale=new Float32Array(bytes(s)),bias=new Float32Array(bytes(b));
 const quant=new Int8Array(bytes(raw)),rows=bias.length,cols=quant.length/rows;
 const weights=Float32Array.from(quant,(x,i)=>x*scale[Math.floor(i/cols)]);
 const channels=cols/(delay?3:1),vec=new Float32Array(cols),out=new Float32Array(rows);
 const history=Array.from({length:delay*2},()=>new Float32Array(channels));
 let head=0;
 return {
  reset(){head=0;for(const item of history)item.fill(0);},
  step(input){
   if(delay){
    vec.set(history[head]);vec.set(history[(head+delay)%history.length],channels);
    vec.set(input,2*channels);history[head].set(input);head=(head+1)%history.length;
   }else vec.set(input);
   for(let i=0,k=0;i<rows;i++){
    let z=bias[i];
    for(let j=0;j<cols;j++)z+=weights[k++]*vec[j];
    out[i]=delay?Math.max(0,z+(channels===rows?.45*input[i]:0)):z;
   }
   return out;
  }
 };
}
export class CommandNet{
 constructor(lang){this.layers=packs[lang].map(layer);}
 reset(){for(const l of this.layers)l.reset();}
 score(f){
  let x=f;
  for(const l of this.layers)x=l.step(x);
  let peak=Math.max(...x),total=0;
  for(let i=0;i<x.length;i++){x[i]=Math.exp(x[i]-peak);total+=x[i];}
  for(let i=0;i<x.length;i++)x[i]/=total;
  return x;
 }
}
export class PackVoice{
 constructor(lang,hooks={}){
  this.lang=lang;this.hooks=hooks;this.net=new CommandNet(lang);this.epoch=0;this.reset();
 }
 reset(){
  this.active=false;this.command=null;this.candidate=0;
  this.decidedAt=-Infinity;this.repeatedOnset=false;this.rearmed=false;this.boundary=this.newSpeech=0;this.repeats=0;this.epoch++;
  this.started=this.lastFrame=this.lastLoud=-Infinity;this.loud=false;this.net.reset();this.intent=0;
 }
 begin(t){
  this.reset();this.active=true;this.started=t;
  for(let i=0;i<4;i++)this.net.score(silence);
  this.hooks.start?.({epoch:this.epoch,time:t});
 }
 finish(t){
  if(!this.active)return;
  const done=this.command;
  this.active=false;this.loud=false;this.command=null;
  this.hooks.end?.({epoch:this.epoch,time:t,command:done});
  if(!done)this.hooks.final?.({epoch:this.epoch,time:t,id:null,reason:'uncertain'});
 }
 feed(f,loud,t){
  if(!Number.isFinite(t)||f?.length!==24)return;
  if(this.active&&t-this.lastFrame>240)this.finish(t);
  if(loud&&(!this.active||this.command&&t-this.lastLoud>=145)){
   this.finish(t);this.begin(t);
  }
  this.lastFrame=t;
  if(!this.active)return;
  if(!loud&&this.loud)this.hooks.quiet?.({time:t,epoch:this.epoch});
  this.loud=loud;
  if(loud)this.lastLoud=t;
  const gap=t-this.lastLoud;
  if(gap>=180){this.finish(t);return;}
  const rearmed=this.rearmed;
  if(gap>=40)this.rearmed=true;
  const p=this.net.score(loud?f:silence);
  let best=1;
  for(let i=2;i<p.length;i++)if(p[i]>p[best])best=i;
  this.intent=p[best]>.27?best:0;
  // Keep scoring through a word boundary, including adjacent commands with
  // no silent frame. A high-confidence stop can always preempt a drive.
  const stopping=best===5;
  const elapsed=t-this.decidedAt;
  if(this.command){
   const prior=commandIds.indexOf(this.command);
   if(p[0]>.40||prior!==5&&p[prior]<.63)this.boundary++;
   else this.boundary=0;
   if(this.boundary>=2)this.rearmed=true;
   if(prior!==5&&elapsed>=90&&p[prior]<.40)this.repeatedOnset=true;
   // Connected speech can jump directly from stop to a new word. The
   // brake stays active unless a distinct, sustained new onset is certain.
   if(prior===5&&!stopping&&loud&&elapsed>=240&&p[5]<.015&&p[best]>.975){
    if(this.newId!==best)this.newSpeech=0;
    this.newId=best;
    if(++this.newSpeech>=4)this.rearmed=true;
   }else this.newSpeech=0;
   if(!rearmed&&this.rearmed){
    // Separate adjacent utterance levels without cancelling the current drive.
    this.started=t;
    this.hooks.start?.({epoch:this.epoch,time:t});
   }
   // A brake supersedes any in-flight decision. Moving again needs
   // a distinct onset, not the weakening final consonant of 'stop'.
   if((!stopping&&(elapsed<120||!this.rearmed)||this.command==='stop'&&
       (stopping||elapsed<220))||
       commandIds[best]===this.command&&(!this.repeatedOnset||elapsed<200||!loud||t-this.started<50)){this.repeats=0;return;}
  }
  const age=t-this.started;
  if(gap>60||(!this.command&&age<80)||p[best]<thresholds[this.lang][best]){this.repeats=0;return;}
  this.repeats=best===this.candidate?this.repeats+1:1;this.candidate=best;
  const required=stopping&&p[best]>.94?1:2;
  if(this.repeats<required)return;
  this.decidedAt=t;this.repeatedOnset=this.rearmed=false;this.repeats=this.boundary=this.newSpeech=0;
  this.command=commandIds[best];
  this.hooks.command?.({id:this.command,epoch:this.epoch,latency:age,time:t,confidence:p[best]});
 }
}
