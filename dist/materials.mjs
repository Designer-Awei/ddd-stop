import * as T from './vendor/three.module.min.js';
import {stream} from './district.mjs';

// Shared, tileable scan pairs, with separate colour and linear displacement.
const surfaces={
 form:['./assets/formwork-albedo.webp','./assets/formwork-height.webp',3.2,.045,.78,.035],
 rib:['./assets/precast-albedo.webp','./assets/precast-height.webp',2.65,.086,.87,.04],
 zinc:['./assets/zinc-albedo.webp','./assets/zinc-height.webp',1.72,.014,.34,.62]
};
const library=new Map();
function maps(name){
 if(!library.has(name)){
  const loader=new T.TextureLoader();
  const pair=surfaces[name].slice(0,2).map((url,i)=>{
   const texture=loader.load(url);
   if(i===0)texture.colorSpace=T.SRGBColorSpace;
   texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=6;
   texture.userData.persistent=true;return texture;
  });
  library.set(name,pair);
 }
 return library.get(name);
}
export function finish(name,tint=0xffffff){
 const [map,bumpMap]=maps(name);
 const [,,size,bumpScale,roughness,metalness]=surfaces[name];
 const m=new T.MeshStandardMaterial({map,bumpMap,bumpScale,roughness,metalness,color:tint});
 m.userData.metres=size;
 return m;
}
// UV units follow world metres; this avoids stretching the same tie bolt
// from a kerb to a whole facade. Side panels use their local tangent axes.
export function metricUV(g,m,x=0,y=0,z=0){
 const tile=m?.userData?.metres;
 if(!tile||!g?.attributes?.uv)return g;
 const {uv,normal,position}=g.attributes;
 const p=g.parameters;
 if(g.type==='BoxGeometry'||g.type==='PlaneGeometry'){
  for(let i=0;i<uv.count;i++){
   const horizontal=Math.abs(normal.getY(i))>.9,side=Math.abs(normal.getX(i))>.9;
   const u=side?position.getZ(i)+z:position.getX(i)+x;
   const v=horizontal?position.getZ(i)+z:position.getY(i)+y;
   uv.setXY(i,u/tile,v/tile);
  }
 }else if(g.type==='CylinderGeometry'){
  const repeat=Math.max(1,Math.round(Math.PI*(p.radiusTop+p.radiusBottom)/tile));
  for(let i=0;i<uv.count;i++){
   if(Math.abs(normal.getY(i))>.85)uv.setXY(i,position.getX(i)/tile,position.getZ(i)/tile);
   else uv.setXY(i,uv.getX(i)*repeat,(position.getY(i)+y)/tile);
  }
 }
 return g;
}
// Wear is generated in road coordinates, so tyre paths, repairs and drainage
// follow a helix around both left and right bends without a texture seam.
export function wear(level){
 const W=512,H=1024,c=document.createElement('canvas');
 c.width=W;c.height=H;
 const g=c.getContext('2d'),r=stream(level.scenery^3625),s=level.side+.22;
 const u=x=>W*(.5+x/(2*s));
 const base=g.createLinearGradient(0,0,W,0);
 for(const a of [0,.025,.067,.19,.45,.81,.933,.975,1]){
  const opacity=[0,1].includes(a)?.89:a===.025||a===.975?.51:a===.067||a===.933?.22:0;
  base.addColorStop(a,'rgba(4,11,20,'+opacity+')');
 }
 g.fillStyle=base;g.fillRect(0,0,W,H);
 function stroke(x,y,t,len,w,color){
  g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.moveTo(x,y);
  g.bezierCurveTo(x+t*.33,y+len*.24,x+t,y+len*.66,x+t*.77,y+len);g.stroke();
 }
 for(let i=0;i<1020;i++){
  const spread=(r()+r()+r()-1.5)*.53,x=u((i%2?-.8:.8)+spread);
  const y=r()*H,dy=21+r()*320,slope=(r()-.5)*13,w=.5+r()*5.3;
  const color=i%5===0?'rgba(156,166,175,.029)':'rgba(3,9,13,.039)';
  stroke(x,y,slope,dy,w,color);
  if(y+dy>H)stroke(x,y-H,slope,dy,w,color);
 }
 for(let j=0;j<13;j++){
  let x=13+r()*(W-26),y=13+r()*(H-130);
  g.strokeStyle='rgba(5,12,16,.44)';g.lineWidth=.5+r()*1.6;g.beginPath();g.moveTo(x,y);
  for(let k=0;k<13;k++){x+=(r()-.51)*11;y+=r()*8;g.lineTo(x,y);}g.stroke();
 }
 for(let j=0;j<21000;j++){
  g.fillStyle=j%3?'rgba(8,9,11,.27)':'rgba(203,208,213,.23)';
  g.fillRect(r()*W,r()*H,.65+r()*1.41,.68+r()*1.5);
 }
 const map=new T.CanvasTexture(c);map.wrapT=T.RepeatWrapping;map.anisotropy=4;map.colorSpace=T.SRGBColorSpace;
 const m=new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
 m.userData.wear=true;return m;
}
