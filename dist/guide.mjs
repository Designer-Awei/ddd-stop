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
 const end=s.level.truck?24:15,z=Math.min(end-1,Math.max(4,s.z*.62)),x=s.level.side-.77;
 return {x,z,y:0,vy:0,...aimAtBay(s,{x,z}),moving:false,jumpHeld:false,walk:0};
}
export function guideBlocked(s,x,z){const p=s.guide,r=GUIDE_RADIUS,end=s.level.truck?24:15;
 return Math.abs(x)>s.level.side-r||z<r||z>end-r||s.level.obstacles.some(b=>circleHitsBox(x,z,r,b))||boxes(s).some(b=>circleHitsBox(x,z,r,b));
}
export function walkGuide(s,dt,input={}){
 const p=s.guide;if(!p)return;dt=clamp(dt,0,.034);p.yaw=angle(p.yaw+(input.lookX||0));p.pitch=clamp(p.pitch+(input.lookY||0),-.85,.70);
 if(input.jump&&!p.jumpHeld&&p.y<=.001)p.vy=3.55;p.jumpHeld=!!input.jump;
 if(p.y>0||p.vy>0){p.vy-=9.81*dt;p.y=Math.max(0,p.y+p.vy*dt);if(!p.y)p.vy=0;}
 let f=clamp(input.forward||0,-1,1),r=clamp(input.right||0,-1,1),mag=Math.hypot(f,r);if(mag>1){f/=mag;r/=mag;}
 const direction=input.walkYaw??p.yaw;
 let speed=(input.sprint?3.05:1.8)*(p.y>.01?.85:1),sn=Math.sin(direction),cs=Math.cos(direction);
 // camera forward=(sin yaw,cos yaw), screen right=(-cos yaw,+sin yaw).
 let dx=(sn*f-cs*r)*speed*dt,dz=(cs*f+sn*r)*speed*dt,ox=p.x,oz=p.z;
 if(!guideBlocked(s,p.x+dx,p.z))p.x+=dx;
 if(!guideBlocked(s,p.x,p.z+dz))p.z+=dz;
 let delta=Math.hypot(p.x-ox,p.z-oz);p.moving=delta>.0001;p.walk+=delta;
}
export function carHitsGuide(s){let p=s.guide;if(!p)return false;return boxes(s).some(b=>circleHitsBox(p.x,p.z,GUIDE_RADIUS,b));}
