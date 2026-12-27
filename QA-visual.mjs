import {stageAt} from './dist/courses.mjs';
const levels=Array.from({length:6},(_,i)=>stageAt(i));
// V8 model, lighting, static geometry and opening-camera regressions.
import assert from 'node:assert/strict';
import * as T from './dist/vendor/three.module.min.js';
import {makeCar,makeTruck,createDriveLamps} from './dist/vehicle.mjs';
import {buildBarrier,setCutaway} from './dist/buildings.mjs';
import {batchScenery} from './dist/scenery.mjs';
import {Cockpit} from './dist/cockpit.mjs';
import {surface} from './dist/road.mjs';
import {cars,state,boxes,corners,step,predictRearPath} from './dist/physics.mjs';
import {ParkingRender} from './dist/render.mjs';

const ctx={clearRect(){},arc(){},ellipse(){},stroke(){},beginPath(){},moveTo(){},lineTo(){},fill(){},createLinearGradient(){return {addColorStop(){}}},createRadialGradient(){return {addColorStop(){}}},
 fillRect(){},fillText(){},save(){},restore(){},putImageData(){},createImageData(w,h){return {data:new Uint8ClampedArray(4*w*h)};}};
globalThis.document={createElement(){return {getContext:()=>ctx};}};
// Verify visible guide bars against the same world-space prediction used
// by physics. Exercise turns, grades, trailer articulation and repeated resizes.
const cockpit=new Cockpit(new T.Scene());
assert.equal(cockpit.groundGuides.children.length,3);
let bars=0;
for(let i=0;i<49;i++)for(const steer of [-.57,0,.57]){
 const vehicle=state(i,i%cars.length);
 vehicle.steer=steer;
 cockpit.pose(vehicle,vehicle,[320/568,1.333,844/390][i%3]);
 const points=predictRearPath(vehicle,steer);
 const expected=[[],[],[]];
 const segment=(zone,a,b)=>{
  const u=surface(vehicle.level,a.x,a.z),v=surface(vehicle.level,b.x,b.z);
  if(Math.hypot(v.x-u.x,v.y-u.y,v.z-u.z)>.01&&Math.min(a.z,b.z)>.065&&
     Math.max(Math.abs(a.x),Math.abs(b.x))<vehicle.level.side)expected[zone].push([u,v]);
 };
 for(let j=0;j<30;j++)for(const side of ['left','right'])segment(j<5?0:j<12?1:2,points[j][side],points[j+1][side]);
 for(const [z,k] of [4,10,21].entries())segment(z,points[k].left,points[k].right);
 for(const [zone,list] of cockpit.lines.entries()){
  assert.ok(list.isInstancedMesh&&list.count<=list.instanceMatrix.count);
  assert.equal(list.count,expected[zone].length);
  for(const [id,pair] of expected[zone].entries()){
   const m=new T.Matrix4();list.getMatrixAt(id,m);
   pair.forEach(({x,y,z},end)=>{
    const point=new T.Vector3(0,0,end-.5).applyMatrix4(m);
    assert.ok(point.distanceTo(new T.Vector3(x,y+.042,z))<.00002);
   });
   bars++;
  }
 }
}
assert.ok(bars>5000);
// The coloured bands share a batch, while the original materials, roughness
// and world-space collision shape must survive baking without NaNs.
const tintGroup=new T.Group(),tints=[0x115599,0xce4519,0xb1cedb];
const originals=tints.map((color,i)=>{
 const m=new T.MeshStandardMaterial({color,roughness:i<2?.6:.7});
 tintGroup.add(new T.Mesh(new T.BoxGeometry(),m));return m;
});
assert.equal(batchScenery(tintGroup),2);
assert.deepEqual(originals.map(m=>m.color.getHex()),tints);
const colors=tintGroup.children[0].geometry.attributes.color;
for(let i=0;i<2;i++)assert.ok(Math.abs(colors.getX(i*24)-originals[i].color.r)<.00001);
// Simulate a sparse rail batch across three deck sections. One material
// appears only on the upper storey and must disappear completely.
const decks=new T.Group(),ramp={ramp:{radius:10}},parts={cutaways:[],decks};
for(const [start,c] of [[0,1],[22,1],[45,1],[45,2]]){
 const mesh=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:c/2}));
 mesh.userData.deckStart=start;decks.add(mesh);
}
assert.equal(batchScenery(decks),2);
for(const [z,chase,expected] of [[0,true,[72,0]],[14,true,[108,36]],[-20,true,[36,0]],[0,false,[108,36]]]){
 setCutaway(parts,ramp,z,chase);
 assert.deepEqual(decks.children.map(m=>m.geometry.drawRange.count),expected);
 assert.deepEqual(decks.children.map(m=>m.visible),expected.map(n=>n>0));
}
const load=T.TextureLoader.prototype.load;
T.TextureLoader.prototype.load=()=>new T.Texture();
let barriers=0;
for(let index=0;index<144;index++){
 const stage=stageAt(index);
 for(const b of stage.obstacles.filter(v=>v.barrier)){
  const fixture=buildBarrier(b,stage);
  // Drop the translucent ground-contact shadow before measuring the solid.
  for(const m of [...fixture.children])if(m.material.transparent)m.removeFromParent();
  meshStats(fixture);batchScenery(fixture);meshStats(fixture);
  const bounds=new T.Box3().setFromObject(fixture,true);
  for(const dir of [-1,1]){
   const pt=dir<0?bounds.min:bounds.max;
   assert.ok(Math.abs(pt.x-dir*b.w/2)<.00001&&Math.abs(pt.z-dir*b.l/2)<.00001);
  }
  barriers++;
 }
}
assert.ok(barriers>20);
T.TextureLoader.prototype.load=load;
const lamps=createDriveLamps();
function colours(model){
 const values=new Set();
 model.traverse(o=>{if(o.material)values.add(o.material.color.getHex())});
 return values;
}
const parked=makeCar(cars[1],1),stationary=colours(parked);
let lampStates=0;
for(let i=0;i<=cars.length;i++){
 const active=i===cars.length?makeTruck().trailer:makeCar(cars[i],i);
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
const detailCounts=[];
for(const [i,car] of cars.entries()){
 const hero=makeCar(car,i),parkedCar=makeCar(car,i,true);
 const a=meshStats(hero),b=meshStats(parkedCar);
 const x=new T.Box3().setFromObject(hero,true),y=new T.Box3().setFromObject(parkedCar,true);
 assert.ok(x.min.distanceTo(y.min)<.002&&x.max.distanceTo(y.max)<.002);
 assert.ok(b.faces<a.faces*.45&&b.bytes<a.bytes*.55);
 assert.equal(parkedCar.userData.wheels.length,hero.userData.wheels.length);
 detailCounts.push([a.faces,b.faces]);
}
for(const failAt of [0,1,2,3]){
 const car=state(2,0),player={visible:true},trailer={visible:true},marker={visible:true},pred={visible:false};
 const original={},scene={};let target=original,passes=0;
 const gpu={domElement:{clientWidth:844,clientHeight:390},getRenderTarget:()=>target,setRenderTarget:t=>target=t,autoClear:true,clearDepth(){},
  render(o,cam){
   passes++;
   if(o===scene){assert(!player.visible&&!pred.visible&&!marker.visible);assert.equal(trailer.visible,cam===cockpit.driver);}
   assert.equal(target,passes===1?cockpit.target:original);
   if(passes===failAt)throw Error('simulated lost frame');
  }};
 const draw=()=>cockpit.render(gpu,scene,car,car,player,trailer,marker,pred);
 if(failAt)assert.throws(draw,/simulated lost frame/);else draw();
 assert.equal(passes,failAt||3);
 assert.ok(player.visible&&trailer.visible&&marker.visible&&!pred.visible&&!cockpit.groundGuides.visible&&gpu.autoClear&&target===original);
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
console.log(JSON.stringify({bars,barriers,lampStates,replayBrake:true,detailCounts,frustumSamples,instantShadow:true,parkedTriangles:after.faces,expandedBytes:expanded,indexedBytes:after.bytes}));
