// Embedded synthetic pronunciations, never a measurement of live speakers.
import assert from 'node:assert/strict';
import {pronunciation} from './dist/voice-samples.mjs';
import {feature} from './dist/voice.mjs';
import {commandIds,PackVoice} from './dist/command-pack.mjs';
import {defaults,powerFromRms,VoiceMotion} from './dist/voice-drive.mjs';

const silence=new Float32Array(24),gate=.009;
function classify(lang,clips,padding=1000,gap=0){
 const x=new Float32Array(padding+clips.reduce((n,b)=>n+b.length+gap*16,0)+6000);
 let start=padding;
 for(const clip of clips){x.set(clip,start);start+=clip.length+gap*16;}
 const events=[],m=new VoiceMotion();
 let hit;
 const decoder=new PackVoice(lang,{start:()=>m.begin(),command:e=>{hit=e;}});
 for(let i=400;i<x.length;i+=320){
  const pcm=x.subarray(i-400,i),rms=Math.sqrt(pcm.reduce((p,y)=>p+y*y,0)/400),loud=rms>gate;
  hit=null;
  decoder.feed(loud?feature(pcm,16000,true):silence,loud,i/16);
  if(loud)m.sample(powerFromRms(rms,gate,1),i/16);
  if(hit){
   assert(m.commit(hit.id,hit.time));
   if(hit.id==='stop')assert.deepEqual([m.direction,m.strength,m.drive(defaults).volume],[0,0,0]);
   events.push({...hit,strength:m.strength});
  }
 }
 const final=events.at(-1);
 if(final)assert.equal(m.id,final.id==='stop'?null:final.id);
 return events;
}
const failures=[],stops=[];
let isolated=0,paired=0;
for(const lang of ['zh','en']){
 const all=Array.from({length:lang==='zh'?6:5},(_,i)=>pronunciation(lang,i));
 for(const [i,pcm] of all.entries()){
  const want=i===5?'stop':commandIds[i+1];
  for(const offset of [0,64,128,192,256]){
   const strengths=[];
   for(const gain of [.35,.7,1.4]){
    const events=classify(lang,[pcm.map(x=>x*gain)],1000+offset);
    if(events.length!==1||events[0].id!==want){
     failures.push({lang,i,want,offset,gain,got:events.map(x=>x.id)});
    }else{
     isolated++;strengths.push(events[0].strength);
     if(want==='stop')stops.push(events[0].latency);
    }
   }
   if(i<4&&strengths.length===3)assert(strengths[0]<strengths[1]&&strengths[1]<=strengths[2]);
  }
 }
 // Trim demo lead/tail padding so 0 ms really means back-to-back samples.
 const clips=all.slice(0,5).map(x=>x.slice(Math.max(0,x.findIndex(v=>Math.abs(v)>.04)-100),x.findLastIndex(v=>Math.abs(v)>.04)+100));
 for(const gap of [0,20,60,120,250])for(const pad of [800,910,1035]){
  for(let i=0;i<5;i++)for(let j=0;j<5;j++)if(i!==j){
   const want=commandIds[i+1]+' '+commandIds[j+1];
   const events=classify(lang,[clips[i],clips[j]],pad,gap);
   const got=events.map(x=>x.id).join(' ');
   if(got===want)paired++;
   else failures.push({lang,gap,pad,want,got});
  }
 }
 const click=new Float32Array(16000);click[600]=1;
 assert.deepEqual(classify(lang,[click]),[]);
 assert.deepEqual(classify(lang,[new Float32Array(16000)]),[]);
}
stops.sort((a,b)=>a-b);
console.log({isolated,paired,failures:failures.length,stopMs:[stops[0],stops[Math.floor(stops.length/2)],stops.at(-1)]});
if(failures.length)console.log(failures.slice(0,15));
assert.equal(failures.length,0);
