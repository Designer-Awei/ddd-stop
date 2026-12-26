import assert from 'node:assert/strict';
import {state,step,boxes} from './dist/physics.mjs';
import {walkGuide,guideBlocked,circleHitsBox,EYE_HEIGHT,GUIDE_RADIUS} from './dist/guide.mjs';
const t=1/90;assert.equal(EYE_HEIGHT,1.6);assert.equal(GUIDE_RADIUS,.33);
let s=state(0,0);let ox=s.guide.x,oz=s.guide.z;s.guide.yaw=Math.PI;for(let i=0;i<90;i++)walkGuide(s,t,{forward:1});assert.ok(Math.abs(s.guide.z-oz+1.8)<.001);assert.ok(Math.abs(s.guide.x-ox)<.001);
let apex=0;for(let i=0;i<120;i++){walkGuide(s,t,{jump:i===0});apex=Math.max(apex,s.guide.y);}assert.ok(apex>.55&&apex<.70);assert.equal(s.guide.y,0);
s.guide.x=0;s.guide.z=.34;s.guide.yaw=Math.PI;for(let i=0;i<120;i++)walkGuide(s,t,{forward:1});assert.ok(s.guide.z>=.33);
s=state(4,3);s.x=0;s.z=3.0;s.h=0;assert.ok(guideBlocked(s,1.225,3));s.guide.x=1.225;s.guide.z=5.9;s.guide.yaw=Math.PI;for(let i=0;i<180;i++)walkGuide(s,t,{forward:1,jump:i===5});assert.ok(s.guide.z>5.0,'narrow car gap blocks pedestrian including jumping');
for(let l of [0,2]){s=state(l,0);let b=boxes(s).at(-1);s.guide.x=b.x;s.guide.z=b.z-b.l/2-.85;s.guide.yaw=0;for(let i=0;i<270&&s.status==='running';i++)step(s,t,{volume:.50,direction:0,gear:'R'});assert.equal(s.status,'crashed');assert.equal(s.hit,'碰到指挥员了！');}
s=state(0,0);s.guide.x=0;s.guide.z=s.z+s.car.l/2+.6;s.guide.yaw=Math.PI;for(let i=0;i<270;i++)walkGuide(s,t,{forward:1});assert.ok(s.guide.z>=s.z+s.car.l/2+GUIDE_RADIUS-1e-5);assert.equal(s.status,'running');
assert.ok(circleHitsBox(1,0,.33,{x:0,z:0,h:Math.PI/4,w:2,l:2}));
console.log('Guide QA: 1.60m eye, walking 1.8m/s, jump apex',apex.toFixed(3),'m; solid walls, narrow gap, body collision (car/trailer), walking into parked car blocked.');
