import {steeringBase,deckCorners,rollAlong,offsetPoint,roadEnd,bendSteering} from './road.mjs';
import {makeGuide,carHitsGuide} from './guide.mjs';
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const angle=(a)=>Math.atan2(Math.sin(a),Math.cos(a));
import {stageAt,stageIndex} from './courses.mjs';
export const cars=[{name:'薄荷小钢炮',price:0,color:0x26c2ad,speed:2.75,brake:7.5,steer:.64,w:1.83,l:4.34,desc:'灵巧 / 容错高'},
 {name:'绯红跑车',price:200,color:0xe62737,speed:3.45,brake:8.3,steer:.59,w:1.93,l:4.72,desc:'爆发 / 刹车强'},
 {name:'奶油复古车',price:420,color:0xffbf51,speed:2.35,brake:6.3,steer:.73,w:1.78,l:4.0,desc:'低速 / 转向灵活'},
 {name:'曜石 GT',price:650,color:0x3745a1,speed:4.0,brake:9.1,steer:.53,w:1.98,l:4.76,desc:'极速 / 挑战反应'},
 // Car IDs are persistent save keys. Keep the original four positions intact.
 {name:'海盐微型车',price:260,color:0x83d5ef,speed:2.48,brake:7.2,steer:.78,w:1.67,l:3.62,desc:'短车身 / 小转弯'},
 {name:'烈橙拉力车',price:530,color:0xff5818,speed:3.62,brake:8.9,steer:.69,w:1.88,l:4.19,desc:'急弯 / 重制动'},
 {name:'松林旅行车',price:460,color:0x18745f,speed:3.09,brake:7.9,steer:.61,w:1.84,l:4.74,desc:'长车身 / 稳转向'},
 {name:'日落敞篷车',price:710,color:0xffc914,speed:3.78,brake:8.1,steer:.71,w:1.81,l:4.10,desc:'轻快 / 转向敏捷'},
 {name:'岩沙越野车',price:580,color:0xc59e66,speed:2.55,brake:6.8,steer:.58,w:1.96,l:4.42,desc:'宽车身 / 慢速挪车'},
 {name:'极光电跑',price:880,color:0xad87f5,speed:3.88,brake:9.6,steer:.56,w:1.95,l:4.68,desc:'强制动 / 高速入位'}];
