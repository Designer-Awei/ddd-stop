// Local coordinates on a deck. z measures metres along the reference line
// from the stop wall, x is the cross-track offset and h the relative yaw.
// Keeping z unwrapped distinguishes different storeys at the same world X/Z.
// Effective lengths of the game's steering model in metres. The rendering
// meshes have independent axle positions, so use the model for comparisons.
export const steeringBase=truck=>truck?2.35:2.64;
export const roadEnd=level=>level.ramp?.end??(level.truck?24:15);
export function roadYaw(level,z){
 const r=level.ramp;
 return r?Math.max(0,z-r.flat)*r.k:0;
}
export function roadGrade(level,z){
 const r=level.ramp;
 return r?r.grade*Math.min(1,Math.max(0,z-r.flat)/r.ease):0;
}
export function altitude(level,z){
 const r=level.ramp;
 if(!r||z<=r.flat)return 0;
 const t=z-r.flat;
 return r.grade*(t<r.ease?t*t/(2*r.ease):t-.5*r.ease);
}
export function surface(level,x,z,y=0){
 const a=roadYaw(level,z);
 if(!a)return {x,y,z,h:0};
 const {k,flat}=level.ramp;
 return {x:(1-Math.cos(a))/k+x*Math.cos(a),y:y+altitude(level,z),
  z:flat+(1/k-x)*Math.sin(a),h:a};
}
export function carPose(level,b){
 const p=surface(level,b.x,b.z);
 if(!level.ramp)return {...p,h:b.h,pitch:0,roll:0};
 const scale=1-(b.z>level.ramp.flat?level.ramp.k*b.x:0);
 const slope=roadGrade(level,b.z)/Math.max(.1,scale);
 return {...p,h:p.h+b.h,pitch:-Math.atan(slope*Math.cos(b.h)),roll:-Math.atan(slope*Math.sin(b.h))};
}
// Map a rigid straight tangent offset back onto the local deck. This makes
// the outside corners sweep a wider path than the axles on a tight bend.
export function offsetPoint(level,anchor,dx,dz){
 const x=anchor.x+dx,z=anchor.z+dz,r=level.ramp;
 if(!r||Math.max(anchor.z,z)<=r.flat)return {x,z};
 const start=Math.max(anchor.z,r.flat),k=r.k;
 const along=anchor.z>=r.flat?dz:z-r.flat;
 const d=1-k*x,a=Math.atan2(k*along,d);
 const u=start+a/k;
 if(u<r.flat){
  const yaw=k*(start-r.flat);
  return {x:(1-Math.cos(yaw))/k+x*Math.cos(yaw)+along*Math.sin(yaw),
   z:r.flat+Math.sin(yaw)*(1/k-x)+along*Math.cos(yaw)};
 }
 return {x:(1-Math.hypot(d,k*along))/k,z:u};
}
export function deckCorners(level,b){
 const sn=Math.sin(b.h),cs=Math.cos(b.h);
 return [[-b.w/2,-b.l/2],[b.w/2,-b.l/2],[b.w/2,b.l/2],[-b.w/2,b.l/2]].map(([x,z])=>offsetPoint(level,b,x*cs+z*sn,-x*sn+z*cs));
}
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
// Signed metres of wheel travel. Same integrator for collision and trajectory.
export function rollAlong(s,travel,steer){
 const r=s.level.ramp;
 const k=s.z>r.flat?r.k:0,grade=roadGrade(s.level,s.z);
 const scale=Math.max(.2,Math.hypot(1-k*s.x,grade));
 const dh=travel*Math.tan(steer)/steeringBase(false);
 const mid=s.h+.5*(dh+k*travel*Math.cos(s.h)/scale);
 const z=s.z-travel*Math.cos(mid)/scale;
 s.x-=travel*Math.sin(mid);
 s.h=angle(s.h+dh+roadYaw(s.level,s.z)-roadYaw(s.level,z));
 s.z=z;
}
export const rampTurn=ramp=>-Math.sign(ramp.k);
export function bendSteering(s,dir,steerTarget,driving,assist){
 const r=s.level.ramp;
 if(!r)return steerTarget;
 const correct=rampTurn(r),onRamp=s.z>r.flat;
 if(s.gear!=='R'||!assist||dir===-correct){s.bend=false;s.bendExit=false;return steerTarget;}
 // A held arrow (or the tail of a spoken turn) may span the landing.
 // Unwind that same gesture on the straight. New turns remain fully manual.
 if(!dir||onRamp)s.bendExit=false;
 if(s.bend&&s.z<r.flat-.55){
  s.bend=false;s.bendExit=dir===correct;
 }
 if(s.bendExit)return 0;
 if(onRamp&&dir===correct&&driving)s.bend=true;
 // The driver chooses the turn and always controls the throttle. A wrong
 // direction or manual reset releases tracking. No throttle means no motion.
 if(!s.bend||!driving)return steerTarget;
 const k=onRamp?r.k:0;
 const desired=-k*Math.cos(s.h)/Math.max(.3,1-k*s.x)+.14*s.x-.86*s.h;
 return Math.max(-s.car.steer,Math.min(s.car.steer,Math.atan(steeringBase(false)*desired)));
}
