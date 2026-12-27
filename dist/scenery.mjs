import * as T from './vendor/three.module.min.js';
const mat=(c,m=0,r=.65,p={})=>new T.MeshStandardMaterial({color:c,metalness:m,roughness:r,...p});
const glow=(color,intensity=.55)=>mat(color,.07,.32,{emissive:color,emissiveIntensity:intensity});
const C=(p,g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0,shadow=true)=>{let a=new T.Mesh(g,m);a.position.set(x,y,z);a.rotation.set(rx,ry,rz);a.castShadow=shadow;a.receiveShadow=true;p.add(a);return a;};
const B=(p,w,h,l,m,x=0,y=0,z=0,ry=0,shadow=true)=>C(p,new T.BoxGeometry(w,h,l),m,x,y,z,0,ry,0,shadow);
const CY=(p,r1,r2,h,m,x,y,z,rx=0,ry=0,rz=0,s=14)=>C(p,new T.CylinderGeometry(r1,r2,h,s),m,x,y,z,rx,ry,rz);
const maps=new Map();
export const THEMES=[
 {name:'滨海驾考场',sub:'COASTLINE MOTOR CLUB',sky:0xb7d8ef,fog:0xc6dced,ground:0xabaea8,road:0x7f888d,base:0x677780,frame:0x165769,wall:0xfff0d1,trim:0x314451,white:0xf9f5e7,accent:0xff7626,light:0xfff1cf,hemi:0xdceeff,bounce:0x7a8e96,sun:3.2,fill:1.4,env:1.0,exposure:1.12},
 {name:'午夜豪车馆',sub:'MIDNIGHT MOTOR VALET',sky:0x202e4d,fog:0x263653,ground:0x35404d,road:0x535961,base:0x354253,frame:0x35476c,wall:0x334475,trim:0x1a263a,white:0xd7e9ef,accent:0x72d1ed,light:0xd3e1ff,hemi:0x88a6d8,bounce:0x42445b,sun:2.1,fill:1.75,env:1.1,exposure:1.21},
 {name:'日落物流港',sub:'SUNSET FREIGHT TERMINAL',sky:0xe5bea1,fog:0xd8ae97,ground:0x96958e,road:0x888681,base:0x746c66,frame:0x59656a,wall:0xb7a99c,trim:0x34393c,white:0xf6efda,accent:0xe9a438,light:0xffcb95,hemi:0xdfdce2,bounce:0xa07d66,sun:3.0,fill:1.05,env:1.0,exposure:1.10}
];
export function roadTextures(theme){if(maps.has(theme))return maps.get(theme);let n=512,c=document.createElement('canvas'),b=document.createElement('canvas');c.width=c.height=b.width=b.height=n;let g=c.getContext('2d'),bg=b.getContext('2d'),img=g.createImageData(n,n),norm=bg.createImageData(n,n),seed=3111+theme*258;let r=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};let base=theme===1?116:140;
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){let v=(r()-.5)*48+(r()-.5)*19;let i=(y*n+x)*4;img.data[i]=cl(base+v);img.data[i+1]=cl(base+v+2);img.data[i+2]=cl(base+v+3);img.data[i+3]=255;norm.data[i]=norm.data[i+1]=norm.data[i+2]=cl(128+v*1.4);norm.data[i+3]=255;}
 g.putImageData(img,0,0);bg.putImageData(norm,0,0);
 for(let i=0;i<3200;i++){let x=r()*n,y=r()*n,rr=r()*1.3+.35;g.fillStyle=r()>.5?'rgba(220,226,226,.24)':'rgba(16,20,24,.27)';g.beginPath();g.ellipse(x,y,rr,rr*.6,r()*6,0,Math.PI*2);g.fill();}
 // subtle aggregate, not a conspicuous repeating seam
 let tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(7,9);tex.anisotropy=6;let bump=new T.CanvasTexture(b);bump.wrapS=bump.wrapT=T.RepeatWrapping;bump.repeat.copy(tex.repeat);
 let out={tex,bump};maps.set(theme,out);return out;}