// The tractor extends 1.625 m in front of the origin. Its hitch and trailer
// place the rear face 1.55 + 6.20 m behind it when the combination is straight.
export const truckSpec={speed:2.25,brake:5.2,steer:.52,w:2.36,l:1.625+1.55+6.20};
// The garage and driving tips share the constant-deceleration estimate.
export const brakingDistance=(car,speed)=>speed*speed/(2*car.brake);
export const comparisonSpeed=2; // m/s (7.2 km/h), below every reverse limit
export function garageStats(car){
 return {
  reverseKph:car.speed*3.6,
  // Steady full lock on level ground. For a truck this is the tractor path.
  radiusM:steeringBase(car===truckSpec)/Math.tan(car.steer),
  stoppingCm:100*brakingDistance(car,comparisonSpeed),
  lengthM:car.l,widthM:car.w
 };
}
export function corners(b){const s=Math.sin(b.h),c=Math.cos(b.h);return [[-b.w/2,-b.l/2],[b.w/2,-b.l/2],[b.w/2,b.l/2],[-b.w/2,b.l/2]].map(([x,z])=>({x:b.x+x*c+z*s,z:b.z-x*s+z*c}));}
export function overlap(a,b){const A=corners(a),B=corners(b);for(const h of [a.h,b.h])for(const k of [0,Math.PI/2]){let x=Math.cos(h+k),z=-Math.sin(h+k);let aa=A.map(p=>p.x*x+p.z*z),bb=B.map(p=>p.x*x+p.z*z);if(Math.max(...aa)<=Math.min(...bb)||Math.max(...bb)<=Math.min(...aa))return false;}return true;}
export function boxes(s){if(!s.level.truck)return [{x:s.x,z:s.z,h:s.h,w:s.car.w,l:s.car.l}];let hx=s.x-1.55*Math.sin(s.h),hz=s.z-1.55*Math.cos(s.h);let tx=hx-3.10*Math.sin(s.t),tz=hz-3.10*Math.cos(s.t);return [{x:s.x,z:s.z,h:s.h,w:2.13,l:3.25},{x:tx,z:tz,h:s.t,w:2.36,l:6.20}];}
const footprint=(s,b)=>s.level.ramp?deckCorners(s.level,b):corners(b);
export function clearance(s){return Math.min(...boxes(s).flatMap(b=>footprint(s,b).map(p=>p.z)))-s.level.wall;}
export function state(levelIndex,carIndex){levelIndex=stageIndex(levelIndex);let level=stageAt(levelIndex),car=cars[carIndex],o=level.start;const s={level,levelIndex,car,carIndex,x:o.x,z:o.z,h:o.h,t:o.t??o.h,v:0,gear:'R',bend:false,limit:false,steer:0,dist:0,elapsed:0,quiet:0,status:'running',hit:'',score:0,volume:0,command:'straight',history:[],sampleClock:0,everMoved:false};s.guide=makeGuide(s);return s;}
export function score(s){const dist=Math.max(0,clearance(s)),h=s.level.truck?s.t:s.h;let value=1000*Math.max(0,1-dist/s.level.tol)*(1-Math.min(.25,Math.abs(angle(h))*.62));return Math.round(value);}
export function isParked(s){const last=boxes(s).at(-1),h=last.h;return s.dist<=s.level.tol&&s.dist>0&&Math.abs(last.x)<=s.level.park&&Math.abs(angle(h))<=s.level.align&&(!s.level.truck||Math.abs(angle(s.h-s.t))<.32);}
export function step(s,dt,input){if(s.status!=='running')return s;dt=clamp(dt,0,.03334);s.elapsed+=dt;
 let v=clamp(input.volume||0,0,1),dir=input.direction||0,steerPower=clamp(input.steerPower??v,0,1);s.volume=v;s.command=dir<0?'left':dir>0?'right':'straight';
 const driving=v>.016;s.gear=input.gear==='D'?'D':'R';s.limit=false;
 const sign=s.gear==='D'?-1:1;
 let steerTarget=-dir*(s.level.truck?truckSpec.steer:s.car.steer)*(.2+.8*steerPower);
 steerTarget=bendSteering(s,dir,steerTarget,driving,input.assist!==false);
 if(s.bendExit){dir=0;s.command='straight';}
 const requested=driving?sign*(s.level.truck?truckSpec.speed:s.car.speed)*(sign<0?.68:1)*(.13+.87*Math.pow(v,.85))*(dir&&!s.bend?.46:1):0;
 // Brake to a complete stop before reversing torque; forward uses the same steering linkage.
 const target=s.v*requested<0?0:requested;
 s.braking=!driving||Math.abs(target)<Math.abs(s.v)-.003;
 const brake=s.level.truck?truckSpec.brake:s.car.brake;const speedRate=Math.abs(target)>Math.abs(s.v)?(s.level.truck?1.5:2.9):brake;s.v+=clamp(target-s.v,-speedRate*dt,speedRate*dt);
 if(Math.abs(s.v)<.002)s.v=0;if(!driving)steerTarget=0;if(input.resetSteer&&!s.bend)s.steer=0;s.steer=lerp(s.steer,steerTarget,1-Math.exp(-dt*11));
 const previous={x:s.x,z:s.z,h:s.h,t:s.t};
 let phx=s.x-1.55*Math.sin(s.h),phz=s.z-1.55*Math.cos(s.h);if(s.level.ramp)rollAlong(s,s.v*dt,s.steer);
 else{s.h=angle(s.h+s.v*Math.tan(s.steer)/steeringBase(s.level.truck)*dt);s.x-=s.v*Math.sin(s.h)*dt;s.z-=s.v*Math.cos(s.h)*dt;}
 // Positive wheel steer rotates the nose to the right; the tail initially swings to the left when reversing.
 if(s.level.truck){let hx=s.x-1.55*Math.sin(s.h),hz=s.z-1.55*Math.cos(s.h);s.t=angle(s.t+((hx-phx)*Math.cos(s.t)-(hz-phz)*Math.sin(s.t))/4.7);}
 if(Math.abs(s.v)>.02)s.everMoved=true;s.dist=clearance(s);let bs=boxes(s);
 // The entry end of the training lane is a soft boundary, not an invisible wall crash.
 const end=roadEnd(s.level);
 if(bs.some(b=>footprint(s,b).some(p=>p.z>end-.3))){Object.assign(s,previous);s.v=0;s.dist=clearance(s);bs=boxes(s);s.limit=true;}
 if(s.dist<=0){s.status='crashed';s.hit='撞墙了！';}
 else if(bs.some(b=>footprint(s,b).some(p=>Math.abs(p.x)>s.level.side-.06))){s.status='crashed';s.hit=s.level.ramp?'撞到坡道护栏！':'碰到侧墙了！';}
 else if(bs.some(b=>s.level.obstacles.some(o=>overlap(b,o)))){s.status='crashed';s.hit=s.level.truck?'撞到卸货口护栏！':s.level.obstacles.some(o=>o.pillar&&bs.some(b=>overlap(b,o)))?'碰到立柱了！':s.level.obstacles.some(o=>o.barrier&&bs.some(b=>overlap(b,o)))?'碰到护栏了！':'擦到豪车了！';}
 else if(carHitsGuide(s)){s.status='crashed';s.hit='碰到指挥员了！';}
 else if(s.level.truck&&Math.abs(angle(s.h-s.t))>1.15){s.status='crashed';s.hit='挂车折叠过度！';}
 if(s.status==='running'&&!driving&&Math.abs(s.v)<=.015&&s.gear==='R'&&s.everMoved&&isParked(s)){s.quiet+=dt;if(s.quiet>=1.30){s.status='parked';s.score=score(s);}}else s.quiet=0;
 s.sampleClock+=dt;if(s.sampleClock>=.035||s.status!=='running'){s.sampleClock=0;s.history.push({t:s.elapsed,x:s.x,z:s.z,h:s.h,th:s.t,v:s.v,steer:s.steer,gear:s.gear,braking:s.braking,volume:v,dist:s.dist,command:s.command});while(s.history.length&&s.history[0].t<s.elapsed-2.35)s.history.shift();}
 return s;}

