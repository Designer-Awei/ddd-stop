import assert from 'node:assert/strict';
import * as T from './dist/vendor/three.module.min.js';
import {cars} from './dist/physics.mjs';
import {ParkingRender} from './dist/render.mjs';
import {fitShowroomCamera} from './dist/showroom.mjs';

// Emulate only the canvas texture paint; all vehicle, stage, camera, bounds,
// transform and ray-intersection operations use the actual bundled Three.js.
const gradient={addColorStop(){}};
const ctx={
  createLinearGradient(){return gradient;},
  createRadialGradient(){return gradient;},
  createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4)};},putImageData(){},
  fillRect(){},fillText(){},save(){},restore(){}
};
globalThis.document={createElement(){return {width:0,height:0,getContext(){return ctx;}};}};
const render=Object.create(ParkingRender.prototype);
let renderCount=0;
render.renderer={shadowMap:{needsUpdate:false},setRenderTarget(t){assert.equal(t,null)},render(scene,cam){scene.updateMatrixWorld(true);cam.updateMatrixWorld(true);renderCount++;}};
render.setupShowroom();
const yAxis=new T.Vector3(0,1,0);
assert.equal(cars.length,10);
const showrooms=[-1,...cars.keys()];
const sizes=[[914,846],[1363,936],[804,360],[660,320],[844,390],[393,852],[320,568],[768,1024],[1920,1080],[2560,1440],[3840,2160],[1080,1080]];
let checks=0,minRailMargin=1,minTopMargin=1,minBottomMargin=1,rayChecks=0;
for(const index of showrooms){
 const model=render.makeShowroomModel(index),{radius,yMin,yMax}=model.userData.showroomBounds;
 const content=model.children[0];
 // Actual vertices of all meshes define the centred local bounding volume.
 const geomBounds=new T.Box3().setFromObject(content,true);
 assert.ok(geomBounds.min.y>=-1e-5 && Math.abs(geomBounds.min.y)<1e-5);
 assert.ok(Math.abs(geomBounds.max.y-yMax)<1e-5);
 const corners=[];
 for(const x of [geomBounds.min.x,geomBounds.max.x]) for(const y of [geomBounds.min.y,geomBounds.max.y]) for(const z of [geomBounds.min.z,geomBounds.max.z]){
  assert.ok(Math.hypot(x,z)<=radius+1e-4);corners.push(new T.Vector3(x,y,z));
 }
 for(const [w,h] of sizes){
  render.width=w;render.height=h;render.aspect=w/h;
  let firstCamera;
  for(let degrees=-180;degrees<180;degrees+=3){
   const angle=degrees*Math.PI/180;
   render.drawShowroom(index,.016,angle,true);
   const cam=render.showroomCam,f=render.showroomFrame;
   assert.ok(cam.position.z>radius,'Camera must stay in front of swept radius');
   assert.ok(cam.position.y>0,'Camera must remain above stage');
   assert.ok(cam.position.toArray().every(Number.isFinite));
   assert.ok(cam.projectionMatrix.elements.every(Number.isFinite));
   if(firstCamera)assert.ok(cam.position.distanceTo(firstCamera)<1e-12,'Camera must stay fixed during any orbit angle');
   else firstCamera=cam.position.clone();
   assert.ok(Math.abs(Math.atan2(Math.sin(model.rotation.y+angle),Math.cos(model.rotation.y+angle)))<1e-9);
   assert.ok(render.renderer.shadowMap.needsUpdate);
   // Validate every corner of the exact geometry AABB at every 3-degree yaw.
   for(const source of corners){
    const point=source.clone().applyAxisAngle(yAxis,model.rotation.y).project(cam);
    const sx=(point.x+1)/2,screenY=(1-point.y)/2;
    const margin=f.halfWidth-Math.abs(point.x);
    assert.ok(Number.isFinite(point.x+point.y+point.z));
    assert.ok(margin>=-1e-9,`Horizontal clip ${index} ${w}x${h} @${degrees}: ${sx}`);
    assert.ok(screenY>=f.topY-1e-9,`Top clip ${index} ${w}x${h} @${degrees}: ${screenY}`);
    assert.ok(screenY<=f.bottomY+1e-9,`Bottom clip ${index} ${w}x${h} @${degrees}: ${screenY}`);
    assert.ok(point.z>-1&&point.z<1);
    minRailMargin=Math.min(minRailMargin,margin/2);minTopMargin=Math.min(minTopMargin,screenY-f.topY);
    minBottomMargin=Math.min(minBottomMargin,f.bottomY-screenY);
    checks++;
   }
   // 12 azimuths per aspect/vehicle: raycast the actual architectural mesh set
   // toward 3x3 sample points on the isolated vehicle volume. Reject any opaque
   // geometry hit before the car (the below-wheel stage and rear wall are real).
   if(degrees%30===0){
    const blockers=render.showroom.children.filter(o=>o!==render.showroomCar && ![...render.showroomModels.values()].includes(o));
    for(const x of [geomBounds.min.x*.78,0,geomBounds.max.x*.78])for(const y of [.12,yMax*.5,yMax*.85]){
     const target=new T.Vector3(x,y,0).applyAxisAngle(yAxis,model.rotation.y);
     const d=target.clone().sub(cam.position),distance=d.length();
     const ray=new T.Raycaster(cam.position,d.normalize(),.08,distance-.015);
     const hits=ray.intersectObjects(blockers,true).filter(i=>i.object.isMesh&&i.object.material?.transparent!==true);
     assert.equal(hits.length,0,`Architecture blocked ${index} ${w}x${h} @${degrees}`);
     rayChecks++;
    }
   }
  }
 }
}
assert.equal(render.showroomModels.size,3);
let released=0;
const oldest=render.showroomModels.values().next().value;
oldest.traverse(o=>o.geometry?.addEventListener('dispose',()=>released++));
for(let i=0;i<20;i++){
 render.drawShowroom(showrooms[i%showrooms.length],.016,4*Math.PI+i/7,true);
  assert.equal(render.showroomModels.size,3);
 assert.equal([...render.showroomModels.values()].filter(m=>m.visible).length,1);
}
assert.ok(released>0 && !oldest.parent);
render.drawShowroom(0,.016,NaN,true);
assert.ok(Number.isFinite(render.showroomAngle));
const liveCount=renderCount;
render.contextLost=true;
render.drawShowroom(0,.016,1,true);
assert.equal(renderCount,liveCount);
render.contextLost=false;
render.drawShowroom(0,.016,1,true);
assert.ok(renderCount>liveCount);
console.log(JSON.stringify({ok:true,models:showrooms.length,resident:render.showroomModels.size,viewports:sizes.length,anglesPerViewport:120,projectionChecks:checks,architectureRayChecks:rayChecks,minimumMarginsPercent:{rail:+(minRailMargin*100).toFixed(2),top:+(minTopMargin*100).toFixed(2),bottom:+(minBottomMargin*100).toFixed(2)},renderCalls:renderCount},null,2));