function cl(x){return Math.max(0,Math.min(255,Math.round(x)));}
function streetLamp(p,x,z,night=false,industrial=false){let m=mat(0x434e59,.75,.37),g=new T.Group();p.add(g);g.position.set(x,0,z);let height=industrial?5.6:4.2;CY(g,.065,.09,height,m,0,height*.5,0);B(g,.20,.18,.20,m,0,.09,0);B(g,.06,.06,.86,m,0,height,.36);B(g,.32,.105,.47,m,0,height-.02,.77);B(g,.26,.035,.39,glow(night?0xc6e7ff:0xf4f3df,night?1.4:.35),0,height-.085,.77,false);return g;}
function cargo(p,x,z,color,stack=0){let y=1.31+stack*2.62,m=mat(color,.4,.62),dark=mat(0x353b3e,.65,.48);B(p,2.45,2.58,5.95,m,x,y,z);for(let side of [-1,1]){for(let i=0;i<15;i++)B(p,.09,2.33,.045,dark,x+side*1.234,y,z-2.72+i*.385);B(p,.09,.12,5.96,dark,x+side*1.25,y+1.23,z);B(p,.09,.12,5.96,dark,x+side*1.25,y-1.23,z);}for(let side of [-1,1]){B(p,1.20,2.37,.05,m,x+side*.60,y,z+2.99);B(p,.037,2.28,.08,dark,x+side*.83,y,z+3.04);} }
// The barrier and all objects on the near shore have real depth. The distant
// coast is sampled by ray direction on a horizon ring, independently of position.
function palm(p,x,z,scale,seed,night){
 const group=new T.Group();p.add(group);group.position.set(x,0,z);group.scale.setScalar(scale);
 const bark=mat(0x805342),rings=mat(0x573e38),fronds=[0x135947,0x387844,0x4f8d49,0x275536].map(c=>mat(c,.03,.82,{side:T.DoubleSide}));
 const at=t=>new T.Vector3(.49*t*t*Math.cos(seed),4.2*t,.68*t*t*Math.sin(seed));
 for(let j=0;j<13;j++){
  let a=at(j/13),b=at((j+1)/13),d=b.clone().sub(a),r=.17-.005*j;
  let o=CY(group,r-.007,r,d.length()+.015,bark,...a.clone().lerp(b,.5).toArray());
  o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());
  CY(group,r+.009,r,.034,rings,...a.toArray());
 }
 for(let j=0;j<15;j++){
  const angle=j*2.4+seed,ax=Math.cos(angle),az=Math.sin(angle),height=.58+(j%4)*.76,reach=2.12-(j%4)*.19;
  const positions=[],n=20;
  function leaf(u,v){
   const spread=.35*Math.pow(Math.sin(Math.PI*u),.73),side=spread*v;
   const r=reach*u+.18*Math.abs(v),h=height*u-(1.72-.18*(j%4))*u*u-.25*Math.abs(side)-.10*Math.abs(v);
   return at(1).add(new T.Vector3(ax*r-az*side,h,az*r+ax*side)).toArray();
  }
  for(let k=0;k<n;k++)for(const s of [-1,1]){
   const t=k/n,t2=(k+1)/n,tip=s*(.84+.16*Math.sin(k*22+j));
   positions.push(...leaf(t,0),...leaf(t,tip),...leaf(t2,0),...leaf(t,tip),...leaf(t2-.009,tip*.88),...leaf(t2,0));
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.computeVertexNormals();
  C(group,g,fronds[j%4]);
 }
 if(night)for(let k=0;k<8;k++)CY(group,.18-.007*k,.18-.007*k,.037,glow(0xffb376,1.6),...at(k*.079+.1).toArray());
}
function banner(p,x,z,theme,rot=0){
 const g=new T.Group();p.add(g);g.position.set(x,0,z);g.rotation.y=rot;
 CY(g,.028,.044,3.92,mat(0xe3e7e2),0,1.96,0);
 const cv=document.createElement('canvas');cv.width=128;cv.height=512;const c=cv.getContext('2d');
 c.fillStyle=['#ff5425','#3851e9','#12243a'][theme];c.fillRect(0,0,128,512);
 c.fillStyle='#fff4dd';c.translate(40,247);c.rotate(-Math.PI/2);c.font='italic 1000 65px Arial';c.textAlign='center';c.fillText('REV',42,41,235);
 for(let i=0;i<6;i++)for(let j=0;j<4;j++)if((i+j)%2===0)c.fillRect(-270+i*22,-36+j*32,22,32);
 const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;
 const geo=new T.PlaneGeometry(.70,2.72,7,20),a=geo.attributes.position;
 for(let j=0;j<a.count;j++){const u=a.getX(j)+.35,v=a.getY(j);a.setZ(j,u*.18*Math.sin(v*4+u*4));a.setY(j,v-u*.08);}
 geo.computeVertexNormals();C(g,geo,new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:false}),.36,2.49,0,0,0,0,false);
}
export function streetscape(p,s,theme,road){
 const t=s.level.theme,w=s.level.side,night=t===1,port=t===2;
 const ground=mat(night?0x1a283e:port?0x927762:0xbfb8ac),post=mat(night?0x3f5572:0x94acbc,.42,.45);
 const stripe=mat(theme.accent),edge=mat(theme.trim),shine=glow(night?0x7aeaff:0xff5129,night?1.6:.66);
 B(p,w*2+8,.24,road+9,ground,0,-.175,road/2,0,false);
 function rail(x,z,l,angle){
  let g=new T.Group();p.add(g);g.position.set(x,0,z);g.rotation.y=angle;
  B(g,l,.19,.15,post,0,.545,0);B(g,l,.044,.165,night?shine:post,0,.661,0);
  B(g,l,.08,.165,edge,0,.425,0);
  for(let i=-l/2+.2;i<l/2;i+=2.12){
   B(g,.105,.82,.118,post,i,.36,0);
   B(g,.117,.082,.125,shine,i,.729,0);
  }
 }
 for(const k of [-1,1]){
  rail(k*(w+3.32),road/2,road+8,Math.PI/2);
  rail(0,road/2+k*(road/2+4.0),2*w+6.65,0);
  for(let j=0;j<=road;j++){
   B(p,.26,.15,.978,j%4<2?edge:stripe,k*(w+.27),.028,j);
  }
 }
 if(!port){
  for(const [i,z] of [-2,1.1,11.8,14.2,18.1].entries())palm(p,-w-1.92,z,.85+.29*Math.sin(i*4+1),i+.6,night);
  for(const x of [-5.7,4.93,6.9])palm(p,x,road+2.7,1+.17*Math.sin(x),x,night);
  banner(p,-w-1.12,3.2,t,Math.PI/2);banner(p,-w-1.12,9.15,t,Math.PI/2);
  banner(p,-4.1,-.75,t);banner(p,4.16,-.75,t);
  if(night){
   for(const z of [1,5.45,10.3,14.5]){
    streetLamp(p,-w-1.66,z,true);
    B(p,.08,3.7,.08,glow(0xff4ca3,2),-w-1.53,2.15,z);
   }
   for(const x of [-4.8,4.8])B(p,.075,4.12,.075,shine,x,2.1,-.45);
  }
 }else{
  for(let i=0;i<4;i++)cargo(p,-w-2.03,2+i*6.1,[0xaa472c,0x214470,0xea9f39,0x4a697e][i]);
  const gold=mat(0xdb642c,.31,.48);
  for(const x of [-6.6,6.6]){
   B(p,.39,6.1,.39,gold,x,3.05,-1.55);
   B(p,.49,.56,.49,edge,x,.26,-1.55);
  }
  B(p,13.8,.45,.54,gold,0,6.04,-1.55);B(p,13.6,.13,.13,edge,0,5.77,-1.55);
  B(p,.81,.48,.72,edge,3.71,5.62,-1.5);B(p,.05,1.74,.05,edge,3.7,4.62,-1.55);B(p,.35,.38,.45,gold,3.7,3.75,-1.55);
  banner(p,-4,-1.1,2);banner(p,3.4,-1.1,2);
 }
}
// Batch static world meshes by material. Keeps the mobile draw call count low
// while preserving detailed architectural silhouettes, normals, UVs and shadows.
export function batchScenery(root){
 root.updateMatrixWorld(true);
 const inv=root.matrixWorld.clone().invert(),groups=new Map(),discard=new Set();
 root.traverse(o=>{
  if(!o.isMesh||Array.isArray(o.material))return;
  const m=o.material,g=o.geometry;
  // Only static, untextured surfaces with the same lighting model can share
  // a tint batch. Keep HDR lights, body clearcoat, decals and live maps separate.
  const tintable=(m.type==='MeshStandardMaterial'||m.type==='MeshBasicMaterial')&&
   !m.vertexColors&&!m.transparent&&!m.map&&!m.bumpMap&&!m.normalMap&&!m.roughnessMap&&
   !m.metalnessMap&&!m.emissiveMap&&!m.envMap&&!m.alphaMap&&m.onBeforeCompile===T.Material.prototype.onBeforeCompile&&
   m.color.r<=1&&m.color.g<=1&&m.color.b<=1;
  const key=[m.type,m.map?.uuid,m.bumpMap?.uuid,m.bumpScale,m.normalMap?.uuid,m.emissiveMap?.uuid,
   tintable?'tint':m.color?.toArray(),m.metalness,m.roughness,m.clearcoat,m.clearcoatRoughness,
   m.emissive?.toArray(),m.emissiveIntensity,m.envMapIntensity,m.toneMapped,m.side,m.transparent,
   m.opacity,m.alphaTest,m.depthWrite,m.polygonOffset,m.polygonOffsetFactor,m.polygonOffsetUnits,m.vertexColors,
   m.blending,m.flatShading,m.fog,o.castShadow,o.receiveShadow,o.renderOrder].join('|');
  const transform=new T.Matrix4().multiplyMatrices(inv,o.matrixWorld);
  if(!groups.has(key))groups.set(key,{m,source:o,parts:[],vertices:0,count:0});
  const b=groups.get(key);
  b.vertices+=g.attributes.position.count;b.count+=g.index?.count??g.attributes.position.count;
  if(tintable&&!m.color.equals(b.m.color))b.useTint=true;
  b.parts.push({g,transform,tint:m.color});discard.add(g);
  // Deck sections arrive in road order. Record a cumulative index range
  // per material so a moving cutaway can still use just one call per batch.
  const start=o.userData.deckStart;
  if(start!==undefined){
   const ranges=b.ranges??=[];
   if(ranges.at(-1)?.start===start)ranges.at(-1).count=b.count;
   else ranges.push({start,count:b.count});
  }
 });
 root.clear();
 // Never expand indexed cars to per-triangle arrays. Copy the shared wheels
 // directly into each final batch and correct winding for mirrored axles.
 const v=new T.Vector3(),normal=new T.Matrix3();
 for(const {m,source,vertices,count,parts,useTint,ranges} of groups.values()){
  const pos=new Float32Array(vertices*3),nor=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
  const indices=vertices<65536?new Uint16Array(count):new Uint32Array(count);
  const color=useTint?new Uint16Array(vertices*3):m.vertexColors?new Float32Array(vertices*3).fill(1):null;
  let base=0,offset=0;
  for(const {g,transform,tint} of parts){
   const a=g.attributes;
   normal.getNormalMatrix(transform);
   const r=useTint?Math.round(tint.r*65535):0;
   const green=useTint?Math.round(tint.g*65535):0;
   const blue=useTint?Math.round(tint.b*65535):0;
   for(let i=0;i<a.position.count;i++){
    if(useTint){const at=3*(base+i);color[at]=r;color[at+1]=green;color[at+2]=blue;}
    v.fromBufferAttribute(a.position,i).applyMatrix4(transform).toArray(pos,3*(base+i));
    if(a.normal)v.fromBufferAttribute(a.normal,i).applyNormalMatrix(normal).toArray(nor,3*(base+i));
   }
   if(a.uv)uv.set(a.uv.array,base*2);
   if(!useTint&&color&&a.color)color.set(a.color.array,base*3);
   const reflect=transform.determinant()<0,idx=g.index?.array,n=idx?.length??a.position.count;
   for(let k=0;k<n;k+=3){
    const ib=reflect?k+2:k+1,ic=reflect?k+1:k+2;
    indices[offset++]=base+(idx?idx[k]:k);
    indices[offset++]=base+(idx?idx[ib]:ib);
    indices[offset++]=base+(idx?idx[ic]:ic);
   }
   base+=a.position.count;
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('normal',new T.BufferAttribute(nor,3));
  g.setAttribute('uv',new T.BufferAttribute(uv,2));if(color)g.setAttribute('color',new T.BufferAttribute(color,3,!!useTint));g.setIndex(new T.BufferAttribute(indices,1));
  g.computeBoundingSphere();
  const material=useTint?m.clone():m;
  if(useTint){material.color.setHex(0xffffff);material.vertexColors=true;}
  const object=new T.Mesh(g,material);
  if(ranges)object.userData.ranges=ranges;
  object.castShadow=source.castShadow;object.receiveShadow=source.receiveShadow;object.renderOrder=source.renderOrder;
  root.add(object);
 }
 discard.forEach(g=>g.dispose());
 return groups.size;
}

// Ground occlusion. Bake the underbody and wheel contact ellipses once per
// vehicle so that reversing, steering and trailer articulation all carry it.
export function seatOnRoad(body,width,length){
 const cv=document.createElement('canvas');cv.width=128;cv.height=256;
 const g=cv.getContext('2d'),w=width*1.55,l=length*1.31;
 const pad=(x,z,rx,rz,alpha)=>{
  g.setTransform(128*rx/w,0,0,256*rz/l,64+128*x/w,128+256*z/l);
  const grad=g.createRadialGradient(0,0,0,0,0,1);
  for(const [r,k] of [[0,1],[.45,.85],[.75,.39],[1,0]])grad.addColorStop(r,'rgba(1,8,19,'+k*alpha+')');
  g.fillStyle=grad;g.fillRect(-1,-1,2,2);
 };
 pad(0,0,width*.72,length*.6,.69);
 for(const wheel of body.userData.wheels??[]){
  const {x,z}=wheel.hub.position;
  pad(x,z,wheel.radius*.86,wheel.radius*1.26,.77);
  pad(x,z,.158,.19,.84);
 }
 const map=new T.CanvasTexture(cv);map.colorSpace=T.SRGBColorSpace;
 const m=new T.MeshBasicMaterial({map,transparent:true,toneMapped:false,depthWrite:false});
 const o=C(body,new T.PlaneGeometry(w,l),m,0,.003,0,-Math.PI/2,0,0,false);
 o.receiveShadow=false;o.renderOrder=-1;
}
export function createSky(scene){
 const uniforms={city:{value:0},haze:{value:new T.Color()},imageMap:{value:null},skyTint:{value:new T.Color(0x2494da)},water:{value:new T.Color(0x0098d2)},ready:{value:0}};
 const material=new T.ShaderMaterial({uniforms,depthWrite:false,depthTest:false,fog:false,toneMapped:false,
 vertexShader:`varying vec3 ray;
 void main(){
  vec2 center=vec2(projectionMatrix[2][0],projectionMatrix[2][1]);
  vec2 focal=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
  ray=vec3((position.xy+center)/focal,-1.)*mat3(viewMatrix);
  gl_Position=vec4(position.xy,1.,1.);
 }`,
 fragmentShader:`varying vec3 ray;uniform vec3 skyTint,water,haze;uniform float city;uniform sampler2D imageMap;uniform float ready;
 void main(){
  vec3 d=normalize(ray);
  // Keep prominent landmarks unique. Wrap the opposite, open-water
  // hemisphere into the empty section at the left edge of the panorama.
  float bearing=atan(-d.z,-d.x+1.e-7);
  float u=.505+.343*bearing;
  float back=.218-.192*d.x+.055*d.z;
  float front=smoothstep(.025,.13,u)*(1.-smoothstep(.885,.967,u));
  float v=clamp(.585+asin(clamp(d.y,-1.,1.))*.66,.548,.999);
  vec3 coast=mix(texture2D(imageMap,vec2(back,v)).rgb,texture2D(imageMap,vec2(clamp(u,.001,.999),v)).rgb,front);
  vec3 base=mix(coast,skyTint,smoothstep(.44,.89,d.y));
  float down=max(0.,-d.y);
  vec2 sea=d.xz/max(.02,down);
  float waves=sin(sea.y*19.+sin(sea.x*12.))*sin(sea.x*6.+sin(sea.y*14.))*.065;
  float glint=pow(max(0.,sin(sea.y*14.+sin(sea.x*3.))*sin(sea.x*5.+sea.y*11.)),9.);
  float ripple=sin(sea.x*16.+sin(sea.y*12.))*sin(sea.y*4.7+sea.x*22.);
  float refl=mix(back,clamp(u,.001,.999),front)+ripple*.009;
  vec3 reflected=texture2D(imageMap,vec2(refl,.563+.010*ripple)).rgb;
  vec3 surface=mix(water,reflected,.4-.21*down)*(.92+waves+down*.32+glint*.53);
  base=mix(base,surface,smoothstep(.016,.053,down));
  // Urban horizons fade into the same haze as the furthest buildings.
  // Never project a sea reflection through a city street or a service lane.
  base=mix(base,haze,city*(1.-smoothstep(.012,.31,d.y))*.97);
  gl_FragColor=vec4(mix(skyTint,base,ready),1.);
  #include <colorspace_fragment>
 }`});
 const dome=new T.Mesh(new T.PlaneGeometry(2,2),material);
 dome.renderOrder=-1000;dome.frustumCulled=false;scene.add(dome);
 const cache=new Map(),loader=new T.TextureLoader();let current=0;
 return {setTheme(index,city=false){
  uniforms.city.value=+city;uniforms.haze.value.setHex(THEMES[index].fog);
  current=index;uniforms.water.value.setHex([0x128bc1,0x162855,0x896f80][index]);
  uniforms.skyTint.value.setHex([0x1973ce,0x060c36,0x737493][index]);
  if(!cache.has(index)){
   const tex=loader.load('./assets/'+['coast','night','port'][index]+'.webp',texture=>{
    if(current===index){uniforms.imageMap.value=texture;uniforms.ready.value=1;}
   });tex.colorSpace=T.SRGBColorSpace;cache.set(index,tex);
  }
  const t=cache.get(index);uniforms.imageMap.value=t;uniforms.ready.value=+!!t.image;
 }};
}
export function roadDecals(p,s,road){
 let c=document.createElement('canvas');c.width=768;c.height=1024;let g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);let seed=27;let r=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
 // Faint rubbed tire paths and random asphalt repair seams, drawn at fixed real scale.
 for(let i=0;i<32;i++){let x=c.width*.5+(r()-.5)*170,y=80+r()*850,len=20+r()*170;g.strokeStyle='rgba(19,23,27,.043)';g.lineWidth=5+r()*12;g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+(r()-.5)*28,y+len*.3,x+(r()-.5)*12,y+len*.7,x+(r()-.5)*14,y+len);g.stroke();}
 for(let i=0;i<13;i++){let x=r()*c.width,y=r()*c.height;g.strokeStyle='rgba(14,20,26,.10)';g.lineWidth=.8+r()*.9;g.beginPath();g.moveTo(x,y);for(let j=0;j<7;j++){x+=(r()-.5)*26;y+=r()*13;g.lineTo(x,y);}g.stroke();}
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;let m=new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,opacity:.77});C(p,new T.PlaneGeometry(s.level.side*2,road),m,0,.023,road/2,-Math.PI/2,0,0,false);
}
let photoRoad;
export function photoscannedRoad(){
 if(photoRoad)return photoRoad;const loader=new T.TextureLoader();
 photoRoad=Promise.all([loader.loadAsync('./assets/asphalt-color.webp'),loader.loadAsync('./assets/asphalt-height.webp')]).then(([albedo,height])=>{
 albedo.colorSpace=T.SRGBColorSpace;for(let a of [albedo,height]){a.wrapS=a.wrapT=T.RepeatWrapping;a.repeat.set(5,7);a.anisotropy=8;a.userData.persistent=true;}return {albedo,height};});return photoRoad;
}