// Geometric reverse trajectory based on the same bicycle/hinge equations as step().
// Points are vehicle rear corners, not a screen-fixed illustration.
export function predictRearPath(s,steer=s.steer,metres=5.4,delta=.18){
 const q={...s};let points=[];const n=Math.ceil(metres/delta-1e-8);
 for(let i=0;i<=n;i++){
  const b=boxes(q).at(-1),sn=Math.sin(b.h),cs=Math.cos(b.h),x=b.x-sn*b.l/2,z=b.z-cs*b.l/2,w=b.w/2+.10;
  if(s.level.ramp){
   const offset=side=>offsetPoint(s.level,b,x-b.x+side*cs*w,z-b.z-side*sn*w);
   points.push({distance:i*delta,center:offset(0),left:offset(-1),right:offset(1),h:b.h});
   const wheel=q.bend?bendSteering(q,0,steer,true,true):steer;
   rollAlong(q,delta,wheel);continue;
  }
  points.push({distance:i*delta,center:{x,z},left:{x:x-cs*w,z:z+sn*w},right:{x:x+cs*w,z:z-sn*w},h:b.h});
  let phx=q.x-1.55*Math.sin(q.h),phz=q.z-1.55*Math.cos(q.h);
  q.h=angle(q.h+delta*Math.tan(steer)/steeringBase(q.level.truck));q.x-=delta*Math.sin(q.h);q.z-=delta*Math.cos(q.h);
  if(q.level.truck){let hx=q.x-1.55*Math.sin(q.h),hz=q.z-1.55*Math.cos(q.h);q.t=angle(q.t+((hx-phx)*Math.cos(q.t)-(hz-phz)*Math.sin(q.t))/4.7);}
 }
 return points;
}
