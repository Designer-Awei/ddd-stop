import assert from 'node:assert/strict';
import {RealtimeVoice,StreamingMatcher,COMMANDS,train,validModel} from './dist/voice.mjs';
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
const model=train(samples);assert(validModel(model));
let results=[],fail=[];
for(let id=0;id<5;id++)for(let n of [Math.round(duration[id]*.75),duration[id],Math.round(duration[id]*1.15),Math.round(duration[id]*1.4)]) {
 let c=new RealtimeVoice(model,{command:e=>results.push({want:COMMANDS[id].id,got:e.id,latency:e.latency,length:n*20,progress:+e.progress.toFixed(2)})});
 let frames=pat(id,n,.10);c.feed(Array(14).fill(0),false,0);frames.forEach((f,i)=>c.feed(f,true,20+i*20));let m=c.motor(.55,true,c.lastFrame,true,'R');if(c.command!==COMMANDS[id].id)fail.push({id:COMMANDS[id].id,n,command:c.command,phase:m.phase});c.feed(Array(14).fill(0),false,20+n*20);assert.equal(c.motor(.55,false,c.lastFrame).direction,0);assert.equal(c.motor(.55,false,c.lastFrame).volume,0);
}
console.log('matches',results);console.log('fail',fail);
assert.equal(fail.length,0);assert.equal(results.length,20);
assert(results.every(r=>r.got===r.want&&r.latency<r.length-50)); 
// Alternating instructions and short/normal gaps: drive into a right turn,
// then say 倒. Every new utterance starts neutral, never uses the old turn.
for(let gap of [20,40,60,100,180,300]){
 let q=state(0,0);let gear='R',commands=[],onsets=0,t=0,oldDir=0;
 const c=new RealtimeVoice(model,{start:()=>{onsets++;},command:e=>{commands.push(e.id);if(e.id==='reverse')gear='R';if(e.id==='forward')gear='D';}});
 let total=0,tail=0;
 function drive(f,loud){t+=20;c.feed(f,loud,t);let m=c.motor(.5,loud,c.lastFrame,true,gear);step(q,.02,{...m,gear,steerPower:.5});return m;}
 const z=Array(14).fill(0);drive(z,false);
 for(const id of [1,2,0,3,2]){
  let f=pat(id,duration[id],.10);
  for(let i=0;i<f.length;i++){let m=drive(f[i],true);
   if(i===0){assert.equal(m.direction,0,`gap ${gap}: first frame inherited previous direction`);assert.equal(q.steer,0,`gap ${gap}: first frame kept old wheel angle`);}
   if(id===2||id===3){assert.equal(m.direction,0,`gap ${gap}: straight inherited turn`);assert.equal(q.steer,0);}
   if(id===1)assert(m.direction>=0);if(id===0)assert(m.direction<=0);
  }
  assert.equal(c.command,COMMANDS[id].id,`gap ${gap}: failed ${COMMANDS[id].id}`);
  for(let i=0;i<gap/20;i++){let m=drive(z,false);assert.equal(m.direction,0);assert.equal(m.volume,0);assert.equal(q.steer,0);}
 }
 assert.deepEqual(commands,['right','reverse','left','forward','reverse']);assert.equal(onsets,5);
 // no fresh frame or no current sound => never drive
 assert.equal(c.motor(.8,true,c.lastFrame,false,gear).volume,0);
 console.log('sequence gap',gap,'ms; old-turn carryover = 0; correct gear',gear);
}
console.log('Realtime regression passed: all streamed cases matched while spoken, alternating controls and physical wheel neutralization passed.');
// No explicit silent frame after a complete, acoustically distinct word.
let nogap=[],q=state(0,0),g='R';let rt=new RealtimeVoice(model,{command:x=>nogap.push(x.id)});let t2=0;
for(let id of [1,2,0,3,2]){let fs=pat(id,duration[id],.06);for(let i=0;i<fs.length;i++){t2+=20;rt.feed(fs[i],true,t2);let m=rt.motor(.5,true,t2,true,g);if(i===0)assert.equal(m.direction,0,'continuous new onset inherited direction');if(id===2||id===3)assert.equal(m.direction,0,'continuous straight inherited direction');if(rt.command==='forward')g='D';if(rt.command==='reverse')g='R';step(q,.02,{...m,gear:g,steerPower:.5});}}assert.deepEqual(nogap,['right','reverse','left','forward','reverse']);
console.log('continuous acoustic boundary',nogap);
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
