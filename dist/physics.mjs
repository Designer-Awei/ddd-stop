import {makeGuide,carHitsGuide} from './guide.mjs';
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export const lerp=(a,b,t)=>a+(b-a)*t;
export const angle=(a)=>Math.atan2(Math.sin(a),Math.cos(a));
export const levels=[
 {theme:0,name:'贴墙极限',tag:'01 / 基础停车',desc:'闭嘴才是刹车。让车尾停在墙前，越近越高分。',wall:0,side:5.8,start:{x:0,z:9,h:0},tol:.78,align:0.22,park:4.5,obstacles:[],truck:false},
 {theme:1,name:'豪车夹击',tag:'02 / 精准入库',desc:'两边都是豪车，低声微调车尾的位置，进车位后贴墙停车。',wall:0,side:6.6,start:{x:1.1,z:9.7,h:0},tol:.68,align:.24,park:1.35,obstacles:[{x:-2.5,z:2.75,h:0,w:2.04,l:4.65,color:0x23549c},{x:2.5,z:2.75,h:0,w:2.03,l:4.7,color:0xdbc39e}],truck:false},
 {theme:2,name:'半挂地狱',tag:'03 / 长车入位',desc:'车头和车厢的转角不一样。小声转向，保持挂车尾部对准卸货口。',wall:0,side:7.8,start:{x:.55,z:18.6,h:-.09,t:.02},tol:.83,align:.22,park:2.12,obstacles:[{x:-4.15,z:3.9,h:0,w:2.1,l:6.8,color:0x76868f,barrier:true},{x:4.15,z:3.9,h:0,w:2.1,l:6.8,color:0x76868f,barrier:true}],truck:true},
 {theme:0,name:'斜着倒！',tag:'04 / 斜位高手',desc:'从斜角出发，先前进调位或修正方向。挑战离墙 10 厘米。',wall:0,side:5.8,start:{x:-1.25,z:10.8,h:.18},tol:.62,align:.16,park:1.6,obstacles:[],truck:false},
 {theme:1,name:'VIP 零容错',tag:'05 / 窄位挑战',desc:'豪车挪近了一点，车尾偏左。精细转向才能不擦到车。',wall:0,side:6.6,start:{x:-1.15,z:10.1,h:0},tol:.52,align:.18,park:1.18,obstacles:[{x:-2.48,z:2.75,h:0,w:2.04,l:4.65,color:0xaa3972},{x:2.48,z:2.75,h:0,w:2.03,l:4.7,color:0xe7aa45}],truck:false},
 {theme:2,name:'终极大车位',tag:'06 / 半挂大师',desc:'镜像错位，卸货口更严。终极挑战：贴墙但绝不能撞到。',wall:0,side:7.8,start:{x:-.56,z:19.4,h:.10,t:-.03},tol:.66,align:.18,park:1.83,obstacles:[{x:-4.10,z:3.9,h:0,w:2.1,l:6.8,color:0x76868f,barrier:true},{x:4.10,z:3.9,h:0,w:2.1,l:6.8,color:0x76868f,barrier:true}],truck:true}
];
export const cars=[{name:'薄荷小钢炮',price:0,color:0x26c2ad,speed:2.75,brake:7.5,steer:.64,w:1.83,l:4.34,desc:'灵巧 / 容错高'},
 {name:'绯红跑车',price:200,color:0xe62737,speed:3.45,brake:8.3,steer:.59,w:1.93,l:4.72,desc:'爆发 / 刹车强'},
 {name:'奶油复古车',price:420,color:0xffbf51,speed:2.35,brake:6.3,steer:.73,w:1.78,l:4.0,desc:'低速 / 转向灵活'},
 {name:'曜石 GT',price:650,color:0x3745a1,speed:4.0,brake:9.1,steer:.53,w:1.98,l:4.76,desc:'极速 / 挑战反应'}];
