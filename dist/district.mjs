// Site plans use metres. The parking slab at the finish is y=0.
// Independent streams keep pavement, distant lots and structure from changing a route.
import {surface,altitude} from './road.mjs';
export function stream(seed){
 let n=seed>>>0;
 return ()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);
}
const TAU=2*Math.PI;
export function districtPlan(level){
 const ramp=level.ramp,rand=stream(level.scenery^0x932cfb);
 const cx=ramp?1/ramp.k:0,cz=ramp?ramp.flat:7;
 const storey=ramp?ramp.height:3.46;
 const street=-(level.floor-1)*storey-.22;
 const half=ramp?Math.ceil(Math.hypot(ramp.radius+level.side+.88,cz+.77))+1:16;
 const road=10+(level.scenery%4)*.5;
 const pitch=half*2+road;
 const anchor=rand()<.5?0:1,blocks=[];
 // Each slab is on one city parcel. The central lot is reserved, including
 // the tangent of the ramp, the stop wall and all pier footings.
 for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
  const d=Math.max(Math.abs(i),Math.abs(j));
  if(!d||Math.abs(i)+Math.abs(j)>5)continue;
  const x=i*pitch,z=j*pitch,b=half-1.5;
  const seed=Math.floor(rand()*0x7fffffff),r=stream(seed);
  const lots=[];
  const axis=Math.abs(i)>Math.abs(j)?1:0;
  // Lower neighbours alternate with a taller, offset second row.
  const landmark=d>1&&r()<.32||d===1&&axis===anchor&&i*j===0;
  const h=level.floor;
  let floors=landmark?Math.ceil(h*storey/3.38+3+r()*13):
    Math.floor(2+r()*(d===1?.97:1.25)*h*storey/3.38);
  if(d>1&&r()<.42)floors+=5+Math.trunc(r()*10);
  const split=d<3&&!landmark&&r()<.58;
  const useLightCourt=d===1&&i*j!==0&&r()<.31;
  if(useLightCourt)floors=Math.min(floors,3);
  const section=split?b:2*b;
  for(let k=0;k<1+Number(split);k++){
   const w=Math.floor((section-1)*(landmark?.83:.66+r()*.3));
   const l=Math.floor((2*b-1)*(landmark?.79:.55+r()*.4));
   const dx=(split?(k-.5)*b:0)+(r()-.5)*(section-w-1);
   const dz=(r()-.5)*(2*b-l-1);
   const count=k?Math.max(2,Math.round(floors*(.5+r()*.76))):floors;
   const type=landmark?r()<.55?2:0:Math.floor(r()*4);
   const top=street+.18+count*3.38;
   lots.push({x:x+(axis?dx:dz),z:z+(axis?dz:dx),w:axis?w:l,d:axis?l:w,
    top,floors:count,type,seed:Math.floor(r()*1000000),landmark});
  }
  blocks.push({i,j,x,z,near:d===1,band:d,seed,lots});
 }
 return {cx,cz,street,storey,half,road,pitch,blocks};
}

export function helixFrame(level){
 const r=level.ramp,dir=Math.sign(r.k),s=level.side;
 const span=TAU*r.radius,posts=Math.max(10,Math.round(span/5.8));
 const pitch=span/posts,stations=[];
 // Upper and lower beams share a radial station. A beam belongs to the
 // slab it carries, so sectioning away a slab removes its own supports too.
 for(let i=0;(i+.5)*pitch<r.end-r.flat;i++){
  const phase=(i%posts+.5)*pitch,tier=Math.floor(i/posts);
  const z=r.flat+phase+tier*span;
  const mid=surface(level,0,z),inner=surface(level,dir*(s+.62),z);
  const outer=surface(level,-dir*(s+.62),z);
  // At the tangential exit the outside support would cut through the bay.
  const cantilever=outer.z<r.flat+1.1&&outer.z>-1.4&&Math.abs(outer.x)<s+1.1;
  const foot=tier?altitude(level,z-span):-r.height;
  stations.push({z,mid,inner,outer,tier,foot,cantilever});
 }
 return {span,posts,stations};
}
