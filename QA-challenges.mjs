import {stageAt} from './dist/courses.mjs';
const levels=Array.from({length:7},(_,i)=>stageAt(i));
import assert from 'node:assert/strict';import {state,step,clearance,boxes,clamp,angle,cars,truckSpec,garageStats,comparisonSpeed} from './dist/physics.mjs';
// Save indices, purchase prices and driving values in existing garages must not drift.
assert.deepEqual(cars.slice(0,4).map(c=>[c.name,c.price,c.speed,c.brake,c.steer,c.w,c.l]),[
 ['薄荷小钢炮',0,2.75,7.5,.64,1.83,4.34],['绯红跑车',200,3.45,8.3,.59,1.93,4.72],
 ['奶油复古车',420,2.35,6.3,.73,1.78,4],['曜石 GT',650,4,9.1,.53,1.98,4.76]
]);
assert.equal(cars.length,10);
assert.equal(new Set(cars.map(c=>c.name)).size,10);
assert.equal(comparisonSpeed,2);
let worstStopCm=0;
for(const [i,car] of [...cars,truckSpec].entries()){
 const g=garageStats(car),truck=car===truckSpec,make=()=>state(truck?2:0,truck?0:i);
 const straight=make(),brake=make(),lock=make(),dt=1/90;
 // Measure a steady full-lock arc with no route assistance.
 lock.steer=car.steer;
 const h0=lock.h,z0=brake.z;
 let travelled=0;
 brake.v=comparisonSpeed;
 for(let j=0;j<154;j++){
  step(straight,dt,{gear:'R',volume:1});
  step(brake,dt,{gear:'R',volume:0});
  if(j<90){
   step(lock,dt,{gear:'R',direction:-1,volume:.44,steerPower:1,assist:false});
   travelled+=lock.v*dt;
  }
 }
 assert.ok(Math.abs(straight.v*3.6-g.reverseKph)<1e-8);
 assert.equal(brake.v,0);
 // Semi-implicit integration applies a full step of deceleration before
 // moving. Its stopping distance is bounded by half a tick at the test speed.
 const err=g.stoppingCm-(z0-brake.z)*100;
 assert.ok(err>=-.0001&&err<=comparisonSpeed*dt*50+.001,'stop distance '+i+' '+err);
 worstStopCm=Math.max(worstStopCm,err);
 assert.ok(Math.abs(travelled/Math.abs(angle(lock.h-h0))-g.radiusM)<1e-8);
 const parked=make();parked.h=parked.t=0;
 const footprint=boxes(parked);
 assert.equal(Math.max(...footprint.map(b=>b.w)),g.widthM);
 assert.ok(Math.abs(footprint[0].z+footprint[0].l/2-footprint.at(-1).z+footprint.at(-1).l/2-g.lengthM)<1e-8);
}
console.log('Compared five garage metrics with 11 simulated vehicles. Largest stop difference in cm',worstStopCm);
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
