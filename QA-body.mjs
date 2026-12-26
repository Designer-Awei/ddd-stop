// Measure the actual rendered shell, including any hidden parts poking through it.
// A software depth scan in the yz plane checks both sides at 5 mm spacing.
import assert from 'node:assert/strict';
import * as T from './dist/vendor/three.module.min.js';
import {cars} from './dist/physics.mjs';
import {makeCar} from './dist/vehicle.mjs';
globalThis.document={createElement(){return {getContext(){return {fillRect(){},fillText(){}};}};}};
const spec=cars[1],model=makeCar(spec,1);
model.updateMatrixWorld(true);
const spacing=.005,W=383,H=127,Y=.16,Z=-.955;
const surfaces=[-1,1].map(side=>({side,outer:new Float32Array(W*H),paint:new Float32Array(W*H),colour:new Uint32Array(W*H)}));
let triangleCount=0;
const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
model.traverse(obj=>{
 if(!obj.isMesh)return;
 const g=obj.geometry,p=g.attributes.position,i=g.getIndex(),rgb=obj.material.color.getHex();
 const position=(v,n)=>v.fromBufferAttribute(p,i?i.getX(n):n).applyMatrix4(obj.matrixWorld);
 for(let n=0;n<(i?.count??p.count);n+=3){
  position(a,n);position(b,n+1);position(c,n+2);triangleCount++;
  const v0=Math.max(0,Math.ceil((Math.min(a.y,b.y,c.y)-Y)/spacing));
  const v1=Math.min(H-1,Math.floor((Math.max(a.y,b.y,c.y)-Y)/spacing));
  const u0=Math.max(0,Math.ceil((Math.min(a.z,b.z,c.z)-Z)/spacing));
  const u1=Math.min(W-1,Math.floor((Math.max(a.z,b.z,c.z)-Z)/spacing));
  if(u1<u0||v1<v0)continue;
  const dy=b.y-a.y,dz=b.z-a.z,ey=c.y-a.y,ez=c.z-a.z;
  const det=dy*ez-dz*ey;
  if(Math.abs(det)<1e-11)continue;
  for(let v=v0;v<=v1;v++)for(let u=u0;u<=u1;u++){
   const y=Y+spacing*v-a.y,z=Z+spacing*u-a.z;
   const l=(y*ez-z*ey)/det,m=(z*dy-y*dz)/det;
   if(Math.min(l,m,1-l-m)<-1e-6)continue;
   const x=a.x+(b.x-a.x)*l+(c.x-a.x)*m;
   const k=v*W+u,slot=surfaces[x<0?0:1],d=Math.abs(x);
   if(d>slot.outer[k]){slot.outer[k]=d;slot.colour[k]=rgb;}
   if(rgb===spec.color&&d>slot.paint[k])slot.paint[k]=d;
  }
 }
});
const index=(z,y)=>Math.round((y-Y)/spacing)*W+Math.round((z-Z)/spacing);
let checks=0,overlap=0,bad=[],asymmetry=0;
for(const s of surfaces){
 for(let v=0;v<H;v++)for(let u=0;u<W;u++){
  const k=v*W+u,y=Y+spacing*v,z=Z+spacing*u;
  if(z<-.93||z>.93||y<.17||y>.685)continue;
  // Test the cabin lining even near shut lines and wheel returns.
  if(s.colour[k]===0x05111f)overlap++;
  const longitudinal=z/(spec.l/2);
  const q=(longitudinal+.213)/.510;
  const hem=.219+.115*Math.max(0,1-q)**2.24+.028*Math.max(0,q)**8;
  // Stay inside the moving door perimeter (exclude hem, handle and seals).
  if(q<.035||q>.965||y<hem+.014||y>.661)continue;
  checks++;
  if(s.outer[k]<.68||s.colour[k]!==spec.color){
   if(bad.length<6)bad.push({side:s.side,y,z,rgb:s.colour[k].toString(16)});
  }
  asymmetry=Math.max(asymmetry,Math.abs(surfaces[0].outer[k]-surfaces[1].outer[k]));
 }
}
assert.equal(overlap,0,'visible cabin liner below belt line, samples='+overlap);
assert.deepEqual(bad,[],'door is obscured or open: '+JSON.stringify(bad));
assert.ok(asymmetry<.001,'door symmetry exceeds 1mm');
const p=surfaces[0].paint;
const waist=p[index(0,.675)]-p[index(0,.395)];
const shoulder=p[index(-.865,.665)]-p[index(0,.395)];
assert.ok(waist>.045 && shoulder>.085,'side relief has been flattened');

// Above the door scan both shut lines must pass over their own shoulder.
// A curve accidentally ending on the opposite window can look correct
// from one side while piercing the cabin on the other.
const joints=[];
model.traverse(o=>{
 if(!o.isMesh||o.material.color.getHex()!==0x0a0e16)return;
 const positions=o.geometry.attributes.position;
 for(let i=0;i<positions.count;i++){
  joints.push(new T.Vector3().fromBufferAttribute(positions,i).applyMatrix4(o.matrixWorld));
 }
});
const reach=[];
for(const side of [-1,1]){
 for(const station of [-.359,.381]){
  const seam=joints.filter(v=>v.y>.741&&Math.abs(v.z-station*spec.l/2)<.005&&side*v.x>.58);
  const x=seam.map(v=>side*v.x);
  // The canted glass starts at about 760 mm. Check the intervening
  // vertices too so that two disconnected ends cannot pass on span alone.
  const span=Math.max(...x)-Math.min(...x);
  assert.ok(Math.min(...x)>.74&&Math.max(...x)<spec.w/2,'door seam leaves its own shoulder');
  for(let target=.76;target<=.9;target+=.01){
   assert.ok(x.some(k=>Math.abs(k-target)<.012),'discontinuous shoulder seam at '+[side,station,target]);
  }
  reach.push(Math.round(1000*span));
 }
 const hub=model.userData.wheels.find(w=>!w.front&&w.hub.position.x*side>0);
 const centre=hub.hub.position;
 const end=joints.filter(v=>v.x*side>.86&&v.z<centre.z&&v.y>.533&&v.y<.547);
 assert.ok(end.some(v=>Math.abs(Math.hypot(v.z-centre.z,v.y-centre.y)-hub.radius-.049)<.004),
  'rear bumper seam stops short of the wheel arch on side '+side);
}
assert.deepEqual(reach.slice(0,2),reach.slice(2),'shoulder seams are not mirrored');
console.log(JSON.stringify({triangleCount,doorSamples:checks,exposedLiner:overlap,maximumAsymmetryMM:+(asymmetry*1000).toFixed(3),waistDepthMM:Math.round(waist*1000),shoulderOffsetMM:Math.round(shoulder*1000),shoulderSeamsMM:reach,bumperJoints:2}));
