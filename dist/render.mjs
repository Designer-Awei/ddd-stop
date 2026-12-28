import {surface,carPose,roadGrade,roadEnd} from './road.mjs';
import {finish as scanned,metricUV} from './materials.mjs';
import {buildBarrier,buildArchitecture,setCutaway} from './buildings.mjs';
import {tr} from './i18n.mjs';
import * as THREE from './vendor/three.module.min.js';
import {stageAt,compactLabel} from './courses.mjs';
import {cars,boxes,clearance,clamp,lerp,predictRearPath} from './physics.mjs';
import {makePedestrian,posePedestrian} from './pedestrian.mjs';
import {EYE_HEIGHT} from './guide.mjs';
import {Cockpit} from './cockpit.mjs';
import {measuredEnvironment} from './env.mjs';
import {fitShowroomCamera} from './showroom.mjs';
import {THEMES,roadTextures,streetscape,batchScenery,seatOnRoad,createSky,roadDecals,photoscannedRoad} from './scenery.mjs';
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const mat=(c,metal=0,rough=.6,extra={})=>new THREE.MeshStandardMaterial({color:c,metalness:metal,roughness:rough,...extra});
import {makeCar,makeTruck,createDriveLamps} from './vehicle.mjs';
const steel=mat(0x8d9d9b,.83,.33);
function shape(parent,g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0,shadow=true){const mesh=new THREE.Mesh(g,m);mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz);mesh.castShadow=shadow;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function box(p,w,h,l,m,x=0,y=0,z=0,ry=0,shadow=true){return shape(p,new THREE.BoxGeometry(w,h,l),m,x,y,z,0,ry,0,shadow);}
function cyl(p,r1,r2,h,m,x,y,z,rx=0,ry=0,rz=0,s=24){return shape(p,new THREE.CylinderGeometry(r1,r2,h,s),m,x,y,z,rx,ry,rz);}
function textureText(str,sub,bg='#1b302c',fg='#d4f282',w=512,h=128){let c=document.createElement('canvas');c.width=w;c.height=h;let g=c.getContext('2d');g.fillStyle=bg;g.fillRect(0,0,w,h);g.fillStyle=fg;g.font=`900 ${h*.47}px Arial,"Microsoft YaHei",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(str,w/2,h*.40,w-24);if(sub){g.fillStyle='#e0ebd2';g.font=`700 ${h*.21}px Arial,sans-serif`;g.fillText(sub,w/2,h*.79,w-18);}let t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;}
function sign(p,str,sub,w,h,x,y,z,ry=0,bg,fg){let material=new THREE.MeshBasicMaterial({map:textureText(str,sub,bg,fg)});return shape(p,new THREE.PlaneGeometry(w,h),material,x,y,z,0,ry,0,false);}
function envTexture(){let c=document.createElement('canvas');c.width=1024;c.height=512;let g=c.getContext('2d'),gr=g.createLinearGradient(0,0,0,512);gr.addColorStop(0,'#87b9e9');gr.addColorStop(.28,'#dae9f9');gr.addColorStop(.48,'#e5e6d2');gr.addColorStop(.52,'#8da0a8');gr.addColorStop(1,'#596670');g.fillStyle=gr;g.fillRect(0,0,1024,512);
 for(let [x,y,w] of [[115,86,170],[425,112,215],[760,83,140]]){let glow=g.createRadialGradient(x,y,4,x,y,95);glow.addColorStop(0,'#fffff6');glow.addColorStop(.22,'#eef4faee');glow.addColorStop(1,'#eff5ff00');g.fillStyle=glow;g.fillRect(x-95,y-95,190,190);g.fillStyle='#ffffffc9';g.fillRect(x-w/2,y-12,w,25);}
 let t=new THREE.CanvasTexture(c);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.SRGBColorSpace;return t;}
function studioEnvTexture(plate=null,theme=0){
 const c=document.createElement('canvas');c.width=1024;c.height=512;const g=c.getContext('2d');
 const sky=g.createLinearGradient(0,0,0,512);
 for(const [v,color] of [[0,'#4178a7'],[.28,'#7ba6cf'],[.415,'#e6f3ff'],[.475,'#a3dbff'],[.486,'#325171'],[.514,'#233346'],[.55,'#58637a'],[.70,'#434955'],[1,'#222433']])sky.addColorStop(v,color);
 g.fillStyle=sky;g.fillRect(0,0,1024,512);
 if(plate){
  // Render the local sky and the road into the reflection probe once.
  // A reversed second hemisphere matches the edge colours at the join.
  g.save();g.globalAlpha=theme===1?.84:.78;
  for(let i=0;i<2;i++){
   g.setTransform(i?-1:1,0,0,1,i?1024:0,0);
   g.drawImage(plate,0,89,512,330);
  }
  g.restore();
  const fade=g.createLinearGradient(0,0,0,512);
  for(const [s,c] of [[0,'#315675'],[.16,'#4e80ae'],[.27,'#4781bb00'],[.61,'#161d3300'],[.80,'#252d39'],[1,'#0f131c']])fade.addColorStop(s,c);
  g.fillStyle=fade;g.fillRect(0,0,1024,512);
 }
 for(const [x,y,w,h,col] of [[41,139,189,21,'#fffcea'],[530,62,300,72,'#c6e3ff'],[708,190,184,18,'#fffdf3'],[219,214,129,12,'#e9f5ff'],[452,221,32,42,'#0d2437'],[835,242,163,18,'#193349'],[75,266,81,4,'#e1e8ff']]){
  g.fillStyle=col;g.fillRect(x,y,w,h);
 }
 let t=new THREE.CanvasTexture(c);t.mapping=THREE.EquirectangularReflectionMapping;t.colorSpace=THREE.SRGBColorSpace;t.userData.persistent=true;return t;
}
function studioContactTexture(){
 let c=document.createElement('canvas');c.width=128;c.height=128;let g=c.getContext('2d');
 let p=g.createRadialGradient(64,64,10,64,64,63);
 p.addColorStop(0,'rgba(0,0,0,.9)');p.addColorStop(.5,'rgba(0,0,0,.58)');p.addColorStop(.8,'rgba(0,0,0,.14)');p.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=p;g.fillRect(0,0,128,128);
 let t=new THREE.CanvasTexture(c);t.userData.persistent=true;return t;
}
function line(p,a,b,width,m,y=.016){let dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);return box(p,width,.015,l,m,(a[0]+b[0])/2,y,(a[1]+b[1])/2,Math.atan2(dx,dz),false);}
function disposeTree(g,...retained){
 const live=new Set(),materials=new Set(),geometries=new Set();
 for(const other of retained)other?.traverse(o=>{if(o.material)live.add(o.material);});
 g.traverse(o=>{
  if(!o.isMesh)return;
  geometries.add(o.geometry);
  if(!live.has(o.material))materials.add(o.material);
 });
 for(const geom of geometries)geom.dispose();
 for(const material of materials){
  const map=material.map;
  if(map?.isCanvasTexture&&!map.userData.persistent)map.dispose();
  material.dispose();
 }
}
export class ParkingRender{
 constructor(root){this.root=root;this.scene=new THREE.Scene();this.scene.background=new THREE.Color(0x233633);this.scene.fog=new THREE.Fog(0x233633,40,100);this.scene.environment=envTexture();this.scene.environmentIntensity=.85;measuredEnvironment().then(tex=>{let old=this.scene.environment;this.scene.environment=tex;this.viewDirty=true;this.scene.environmentIntensity=this.levelIndex>=0&&stageAt(this.levelIndex).theme===1?.42:.82;old?.dispose();}).catch(()=>{});this.sky=createSky(this.scene);this.renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});this.baseDpr=Math.min(Math.max(devicePixelRatio,1.12),1.85);this.dpr=this.baseDpr;this.renderer.setPixelRatio(this.dpr);this.frameAvg=1/60;this.perfClock=0;this.idleClock=0;this.viewDirty=true;this.lastView=-1;this.lastGear='';this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.autoUpdate=false;this.renderer.shadowMap.needsUpdate=true;this.shadowAge=0;this.lastShadow=[Infinity,Infinity,Infinity];this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=1.1;this.renderer.domElement.classList.add('webgl');
 // Three.js handles GPU recreation; keep the canvas and scene, and force
 // a fresh shot and shadow pass on restoration rather than a stale preview.
 this.renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();this.contextLost=true;});
 this.renderer.domElement.addEventListener('webglcontextrestored',()=>{this.contextLost=false;this.viewDirty=true;this.showroomDirty=true;this.renderer.shadowMap.needsUpdate=true;this.lastShadow=[Infinity,Infinity,Infinity];});
 root.appendChild(this.renderer.domElement);this.cam=new THREE.PerspectiveCamera(46,1,.10,120);this.cockpit=new Cockpit(this.scene);this.camMode=0;this.camTarget=V(0,0,0);this.curZ=0;this.curSpan=15;this.resize=new ResizeObserver(()=>this.size());this.resize.observe(root);this.size();
 this.hemi=new THREE.HemisphereLight(0xe6f0ff,0x85909a,1.7);this.scene.add(this.hemi);let sun=new THREE.DirectionalLight(0xffecd0,3.2);sun.position.set(-7,17,9);sun.target.position.set(0,0,7);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-15;sun.shadow.camera.right=15;sun.shadow.camera.top=18;sun.shadow.camera.bottom=-18;sun.shadow.camera.near=.1;sun.shadow.camera.far=48;sun.shadow.bias=-.00025;sun.shadow.normalBias=.035;sun.shadow.radius=4;this.scene.add(sun,sun.target);let rim=new THREE.DirectionalLight(0xa7e1ee,1.4);rim.position.set(9,9,-5);this.scene.add(rim);this.rim=rim;this.light=sun;
 this.parking=new THREE.Group();this.scene.add(this.parking);this.pedestrian=makePedestrian();this.scene.add(this.pedestrian);this.effects=new THREE.Group();this.scene.add(this.effects);this.confetti=[];this.createMarker();this.createLighting();this.levelIndex=-1;this.lastCar=-1;this.wheelrot=0;}
 setupShowroom(){
  const stage=this.showroom=new THREE.Scene();
  this.showroomCam=new THREE.PerspectiveCamera(25,1,.08,160);
  this.showroomCar=null;this.showroomIndex=null;this.showroomAngle=.985;this.showroomDirty=true;
  this.showroomClock=0;this.showroomModels=new Map();this.showroomFrame=null;
  this.probes=new Map();
  stage.environment=this.studioBase=studioEnvTexture();stage.environmentIntensity=1.4;
  // A transparent receiver keeps the painted tarmac texture visible under
  // live vehicle shadows. No scenery can pass between the lens and the car.
  const receiver=new THREE.ShadowMaterial({color:0x0a1b36,opacity:.56,depthWrite:false});
  const floor=shape(stage,new THREE.PlaneGeometry(62,62),receiver,0,-.008,0,-Math.PI/2,0,0,false);
  floor.renderOrder=-2;
  const hemi=new THREE.HemisphereLight(0xd8eeff,0xbcb7c1,1.43);
  const key=this.showroomKey=new THREE.DirectionalLight(0xfff1d7,3.58);
  key.position.set(-6,9,4);key.castShadow=true;key.shadow.mapSize.set(1536,1536);
  key.shadow.camera.near=.12;key.shadow.camera.far=40;key.shadow.bias=-.00013;key.shadow.normalBias=.012;key.shadow.radius=3;
  const soft=new THREE.DirectionalLight(0xb5dcff,.87);soft.position.set(7,3,6);
  const rim=new THREE.DirectionalLight(0xfff2dd,3.22);rim.position.set(4,5,-9);
  stage.add(hemi,key,key.target,soft,rim);
  this.lampRig={hemi,key,soft,rim,receiver};
  this.showroomContact=studioContactTexture();
 }
 lightShowroom(theme){
  if(this.showroomTheme===theme)return;
  const {hemi,key,soft,rim,receiver}=this.lampRig;
  const night=theme===1,late=theme===2;
  if(typeof Image!=='undefined'){
   if(!this.probes.has(theme)){
    const img=new Image();
    this.probes.set(theme,this.studioBase);
    img.onload=()=>{
     const env=studioEnvTexture(img,theme);this.probes.set(theme,env);
     if(this.showroomTheme===theme){this.showroom.environment=env;this.showroomDirty=true;}
    };
    img.src='./assets/'+['coast','night','port'][theme]+'.webp';
   }
   this.showroom.environment=this.probes.get(theme);
  }
  hemi.color.setHex(night?0x9ba7ff:late?0xdeb0ae:0xd8eeff);
  hemi.groundColor.setHex(night?0x373f83:late?0x9c7775:0xbcb7c1);
  key.color.setHex(night?0x86adff:late?0xffd6ad:0xfff1d7);
  key.intensity=night?2.51:late?2.87:3.58;
  key.position.set(late?7:-6,late?5:9,late?-3:4);
  rim.color.setHex(night?0xf259d4:late?0xff9145:0xfff2dd);
  rim.intensity=night?4.85:late?4.5:3.22;
  soft.color.setHex(night?0x66eaff:late?0xffc4b8:0xb5dcff);
  soft.intensity=night?1.6:late?1.12:.87;
  receiver.opacity=night?.74:late?.62:.56;
  this.showroom.environmentIntensity=night?.64:late?1.03:1.4;
  this.showroomTheme=theme;this.showroomDirty=true;this.renderer.shadowMap.needsUpdate=true;
 }
 setClubPlate(tier){
  this.clubPlate=tier;
  this.player?.userData.setPlate?.(tier);
  for(const model of this.showroomModels?.values()??[]){
   model.children[0].children[0].userData.setPlate?.(tier);
  }
  this.showroomDirty=this.viewDirty=true;
 }
 makeShowroomModel(carIndex){
  const cache=this.showroomModels,model=cache.get(carIndex);
  if(model){
   cache.delete(carIndex);cache.set(carIndex,model);return model;
  }
  const content=new THREE.Group();
  if(carIndex<0){
    let t=makeTruck();t.tractor.position.z=2.92;t.trailer.position.z=-1.73;
    content.add(t.tractor,t.trailer);
  }else{
    const car=makeCar(cars[carIndex],carIndex);
    if(this.clubPlate)car.userData.setPlate?.(this.clubPlate);
    content.add(car);
  }
  content.updateMatrixWorld(true);
  const b=new THREE.Box3().setFromObject(content,true),cx=(b.min.x+b.max.x)/2,cz=(b.min.z+b.max.z)/2;
  // Re-centre the physical footprint (especially articulated trucks), without
  // moving the model relative to its displayed wheels.
  content.position.set(-cx,-b.min.y,-cz);
  const g=new THREE.Group();g.add(content);
  const w=b.max.x-b.min.x,l=b.max.z-b.min.z,h=b.max.y-b.min.y;
  const bounds={radius:Math.hypot(w,l)*.5,yMin:0,yMax:h};
  const contact=shape(g,new THREE.PlaneGeometry(w*1.55,l*1.31),
    new THREE.MeshBasicMaterial({map:this.showroomContact,transparent:true,opacity:.96,depthWrite:false,toneMapped:false}),
    0,.004,0,-Math.PI/2,0,0,false);
  contact.receiveShadow=false;
  // Localised tire contact pads keep the rounded sidewalls visibly seated on
  // the turntable from any angle, including light grazing the front axle.
  g.updateMatrixWorld(true);
  const contactPads=[];
  content.traverse(o=>{for(const wheel of o.userData?.wheels||[]){
    const p=wheel.hub.getWorldPosition(new THREE.Vector3()),truck=carIndex<0;
    contactPads.push([p.x,p.z,truck?.37:.31,truck?.64:.51]);
  }});
  const tireContactMat=new THREE.MeshBasicMaterial({map:this.showroomContact,transparent:true,opacity:.84,depthWrite:false,toneMapped:false});
  for(const [x,z,pw,pl] of contactPads){
    const pad=shape(g,new THREE.PlaneGeometry(pw,pl),tireContactMat,x,.008,z,-Math.PI/2,0,0,false);pad.receiveShadow=false;pad.renderOrder=1;
  }
  g.userData.showroomBounds=bounds;
  g.visible=false;this.showroom.add(g);cache.set(carIndex,g);
  // Keep the last two comparisons warm. Release older geometry and unique
  // plate textures without disposing shared trim used by the live level.
  if(cache.size>3){
   const [key,oldest]=cache.entries().next().value;
   cache.delete(key);oldest.removeFromParent();
   disposeTree(oldest,this.showroom,this.parking);
  }
  return g;
 }
 drawShowroom(carIndex,dt,angle,dragging=false,theme=0){
  if(this.contextLost)return;
  if(!this.showroom)this.setupShowroom();
  if(this.dpr&&this.dpr!==this.baseDpr){this.dpr=this.baseDpr;this.renderer.setPixelRatio(this.dpr);this.viewDirty=true;}
  this.lightShowroom(theme);
  if(this.showroomIndex!==carIndex){
   if(this.showroomCar)this.showroomCar.visible=false;
   this.showroomCar=this.makeShowroomModel(carIndex);this.showroomCar.visible=true;
   this.showroomIndex=carIndex;this.showroomDirty=true;this.showroomFrame=null;
   let b=this.showroomCar.userData.showroomBounds;
   let radius=Math.max(3.12,b.radius+.42);
   
   let shadow=this.showroomKey.shadow.camera,span=radius+1.5;
   shadow.left=-span;shadow.right=span;shadow.top=span;shadow.bottom=-span;shadow.updateProjectionMatrix();
   this.renderer.shadowMap.needsUpdate=true;
  }
  // Orient the vehicle instead of moving the lens around the enclosed scene.
  // Normalise with atan2 to keep long drags and wraparound numerically stable.
  let before=this.showroomAngle,desired=Number.isFinite(angle)?angle:before;
  let diff=Math.atan2(Math.sin(desired-before),Math.cos(desired-before));
  const response=dragging||this.snapAngle?1:1-Math.exp(-Math.min(dt,.12)*13);
  this.snapAngle=false;
  const current=before+diff*response;
  this.showroomAngle=Math.atan2(Math.sin(current),Math.cos(current));
  // Compare against the last rendered transform. An instantaneous angle
  // change must also refresh the shadow pass, including reduced motion.
  const change=this.showroomAngle+this.showroomCar.rotation.y;
  const changed=Math.abs(Math.atan2(Math.sin(change),Math.cos(change)))>.0004;
  const cam=this.showroomCam,old=this.showroomFrame;
  if(!old||old.w!==this.width||old.h!==this.height){
    cam.zoom=this.showroomZoom||1;
    this.showroomFrame=fitShowroomCamera(cam,this.showroomCar.userData.showroomBounds,this.width,this.height,this.studio);
    this.showroomDirty=true;
  }
  this.showroomClock+=dt;
  if(!this.showroomDirty&&!this.viewDirty&&!changed&&!dragging)return;
  this.showroomClock=0;this.showroomDirty=false;this.viewDirty=false;
  this.showroomCar.rotation.y=-this.showroomAngle;
  if(changed||this.showroomLastShadowIndex!==carIndex){
    this.renderer.shadowMap.needsUpdate=true;this.showroomLastShadowIndex=carIndex;
  }
  this.renderer.toneMappingExposure=theme===1?.86:theme===2?.92:.93;this.renderer.setRenderTarget(null);
  this.renderer.render(this.showroom,cam);
 }

 size(){let rect=this.root.getBoundingClientRect();this.width=Math.max(1,rect.width);this.height=Math.max(1,rect.height);this.aspect=this.width/this.height;this.renderer.setSize(this.width,this.height,false);this.viewDirty=true;this.cam.aspect=this.aspect;this.cam.updateProjectionMatrix();this.cockpit.layout(this.aspect);}
 createMarker(){
  this.measure=new THREE.Group();this.measure.visible=false;this.scene.add(this.measure);
  // Paired short dashes mark the swept rear corners (including the articulated trailer).
  const m=this.predM=new THREE.MeshBasicMaterial({color:0x9bf8ea,transparent:true,opacity:.76,depthWrite:false,toneMapped:false});
  this.pred=new THREE.InstancedMesh(new THREE.BoxGeometry(.047,.012,.228),m,18);
  this.pred.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.pred.frustumCulled=false;
  this.pred.visible=false;this.scene.add(this.pred);this.dotTransform=new THREE.Matrix4();
 }
 // Soft light on asphalt without a shadow map or a light per lamp.
 // These patches remain in world space for the reverse camera, too.
 createLighting(){
  this.driveLamps=createDriveLamps();
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const g=canvas.getContext('2d');
  const fade=g.createRadialGradient(64,64,0,64,64,63.5);
  for(const [k,a] of [[0,1],[.23,.73],[.48,.34],[.73,.087],[1,0]])fade.addColorStop(k,'rgba(255,255,255,'+a+')');
  g.fillStyle=fade;g.fillRect(0,0,128,128);
  const tex=new THREE.CanvasTexture(canvas);
  const pool=(color,width,length)=>{
   const m=new THREE.MeshBasicMaterial({color,map:tex,blending:THREE.AdditiveBlending,
    transparent:true,depthWrite:false,toneMapped:false,fog:false});
   return shape(this.scene,new THREE.PlaneGeometry(width,length),m,0,.007,0,-Math.PI/2,0,0,false);
  };
  this.illumination={rear:[pool(0xff3922,1.32,2.18),pool(0xff3922,1.32,2.18)],
   reverse:pool(0xaddbff,2.75,3.57),head:[pool(0xd0ecff,2.1,4.52),pool(0xd0ecff,2.1,4.52)]};
 }
 lightRoad(as,bs){
  const reversing=as.gear==='R',stop=as.braking??as.volume<=.016;
  if(this.driveLamps.update(stop,reversing))this.viewDirty=true;
  const front=bs[0],back=bs.at(-1),{head,rear,reverse}=this.illumination;
  const level=[0,1,.31][as.level.theme];
  const place=(o,b,side,offset,glow)=>{
   o.visible=glow>.008;
   if(!o.visible)return;
   const sn=Math.sin(b.h),cs=Math.cos(b.h);
   o.position.set(b.x+side*cs+offset*sn,b.y+.012-(b.pitch||0)*offset,b.z-side*sn+offset*cs);
   o.rotation.set(-Math.PI/2+b.pitch,b.h,b.roll,'YXZ');o.material.opacity=glow;
  };
  for(let i=0;i<2;i++){
   const sign=i===0?-1:1;
   place(head[i],front,sign*front.w*.38,front.l*.5+1.43,level*.25);
   place(rear[i],back,sign*back.w*.354,-back.l*.5-.29,level*(stop?.355:.089));
  }
  place(reverse,back,0,-back.l*.5-.81,reversing?level*.16:0);
 }
 updateCourse(as,dist){
  this.pred.visible=this.camMode===2&&!this.finished&&as.gear==='R'&&dist>.17;
  if(!this.pred.visible)return;
  const mat=this.dotTransform;
  const steps=predictRearPath(as,as.steer||0,3.60,.20);
  let count=0;
  for(let i=1;i<steps.length;i+=2){
   for(const side of ['left','right']){
    const a=steps[i-1][side],b=steps[i][side];
    if(Math.min(a.z,b.z)<.17||Math.abs(b.x)>=as.level.side)continue;
    const p=surface(as.level,a.x,a.z),q=surface(as.level,b.x,b.z);
    mat.makeRotationY(Math.atan2(p.x-q.x,p.z-q.z));mat.setPosition(q.x,q.y+.052,q.z);
    this.pred.setMatrixAt(count++,mat);
   }
  }
  this.predM.color.setHex(dist<=as.level.tol?0xc4fa71:0x9af3eb);
  this.pred.count=count;this.pred.instanceMatrix.needsUpdate=true;
 }
 setLevel(s){if(this.levelIndex===s.levelIndex&&this.lastCar===s.carIndex)return;this.levelIndex=s.levelIndex;this.lastCar=s.carIndex;this.viewDirty=true;disposeTree(this.parking,this.showroom);this.parking.clear();let level=s.level,truck=level.truck,road=roadEnd(level),T=THEMES[level.theme??0];let w=level.side*2;this.road=road;this.shake=0;this.wallPanels=[];this.signal=[];
 this.scene.background.setHex(T.sky);this.sky.setTheme(level.theme??0,['spiral','roof','alley','basement'].includes(level.scene));this.scene.environmentIntensity=level.theme===1?.38:.68;this.scene.fog.color.setHex(T.fog);this.scene.fog.near=24;this.scene.fog.far=78;this.hemi.color.setHex(T.hemi);this.hemi.groundColor.setHex(T.bounce);this.hemi.intensity=level.theme===1?1.65:1.9;this.light.color.setHex(T.light);this.light.intensity=T.sun;this.rim.color.setHex(level.theme===1?0xd073ff:level.theme===2?0xffad69:0xbadaff);this.rim.intensity=T.fill;this.renderer.toneMappingExposure=T.exposure;
 const garage=level.scene==='basement',alley=level.scene==='alley',ramp=level.ramp;
  this.light.position.set(-7,17,9);this.light.target.position.set(0,0,7);
  if(ramp){
   const cx=1/ramp.k;this.light.position.set(cx-8,23,ramp.flat+8);this.light.target.position.set(cx,3,ramp.flat);
  }
  if(garage){
   this.hemi.color.setHex(0xd9ecff);this.hemi.groundColor.setHex(0x768a91);this.hemi.intensity=1.58;
   this.rim.color.setHex(0xc7eaff);this.rim.intensity=.89;
   this.light.color.setHex(0xe6eceb);this.light.intensity=1.26;this.scene.fog.far=39;
  }
  if(alley)this.hemi.intensity+=.25;
  const high=!!ramp||level.scene==='roof';
  for(const cam of [this.cam,this.cockpit.driver,this.cockpit.rear]){
   cam.far=high?310:120;cam.updateProjectionMatrix();
  }
  if(high){
   this.scene.fog.near=13;this.scene.fog.far=ramp?142:135+level.floor*2.15;
  }
  let {tex,bump}=roadTextures(level.theme??0);tex.userData.persistent=true;bump.userData.persistent=true;
 const f=garage?scanned('form',0x91a6ac):mat(level.theme===1?0x6b788c:0x83898f,.06,level.theme===1?.59:.87,{map:tex,bumpMap:bump,bumpScale:.019});
 if(!ramp){
  const slab=box(this.parking,w+.5,.18,road+3,f,0,-.11,road/2+1,0,false);
  if(garage){
   f.bumpScale=.009;f.roughness=.44;f.metalness=.115;
   metricUV(slab.geometry,f);
  }
 }
 if(!garage)photoscannedRoad().then(({albedo,height})=>{
  if(this.levelIndex!==s.levelIndex||this.lastCar!==s.carIndex)return;
  f.map=albedo;f.bumpMap=height;f.bumpScale=.031;
  f.color.setHex(level.theme===1?0x7d8fc4:level.theme===2?0xe9c1ab:0xf4f5ff);
  f.needsUpdate=true;this.viewDirty=true;
 }).catch(()=>{});
 let frame=mat(T.frame,.25,.60),base=mat(T.base,.04,.79),linewhite=mat(T.white,0,.78),yellow=mat(T.accent,.04,.67),redline=mat(0xe44e43,.03,.68),wall=scanned("form",T.wall),black=mat(T.trim,.22,.66);
 if(['coast','night','port'].includes(level.scene)){
   let decor=new THREE.Group();this.parking.add(decor);streetscape(decor,s,T,road);roadDecals(this.parking,s,road);
  }
  this.parts=buildArchitecture(this.parking,level,f);
  if(garage){wall.color.setHex(0x9baab4);yellow.color.setHex(level.accent);frame.color.setHex(0x313b46);}
  if(alley){wall.color.setHex(0xb3ab94);frame.color.setHex(0x53595e);}
  // Dock structure and wall face, low side barriers avoid hiding the vehicle.
 for(let i=0;i<9;i++){let ww=(w+.5)/9;let p=box(this.parking,ww-.025,2.18,.48,wall,-(w+.5)/2+ww*(i+.5),1.09,-.24);metricUV(p.geometry,wall,p.position.x,0,0);this.wallPanels.push(p);}box(this.parking,w+.61,.15,.65,frame,0,2.13,-.25);box(this.parking,w,.27,.13,black,0,.15,.035);box(this.parking,w,.065,.10,yellow,0,.64,.072);for(let i=-3;i<=3;i++){let x=i*(w/7);box(this.parking,.035,1.52,.027,frame,x,1.25,.025,0,false);}if(!ramp&&!alley&&level.scene!=='roof')for(let side of [-1,1]){box(this.parking,.20,side>0?.16:.52,road,frame,side*(level.side+.12),side>0?.08:.26,road/2);box(this.parking,.27,.07,road,mat(T.wall,.12,.62),side*(level.side+.12),side>0?.19:.55,road/2);for(let z of (side>0?[]:[0.7,road*.47,road-.8])){box(this.parking,.40,.82,.40,base,side*(level.side-.04),.41,z);box(this.parking,.44,.10,.44,yellow,side*(level.side-.04),.88,z);} }
 let signW=truck?3.9:w<7?2.35:3.2;box(this.parking,signW+.12,.71,.12,frame,0,1.57,.075);sign(this.parking,`P-${compactLabel(s.levelIndex,7)}`,tr(level.venue),signW,.65,0,1.57,.144,0,s.level.theme===1?'#27347c':'#163449','#fff2ce');
 if(w>7)for(let x of [-w*.36,w*.36]){box(this.parking,1.3,.68,.06,black,x,1.43,.056);for(let i=0;i<5;i++){let sl=box(this.parking,.16,.42,.025,i%2?black:yellow,x-.48+i*.24,1.43,.099);sl.rotation.z=-.36;}box(this.parking,1.28,.07,.1,mat(0xc2f3b2,0,.4,{emissive:0xc0e6ad,emissiveIntensity:.45}),x,.97,.09);}
 // Sensor light panels on the wall, visibly changing with distance.
 for(let side of [-1,1]){let xx=side*(level.lane);box(this.parking,.29,.70,.085,black,xx,.86,.07);for(let j=0;j<3;j++){let m=mat(0x37404a,.1,.45,{emissive:0x000000,emissiveIntensity:0});let l=box(this.parking,.205,.14,.045,m,xx,.62+j*.22,.132,0,false);this.signal.push({m,j,mesh:l});}}
 const lane = level.lane;if(!ramp)for(let side of [-1,1]){line(this.parking,[side*lane,.31],[side*lane,road-1],.095,linewhite);if(s.level.theme===1&&!alley){line(this.parking,[side*4.0,.3],[side*4.0,5.6],.095,linewhite);} }
 if(!ramp)for(let i=0;i<road-1;i+=1.45)line(this.parking,[0,i+.2],[0,i+.66],.042,mat(0xb5c99a),.015);
 if(!ramp)line(this.parking,[-w*.49,road-.30],[w*.49,road-.30],.10,yellow);line(this.parking,[-lane,level.tol],[lane,level.tol],.055,yellow);line(this.parking,[-lane,.16],[lane,.16],.10,redline);for(let x=-lane+.15;x<lane-.01;x+=.24){let d=box(this.parking,.11,.013,.30,redline,x,.021,.13);d.rotation.y=.44;}
 // Ground direction labels, centre arrows and parking bay numbers.
 if(!ramp){let groundTex=textureText('R','SLOW', 'transparent','#f3eee0',256,128);let ground=shape(this.parking,new THREE.PlaneGeometry(1.0,.52),new THREE.MeshBasicMaterial({map:groundTex,transparent:true,depthWrite:false}),0,.024,road-2.1,-Math.PI/2,0,0,false);line(this.parking,[0,road-3],[0,road-4.1],.15,linewhite,.031);line(this.parking,[-.33,road-3.65],[0,road-4.1],.13,linewhite,.032);line(this.parking,[.33,road-3.65],[0,road-4.1],.13,linewhite,.032);
 }
 for(let o of level.obstacles){if(o.pillar)continue;let object;if(o.barrier)object=buildBarrier(o,level);else object=makeCar({w:o.w,l:o.l,color:o.color},o.model,true);if(!o.barrier)seatOnRoad(object,o.w,o.l);object.position.set(o.x,0,o.z);object.rotation.y=o.h;this.parking.add(object);}
 // Concrete seams, floor drains and safety painted edge areas.
 if(!ramp&&!alley){for(let side of [-1,1])for(let z of [3.6,road-2.5]){let x=side*(level.side-.95);box(this.parking,.55,.025,.88,black,x,.027,z,0,false);for(let j=0;j<7;j++)box(this.parking,.48,.018,.045,steel,x,.047,z-.36+j*.12,0,false);}
 for(let side of [-1,1])for(let z=1.2;z<road-1;z+=2.0)line(this.parking,[side*(level.side-.55),z],[side*(level.side-.55),z+.8],.07,yellow,.019);
 // Safety bollards, cones and small architectural decals outside the playable lane.
 for(const side of [-1,1])for(const z of [1.2,road-1.0]){
   const cone=new THREE.Group(),x=side*(level.side-.51);
   const orange=mat(0xf5631d,0,.46),tape=mat(0xfff8df,.25,.28);
   box(cone,.376,.055,.376,black,0,.026,0);
   cyl(cone,.149,.173,.06,black,0,.067,0);
   cyl(cone,.041,.147,.452,orange,0,.31,0);
   for(const y of [.235,.396]){
    const r=.15-.2345*(y-.084);
    cyl(cone,r-.0082,r+.0082,.07,tape,0,y,0);
   }
   cyl(cone,.029,.029,.008,black,0,.537,0);
   cone.position.set(x,0,z);this.parking.add(cone);
  }
 }
 // Bake stationary scene geometry into a few shared-material draw batches;
 // wall panels and LEDs stay individually addressable for collisions/proximity.
 const keep=[...this.wallPanels,...this.signal.map(v=>v.mesh)];keep.forEach(o=>o.removeFromParent());this.sceneryBatches=batchScenery(this.parking);keep.forEach(o=>this.parking.add(o));
 if(this.parts.district)this.parking.add(this.parts.district);
 for(const g of this.parts.cutaways)this.parking.add(g);
  if(this.parts.decks)this.parking.add(this.parts.decks);
  if(garage)for(let z of [3.25,9.2]){
   const spot=new THREE.SpotLight(0xe1f6ff,24,10,1.14,.6,1.75);
   spot.position.set(-1.7,3.17,z);spot.target.position.set(0,0,z+.3);this.parking.add(spot,spot.target);
  }
  else if(level.theme===1&&!ramp){for(let zz of [3.0,road*.65]){let spot=new THREE.SpotLight(0xeacda6,22,13,.72,.65,1.55);spot.position.set(-level.side+.25,4.25,zz);spot.target.position.set(0,.02,zz+.8);this.parking.add(spot,spot.target);}}
 this.renderer.shadowMap.needsUpdate=true;this.lastShadow=[Infinity,Infinity,Infinity];
 if(truck){let t=makeTruck();this.player=t.tractor;this.trailer=t.trailer;this.parking.add(this.player,this.trailer);}else{this.trailer=null;this.player=makeCar(s.car,s.carIndex);if(this.clubPlate)this.player.userData.setPlate?.(this.clubPlate);this.parking.add(this.player);}this.driveLamps.attach(this.trailer??this.player);
 const dimensions=boxes(s);
 seatOnRoad(this.player,dimensions[0].w,dimensions[0].l);
 if(this.trailer)seatOnRoad(this.trailer,dimensions[1].w,dimensions[1].l);
 this.curZ=(s.z+s.level.wall)/2;this.curSpan=0;this.wheelrot=0;for(const c of this.confetti){c.p.removeFromParent();c.p.geometry.dispose();c.p.material.dispose();}this.confetti=[];}
 restoreStage(){
  for(const p of this.wallPanels)p.visible=true;
  for(const {p} of this.confetti){p.removeFromParent();p.geometry.dispose();p.material.dispose();}
  this.confetti=[];this.shake=0;this.viewDirty=true;this.lastShadow=[Infinity,Infinity,Infinity];this.renderer.shadowMap.needsUpdate=true;
 }
 // Compose the final position independently of the active driving view.
 // The result type occupies the left of a wide frame and the lower area
 // of a portrait frame. This never changes the player's guide or vehicle.
 trackCamera(cam,as){
  const L=as.level,r=L.ramp,tall=this.aspect<.97,sign=r?-Math.sign(r.k):1;
  const d=tall?7.05:6.76;
  const pos=surface(L,as.x*.68+sign*(tall?.58:L.scene==='alley'?.84:r?2.15:1.36),as.z+d,tall?6.13:5.62);
  const target=surface(L,as.x*.61,Math.max(.96,as.z-(tall?1.02:1.00)),.64);
  cam.position.set(pos.x,pos.y,pos.z);cam.lookAt(target.x,target.y,target.z);
  cam.fov=tall?clamp(2*Math.atan(.34/this.aspect)*180/Math.PI,60,91):54;
  cam.updateProjectionMatrix();
 }
 finishShot(bs,s){
  const a=this.aspect,portrait=a<=1,truck=s.level.truck,tight=s.level.theme===1;
  const f=bs[0],r=bs.at(-1),x=mixPoint(f.x,r.x),z=mixPoint(f.z,r.z);
  function mixPoint(p,q){return p+(q-p)*.615;}
  const cam=this.finishCam??=new THREE.PerspectiveCamera(36,a,.08,150);
  cam.far=s.level.ramp||s.level.scene==='roof'?310:150;
  const h=truck?1.42:.58;
  const offset=truck?[10,4.66,9.75]:tight?[2.39,4.40,6.41]:[5.53,1.58,4.56];
  const dist=Math.hypot(...offset),size=truck?10.4:tight?4.36:4.96;
  const footprint=portrait?.82:Math.min(.565,(tight?.795:1.00)/a);
  const cx=portrait?.5:.667,cy=portrait?.20:.443;
  cam.fov=2*Math.atan(size/(2*dist*a*footprint))*180/Math.PI;
  cam.position.set(x+offset[0],h+offset[1],z+offset[2]);
  cam.setViewOffset(this.width,this.height,(.5-cx)*this.width,(.5-cy)*this.height,this.width,this.height);
  cam.lookAt(x,h,z);
  if(s.level.ramp||['alley','basement','roof'].includes(s.level.scene)){
   const v=surface(s.level,s.x+.85,s.z+4.64,3.4),anchor=surface(s.level,s.x,s.z,.56);
   cam.fov=portrait?75:52;cam.position.set(v.x,v.y,v.z);
   cam.lookAt(anchor.x,anchor.y,anchor.z);cam.updateProjectionMatrix();
  }
  this.pedestrian.visible=false;
  this.renderer.render(this.scene,cam);
 }
 cycle(){this.camMode=(this.camMode+1)%3;return this.camMode;}
 burst(s,success){let colors=success?[0xe1f79c,0xffcb66,0x98cfaa]:[0xff673c,0xffd84d,0xd4b17c];let back=carPose(s.level,boxes(s).at(-1));for(let i=0;i<34;i++){let m=new THREE.MeshBasicMaterial({color:colors[i%3],transparent:true});let p=shape(this.effects,new THREE.BoxGeometry(.055,.055,.055),m,back.x+(Math.random()-.5)*s.car.w,back.y+.16+Math.random()*.6,s.level.ramp?back.z:Math.max(.08,s.dist),0,0,0,false);this.confetti.push({p,v:V((Math.random()-.5)*4,1+Math.random()*3,(Math.random()-.1)*4),life:1+Math.random()*.5});}this.shake=success?0:.34;if(!success&&s.hit==='撞墙了！'){let hit=this.wallPanels.reduce((a,b)=>Math.abs(a.position.x-back.x)<Math.abs(b.position.x-back.x)?a:b);hit.visible=false;this.renderer.shadowMap.needsUpdate=true;for(let i=0;i<23;i++){let p=shape(this.effects,new THREE.BoxGeometry(.11+Math.random()*.21,.12+Math.random()*.25,.13+Math.random()*.13),mat(i%4===0?0xa6bb75:0x7c8e82,.05,.8),hit.position.x+(Math.random()-.5)*1.1,.45+Math.random()*1.5,.03,0,0,0);this.confetti.push({p,v:V((Math.random()-.5)*3,Math.random()*2+.6,.8+Math.random()*3),life:1.9+Math.random()*.6});}}}
 draw(s,dt,anim=s){if(this.contextLost)return;if(this.finished&&this.dpr!==this.baseDpr){this.dpr=this.baseDpr;this.renderer.setPixelRatio(this.dpr);this.perfClock=0;this.viewDirty=true;}this.frameAvg=lerp(this.frameAvg,dt,.05);this.perfClock+=dt;if(this.perfClock>2.5){this.perfClock=0;let want=this.frameAvg>.060?Math.min(this.baseDpr,.80):this.frameAvg>.040?Math.min(this.baseDpr,1.02):this.frameAvg>.027?Math.min(this.baseDpr,1.35):this.baseDpr;if(Math.abs(want-this.dpr)>.16){this.dpr=want;this.renderer.setPixelRatio(want);this.renderer.setSize(this.width,this.height,false);this.cockpit.setQuality(want<1.25);this.viewDirty=true;}}
 if(this.levelIndex!==s.levelIndex||this.lastCar!==s.carIndex)this.setLevel(s);this.renderer.toneMappingExposure=THEMES[s.level.theme].exposure;let as={...s,...anim,t:anim.th??anim.t??s.t};this.shadowAge+=dt;let moved=Math.abs(as.x-this.lastShadow[0])+Math.abs(as.z-this.lastShadow[1])+Math.abs(as.h-this.lastShadow[2]);if(moved>.08&&this.shadowAge>.09||moved>1||moved>.0001&&Math.abs(anim.v)<.01){this.renderer.shadowMap.needsUpdate=true;this.lastShadow=[as.x,as.z,as.h];this.shadowAge=0;}let bs=boxes(as).map(b=>({...b,...carPose(as.level,b)}));
 setCutaway(this.parts,s.level,as.z,this.camMode===2||this.finished);
 this.player.position.set(bs[0].x,bs[0].y,bs[0].z);
 this.player.rotation.set(bs[0].pitch,bs[0].h,bs[0].roll,'YXZ');if(this.trailer){this.trailer.position.set(bs[1].x,0,bs[1].z);this.trailer.rotation.y=bs[1].h;}this.wheelrot-=anim.v*dt/.36;for(let o of [this.player,this.trailer].filter(Boolean)){for(let w of o.userData.wheels??[]){w.spin.rotation.x=this.wheelrot*.36/(w.radius||.36);if(w.front)w.hub.rotation.y=-anim.steer;}}
 const dist=Math.max(.01,clearance(as));this.updateCourse(as,dist);this.lightRoad(as,bs);
 // First-person view follows the player's actual world position (eye height 1.60m).
 let guide=s.guide;posePedestrian(this.pedestrian,guide);
 const observer=surface(s.level,guide.x,guide.z,guide.y);this.pedestrian.position.set(observer.x,observer.y,observer.z);const cameraMoved=!this.lastGuide||Math.abs(guide.x-this.lastGuide.x)+Math.abs(guide.z-this.lastGuide.z)+Math.abs(guide.y-this.lastGuide.y)+Math.abs(guide.yaw-this.lastGuide.yaw)+Math.abs(guide.pitch-this.lastGuide.pitch)>.00001;
 this.lastGuide={...guide};if(cameraMoved){this.viewDirty=true;if(this.shadowAge>.09){this.renderer.shadowMap.needsUpdate=true;this.shadowAge=0;}}
 const desiredFov=this.aspect<.96?90:clamp(2*Math.atan(Math.tan(guide.fov*Math.PI/360)/this.aspect)*180/Math.PI,48,116);
 if(this.cam.fov!==desiredFov){this.cam.fov=desiredFov;this.cam.updateProjectionMatrix();}
 let sn=Math.sin(guide.yaw),cs=Math.cos(guide.yaw),cp=Math.cos(guide.pitch);
 this.cam.position.set(observer.x,EYE_HEIGHT+observer.y,observer.z);this.camTarget.set(observer.x+sn*cp*8,EYE_HEIGHT+observer.y+Math.sin(guide.pitch)*8,observer.z+cs*cp*8);this.cam.lookAt(this.camTarget);
 this.portraitAim=null;
 if(this.camMode===2&&(s.level.ramp||['basement','alley','roof'].includes(s.level.scene))){
  this.trackCamera(this.cam,as);
 }else if(this.camMode===2){
  const tall=this.aspect<.96,truck=s.level.truck;
  const front=bs[0],span=front.z+front.l*.5;
  const laneX=front.x*.76;
  const targetZ=span*.60;
  const dx=tall?(truck?4.65:3.6):(truck?10.1:6.95);
  this.cam.position.set(laneX+dx,tall?(truck?9.0:6.1):(truck?6.4:4.44),tall?span+(truck?6.6:4.6):targetZ+span*.27);
  this.cam.lookAt(laneX,.48,targetZ);
  this.cam.fov=tall?clamp(2*Math.atan(.38/this.aspect)*180/Math.PI,57,91):clamp(2*Math.atan((truck?1.15:.99)/this.aspect)*180/Math.PI,44,95);
  this.cam.updateProjectionMatrix();
 }else if(this.camMode===0&&this.aspect<.96&&!guide.looked){
  const target=bs.at(-1),tx=target.x-observer.x,tz=target.z-target.l*.05-observer.z;
  this.cam.lookAt(target.x,target.y+.86,target.z-target.l*.05);
  // Auto-framing is temporary. Keep the wide view back towards the parking
  // bay intact if the user simply rotates the phone and back.
  if(anim===s)this.portraitAim={yaw:Math.atan2(tx,tz),pitch:Math.atan2(target.y+.86-this.cam.position.y,Math.hypot(tx,tz))};
 }
 if(this.shake>0){this.cam.position.y+=Math.cos(performance.now()*.09)*this.shake*.12;this.shake=Math.max(0,this.shake-dt*1.35);}
 const lit=dist<.10?2:dist<=s.level.tol?0:1;
 for(let l of this.signal){let col=l.j===0?0x58d98c:l.j===1?0xffb833:0xff4941;l.m.color.setHex(l.j===lit?col:0x34404a);l.m.emissive.setHex(col);l.m.emissiveIntensity=l.j===lit?1.45:.04;}
  for(let i=this.confetti.length-1;i>=0;i--){let c=this.confetti[i];c.life-=dt;c.v.y-=9*dt;c.p.position.addScaledVector(c.v,dt);c.p.position.y=Math.max(.04,c.p.position.y);c.p.rotation.x+=dt*5;c.p.material.opacity=Math.min(1,c.life*2);if(c.life<=0){c.p.removeFromParent();c.p.geometry.dispose();c.p.material.dispose();this.confetti.splice(i,1);}}
 this.idleClock+=dt;let active=moved>.002||Math.abs(anim.v)>.01||Math.abs(anim.steer)>.015||this.shake>0||this.confetti.length>0||cameraMoved;
 // The car is hidden only in the cabin passes. Refresh the shadow
 // texture even if the camera changes while the vehicle is stationary.
 if(this.camMode!==this.lastView)this.renderer.shadowMap.needsUpdate=true;
 let changed=this.viewDirty||this.camMode!==this.lastView||this.lastGear!==(anim.gear??s.gear);
 if(!active&&!changed&&this.idleClock<.55)return;this.idleClock=0;this.viewDirty=false;this.lastView=this.camMode;this.lastGear=anim.gear??s.gear;
 if(this.finished){this.finishShot(bs,s);return;}
 this.pedestrian.visible=this.camMode===1; if(this.camMode===1){this.cockpit.render(this.renderer,this.scene,s,as,this.player,this.trailer,this.measure,this.pred);}else{this.renderer.render(this.scene,this.cam);}}
}
