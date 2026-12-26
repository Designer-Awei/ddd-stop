import {stageAt} from './dist/courses.mjs';
const levels=Array.from({length:6},(_,i)=>stageAt(i));
// V8 model, lighting, static geometry and opening-camera regressions.
import assert from 'node:assert/strict';
import * as T from './dist/vendor/three.module.min.js';
import {makeCar,makeTruck,createDriveLamps} from './dist/vehicle.mjs';
import {batchScenery} from './dist/scenery.mjs';
import {cars,state,boxes,corners,step} from './dist/physics.mjs';
import {ParkingRender} from './dist/render.mjs';

const ctx={createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}},
 fillRect(){},fillText(){},save(){},restore(){},putImageData(){},createImageData(w,h){return {data:new Uint8ClampedArray(4*w*h)};}};
globalThis.document={createElement(){return {getContext:()=>ctx};}};
const lamps=createDriveLamps();
function colours(model){
 const values=new Set();
 model.traverse(o=>{if(o.material)values.add(o.material.color.getHex())});
 return values;
}
const parked=makeCar(cars[1],1),stationary=colours(parked);
let lampStates=0;
for(let i=0;i<5;i++){
 const active=i===4?makeTruck().trailer:makeCar(cars[i],i);
 lamps.attach(active);
 for(const brake of [true,false])for(const reverse of [false,true]){
  lamps.update(brake,reverse);
  const coloursNow=colours(active);
  assert.ok(coloursNow.has(brake?0xff3a32:0xcb1625),'stop lamp, vehicle '+i);
  assert.ok(coloursNow.has(reverse?0xf0fcff:0x455569),'reverse light, vehicle '+i);
  assert.deepEqual(colours(parked),stationary,'parked car reacts to player input');
  assert.equal(lamps.update(brake,reverse),false,'unchanged lamps should not request a redraw');
  lampStates++;
 }
}
const rollout=state(0,1);
for(let i=0;i<44;i++)step(rollout,1/90,{volume:.8,gear:'R'});
assert.equal(rollout.braking,false);
for(let i=0;i<8;i++)step(rollout,1/90,{volume:0,gear:'R'});
assert.equal(rollout.braking,true);
assert.equal(rollout.history.at(-1).braking,true);
assert.ok(rollout.history.some(f=>f.braking===false));
function meshStats(o){
 let faces=0,bytes=0;
 o.traverse(m=>{
  if(!m.isMesh)return;
  const g=m.geometry,n=g.attributes.position.count;
  assert.ok(g.attributes.position.array.every(Number.isFinite),'invalid vertex');
  if(g.index)assert.ok(g.index.array.every(i=>i<n),'out of range index');
  faces+=(g.index?.count??n)/3;
  bytes+=(g.index?.array.byteLength??0)+Object.values(g.attributes).reduce((z,a)=>z+a.array.byteLength,0);
 });
 return {faces,bytes};
}
const obstacles=new T.Group();
const neighbour=makeCar(cars[2],2);
parked.position.set(-2.5,0,2.75);neighbour.position.set(2.5,0,2.75);
obstacles.add(parked,neighbour);
const before=meshStats(obstacles);
const bounds=new T.Box3().setFromObject(obstacles,true);
batchScenery(obstacles);
const after=meshStats(obstacles);
const newBounds=new T.Box3().setFromObject(obstacles,true);
assert.ok(bounds.min.distanceTo(newBounds.min)<.0001&&bounds.max.distanceTo(newBounds.max)<.0001);
assert.equal(before.faces,after.faces);
const expanded=after.faces*3*32;
assert.ok(after.bytes<expanded*.55,'lost geometry sharing when batching');
let frustumSamples=0;
for(let level=0;level<levels.length;level++)for(let car=0;car<cars.length;car++){
 const s=state(level,car),g=s.guide;
 for(const aspect of [4/3,16/10,16/9,21/9]){
  const fov=Math.max(48,Math.min(116,2*Math.atan(Math.tan(g.fov*Math.PI/360)/aspect)*180/Math.PI));
  const camera=new T.PerspectiveCamera(fov,aspect,.1,120);
  camera.position.set(g.x,1.6,g.z);
  camera.lookAt(g.x+Math.sin(g.yaw),1.6+Math.tan(g.pitch),g.z+Math.cos(g.yaw));
  camera.updateMatrixWorld(true);
  for(const p of [...boxes(s).flatMap(corners),{x:0,z:s.level.wall}]){
   const q=new T.Vector3(p.x,.7,p.z).project(camera);
   assert.ok(Math.abs(q.x)<.99 && Math.abs(q.y)<.99,'opening frame crop: level '+level+' vehicle '+car);
   frustumSamples++;
  }
 }
}
const render=Object.create(ParkingRender.prototype);
render.renderer={shadowMap:{},setRenderTarget(){},render(){}};
render.width=1280;render.height=760;render.setupShowroom();
render.drawShowroom(1,.016,0,true);
render.renderer.shadowMap.needsUpdate=false;
render.snapAngle=true;
render.drawShowroom(1,.016,Math.PI*.75);
assert.equal(render.renderer.shadowMap.needsUpdate,true);
assert.ok(Math.abs(render.showroomCar.rotation.y+Math.PI*.75)<1e-8);
console.log(JSON.stringify({lampStates,replayBrake:true,frustumSamples,instantShadow:true,parkedTriangles:after.faces,expandedBytes:expanded,indexedBytes:after.bytes}));
