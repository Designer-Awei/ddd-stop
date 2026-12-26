import {surface,roadYaw,roadEnd} from './road.mjs';
// Pedestrian simulation (metres, seconds). Circle vs oriented rectangles.
import {boxes,corners,clamp,angle} from './physics.mjs';
export const GUIDE_RADIUS=.33, EYE_HEIGHT=1.60;
export function circleHitsBox(x,z,r,b){const dx=x-b.x,dz=z-b.z,c=Math.cos(b.h),s=Math.sin(b.h);
 const u=dx*c-dz*s,v=dx*s+dz*c,eu=u-clamp(u,-b.w/2,b.w/2),ev=v-clamp(v,-b.l/2,b.l/2);
 return eu*eu+ev*ev<r*r;
}
// Bisect the visible bearings of the nose and bay. Centre-to-centre aiming
// clipped the tractor cab and the front corner of cars in offset starts.
export function aimAtBay(s,{x,z}){
 if(s.level.ramp){
  const a=surface(s.level,x,z),b=surface(s.level,s.x,s.z);
  return {yaw:Math.atan2(b.x-a.x,b.z-a.z),pitch:-.16,fov:124};
 }
 const points=boxes(s).flatMap(corners);
 const ref=Math.atan2(s.x-x,s.z-z);
 points.push({x:0,z:s.level.wall});
 const bearings=points.map(p=>angle(Math.atan2(p.x-x,p.z-z)-ref));
 const low=Math.min(...bearings),high=Math.max(...bearings);
 const half=Math.min(1.15,(high-low)/2);
 return {yaw:angle(ref+(low+high)/2),pitch:-.045,
  fov:Math.max(s.level.truck?120:113,360/Math.PI*Math.atan(Math.tan(half)/.86))};
}
export function makeGuide(s){
 const end=roadEnd(s.level),r=s.level.ramp;
 const isTight=s.level.scene==='alley';
 const z=r?s.z-3.9:Math.min(end-1,Math.max(4,s.z*.62));
 let x=r?-Math.sign(r.k)*(s.level.side-.45):s.level.side-.77;
 if(s.level.scene==='basement'){
  // Watch from the lane side of the columns, with a clear line of sight to
  // the approaching car. Do not put the observer between the wall and a post.
  for(const d of [s.x<0?1:-1,s.x<0?-1:1]){
   x=d*(s.level.side-2.51);
   for(const v of [.745,.79,.84,.88]){
    const at=s.z*v;
    if(s.level.obstacles.some(o=>circleHitsBox(x,at,GUIDE_RADIUS+.06,o)))continue;
    return {x,z:at,y:0,vy:0,...aimAtBay(s,{x,z:at}),moving:false,jumpHeld:false,walk:0};
   }
  }
 }
 if(isTight){
  x=(s.level.side-.45)*(s.x<0?1:-1);
  // Start in a wider gap between the two chicanes.
  for(const pos of [8.15,7.4,3.62,6.5,2.9]){
   if(s.level.obstacles.some(o=>circleHitsBox(x,pos,GUIDE_RADIUS,o)))continue;
   return {x,z:pos,y:0,vy:0,...aimAtBay(s,{x,z:pos}),moving:false,jumpHeld:false,walk:0};
  }
 }
 return {x,z,y:0,vy:0,...aimAtBay(s,{x,z}),moving:false,jumpHeld:false,walk:0};
}
export function guideBlocked(s,x,z){const p=s.guide,r=GUIDE_RADIUS,end=roadEnd(s.level);
 return Math.abs(x)>s.level.side-r||z<r||z>end-r||s.level.obstacles.some(b=>circleHitsBox(x,z,r,b))||boxes(s).some(b=>circleHitsBox(x,z,r,b));
}
export function walkGuide(s,dt,input={}){
 const p=s.guide;if(!p)return;dt=clamp(dt,0,.034);p.yaw=angle(p.yaw+(input.lookX||0));p.pitch=clamp(p.pitch+(input.lookY||0),-.85,.70);
 if(input.jump&&!p.jumpHeld&&p.y<=.001)p.vy=3.55;p.jumpHeld=!!input.jump;
 if(p.y>0||p.vy>0){p.vy-=9.81*dt;p.y=Math.max(0,p.y+p.vy*dt);if(!p.y)p.vy=0;}
 let f=clamp(input.forward||0,-1,1),r=clamp(input.right||0,-1,1),mag=Math.hypot(f,r);if(mag>1){f/=mag;r/=mag;}
 const direction=(input.walkYaw??p.yaw)-roadYaw(s.level,p.z);
 let speed=(input.sprint?3.05:1.8)*(p.y>.01?.85:1),sn=Math.sin(direction),cs=Math.cos(direction);
 // camera forward=(sin yaw,cos yaw), screen right=(-cos yaw,+sin yaw).
 let dx=(sn*f-cs*r)*speed*dt,dz=(cs*f+sn*r)*speed*dt,ox=p.x,oz=p.z;
 if(s.level.ramp&&p.z>s.level.ramp.flat)dz/=Math.max(.35,1-s.level.ramp.k*p.x);
 if(!guideBlocked(s,p.x+dx,p.z))p.x+=dx;
 if(!guideBlocked(s,p.x,p.z+dz))p.z+=dz;
 let delta=Math.hypot(p.x-ox,p.z-oz);p.moving=delta>.0001;p.walk+=delta;
}
export function carHitsGuide(s){let p=s.guide;if(!p)return false;return boxes(s).some(b=>circleHitsBox(p.x,p.z,GUIDE_RADIUS,b));}