export function corners(b){const s=Math.sin(b.h),c=Math.cos(b.h);return [[-b.w/2,-b.l/2],[b.w/2,-b.l/2],[b.w/2,b.l/2],[-b.w/2,b.l/2]].map(([x,z])=>({x:b.x+x*c+z*s,z:b.z-x*s+z*c}));}
export function overlap(a,b){const A=corners(a),B=corners(b);for(const h of [a.h,b.h])for(const k of [0,Math.PI/2]){let x=Math.cos(h+k),z=-Math.sin(h+k);let aa=A.map(p=>p.x*x+p.z*z),bb=B.map(p=>p.x*x+p.z*z);if(Math.max(...aa)<=Math.min(...bb)||Math.max(...bb)<=Math.min(...aa))return false;}return true;}
export function boxes(s){if(!s.level.truck)return [{x:s.x,z:s.z,h:s.h,w:s.car.w,l:s.car.l}];let hx=s.x-1.55*Math.sin(s.h),hz=s.z-1.55*Math.cos(s.h);let tx=hx-3.10*Math.sin(s.t),tz=hz-3.10*Math.cos(s.t);return [{x:s.x,z:s.z,h:s.h,w:2.13,l:3.25},{x:tx,z:tz,h:s.t,w:2.36,l:6.20}];}
export function clearance(s){return Math.min(...boxes(s).flatMap(b=>corners(b).map(p=>p.z)))-s.level.wall;}
export function state(levelIndex,carIndex){let level=levels[levelIndex],car=cars[carIndex],o=level.start;const s={level,levelIndex,car,carIndex,x:o.x,z:o.z,h:o.h,t:o.t??o.h,v:0,gear:'R',limit:false,steer:0,dist:0,elapsed:0,quiet:0,status:'running',hit:'',score:0,volume:0,command:'straight',history:[],sampleClock:0,everMoved:false};s.guide=makeGuide(s);return s;}
export function score(s){const dist=Math.max(0,clearance(s)),h=s.level.truck?s.t:s.h;let value=1000*Math.max(0,1-dist/s.level.tol)*(1-Math.min(.25,Math.abs(angle(h))*.62));return Math.round(value);}
export function isParked(s){const last=boxes(s).at(-1),h=last.h;return s.dist<=s.level.tol&&s.dist>0&&Math.abs(last.x)<=s.level.park&&Math.abs(angle(h))<=s.level.align&&(!s.level.truck||Math.abs(angle(s.h-s.t))<.32);}
export function step(s,dt,input){if(s.status!=='running')return s;dt=clamp(dt,0,.03334);s.elapsed+=dt;
 let v=clamp(input.volume||0,0,1),dir=input.direction||0,steerPower=clamp(input.steerPower??v,0,1);s.volume=v;s.command=dir<0?'left':dir>0?'right':'straight';
 const driving=v>.016;s.gear=input.gear==='D'?'D':'R';s.limit=false;
 const sign=s.gear==='D'?-1:1;
 const requested=driving?sign*(s.level.truck?2.25:s.car.speed)*(sign<0?.68:1)*(.13+.87*Math.pow(v,.85))*(dir?.46:1):0;
 // Brake to a complete stop before reversing torque; forward uses the same steering linkage.
 const target=s.v*requested<0?0:requested;
 s.braking=!driving||Math.abs(target)<Math.abs(s.v)-.003;
 const brake=s.level.truck?5.2:s.car.brake;const speedRate=Math.abs(target)>Math.abs(s.v)?(s.level.truck?1.5:2.9):brake;s.v+=clamp(target-s.v,-speedRate*dt,speedRate*dt);
 if(Math.abs(s.v)<.002)s.v=0;let steerTarget=-dir*(s.level.truck?.52:s.car.steer)*(.2+.8*steerPower);if(!driving)steerTarget=0;if(input.resetSteer)s.steer=0;s.steer=lerp(s.steer,steerTarget,1-Math.exp(-dt*11));
 const previous={x:s.x,z:s.z,h:s.h,t:s.t};
 let phx=s.x-1.55*Math.sin(s.h),phz=s.z-1.55*Math.cos(s.h);s.h=angle(s.h+s.v*Math.tan(s.steer)/(s.level.truck?2.35:2.64)*dt);s.x-=s.v*Math.sin(s.h)*dt;s.z-=s.v*Math.cos(s.h)*dt;
 // Positive wheel steer rotates the nose to the right; the tail initially swings to the left when reversing.
 if(s.level.truck){let hx=s.x-1.55*Math.sin(s.h),hz=s.z-1.55*Math.cos(s.h);s.t=angle(s.t+((hx-phx)*Math.cos(s.t)-(hz-phz)*Math.sin(s.t))/4.7);}
 if(Math.abs(s.v)>.02)s.everMoved=true;s.dist=clearance(s);let bs=boxes(s);
 // The entry end of the training lane is a soft boundary, not an invisible wall crash.
 const end=s.level.truck?24:15;
 if(bs.some(b=>corners(b).some(p=>p.z>end-.3))){Object.assign(s,previous);s.v=0;s.dist=clearance(s);bs=boxes(s);s.limit=true;}
 if(s.dist<=0){s.status='crashed';s.hit='撞墙了！';}
 else if(bs.some(b=>corners(b).some(p=>Math.abs(p.x)>s.level.side-.06))){s.status='crashed';s.hit='碰到侧墙了！';}
 else if(bs.some(b=>s.level.obstacles.some(o=>overlap(b,o)))){s.status='crashed';s.hit=s.level.truck?'撞到卸货口护栏！':'擦到豪车了！';}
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
  points.push({distance:i*delta,center:{x,z},left:{x:x-cs*w,z:z+sn*w},right:{x:x+cs*w,z:z-sn*w},h:b.h});
  let phx=q.x-1.55*Math.sin(q.h),phz=q.z-1.55*Math.cos(q.h);
  q.h=angle(q.h+delta*Math.tan(steer)/(q.level.truck?2.35:2.64));q.x-=delta*Math.sin(q.h);q.z-=delta*Math.cos(q.h);
  if(q.level.truck){let hx=q.x-1.55*Math.sin(q.h),hz=q.z-1.55*Math.cos(q.h);q.t=angle(q.t+((hx-phx)*Math.cos(q.t)-(hz-phz)*Math.sin(q.t))/4.7);}
 }
 return points;
}
