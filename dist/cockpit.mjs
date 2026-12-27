import {surface,carPose} from './road.mjs';
import {tr,locale} from './i18n.mjs';
import {batchScenery} from './scenery.mjs';
import * as T from './vendor/three.module.min.js';
import {boxes,predictRearPath,clamp} from './physics.mjs';
const V=(x,y,z)=>new T.Vector3(x,y,z);
const std=(c,metal=0,rough=.6,props={})=>new T.MeshStandardMaterial({color:c,metalness:metal,roughness:rough,...props});
function mesh(p,g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0){let a=new T.Mesh(g,m);a.position.set(x,y,z);a.rotation.set(rx,ry,rz);p.add(a);return a;}
function box(p,w,h,d,m,x=0,y=0,z=0){return mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z);}
function roundedGeom(w,h,d,r){let s=new T.Shape(),x=-w/2,y=-h/2;r=Math.min(r,w*.45,h*.45);
 s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);let g=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelThickness:Math.min(.006,d*.31),bevelSize:Math.min(.006,r*.39,d*.4),bevelSegments:2,curveSegments:8});g.translate(0,0,-d/2);return g;}
function rounded(p,w,h,d,r,m,x=0,y=0,z=0){return mesh(p,roundedGeom(w,h,d,r),m,x,y,z);}
// Surfaces swept across the full dashboard, with rolled ends and continuous
// normals rather than rectangular panels. Each profile is a (vertical, depth) pair.
function sweep(p,profile,width,material,arch=.035){
 let points=[],indices=[],uv=[],n=48,m=profile.length;
 for(let i=0;i<=n;i++){let q=i/n*2-1,end=Math.pow(Math.abs(q),3);for(let j=0;j<m;j++){let [y,z]=profile[j];points.push(q*width/2,y+arch*end,z-.105*end);uv.push(i/n,j/Math.max(1,m-1));}}
 for(let i=0;i<n;i++)for(let j=0;j<m-1;j++){let a=i*m+j,b=(i+1)*m+j;indices.push(a,b,a+1,b,b+1,a+1);}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(indices);g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();material.side=T.DoubleSide;return mesh(p,g,material);
}
function pill(p,x,y,z,w,h,d,m){return rounded(p,w,h,d,h*.4,m,x,y,z);}
function tubeLine(p,points,r,m){let curve=new T.CatmullRomCurve3(points.map(v=>V(...v)));return mesh(p,new T.TubeGeometry(curve,30,r,8,false),m);}
function grain(){let c=document.createElement('canvas');c.width=c.height=128;let g=c.getContext('2d'),img=g.createImageData(128,128),a=7109;for(let i=0;i<128*128;i++){a=(1664525*a+1013904223)>>>0;let v=110+(a%54);img.data[i*4]=img.data[i*4+1]=img.data[i*4+2]=v;img.data[i*4+3]=255;}g.putImageData(img,0,0);let tex=new T.CanvasTexture(c);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.repeat.set(9,5);return tex;}
function screenCanvas(w,h,draw){let c=document.createElement('canvas');c.width=w;c.height=h;let g=c.getContext('2d');draw(g,w,h);let t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return {c,g,t};}
function makeDisplay(){let o=screenCanvas(512,256,()=>{});return o;}
function labels(){
 return screenCanvas(960,384,(g,w,h)=>{
  const english=locale==='en';
  const gradient=g.createLinearGradient(0,0,0,h);
  for(const [u,a] of [[0,.91],[.123,.39],[.165,0],[.83,0],[.9,.36],[1,.94]]){
   gradient.addColorStop(u,'rgba(4,11,19,'+a+')');
  }
  g.fillStyle=gradient;g.fillRect(0,0,w,h);
  g.fillStyle='#68ffbd';g.beginPath();g.arc(25,24,6,0,Math.PI*2);g.fill();
  g.textBaseline='middle';g.fillStyle='#f2f9fd';
  g.font='700 30px system-ui';g.fillText(english?'REAR VIEW':'后方影像',44,25);
  g.font='650 24px system-ui';g.textAlign='right';g.fillText('WIDE',w-21,25);
  g.textAlign='center';g.fillStyle='#fff';g.font='600 26px system-ui';
  g.fillText(tr('请观察四周，注意安全'),w*.5,h-21);
 });
}
// A small monochrome surface tile adds grain to the diffuse reflection
// as well as the grazing highlight. Perforations wrap around the grip.
function trimMap(grip=false){
 const {t}=screenCanvas(128,128,(g,w,h)=>{
  const data=g.createImageData(w,h);let seed=893;
  for(let i=0;i<w*h;i++){
   seed=(Math.imul(seed,1664525)+1013904223)>>>0;
   const c=201+(seed>>>26)*.82;
   data.data.set([c,c,c,255],4*i);
  }
  g.putImageData(data,0,0);
  if(grip)for(let y=3;y<128;y+=8)for(let x=3+((y-3)%16?4:0);x<128;x+=8){
   g.fillStyle='#f8f8f8';g.beginPath();g.arc(x,y+.9,1.76,0,2*Math.PI);g.fill();
   g.fillStyle='#52575a';g.beginPath();g.arc(x,y,1.6,0,2*Math.PI);g.fill();
  }
 });
 t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(grip?5:9,grip?.92:1.44);t.anisotropy=4;
 return t;
}
function casting(parent,outline,m,z,depth=.014){
 const s=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)));
 const geo=new T.ExtrudeGeometry(s,{depth,bevelSize:.0026,bevelThickness:.003,bevelSegments:3,curveSegments:6});
 mesh(parent,geo,m,0,0,z);
}
function steeringWheel(root,{black,satin,charcoal,leather}){
 const wheel=new T.Group();root.add(wheel);
 const grip=std(0x262e37,.07,.69,{map:trimMap(true)}),trim=std(0x657986,.81,.29);
 const stitches=std(0xb1b4a7,.14,.56),stripe=std(0xff7134,.21,.4);
 const rim=new T.CatmullRomCurve3([
  [0,.183],[-.092,.161],[-.153,.104],[-.181,.015],[-.161,-.082],
  [-.112,-.138],[-.074,-.154],[.074,-.154],[.112,-.138],
  [.161,-.082],[.181,.015],[.153,.104],[.092,.161]
 ].map(([x,y])=>V(x,y,0)),true);
 mesh(wheel,new T.TubeGeometry(rim,112,.0208,12,true),grip);
 for(const q of [-1,1]){
  // Thumb rests taper into the rim and the spokes.
  const rest=mesh(wheel,new T.SphereGeometry(1,18,12),leather,q*.151,.057,.001);
  rest.scale.set(.023,.048,.024);rest.rotation.z=-q*.34;
  const side=outline=>outline.map(([x,y])=>[q*x,y]);
  casting(wheel,side([[.04,.029],[.125,.035],[.17,.052],[.17,-.017],[.114,-.008],[.053,-.027]]),satin,.001);
  casting(wheel,side([[.057,.027],[.126,.029],[.153,.039],[.155,-.011],[.117,-.003],[.055,-.021]]),black,.014);
  casting(wheel,side([[.013,-.034],[.062,-.014],[.085,-.141],[.052,-.158],[.034,-.145]]),charcoal,-.002);
  casting(wheel,side([[.024,-.043],[.049,-.044],[.066,-.138],[.046,-.142]]),satin,.009,.005);
  casting(wheel,side([[.027,-.061],[.042,-.057],[.055,-.127],[.046,-.131]]),trim,.016,.003);
  const roller=mesh(wheel,new T.CylinderGeometry(.006,.006,.019,12),satin,q*.113,.013,.038);
  roller.rotation.z=Math.PI/2;
  for(let k=-2;k<=2;k++){
   const ring=mesh(wheel,new T.CylinderGeometry(.0063,.0063,.001,10),charcoal,q*.113+k*.003,.013,.038);
   ring.rotation.z=Math.PI/2;
  }
  for(const x of [.088,.138])for(const y of [.004,.019]){
   const b=rounded(wheel,.016,.012,.004,.004,leather,x*q,y,.033);
   b.rotation.z=q*.08;
   box(wheel,.006,.0014,.002,stitches,x*q,y,.037);
   if(y>.01)box(wheel,.0014,.006,.002,stitches,x*q,y,.037);
  }
 }
 // Use the rim tangent to orient the stitch and twelve o'clock stripe.
 for(let i=0;i<84;i++){
  const t=i/84,p=rim.getPointAt(t),d=rim.getTangentAt(t);
  const seam=box(wheel,.006,.00155,.0015,stitches,p.x*.933,p.y*.933,.0178);
  seam.rotation.z=Math.atan2(d.y,d.x);
 }
 const index=mesh(wheel,new T.CylinderGeometry(.02145,.02145,.013,24),stripe,0,.183);
 index.rotation.z=Math.PI/2;
 const hub=[[-.052,.045],[.052,.045],[.067,.032],[.064,.006],[.04,-.045],[.025,-.053],[-.025,-.053],[-.04,-.045],[-.064,.006],[-.067,.032]];
 for(const [k,z,m] of [[1.06,.028,trim],[1,.033,black],[.94,.038,leather]]){
  casting(wheel,hub.map(([x,y])=>[x*k,y*k]),m,z,.014);
 }
 const mark=screenCanvas(256,112,(g,w,h)=>{
  g.textAlign='center';g.font='italic 1000 71px Arial';g.fillStyle='#e1ebef';g.fillText('REV',w/2,72);
  g.fillStyle='#ff783b';g.fillRect(82,90,92,6);
 });
 mesh(wheel,new T.PlaneGeometry(.082,.036),new T.MeshBasicMaterial({map:mark.t,transparent:true,toneMapped:false}),0,.006,.058);
 return wheel;
}
export class Cockpit {
 constructor(scene){
 this.scene=scene;this.driver=new T.PerspectiveCamera(63,1,.045,120);scene.add(this.driver);this.rear=new T.PerspectiveCamera(64,960/384,.025,100);
 this.target=new T.WebGLRenderTarget(960,384,{depthBuffer:true,stencilBuffer:false,generateMipmaps:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
 this.target.texture.colorSpace=T.SRGBColorSpace;
 // A separate orthographic cabin pass has no exaggerated near-field warp.
 // The windshield and reversing feed retain natural perspective, while the
 // dashboard is photographed front-on from the middle of the two seats.
 this.cabin=new T.Scene();this.cabinCam=new T.OrthographicCamera(-1.12,1.12,.58,-.66,.01,5);this.cabinCam.position.set(0,-.04,.30);this.cabinCam.lookAt(0,-.04,-1);
 this.cabin.add(new T.HemisphereLight(0xfff5e8,0x3d4856,1.65));let cabinKey=new T.DirectionalLight(0xfff6e8,2.1);cabinKey.position.set(-1,3,2);this.cabin.add(cabinKey);
 let cabinFill=new T.DirectionalLight(0xc2d8ef,.58);cabinFill.position.set(2,1,-.3);this.cabin.add(cabinFill);this.interior=new T.Group();this.cabin.add(this.interior);this.interior.visible=true;
 const tex=grain(),dark=std(0x161a21,.05,.91,{bumpMap:tex,bumpScale:.011}),leather=std(0x292d34,.03,.74,{bumpMap:tex,bumpScale:.008}),silver=std(0x75838e,.70,.29),black=std(0x06090e,.18,.49),wood=std(0x66524d,.15,.56,{bumpMap:tex,bumpScale:.005}),soft=std(0x35414a,.15,.67);
 const root=this.interior;
 // Dashboard built in physical metres: 1.7m cross-car width, layered soft-touch
 // surfaces, instrument binnacle, long continuous vent, and center stack.
 this.dash=new T.Group();root.add(this.dash);
 const upholstery=trimMap(),lightLeather=std(0x34404c,.02,.69,{map:upholstery,bumpMap:tex,bumpScale:.006}),
 charcoal=std(0x242b32,.02,.63,{map:upholstery,bumpMap:tex,bumpScale:.006}), satin=std(0x9fadb1,.68,.33), ambient=std(0x137491,.15,.36,{emissive:0x15bde2,emissiveIntensity:1.1});
 // Low, almost level top shoulder with recessed black glass panel across the car.
 // The screen shares the fascia surface: its top is below the top dash edge.
 sweep(this.dash,[[-.105,-1.36],[-.092,-1.19],[-.094,-1.06],[-.11,-.94],[-.145,-.87],[-.163,-.84]],2.54,lightLeather,.004);
 sweep(this.dash,[[-.163,-.84],[-.17,-.825],[-.413,-.825],[-.427,-.85]],2.52,charcoal,.004);
 sweep(this.dash,[[-.427,-.85],[-.439,-.84],[-.456,-.82],[-.48,-.81],[-.51,-.84]],2.54,lightLeather,.004);
 sweep(this.dash,[[-.51,-.84],[-.60,-.88],[-.77,-1.02],[-3.6,-1.12]],3.51,black,.002);
 // Piano-black screen/trim glass, broad passenger panel, integrated driver binnacle.
 const glassBand=new T.MeshPhysicalMaterial({color:0x18202a,metalness:.36,roughness:.31,clearcoat:.46,clearcoatRoughness:.3});
 sweep(this.dash,[[-.185,-.81],[-.395,-.81]],2.40,glassBand,.003);
 sweep(this.dash,[[-.171,-.829],[-.177,-.827]],2.42,satin,.003);
 sweep(this.dash,[[-.416,-.827],[-.422,-.826]],2.42,ambient,.003);
 // Full-width recessed air outlets below the screen, louver blades follow the
 // straight fascia instead of exaggerated sweeping upward into the side glass.
 sweep(this.dash,[[-.449,-.811],[-.454,-.8],[-.485,-.818],[-.492,-.835]],2.29,black,.003);
 for(let j=0;j<3;j++)sweep(this.dash,[[-.456-j*.010,-.802],[-.460-j*.010,-.799]],2.21,j===0?satin:charcoal,.003);
 for(let x of [-.84,-.63,.63,.84])pill(this.dash,x,-.465,-.79,.047,.016,.012,satin);
 // Recessed passenger vent with bright blade edges and a knurled thumb tab.
 rounded(this.dash,.53,.129,.021,.022,charcoal,.75,-.29,-.802);
 rounded(this.dash,.506,.112,.026,.018,satin,.75,-.29,-.797);
 rounded(this.dash,.496,.103,.024,.016,black,.75,-.29,-.789);
 for(let i=-2;i<=2;i++){
  const y=-.291+i*.017;
  box(this.dash,.465,.009,.019,charcoal,.75,y,-.775).rotation.x=-.33;
  box(this.dash,.459,.002,.003,i===0?satin:soft,.75,y+.004,-.765);
 }
 for(const x of [.629,.752,.87])box(this.dash,.006,.088,.022,black,x,-.29,-.782);
 pill(this.dash,.747,-.288,-.755,.061,.013,.012,satin);
 for(let i=-3;i<=3;i++)box(this.dash,.002,.009,.003,black,.747+i*.006,-.288,-.748);
 // Trim seams sit in front of a dark brushed inlay curved like the fascia.
 sweep(this.dash,[[-.187,-.805],[-.194,-.803],[-.204,-.807]],2.39,satin,.004);
 sweep(this.dash,[[-.374,-.804],[-.389,-.801],[-.397,-.81]],2.39,charcoal,.004);
 for(const sign of [-1,1]){
  const base=sign*.855;
  for(let i=-2;i<=2;i++){
   const vent=box(this.dash,.032,.002,.018,black,base+i*.038,-.113,-.951);
   vent.rotation.y=sign*.24;
  }
 }
 // Soft top seam and defrost grille.
 let grilleCanvas=screenCanvas(512,64,(g,w,h)=>{g.fillStyle='#343a3d';g.fillRect(0,0,w,h);for(let x=6;x<w;x+=8)for(let y=6;y<h;y+=9){g.fillStyle='#14191c';g.beginPath();g.ellipse(x+(y%2)*3,y,2.4,1.6,0,0,Math.PI*2);g.fill();}});
 mesh(this.dash,new T.PlaneGeometry(1.42,.043),new T.MeshBasicMaterial({map:grilleCanvas.t,toneMapped:false}),0,-.09,-1.17,-Math.PI/2);
 // Two sculpted A pillars, door belt lines, mirror and roof header.
 this.pillarParts=[];const firstPillar=root.children.length;
 for(let sign of [-1,1]){
 tubeLine(root,[[sign*1.075,-.19,-1.10],[sign*1.085,.025,-1.13],[sign*1.045,.29,-.98],[sign*.94,.58,-.81]],.044,lightLeather);
 tubeLine(root,[[sign*.90,-.47,-1.05],[sign*.86,-.48,-.55],[sign*.81,-.51,-.13]],.075,charcoal);
 tubeLine(root,[[sign*.90,-.385,-1.03],[sign*.86,-.40,-.48],[sign*.81,-.435,-.13]],.009,ambient);
 }
 this.pillarParts=root.children.slice(firstPillar);
 this.canopy=sweep(root,[[.55,-1.03],[.59,-.94],[.64,-.78]],2.08,charcoal,.01);
 const mirror=this.mirror=new T.Group();root.add(mirror);mirror.position.set(0,.095,-.17);rounded(mirror,.27,.078,.042,.025,black,0,.31,-.89);rounded(mirror,.248,.059,.012,.013,std(0x506876,.70,.18),0,.31,-.863);
 tubeLine(mirror,[[0,.339,-.89],[0,.407,-.96],[0,.81,-.96]],.012,black);
 // A central crop of the existing live reverse view feeds the mirror,
 // saving another full world pass. It stays within the moulded bezel.
 const mirrorMat=new T.ShaderMaterial({uniforms:{feed:{value:this.target.texture}},toneMapped:false,
  vertexShader:`varying vec2 uv0;void main(){uv0=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 uv0;uniform sampler2D feed;void main(){
   vec2 p=uv0-.5;vec2 q=max(abs(p)*vec2(4.,1.)-vec2(1.8,.30),0.);
   if(dot(q,q)>.04)discard;
   vec3 c=texture2D(feed,vec2(.5-.69*p.x,.67+.42*p.y)).rgb;
   gl_FragColor=vec4(c*.81+vec3(.014,.02,.023),1.);
   #include <colorspace_fragment>
  }`});
 mesh(mirror,new T.PlaneGeometry(.254,.064),mirrorMat,0,.31,-.838);
 // Center tunnel: raised padded sides, console spine, brushed inset and dial.
 this.controls=new T.Group();root.add(this.controls);
 sweep(this.controls,[[-.62,-.86],[-.69,-.72],[-.76,-.57],[-.82,-.38],[-.87,-.10]],.44,charcoal,.015);
 sweep(this.controls,[[-.676,-.72],[-.727,-.57],[-.79,-.38],[-.82,-.10]],.34,satin,.015);
 for(let x of [-.16,.16])tubeLine(this.controls,[[x,-.66,-.76],[x,-.73,-.52],[x,-.80,-.19]],.025,lightLeather);
 pill(this.controls,0,-.67,-.67,.17,.052,.028,black);
 for(let j=0;j<7;j++)pill(this.controls,(j-3)*.052,-.52,-.83,.040,.023,.024,j===3?std(0xb53c3c,.15,.5):black);
 // Subtle stitched seam placed on the soft-touch upper dash.
 const stitch=std(0xc9b8a3,.02,.85);for(let i=0;i<84;i++){let x=-.99+i*.024,end=Math.pow(Math.abs(x)/1.06,3);box(this.dash,.014,.002,.004,stitch,x,-.137+.004*end,-.874-.105*end);}
 // Center display: a genuine render target, not a static image. Narrow bezel
 // and real reflections; layered live camera/safety overlay at the same aspect.
 this.display=new T.Group();root.add(this.display);
 rounded(this.display,1.05,.674,.028,.029,charcoal,0,0,-.012);
 rounded(this.display,1.026,.65,.014,.024,satin,0,0,.012);
 rounded(this.display,1.005,.63,.014,.018,black,0,0,.025);
 const displayMat=new T.ShaderMaterial({uniforms:{feed:{value:this.target.texture}},toneMapped:false,vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform sampler2D feed; varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;vec2 uv=.5+p*(.5+.023*dot(p,p));vec3 c=texture2D(feed,clamp(uv,.001,.999)).rgb;float edge=1.-smoothstep(.85,1.45,length(p))*.15;float scan=.993+.007*sin(vUv.y*1200.);vec3 glare=vec3(.028,.036,.041)*pow(max(0.,1.-distance(vUv,vec2(.12,.91))*2.7),2.);gl_FragColor=vec4(c*edge*scan+glare,1.);
 #include <colorspace_fragment>
 }`});
 this.screen=mesh(this.display,new T.PlaneGeometry(.974,.60875),displayMat,0,0,.051);
 this.overlay=mesh(this.display,new T.PlaneGeometry(.974,.60875),new T.MeshBasicMaterial({map:labels().t,transparent:true,depthWrite:false,toneMapped:false}),0,0,.054);
 this.wheel=steeringWheel(root,{black,satin,charcoal,leather});
 this.cluster=new T.Group();root.add(this.cluster);
 rounded(this.cluster,.37,.165,.061,.039,black,0,0,0);
 this.gauge=makeDisplay();mesh(this.cluster,new T.PlaneGeometry(.34,.141),new T.MeshBasicMaterial({map:this.gauge.t,toneMapped:false}),0,0,.048);
 // Brushed metal pedals are implied in lower footwell; stitched panels catch light.
 this.groundGuides=new T.Group();scene.add(this.groundGuides);this.groundGuides.visible=false;
 // Use one instance list per distance band. All 63 guide segments keep their
 // own pose on turns and ramps, including markers hidden behind the wall.
 const unit=new T.BoxGeometry(.065,.014,1);
 this.lines=[0xff454b,0xffc84b,0x54f28b].map((color,i)=>{
  const m=new T.MeshBasicMaterial({color,transparent:true,opacity:.93,depthWrite:false,
   polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,toneMapped:false});
  const list=new T.InstancedMesh(unit,m,[11,15,37][i]);
  list.instanceMatrix.setUsage(T.DynamicDrawUsage);
  list.frustumCulled=false;this.groundGuides.add(list);return list;
 });
 this.bar=new T.Object3D();
 for(const part of [this.wheel,this.dash,this.controls,this.cluster])batchScenery(part);
 this.labelLocale=locale;
 this.lastGauge='';this.layout(1.8);
 }
 setQuality(low){let w=low?672:960,h=low?269:384;if(this.target.width!==w)this.target.setSize(w,h);}
 layout(aspect){
 const a=Math.max(.2,aspect);this.driver.aspect=a;this.driver.fov=clamp(2*Math.atan(Math.tan(79*Math.PI/360)/a)*180/Math.PI,44,75);this.driver.updateProjectionMatrix();
 const halfW=Math.max(.53,Math.min(1.1,.54+.40*a),.47*a),halfH=halfW/a;this.cabinCam.left=-halfW;this.cabinCam.right=halfW;this.cabinCam.top=halfH;this.cabinCam.bottom=-halfH;this.cabinCam.updateProjectionMatrix();
 // Realistic shoulder-height hierarchy and a flush 20-inch-equivalent landscape display.
 this.display.scale.set(.776,.496,.48);this.display.position.set(.055,-.279,-.755);
 this.wheel.position.set(-.575,-.3,-.54);this.wheel.scale.setScalar(1.21);
 this.cluster.position.set(-.575,-.158,-.756);this.cluster.scale.setScalar(1.09);
 this.dash.scale.x=1;this.controls.position.set(.02,-.015,0);this.controls.scale.setScalar(1);
 this.wheel.visible=true;this.cluster.visible=true;
 // A portrait phone has extra space above the wheel, so put the reversing
 // screen there. Retain the physical feed's 2.5:1 aspect ratio.
 const narrow=a<1.08;
 this.interior.position.x=narrow?.098:0;
 // Keep a clear strip for the gear selector on short landscape screens.
 this.interior.position.y=narrow?-.145:Math.max(0,Math.min(.065,.41-.714*halfH));
 this.interior.scale.y=1;
 if(narrow){
  this.display.scale.set(halfW*1.49,halfW*.954,.48);
  this.display.position.set(-.098,-.035,-.355);
  this.wheel.position.set(-.509,-.529,-.529);this.wheel.scale.setScalar(1.04);
  this.cluster.position.set(-.509,-.412,-.735);this.cluster.scale.setScalar(.915);
 }
 this.controls.visible=!narrow;
 // The rear mirror remains below the route cue on shallow phone screens.
 this.mirror.position.y=(a>1.72?.405:.514)*halfH-.35-this.interior.position.y;
 this.mirror.visible=!narrow;
 this.canopy.visible=!narrow;
 this.pillarParts.forEach(o=>o.visible=!narrow);

 }
 updateGauge(s){let speed=Math.round(Math.abs(s.v)*3.6),gear=s.gear||'R',key=speed+gear;if(key===this.lastGauge)return;this.lastGauge=key;let {g,c,t}=this.gauge;let w=c.width,h=c.height;g.fillStyle='#101821';g.fillRect(0,0,w,h);let grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,'#192733');grad.addColorStop(1,'#080e18');g.fillStyle=grad;g.fillRect(3,3,w-6,h-6);g.strokeStyle='#365267';g.lineWidth=3;g.beginPath();g.arc(w*.50,h*.61,101,Math.PI*1.06,Math.PI*1.94);g.stroke();
 g.strokeStyle='#99efbd';g.lineWidth=6;g.beginPath();g.arc(w*.50,h*.61,101,Math.PI*1.06,Math.PI*(1.06+Math.min(1,speed/18)*.88));g.stroke();
 g.fillStyle='#e9f6ff';g.font='700 104px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText(speed,w*.5,h*.56);g.font='600 25px system-ui';g.fillStyle='#a6bccb';g.fillText('km/h',w*.5,h*.85);
 g.fillStyle=gear==='R'?'#8ef5ae':'#7ec9ff';g.font='800 62px system-ui';g.fillText(gear,64,62);g.font='600 20px system-ui';g.fillStyle='#a6bccb';g.fillText('P  N',442,62);t.needsUpdate=true;}
 line(list,a,b){
  const obj=this.bar;
  const A=surface(this.road,a.x,a.z),B=surface(this.road,b.x,b.z);
  const dx=B.x-A.x,dz=B.z-A.z,dy=B.y-A.y,len=Math.hypot(dx,dz,dy);
  if(len<=.01||Math.min(a.z,b.z)<=.065||Math.max(Math.abs(a.x),Math.abs(b.x))>=this.road.side)return;
  obj.position.set((A.x+B.x)/2,.042+(A.y+B.y)/2,(A.z+B.z)/2);
  obj.rotation.set(-Math.atan2(dy,Math.hypot(dx,dz)),Math.atan2(dx,dz),0,'YXZ');obj.scale.z=len;
  obj.updateMatrix();list.setMatrixAt(list.count++,obj.matrix);
 }
 pose(s,as,aspect){
 if(aspect!==this.driver.aspect)this.layout(aspect);
 if(locale!==this.labelLocale){
  this.overlay.material.map.dispose();this.overlay.material.map=labels().t;
  this.labelLocale=locale;
 }
 this.updateGauge({...s,...as});this.wheel.rotation.z=-(as.steer||0)*5.2;
 this.road=s.level;
 const bodies=boxes(as).map(b=>({...b,...carPose(s.level,b)}));
 const c=bodies[0],sn=Math.sin(c.h),cs=Math.cos(c.h),truck=s.level.truck;
 let off=truck?.85:.25,side=-.19;
 this.driver.position.set(c.x+sn*off+cs*side,c.y+(truck?2.26:1.28)-c.pitch*off,c.z+cs*off-sn*side);
 this.driver.lookAt(this.driver.position.x+sn*10,this.driver.position.y-.23-c.pitch*10,this.driver.position.z+cs*10);
 let b=bodies.at(-1),rs=Math.sin(b.h),rc=Math.cos(b.h),x=b.x-rs*(b.l/2+(truck?.012:.025)),z=b.z-rc*(b.l/2+(truck?.012:.025)),y=truck?1.65:.97;
 const deck=b.y+(b.l/2)*b.pitch;
 this.rear.position.set(x,deck+y,s.level.ramp?z:Math.max(.02,z));
 this.rear.lookAt(x-rs*4.0,deck+.05+4*b.pitch,z-rc*4.0);
 if((as.gear??s.gear)==='D')return;
 for(const list of this.lines)list.count=0;
 const points=predictRearPath(as,as.steer||0);
 for(let i=0;i<30;i++){
  const a=points[i],b=points[i+1],band=this.lines[i<5?0:i<12?1:2];
  this.line(band,a.left,b.left);this.line(band,a.right,b.right);
 }
 for(const [i,k] of [4,10,21].entries()){
  const p=points[k];this.line(this.lines[i],p.left,p.right);
 }
 for(const list of this.lines)list.instanceMatrix.needsUpdate=true;
 }
 render(renderer,scene,s,as,player,trailer,marker,pred){
 this.pose(s,as,renderer.domElement.clientWidth/Math.max(1,renderer.domElement.clientHeight));
 const oldTarget=renderer.getRenderTarget(),oldClear=renderer.autoClear;
 const body=player.visible,tow=trailer?.visible,markerOn=marker.visible,predOn=pred.visible;
 try{
  // The body is behind the rear lens. Its conservative bounding sphere
  // would otherwise keep the entire high-detail player mesh in the pass.
  this.groundGuides.visible=(as.gear??s.gear)!=='D';marker.visible=false;pred.visible=false;
  player.visible=false;
  if(trailer)trailer.visible=false;
  renderer.setRenderTarget(this.target);renderer.render(scene,this.rear);
  renderer.setRenderTarget(oldTarget);this.groundGuides.visible=false;
  if(trailer)trailer.visible=tow;
  renderer.render(scene,this.driver);
  this.cabin.environment=scene.environment;this.cabin.environmentIntensity=.74;
  renderer.autoClear=false;renderer.clearDepth();renderer.render(this.cabin,this.cabinCam);
 }finally{
  if(renderer.getRenderTarget()!==oldTarget)renderer.setRenderTarget(oldTarget);
  renderer.autoClear=oldClear;this.groundGuides.visible=false;
  marker.visible=markerOn;pred.visible=predOn;player.visible=body;
  if(trailer)trailer.visible=tow;
 }
 }
}
