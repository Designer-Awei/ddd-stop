import assert from 'node:assert/strict';
import {train,recognize,validModel,loadModel,Segmenter,COMMANDS,distance} from './dist/voice.mjs';
// Deterministic feature fixtures, not synthesized sound or a human-speech accuracy benchmark.
// Different shared prefixes/terminal segments and temporal stretches exercise the recognizer rules.
let seed=33;const rand=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};
const fixture=(key,n=32,noise=.07)=>Array.from({length:n},(_,i)=>{let t=i/(n-1),shared=(key===0||key===1)&&t<.49;
 const a=Array.from({length:12},(_,k)=>Math.sin((k+1)*(t*.70+(shared?.3:key*.61)))*.65+(shared?.1:key*.19)+(rand()-.5)*noise);
 return [...a,key===0?(-.4+t*.8):key===1?(.5-t*.9):Math.sin(2*t+key)*.35,1];});
let samples=Object.fromEntries(COMMANDS.map((c,i)=>[c.id,Array.from({length:c.count},(_,j)=>fixture(i,30+j*4))]));let model=train(samples,false);assert(validModel(model));
// Worklet silence in the pre-roll is a typed array. Persist it as JSON features.
const captured=structuredClone(samples);
for(const turns of Object.values(captured))for(const seq of turns)seq.unshift(new Float32Array(14));
const imported=train(captured);
assert(validModel(imported));
const json=JSON.stringify(imported);
assert.equal(JSON.stringify(loadModel(JSON.parse(json))),json);
const legacy=structuredClone(model);
legacy.version=2;delete legacy.shortTurns;
for(const field of ['templates','thresholds','quality']){
 legacy[field].other=legacy[field].stop;delete legacy[field].stop;
}
assert.deepEqual(loadModel(legacy),model);
const oldV3=structuredClone(model);delete oldV3.shortTurns;
assert.deepEqual(loadModel(oldV3),oldV3);
const single={...samples,left:samples.left.map(x=>x.slice(15)),right:samples.right.map(x=>x.slice(15))};
const singleModel=loadModel(train(single));
assert(singleModel?.shortTurns);
for(const id of ['left','right'])for(const sample of single[id])assert.equal(recognize(sample,singleModel).id,id);
assert.equal(loadModel({...legacy,thresholds:{}}),null);
assert.equal(loadModel({...model,version:99}),null);
assert.equal(recognize(fixture(4),loadModel(legacy)).id,'stop');
let total=0,ok=0;for(let i=0;i<5;i++)for(let j=0;j<12;j++){let x=fixture(i,23+j*2,.13);let r=recognize(x,model);total++;if(r.id===COMMANDS[i].id)ok++;}
assert(ok>=54,`only ${ok}/${total}`);for(let n of [10,24,45])assert.equal(recognize(Array.from({length:n},()=>Array(14).fill(4)),model).id,null,'reject out-of-distribution fixture');
assert(distance(samples.left[0],samples.left[0])===0);
let final=[],partial=[];let seg=new Segmenter(a=>final.push(a),a=>partial.push(a));
let f=fixture(0,28);for(let i=0;i<5;i++)seg.push(Array(14).fill(0),false,i*20);for(let i=0;i<f.length;i++)seg.push(f[i],true,100+i*20);for(let i=0;i<10;i++)seg.push(Array(14).fill(0),false,660+i*20);
assert.equal(final.length,1);assert(partial.length>0);assert(recognize(final[0],model).id==='left');
seg.reset();for(let i=0;i<4;i++)seg.push(f[0],true,i*20);for(let i=0;i<10;i++)seg.push(Array(14).fill(0),false,80+i*20);assert.equal(final.length,1,'reject short spike');
console.log(JSON.stringify({featureFixtureCases:total,correct:ok,unknownRejection:3,segmentation:final.length,partialFrames:partial.length,thresholds:model.thresholds,warning:'Numeric feature fixtures; real Mandarin samples must be tested on device.'},null,2));
