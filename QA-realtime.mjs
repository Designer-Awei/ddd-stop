import assert from 'node:assert/strict';
import {RealtimeVoice,StreamingMatcher,COMMANDS,train,validModel} from './dist/voice.mjs';
import {VoiceMotion,defaults} from './dist/voice-drive.mjs';
import {state,step} from './dist/physics.mjs';
let seed=821;const rnd=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
// Numerical feature-sequence fixtures. No synthesized speech and no claim of
// matching a real human voice. Left/right share the first syllable; terminal
// sections and speaking speed are varied independently.
const duration=[30,30,13,26,20];
const pat=(id,n,noise=.055)=>{
 return Array.from({length:n},(_,i)=>{let t=i/(n-1),mix=id<2?Math.max(0,Math.min(1,(t-.42)/.20)):1;
  let a=Array.from({length:12},(_,k)=>{let wang=Math.sin((k+1)*(.17+t*.45))*.7;let word=Math.sin((k+1)*(.31+id*.75+t*.42))*.75+id*.26;return wang*(1-mix)+word*mix+(rnd()-.5)*noise;});
  return [...a,id===0?-.3+t*.8:id===1?.45-t*.85:(id-2)*.2,1];});
};
const samples=Object.fromEntries(COMMANDS.map((cmd,id)=>[cmd.id,Array.from({length:cmd.count},(_,j)=>pat(id,duration[id]+j-1))]));
const model=train(samples,false);assert(validModel(model));
let results=[],fail=[];
for(let id=0;id<5;id++)for(let n of [Math.round(duration[id]*.75),duration[id],Math.round(duration[id]*1.15),Math.round(duration[id]*1.4)]) {
 let c=new RealtimeVoice(model,{command:e=>results.push({want:COMMANDS[id].id,got:e.id,latency:e.latency,length:n*20,progress:+e.progress.toFixed(2)})});
 let frames=pat(id,n,.10);c.feed(Array(14).fill(0),false,0);frames.forEach((f,i)=>c.feed(f,true,20+i*20));if(c.command!==COMMANDS[id].id)fail.push({id:COMMANDS[id].id,n,command:c.command});
 c.feed(Array(14).fill(0),false,20+n*20);assert(!c.loud);
}
console.log('matches',results);console.log('fail',fail);
assert.equal(fail.length,0);assert.equal(results.length,20);
assert(results.every(r=>r.got===r.want&&r.latency<r.length-50)); 
// Match personal commands and pass confirmed decisions to the real action timer.
// Silence, a shared prefix and rejected candidates must leave it unmodified.
for(const gap of [0,20,40,60,100,180,300]){
 const q=state(0,0),m=new VoiceMotion(),commands=[];
 let gear='R',t=0,onsets=0;
 const c=new RealtimeVoice(model,{
  start:()=>{onsets++;m.begin();},
  command:e=>{
   commands.push(e.id);m.sample(.4,e.time);assert(m.commit(e.id,e.time,q));
   if(e.id==='reverse')gear='R';
   if(e.id==='forward')gear='D';
   if(e.id==='stop')assert.equal(m.id,null);
   else assert.equal(m.id,e.id);
   assert.equal(q.steer,0,'previous wheel demand survived the new decision');
  }
 });
 const drive=(f,loud)=>{
  t+=20;
  const prior=m.id,count=commands.length;
  c.feed(f,loud,t);
  if(count===commands.length)assert.equal(m.id,prior);
  const out=m.drive(defaults,t);
  step(q,.02,{...out,gear});
  if(!out.direction)assert.equal(q.steer,0);
  return out;
 };
 const z=Array(14).fill(0);
 drive(z,false);
 for(const id of [1,2,0,3,2,4]){
  for(const f of pat(id,duration[id],.085))drive(f,true);
  const word=COMMANDS[id].id;
  assert.equal(commands.at(-1),word,'gap '+gap+' ms, expected '+word);
  const stable=m.drive(defaults,t);
  for(let i=0;i<gap/20;i++)assert.deepEqual(drive(z,false),stable);
 }
 assert.deepEqual(commands,['right','reverse','left','forward','reverse','stop']);
 assert.equal(m.drive(defaults,t).volume,0);
 assert.equal(m.direction,0);
 console.log({gap,onsets,commands});
}
// Compare old two-consecutive full-word matching (105ms checks) against streaming.
// Identical fixtures, no physical-phone accuracy claim.
import {recognize} from './dist/voice.mjs';
let comparison=[];
for(let id of [0,1,2,3])for(let n of [duration[id]-3,duration[id],duration[id]+5]){
 let frames=pat(id,n,.08),oldAt=null,cand=null,count=0,last=0;
 for(let i=0;i<n;i++){let ts=i*20;if(i+1<13||ts-last<105)continue;last=ts;let x=recognize(frames.slice(0,i+1),model,true);if(!x.id){cand=null;count=0;}else if(x.id===cand)count++;else{cand=x.id;count=1;}if(count>=2&&cand===COMMANDS[id].id){oldAt=ts;break;}}
 if(oldAt===null)oldAt=n*20+125;let newAt=null;let c=new RealtimeVoice(model,{command:e=>{if(e.id===COMMANDS[id].id&&newAt===null)newAt=e.latency;}});let t=0;for(let f of frames){c.feed(f,true,t+=20);}assert(newAt!==null&&newAt<n*20);
 comparison.push({word:COMMANDS[id].word,duration:n*20,oldAt,newAt});
}
console.log('old vs new numeric fixture timings',comparison);
