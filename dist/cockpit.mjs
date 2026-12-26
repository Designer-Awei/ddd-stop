import {surface,carPose} from './road.mjs';
import {tr} from './i18n.mjs';
import * as T from './vendor/three.module.min.js';
import {boxes,predictRearPath,clamp} from './physics.mjs';
const V=(x,y,z)=>new T.Vector3(x,y,z);
const std=(c,metal=0,rough=.6,props={})=>new T.MeshStandardMaterial({color:c,metalness:metal,roughness:rough,...props});
function mesh(p,g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0){let a=new T.Mesh(g,m);a.position.set(x,y,z);a.rotation.set(rx,ry,rz);p.add(a);return a;}
function box(p,w,h,d,m,x=0,y=0,z=0){return mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z);}
function roundedGeom(w,h,d,r){let s=new T.Shape(),x=-w/2,y=-h/2;r=Math.min(r,w*.45,h*.45);
 s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);let g=new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:true,bevelThickness:.012,bevelSize:.012,bevelSegments:2,curveSegments:8});g.translate(0,0,-d/2);return g;}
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
function labels(){return screenCanvas(960,384,(g,w,h)=>{g.clearRect(0,0,w,h);g.fillStyle='rgba(4,10,18,.72)';g.fillRect(0,0,w,31);g.fillRect(0,h-28,w,28);
 g.fillStyle='#9cffb6';g.beginPath();g.arc(20,15,4,0,Math.PI*2);g.fill();g.fillStyle='#eff7f9';g.font='700 23px system-ui';g.textBaseline='middle';g.fillText(tr('REAR VIEW  ·  后方影像'),32,15);g.textAlign='right';g.font='700 18px system-ui';g.fillText('WIDE  /  LIVE',w-18,15);
 g.textAlign='center';g.fillStyle='#fff';g.font='600 21px system-ui';g.fillText(tr('请观察四周，注意安全'),w/2,h-14);
 g.fillStyle='#ffffffc0';g.font='700 14px system-ui';g.textAlign='left';g.fillText('R',14,h-14);});}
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
 const lightLeather=std(0x273443,.02,.71,{bumpMap:tex,bumpScale:.0035}), charcoal=std(0x1e242a,.02,.67,{bumpMap:tex,bumpScale:.004}), satin=std(0x9fadb1,.68,.33), ambient=std(0x137491,.15,.36,{emissive:0x15bde2,emissiveIntensity:1.1});
 // Low, almost level top shoulder with recessed black glass panel across the car.
 // The screen shares the fascia surface: its top is below the top dash edge.
 sweep(this.dash,[[-.105,-1.36],[-.092,-1.19],[-.094,-1.06],[-.11,-.94],[-.145,-.87],[-.163,-.84]],2.54,lightLeather,.004);
 sweep(this.dash,[[-.163,-.84],[-.17,-.825],[-.413,-.825],[-.427,-.85]],2.52,charcoal,.004);
 sweep(this.dash,[[-.427,-.85],[-.439,-.84],[-.456,-.82],[-.48,-.81],[-.51,-.84]],2.54,lightLeather,.004);
 sweep(this.dash,[[-.51,-.84],[-.60,-.88],[-.77,-1.02],[-3.6,-1.12]],3.51,black,.002);
 // Piano-black screen/trim glass, broad passenger panel, integrated driver binnacle.
 const glassBand=new T.MeshPhysicalMaterial({color:0x10161d,metalness:.16,roughness:.27,clearcoat:.40,clearcoatRoughness:.3});
 sweep(this.dash,[[-.185,-.81],[-.395,-.81]],2.40,glassBand,.003);
 sweep(this.dash,[[-.171,-.829],[-.177,-.827]],2.42,satin,.003);
 sweep(this.dash,[[-.416,-.827],[-.422,-.826]],2.42,ambient,.003);
 // Full-width recessed air outlets below the screen, louver blades follow the
 // straight fascia instead of exaggerated sweeping upward into the side glass.
 sweep(this.dash,[[-.449,-.811],[-.454,-.8],[-.485,-.818],[-.492,-.835]],2.29,black,.003);
 for(let j=0;j<3;j++)sweep(this.dash,[[-.456-j*.010,-.802],[-.460-j*.010,-.799]],2.21,j===0?satin:charcoal,.003);
 for(let x of [-.84,-.63,.63,.84])pill(this.dash,x,-.465,-.79,.047,.016,.012,satin);
 // horizontal passenger-side matte panel with subtle material join
 sweep(this.dash,[[-.244,-.807],[-.25,-.807]],.48,std(0x303a41,.14,.50),.0).position.x=.73;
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
 const stitch=std(0xe6dacf,.02,.85);for(let i=0;i<46;i++){let x=-.92+i*.04,end=Math.pow(Math.abs(x)/1.06,3);box(this.dash,.019,.0025,.004,stitch,x,-.123+.004*end,-.908-.105*end);}
 // Center display: a genuine render target, not a static image. Narrow bezel
 // and real reflections; layered live camera/safety overlay at the same aspect.
 this.display=new T.Group();root.add(this.display);
 rounded(this.display,1.05,.674,.028,.022,black,0,0,-.012);
 rounded(this.display,1.015,.647,.014,.019,black,0,0,.012);
 rounded(this.display,1.005,.63,.014,.018,black,0,0,.025);
 const displayMat=new T.ShaderMaterial({uniforms:{feed:{value:this.target.texture}},toneMapped:false,vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform sampler2D feed; varying vec2 vUv;void main(){vec2 p=vUv*2.-1.;vec2 uv=.5+p*(.5+.023*dot(p,p));vec3 c=texture2D(feed,clamp(uv,.001,.999)).rgb;float edge=1.-smoothstep(.85,1.45,length(p))*.15;float scan=.993+.007*sin(vUv.y*1200.);vec3 glare=vec3(.028,.036,.041)*pow(max(0.,1.-distance(vUv,vec2(.12,.91))*2.7),2.);gl_FragColor=vec4(c*edge*scan+glare,1.);
 #include <colorspace_fragment>
 }`});
 this.screen=mesh(this.display,new T.PlaneGeometry(.974,.60875),displayMat,0,0,.051);
 this.overlay=mesh(this.display,new T.PlaneGeometry(.974,.60875),new T.MeshBasicMaterial({map:labels().t,transparent:true,depthWrite:false,toneMapped:false}),0,0,.054);
 // Left-hand drive wheel: shaped leather rim, contoured hub and functional spokes.
 this.wheel=new T.Group();root.add(this.wheel);
 let wheelPts=[];for(let i=0;i<=72;i++){let a=i/72*Math.PI*2,sy=Math.sin(a);wheelPts.push([Math.cos(a)*.181,sy<-.72?-.147-(Math.abs(sy)-.72)*.06:sy*.182,0]);}
 tubeLine(this.wheel,wheelPts,.024,lightLeather);box(this.wheel,.018,.046,.028,std(0xff6430),0,.181,.014);
 tubeLine(this.wheel,wheelPts.map(([x,y,z])=>[x*.94,y*.94,z+.016]),.003,charcoal);
 for(let i=0;i<48;i++){let a=i/48*2*Math.PI,sy=Math.sin(a),x=Math.cos(a)*.182,y=sy<-.72?-.147-(Math.abs(sy)-.72)*.06:sy*.182;let stitch=box(this.wheel,.009,.002,.001,charcoal,x*.92,y*.92,.025);stitch.rotation.z=a;}

 // Horizontal spoke pair and lower hollow spoke, with individually shaped buttons.
 for(let sign of [-1,1]){let sp=rounded(this.wheel,.119,.052,.029,.020,charcoal,sign*.1,.015,.006);sp.rotation.z=sign*.11;
 rounded(this.wheel,.079,.044,.019,.013,satin,sign*.105,.015,.031);
 for(let i=0;i<3;i++)for(let j=0;j<2;j++)pill(this.wheel,sign*.105+(i-1)*.020,.015+(j-.5)*.016,.05,.016,.011,.007,black);
 let low=rounded(this.wheel,.035,.115,.026,.014,satin,sign*.049,-.083,.005);low.rotation.z=sign*.40;}
 rounded(this.wheel,.144,.111,.057,.041,lightLeather,0,.008,.036);
 const logo=screenCanvas(256,128,(g,w,h)=>{g.fillStyle='#ff6730';g.font='italic 1000 96px Arial';g.textAlign='center';g.fillText('REV',128,98,243);});
 mesh(this.wheel,new T.PlaneGeometry(.096,.048),new T.MeshBasicMaterial({map:logo.t,transparent:true,toneMapped:false}),0,.013,.082);
 this.cluster=new T.Group();root.add(this.cluster);
 rounded(this.cluster,.37,.165,.061,.039,black,0,0,0);
 this.gauge=makeDisplay();mesh(this.cluster,new T.PlaneGeometry(.34,.141),new T.MeshBasicMaterial({map:this.gauge.t,toneMapped:false}),0,0,.048);
 // Brushed metal pedals are implied in lower footwell; stitched panels catch light.
 this.groundGuides=new T.Group();scene.add(this.groundGuides);this.groundGuides.visible=false;
 this.guideBars=[];const guideMat=[0xff454b,0xffc84b,0x54f28b].map(c=>new T.MeshBasicMaterial({color:c,transparent:true,opacity:.93,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,toneMapped:false}));
 for(let i=0;i<60;i++)this.guideBars.push(box(this.groundGuides,.065,.014,1,guideMat[i<10?0:i<24?1:2]));
 this.crossbars=[0,1,2].map(i=>box(this.groundGuides,.065,.016,1,guideMat[i]));
 this.lastGauge='';this.layout(1.8);
 }
 setQuality(low){let w=low?672:960,h=low?269:384;if(this.target.width!==w)this.target.setSize(w,h);}
 layout(aspect){
 const a=Math.max(.2,aspect);this.driver.aspect=a;this.driver.fov=clamp(2*Math.atan(Math.tan(79*Math.PI/360)/a)*180/Math.PI,44,75);this.driver.updateProjectionMatrix();
 const halfW=Math.max(.53,Math.min(1.1,.54+.40*a),.47*a),halfH=halfW/a;this.cabinCam.left=-halfW;this.cabinCam.right=halfW;this.cabinCam.top=halfH;this.cabinCam.bottom=-halfH;this.cabinCam.updateProjectionMatrix();
 // Realistic shoulder-height hierarchy and a flush 20-inch-equivalent landscape display.
 this.display.scale.set(.745,.475,.48);this.display.position.set(.055,-.279,-.755);
 this.wheel.position.set(-.575,-.285,-.54);this.wheel.scale.setScalar(1.25);
 this.cluster.position.set(-.575,-.161,-.804);this.cluster.scale.setScalar(1.09);
 this.dash.scale.x=1;this.controls.position.set(.02,-.015,0);this.controls.scale.setScalar(1);
 this.wheel.visible=true;this.cluster.visible=true;
 // A portrait phone has extra space above the wheel, so put the reversing
 // screen there. Retain the physical feed's 2.5:1 aspect ratio.
 const narrow=a<1.08;
 this.interior.position.x=narrow?.098:0;
 this.interior.position.y=narrow?-.145:0;
 this.interior.scale.y=1;
 if(narrow){
  this.display.scale.set(halfW*1.49,halfW*.954,.48);
  this.display.position.set(-.098,-.035,-.355);
  this.wheel.position.set(-.397,-.457,-.529);this.wheel.scale.setScalar(.99);
  this.cluster.position.set(-.397,-.352,-.735);this.cluster.scale.setScalar(.915);
 }
 this.controls.visible=!narrow;
 this.mirror.position.y=.58*halfH-.35;
 this.mirror.visible=!narrow;
 this.canopy.visible=!narrow;
 this.pillarParts.forEach(o=>o.visible=!narrow);

 }
 updateGauge(s){let speed=Math.round(Math.abs(s.v)*3.6),gear=s.gear||'R',key=speed+gear;if(key===this.lastGauge)return;this.lastGauge=key;let {g,c,t}=this.gauge;let w=c.width,h=c.height;g.fillStyle='#101821';g.fillRect(0,0,w,h);let grad=g.createLinearGradient(0,0,w,h);grad.addColorStop(0,'#192733');grad.addColorStop(1,'#080e18');g.fillStyle=grad;g.fillRect(3,3,w-6,h-6);g.strokeStyle='#365267';g.lineWidth=3;g.beginPath();g.arc(w*.50,h*.61,101,Math.PI*1.06,Math.PI*1.94);g.stroke();
 g.strokeStyle='#99efbd';g.lineWidth=6;g.beginPath();g.arc(w*.50,h*.61,101,Math.PI*1.06,Math.PI*(1.06+Math.min(1,speed/18)*.88));g.stroke();
 g.fillStyle='#e9f6ff';g.font='700 104px system-ui';g.textAlign='center';g.textBaseline='middle';g.fillText(speed,w*.5,h*.56);g.font='600 25px system-ui';g.fillStyle='#a6bccb';g.fillText('km/h',w*.5,h*.85);
 g.fillStyle=gear==='R'?'#8ef5ae':'#7ec9ff';g.font='800 62px system-ui';g.fillText(gear,64,62);g.font='600 20px system-ui';g.fillStyle='#a6bccb';g.fillText('P  N',442,62);t.needsUpdate=true;}
 line(obj,a,b){
  const A=surface(this.road,a.x,a.z),B=surface(this.road,b.x,b.z);
  const dx=B.x-A.x,dz=B.z-A.z,dy=B.y-A.y,len=Math.hypot(dx,dz,dy);
  obj.visible=len>.01&&Math.min(a.z,b.z)>.065&&Math.max(Math.abs(a.x),Math.abs(b.x))<this.road.side;
  obj.position.set((A.x+B.x)/2,.042+(A.y+B.y)/2,(A.z+B.z)/2);
  obj.rotation.set(-Math.atan2(dy,Math.hypot(dx,dz)),Math.atan2(dx,dz),0,'YXZ');obj.scale.z=len;
 }
 pose(s,as,aspect){
 if(aspect!==this.driver.aspect)this.layout(aspect);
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
 let points=predictRearPath(as,as.steer||0);for(let i=0;i<30;i++){let a=points[i],b=points[i+1];this.line(this.guideBars[i*2],a.left,b.left);this.line(this.guideBars[i*2+1],a.right,b.right);}
 for(let [i,k] of [4,10,21].entries()){let p=points[k];this.line(this.crossbars[i],p.left,p.right);}
 }
 render(renderer,scene,s,as,player,trailer,marker,pred){
 this.pose(s,as,renderer.domElement.clientWidth/Math.max(1,renderer.domElement.clientHeight));
 this.groundGuides.visible=(as.gear??s.gear)!=='D';marker.visible=false;pred.visible=false;
 renderer.setRenderTarget(this.target);renderer.render(scene,this.rear);renderer.setRenderTarget(null);
 this.groundGuides.visible=false;player.visible=false;
 renderer.render(scene,this.driver);player.visible=true;
 // Orthographic cabin overlays the windshield in a second depth-separated pass.
 // No scaling tricks on the outer world or rear feed; both have real cameras.
 this.cabin.environment=scene.environment;this.cabin.environmentIntensity=.74;
 let old=renderer.autoClear;renderer.autoClear=false;renderer.clearDepth();renderer.render(this.cabin,this.cabinCam);renderer.autoClear=old;
 }
}
