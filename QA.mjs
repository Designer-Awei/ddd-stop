import assert from 'node:assert/strict';import {state,step,clearance,boxes,isParked,cars,levels,clamp,angle} from './dist/physics.mjs';
const dt=1/90;function tick(s,input,n=1){for(let i=0;i<n;i++)step(s,dt,input);return s;}
let result=[];for(let l=0;l<3;l++)for(let c=0;c<(l===2?1:4);c++){let s=state(l,c);s.dist=clearance(s);let prev=s.dist;for(let i=0;i<4000&&s.status==='running';i++){let v=s.dist>1.3?.50:s.dist>.34?.18:0,dir=0,power=v;if(l===1){let goal=clamp(s.x*.55,-.4,.4),diff=angle(goal-s.h);dir=Math.abs(diff)>.036?(diff>0?-1:1):0;power=clamp(Math.abs(diff)*3+.08,.15,.9);}if(l===2){let b=boxes(s).at(-1),desiredT=clamp(b.x*.2,-.2,.2),desiredH=clamp(s.t+(s.t-desiredT)*1.5,-.44,.44),diff=angle(desiredH-s.h);dir=Math.abs(diff)>.04?(diff>0?-1:1):0;power=clamp(Math.abs(diff)*2+.1,.15,.8);}tick(s,{volume:v,direction:dir,steerPower:power});if(l===0&&s.dist>prev+.0001)throw Error('unexpected forward');prev=s.dist;}assert.equal(s.status,'parked',`level ${l} car ${c} ${s.status} ${s.dist} ${s.hit}`);assert(s.score>400);result.push({level:l,car:c,score:s.score,dist:s.dist,t:s.elapsed});}
let s=state(0,0);s.dist=clearance(s);tick(s,{volume:0},120);assert.equal(s.v,0);assert.equal(s.z,9);tick(s,{volume:.7},50);let prev=s.z;tick(s,{volume:0},90);assert(s.z<prev);assert.equal(s.v,0);assert(s.status==='running');
let a=state(0,0),b=state(0,0);tick(a,{volume:.4,direction:-1},120);tick(b,{volume:.4,direction:1},120);assert(a.x<0&&b.x>0);assert(Math.abs(a.x+b.x)<.00001);
let crash=state(0,0);crash.dist=clearance(crash);tick(crash,{volume:1},1500);assert.equal(crash.status,'crashed');assert.equal(crash.hit,'撞墙了！');assert(crash.history.at(-1).dist<=0);assert(crash.history.at(-1).t-crash.history[0].t<2.4);
for(let l of [1,2]){let straight=state(l,0);tick(straight,{volume:.5,direction:0},2500);assert.equal(straight.status,'crashed');}
let side=state(1,0);side.dist=clearance(side);for(let i=0;i<2000&&side.status==='running';i++)tick(side,{volume:1,direction:1});assert.equal(side.status,'crashed');
let trailer=state(2,0);tick(trailer,{volume:.6,direction:1},180);assert(Math.abs(trailer.h-trailer.t)>.02);assert(boxes(trailer).length===2);
console.log(JSON.stringify({result,collision:crash.hit,side:side.hit,steer:[a.x,b.x],trailer:[trailer.h,trailer.t]},null,2))

// D/R physical tests: forward increases clearance; reversal brakes through zero;
// both modes preserve left/right semantics, bounded road, and trailer articulation.
for(let l=0;l<3;l++){
 let q=state(l,0),start=clearance(q);tick(q,{volume:.5,gear:'R'},70);let backed=clearance(q);assert(backed<start);
 let lastV=q.v,crossed=false;for(let i=0;i<170;i++){tick(q,{volume:.6,gear:'D'});if(q.v<0&&!crossed){assert(Math.abs(lastV)<.03);crossed=true;}lastV=q.v;}assert(crossed&&clearance(q)>backed);tick(q,{volume:0,gear:'D'},100);assert.equal(q.v,0);
 let lim=state(l,0);tick(lim,{volume:1,gear:'D'},2200);assert(lim.limit);assert.equal(lim.status,'running');assert(lim.v===0);
}
let dl=state(0,0),dr=state(0,0);tick(dl,{volume:.55,gear:'D',direction:-1},120);tick(dr,{volume:.55,gear:'D',direction:1},120);assert(dl.x<0&&dr.x>0&&Math.abs(dl.x+dr.x)<1e-6);
console.log('D/R tests: switch through zero, forward clearance, brake, lane limit and turn symmetry passed');
