import assert from 'node:assert/strict';
import {VoiceMotion,tuning,response,readout,powerFromRms} from './dist/voice-drive.mjs';
import {cars,state,step,clearance} from './dist/physics.mjs';
const cfg=tuning({gain:1,steer:.9,speed:.84,hold:0});
assert.deepEqual(cfg,tuning({...cfg,hold:1600}));
assert.deepEqual(Object.keys(cfg),['gain','steer','speed']);
function say(m,id,t,level=.55,pose=null,n=9){
 m.begin();
 for(let i=n-1;i>=0;i--)m.sample(level,t-i*20);
 assert(m.commit(id,t,pose));
 return m.drive(cfg);
}
const levels=[.018,.062,.155].map(v=>powerFromRms(v,.007,1));
const tests=levels.map(a=>readout(a,cfg,cars[0]));
for(let i=1;i<3;i++){
 assert(tests[i-1].angle<tests[i].angle);
 assert(tests[i-1].speed<tests[i].speed);
}
assert.equal(response(0,cfg).volume,0);
assert(readout(.8,{...cfg,steer:.4},cars[0]).angle<readout(.8,cfg,cars[0]).angle);
assert(readout(.8,{...cfg,speed:.4},cars[0]).speed<readout(.8,cfg,cars[0]).speed);
for(const [id,dir] of [['left',-1],['right',1],['reverse',0],['forward',0]])for(const strength of levels){
 const m=new VoiceMotion(),initial=say(m,id,800,strength);
 assert.equal(initial.direction,dir);
 assert(initial.volume>0);
 // More than a minute of quiet frames, rejected phrases and peaks.
 for(let t=820;t<=61000;t+=20){
  if(t%1000===0){m.begin();m.sample(1,t);assert.equal(m.commit('unknown',t),false);}
  assert.deepEqual(m.drive(cfg),initial);
 }
 assert.deepEqual(say(m,id,70000,strength,null,2),say(m,id,74000,strength,null,120));
 m.cancel();
 assert.equal(m.id,null);
 assert.equal(m.drive(cfg).volume,0);
}
const m=new VoiceMotion(),pose=state(0,0);
let t=0;
for(const [id,sign] of [['left',1],['right',-1],['left',1],['reverse',0],['right',-1],['forward',0]]){
 const out=say(m,id,t+=500,sign<0?.18:.88,pose);
 assert.equal(pose.steer,0);
 step(pose,.02,{...out,gear:id==='forward'?'D':'R'});
 assert.equal(Math.sign(pose.steer),sign);
 assert.equal(m.strength,sign<0?.18:.88);
}
// Simultaneous or late drive results cannot undo a brake, even in a bend.
for(const id of ['停','挺','stop','STOP','停车','停下']){
 pose.bend=pose.bendExit=true;pose.steer=-.4;
 const out=say(m,id,t+=500,1,pose);
 assert.equal(out.direction,0);assert.equal(out.volume,0);
 assert.equal(m.id,null);assert.equal(pose.steer,0);assert(!pose.bend&&!pose.bendExit);
 assert(!m.commit('right',t));assert(!m.commit('left',t-1));
}
// Both gears, every garage car and the articulated truck. The first
// physics slice decelerates, never swerves, and reaches zero without bounce.
let brakes=0;
for(const gear of ['R','D'])for(const [stage,index] of [[0,0],[0,1],[0,2],[0,3],[2,0]])for(const v of [-.38,-1.65,1.30,2.0]){
 const p=state(stage,index);p.gear=gear;p.v=v;p.steer=.3;
 const h=p.h,initial=clearance(p),cmd=say(m,'stop',t+=400,1,p);
 for(let i=0;i<60;i++){
  const before=p.v;
  step(p,.01,{...cmd,gear});
  assert(p.braking);assert.equal(p.steer,0);assert.equal(p.h,h);
  if(before!==0)assert(Math.abs(p.v)<Math.abs(before));
  else assert.equal(p.v,0);
  if(i===0)assert(p.v*v>0);
 }
 assert.equal(p.v,0);assert.notEqual(clearance(p),initial);
 brakes++;
}
console.log({latched:12,stopAliases:6,brakes,volumeResponse:tests.map(x=>[x.angle,+x.speed.toFixed(2)])});
