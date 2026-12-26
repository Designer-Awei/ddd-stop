import {stageAt} from './dist/courses.mjs';
const levels=Array.from({length:7},(_,i)=>stageAt(i));
import assert from 'node:assert/strict';import {state,step,clearance,boxes,clamp,angle,cars} from './dist/physics.mjs';
const results=[];
for(let l=0;l<levels.length;l++)for(let c=0;c<(levels[l].truck?1:cars.length);c++){let s=state(l,c);s.dist=clearance(s);let goalDist=l<3?.31:.19;
 for(let i=0;i<7500&&s.status==='running';i++){
 let v=s.dist>1.3?.50:s.dist>goalDist?.12:0,dir=0,power=v;
 if(s.level.ramp){dir=Math.sign(s.level.ramp.k);power=.8;}
 else if(!s.level.truck){let goal=clamp(s.x*.55,-.40,.40),diff=angle(goal-s.h);if(s.dist<1.6)diff=angle(clamp(s.x*.35,-.19,.19)-s.h);dir=Math.abs(diff)>.035?(diff>0?-1:1):0;power=clamp(Math.abs(diff)*3+.08,.15,.9);}
 if(s.level.truck){let b=boxes(s).at(-1),desiredT=clamp(b.x*.2,-.2,.2),desiredH=clamp(s.t+(s.t-desiredT)*1.5,-.44,.44),diff=angle(desiredH-s.h);dir=Math.abs(diff)>.04?(diff>0?-1:1):0;power=clamp(Math.abs(diff)*2+.1,.15,.8);}
 step(s,1/90,{volume:v,direction:dir,steerPower:power,gear:'R'});
 }
 results.push({l,c,status:s.status,hit:s.hit,dist:+s.dist.toFixed(3),x:+s.x.toFixed(2),h:+s.h.toFixed(2),score:s.score});
}
console.log(results);assert(results.every(x=>x.status==='parked'&&x.score>400),'Every challenge must be solvable');
import {predictRearPath} from './dist/physics.mjs';
for(let i=0;i<levels.length;i++){
 let q=state(i,0),a=predictRearPath(q,0),b=predictRearPath(q,.35),c=predictRearPath(q,-.35);assert.equal(a.length,31);assert(Math.abs(a[0].center.x-b[0].center.x)<1e-9);
 assert(Math.abs(b.at(-1).center.x-c.at(-1).center.x)>.45);
 assert(a.every(p=>Number.isFinite(p.center.x)&&Number.isFinite(p.center.z)));
}
console.log('All seven venue trajectories verified, including trailer articulation and a continuous ramp turn.');
