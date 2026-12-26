import assert from 'node:assert/strict';
import {VoiceMotion,tuning,response,readout} from './dist/voice-drive.mjs';
import {cars,state,step,clearance} from './dist/physics.mjs';
const cfg=tuning({gain:1.1,steer:.9,speed:.8,hold:1000}),test=(amp,gear='R')=>{
 const m=new VoiceMotion();m.begin();m.sample(amp,0);m.commit('right',0,cfg);
 const g=state(0,0);g.dist=clearance(g);
 const frames=[];
 for(let t=20;t<=1400;t+=20){let out=m.drive({live:false,volume:0,direction:0},t,cfg,g);frames.push(out);step(g,.02,{...out,gear});}
 return {turn:frames.filter(x=>x.direction===1).length*20,frames};
};
const low=test(.25),high=test(.95);
assert(high.turn>low.turn&&low.turn>200&&high.turn<=1000);
assert(high.frames.at(-1).direction===0&&high.frames.at(-1).volume===0);
const a=readout(.22,cfg,cars[0]),b=readout(.90,cfg,cars[0]);assert(a.angle<b.angle&&a.speed<b.speed&&a.hold<b.hold);
const m=new VoiceMotion();m.begin();m.sample(.8,0);m.commit('right',0,cfg);
assert.equal(m.drive({live:false,volume:0,direction:0},80,cfg).direction,1);
m.begin();assert.equal(m.drive({live:false,volume:0,direction:0},90,cfg).direction,0);
m.sample(.7,100);m.commit('reverse',100,cfg);assert.equal(m.drive({live:false,volume:0,direction:0},110,cfg).direction,0);
m.begin();m.sample(.9,120);m.commit('left',120,cfg);assert.equal(m.drive({live:false,volume:0,direction:0},150,cfg).direction,-1);
m.cancel();assert.equal(m.drive({live:false,volume:0,direction:0},160,cfg).volume,0);
m.begin();m.sample(1,200);m.commit('right',200,cfg);const pose=state(0,0);pose.dist=.1;pose.gear='R';assert.equal(m.drive({live:false,volume:0,direction:0},220,cfg,pose).direction,0);
console.log({voiceMotion:'pass',quietTurnMs:[low.turn,high.turn],angle:[a.angle,b.angle],speedKmh:[a.speed,b.speed],holdMs:[a.hold,b.hold],oldTurnCanceled:true,nearWallCanceled:true});
