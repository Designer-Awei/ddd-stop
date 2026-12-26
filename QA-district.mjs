import assert from 'node:assert/strict';
import {stageAt} from './dist/courses.mjs';
import {helixFrame,districtPlan} from './dist/district.mjs';
import {altitude,surface} from './dist/road.mjs';
const N=Number(process.argv[2]||600);
let blocks=0,shafts=0,decks=0,parcels=0;
const styles=new Set(),handed=new Set(),turns=new Set();
const close=(x,y)=>Math.abs(x-y)<.0001;
for(let i=0;i<N;i++){
 const level=stageAt(i),r=level.ramp;
 if(!r&&level.scene!=='roof')continue;
 const p=districtPlan(level);
 assert.deepEqual(p,districtPlan(stageAt(String(i))));
 assert(p.street<0&&p.half*2+p.road===p.pitch);
 for(const block of p.blocks){
  blocks++;
  assert(block.i!==0||block.j!==0);
  for(const a of block.lots){
   styles.add(a.type);
   parcels++;
   assert(a.top>p.street);
   assert(close(a.top,p.street+.18+3.38*a.floors));
   assert(Math.abs(a.x-block.x)+a.w/2<p.half-1);
   assert(Math.abs(a.z-block.z)+a.d/2<p.half-1);
   for(const b of block.lots){
    if(a!==b)assert(Math.abs(a.x-b.x)>(a.w+b.w)*.5||Math.abs(a.z-b.z)>(a.d+b.d)*.5);
   }
  }
 }
 if(!r)continue;
 handed.add(Math.sign(r.k));turns.add(r.turns);
 const frame=helixFrame(level);
 assert(frame.stations.length>=frame.posts);
 const outer=r.radius+level.side+1.35;
 assert(outer<p.half);
 for(let j=0;j<frame.stations.length;j++){
  const b=frame.stations[j];
  decks++;
  assert(b.z<=r.end&&b.z>=r.flat);
  assert(close(altitude(level,b.z),b.mid.y));
  assert(b.mid.y-b.foot>3.9&&b.foot>p.street);
  for(const side of ['inner','outer']){
   const a=b[side];
   if(side==='outer'&&b.cantilever)continue;
   shafts++;
   // The shafts must lie off the drivable strip, inside the floor plate
   // and always directly above a floor or footing at the same world point.
   const radial=Math.hypot(a.x-p.cx,a.z-p.cz);
   assert(radial+.5<outer);
   assert(Math.abs(radial-r.radius)-.54>level.side);
   assert(Math.abs(a.x)>level.side+.58||a.z<-.72||a.z>r.flat+.7,level.id+' pier crosses tangent');
   assert(radial>r.radius*.37+.7,level.id+' shaft hits lift');
   if(b.tier){
    const lower=frame.stations[j-frame.posts][side];
    assert(close(a.x,lower.x)&&close(a.z,lower.z)&&close(b.foot,lower.y));
   }else assert(close(b.foot,-r.height));
  }
 }
 for(const side of [-1,1])for(let k=0;k<300;k++){
  const a=surface(level,side*(level.side+.35),r.end*k/300);
  assert(Math.abs(a.x-p.cx)<p.half&&Math.abs(a.z-p.cz)<p.half);
 }
}
if(N>=100){assert.equal(styles.size,4);assert.equal(handed.size,2);}
if(N>=500)assert.equal(turns.size,5);
console.log({stages:N,blocks,parcels,decks,shafts,turns:turns.size,styles:styles.size,handed:handed.size});
