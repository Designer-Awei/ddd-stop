import assert from 'node:assert/strict';
import {VoiceMotion,tuning,response,readout,powerFromRms,commandId} from './dist/voice-drive.mjs';
import {cars,state,step,clearance} from './dist/physics.mjs';
const cfg=tuning({gain:1,steer:.9,speed:.84,hold:0});
assert.deepEqual(cfg,tuning({...cfg,hold:1600}));
assert.deepEqual(cfg,{gain:1,steer:.9,speed:.84,duration:1});
assert.equal(tuning().duration,1);
for(const [raw,want] of [[-1,.4],[.43,.4],[1.24,1.2],[1.26,1.3],[4,3],[null,1],['3',1],[NaN,1],[Infinity,1]])assert.equal(tuning({duration:raw}).duration,want);
for(let i=4;i<=30;i++)assert.equal(tuning({duration:i/10}).duration,i/10);
for(const [utterance,id] of Object.entries({'左':'left','右':'right','倒':'reverse','前进':'forward','往左':'left','往右':'right',back:'reverse'}))assert.equal(commandId(utterance),id);
function say(m,id,t,level=.55,pose=null,n=9,duration=cfg.duration){
 m.begin();
 for(let i=n-1;i>=0;i--)m.sample(level,t-i*20);
 assert(m.commit(id,t,pose,duration));
 return m.drive(cfg,t);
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
let timed=0;
for(const ms of [400,1000,3000])for(const [id,dir] of [['left',-1],['right',1],['reverse',0],['forward',0]])for(const strength of levels){
 const m=new VoiceMotion(),at=800.125,deadline=at+ms,initial=say(m,id,at,strength,null,4,ms/1000);
 assert.equal(initial.direction,dir);
 assert(initial.volume>0);
 assert.equal(m.expiresAt,deadline);
 for(let i=0;i<ms;i+=20){
  const now=at+i;
  if(i===240){m.begin();assert.equal(m.commit('unknown',now),false);}
  m.sample(1,now);
  assert.deepEqual(m.drive(cfg,now),initial);
  assert.equal(m.remaining(now),ms-i);
 }
 assert.equal(m.drive(cfg,deadline-.01).volume,initial.volume);
 const stopped=m.drive(cfg,deadline);
 assert.equal(stopped.volume,0);assert.equal(stopped.direction,0);
 assert(stopped.resetSteer&&!stopped.assist);
 assert.equal(m.expiresAt,null);
 assert.equal(m.strength,0);
 assert.equal(m.remaining(deadline),0);
 assert.deepEqual(say(m,id,70000,strength,null,2),say(m,id,74000,strength,null,120));
 assert.equal(m.expiresAt,75000);
 m.cancel();
 assert.equal(m.id,null);
 assert.equal(m.expiresAt,null);
 assert.equal(m.drive(cfg,74001).volume,0);
 timed++;
}
// A renewal replaces, never adds to, the previous interval.
{
 const m=new VoiceMotion(),p=state(0,0);
 const out=say(m,'左',100,.27,p);
 step(p,.02,{...out,gear:'R'});
 assert(p.steer<0&&p.v>0);
 say(m,'左',860,.84,p);assert.equal(m.expiresAt,1860);assert(p.steer<0);
 assert.equal(m.drive(cfg,1100).direction,-1);
 assert(!m.commit('right',850,p));
 assert.equal(m.expiresAt,1860);
 say(m,'右',1199,.45,p,8,.4);
 assert.equal(m.expiresAt,1599);assert.equal(p.steer,0);
 assert.equal(m.drive(cfg,1598).direction,1);
 const brake=m.drive(cfg,1599),before=p.v;
 step(p,.001,{...brake,gear:'R'});
 assert(p.braking&&p.v>0&&p.v<before&&p.steer===0);
 assert.equal(m.drive(cfg,1860).volume,0);
 assert(!m.commit('right',1199,p));
 // Expiry cannot erase the next in-progress word's volume.
 say(m,'right',2000,.78,p,8,.4);
 m.begin();m.sample(.15,2370);m.sample(.13,2390);
 assert.equal(m.drive(cfg,2401).volume,0);
 assert(m.commit('前进',2410,p));
 assert.equal(m.strength,.14);assert.equal(m.expiresAt,3410);
 assert(m.commit('停',2410,p));
 assert.equal(m.expiresAt,null);
 assert(!m.commit('右',2410,p));
}
const m=new VoiceMotion(),pose=state(0,0);
let t=0;
for(const [id,sign] of [['left',-1],['right',1],['left',-1],['reverse',0],['right',1],['forward',0]]){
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
 assert.equal(m.id,null);assert.equal(m.expiresAt,null);assert.equal(pose.steer,0);assert(!pose.bend&&!pose.bendExit);
 assert(!m.commit('right',t));assert(!m.commit('left',t-1));
}
// Both gears, every garage car and the articulated truck. The first
// physics slice decelerates, never swerves, and reaches zero without bounce.
let brakes=0;
for(const gear of ['R','D'])for(const [stage,index] of [...cars.map((_,i)=>[0,i]),[2,0]])for(const v of [-.38,-1.65,1.30,2.0]){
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
console.log({timed,stopAliases:6,brakes,volumeResponse:tests.map(x=>[x.angle,+x.speed.toFixed(2)])});
