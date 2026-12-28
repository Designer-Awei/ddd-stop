// The local +Z axis points out through the headlights. All dimensions in metres.
// Bodywork is built from continuous patches. Door cuts, graphics, lamp signatures
// and the arch lips use the very same surface functions so they stay flush.
import * as T from './vendor/three.module.min.js';
const PI=Math.PI,TAU=2*PI, {sin,cos,sqrt,abs,max,min,pow}=Math;
const mix=(x,y,f)=>x+(y-x)*f, sat=x=>max(0,min(1,x));
const ease=x=>(x=sat(x),x*x*(3-2*x));
const pair=[-1,1], vec=(...v)=>new T.Vector3(...v);
const metal=(color,metalness=.08,roughness=.47,p={})=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide,...p});
const enamel=(color)=>new T.MeshPhysicalMaterial({color,metalness:.36,roughness:.29,clearcoat:.8,clearcoatRoughness:.18,envMapIntensity:1.08,side:T.DoubleSide});
const basic=(color)=>new T.MeshBasicMaterial({color,side:T.DoubleSide,toneMapped:false});
const dark=metal(0x111822,.2,.51),black=metal(0x06090f,.1,.63),carbon=metal(0x1c242e,.48,.32),
  rubber=metal(0x12161d,0,.78),sidewall=metal(0x242931,.03,.71),silver=metal(0xbcc9d2,.78,.235),
  chrome=metal(0xe7eff7,.86,.16),alloy=metal(0xc7ced1,.64,.24),disc=metal(0x636c79,.74,.41),
  glass=metal(0x263d59,.62,.065,{envMapIntensity:1.06}),glassEdge=metal(0x07111f,.32,.185,{envMapIntensity:.35}),
  seal=metal(0x0a0e16,.08,.49),white=enamel(0xfff0cc),tangerine=enamel(0xfa4a15),brakes=metal(0xe43821,.52,.38),
  amber=basic(0xff9625),light=basic(0xecffff),dayLamp=basic(0xc6eaff),red=basic(0xff3342),
  reflector=metal(0x9b0c1b,.31,.25,{emissive:0xb40305,emissiveIntensity:.34}),lens=metal(0x263749,.55,.16),
  warm=basic(0xffefbf),ink=basic(0x080e18),
  reverseLamp=basic(0x9ab8d0),brakeCore=basic(0xff685f);

// Only the active car receives switchable lights. Keep the lamps on the
// garage turntable and on parked cars independent of the player's gearing.
export function createDriveLamps(){
 const stop=red.clone(),core=brakeCore.clone(),back=reverseLamp.clone(),housing=reflector.clone();
 const mapping=new Map([[red,stop],[brakeCore,core],[reverseLamp,back],[reflector,housing]]);
 let state=-1;
 return {
  attach(body){
   body.traverse(o=>{const m=mapping.get(o.material);if(m)o.material=m;});
  },
  update(braking,reversing){
   const next=(braking?2:0)+(reversing?1:0);
   if(next===state)return false;
   state=next;
   stop.color.setHex(braking?0xff3a32:0xcb1625);
   core.color.setHex(braking?0xff9484:0xe83135);
   housing.emissiveIntensity=braking?1.45:.21;
   back.color.setHex(reversing?0xf0fcff:0x455569);
   return true;
  }
 };
}
function mesh(p,g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0){
 const o=new T.Mesh(g,m);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);o.castShadow=!m.isMeshBasicMaterial;o.receiveShadow=true;p.add(o);return o;
}
function cube(p,m,x,y,z,w,h,d,r=0){
 const a=min(r,w/2-.0001,h/2-.0001,d/2-.0001);
 if(a<.001)return mesh(p,new T.BoxGeometry(w,h,d),m,x,y,z);
 const steps=p.userData.parked?3:5;
  const g=new T.BoxGeometry(w,h,d,steps,steps,steps),pos=g.attributes.position,nor=g.attributes.normal;
 const lim=vec(w/2-a,h/2-a,d/2-a),lo=lim.clone().negate(),point=vec(),n=vec(),c=vec();
 // Parameterise each of the six patches separately so a thin bevel still
 // receives enough samples on a long roof spoiler or a bumper.
 for(let i=0;i<pos.count;i++){
  point.fromBufferAttribute(pos,i);
  for(const k of ['x','y','z']){
    const t=point[k]/(lim[k]+a);
    point[k]=Math.sign(t)*(lim[k]+a*max(0,(abs(t)*steps-1)/(steps-1)));
  }
  c.copy(point).clamp(lo,lim);
  n.subVectors(point,c).normalize();c.addScaledVector(n,a);pos.setXYZ(i,c.x,c.y,c.z);nor.setXYZ(i,n.x,n.y,n.z);
 }
 return mesh(p,g,m,x,y,z);
}
function tube(p,m,points,r,n=max(8,points.length*2),sides=6){
 if(p.userData.parked){n=min(n,max(4,Math.ceil(n*.5)));sides=r>.014?6:4;}
 const c=points.length===2?new T.LineCurve3(...points.map(a=>vec(...a))):new T.CatmullRomCurve3(points.map(a=>vec(...a)));
 return mesh(p,new T.TubeGeometry(c,points.length===2?1:n,r,sides,false),m);
}
function cyl(p,m,x,y,z,r,d,axis='x',n=36){
 if(p.userData.parked)n=min(n,max(6,Math.ceil(n*.56)));
 return mesh(p,new T.CylinderGeometry(r,r,d,n),m,x,y,z,axis==='z'?PI/2:0,0,axis==='x'?PI/2:0);
}
function ring(p,m,x,y,z,r,b,axis='x',n=48){
 const parked=p.userData.parked;
 return mesh(p,new T.TorusGeometry(r,b,parked?4:6,parked?Math.ceil(n*.54):n),m,x,y,z,axis==='y'?PI/2:0,axis==='x'?PI/2:0);
}
function patch(p,m,nu,nv,fn,flip=false,skipCell=null){
 // Background vehicles use the same analytic panels, arches and cut lines.
 // Keep exact stations for cockpit openings and every panel boundary.
 if(p.userData.parked&&!skipCell){
  const coarse=n=>n>=12?Math.ceil(n*.255)*2:n>=5?Math.ceil(n*.65):n;
  nu=coarse(nu);nv=coarse(nv);
 }
 // Write final typed buffers directly. The only holes are the cabin
 // openings, where the unused index suffix can be discarded without copying.
 const count=(nu+1)*(nv+1);
 const pts=new Float32Array(count*3),uv=new Float32Array(count*2);
 const idx=count<65536?new Uint16Array(nu*nv*6):new Uint32Array(nu*nv*6);
 let ptr=0,a=0;
 for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++,a++){
  const u=i/nu,v=j/nv,pt=fn(u,v);
  pts[a*3]=pt[0];pts[a*3+1]=pt[1];pts[a*3+2]=pt[2];
  uv[a*2]=u;uv[a*2+1]=v;
  if(i===nu||j===nv||skipCell&&skipCell(i,j))continue;
  const b=a+1,d=a+nu+1,c=d+1;
  idx[ptr++]=a;idx[ptr++]=flip?d:b;idx[ptr++]=flip?b:d;
  idx[ptr++]=b;idx[ptr++]=flip?d:c;idx[ptr++]=flip?c:d;
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.BufferAttribute(pts,3));
 g.setAttribute('uv',new T.BufferAttribute(uv,2));
 g.setIndex(new T.BufferAttribute(idx.subarray(0,ptr),1));
 g.computeVertexNormals();
 return mesh(p,g,m);
}
function line(p,m,fn,r=.004,n=28){
 return tube(p,m,Array.from({length:n+1},(_,i)=>fn(i/n)),r,n);
}
function stamp(draw,w=1024,h=256){
 const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);
 const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
 return metal(0xffffff,.19,.38,{map,alphaTest:.4,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
}
// Flatten only fixed parts, preserving indices, tangent continuity and per-wheel pivots.
function weld(root){
 const batches=new Map();
 root.updateMatrixWorld(true);
 const inv=root.matrixWorld.clone().invert(),matrix=new T.Matrix4();
 root.traverse(o=>{
  if(!o.isMesh)return;
  let batch=batches.get(o.material);
  if(!batch){batch={parts:[],verts:0,indices:0};batches.set(o.material,batch);}
  const g=o.geometry;
  // Most patches already use body coordinates. Avoid walking and
  // renormalizing every vertex of those meshes before copying them.
  if(!o.matrixWorld.equals(root.matrixWorld))g.applyMatrix4(matrix.multiplyMatrices(inv,o.matrixWorld));
  batch.parts.push(g);batch.verts+=g.attributes.position.count;batch.indices+=g.index?.count??g.attributes.position.count;
 });
 root.clear();
 for(const [mat,b] of batches){
  const g=new T.BufferGeometry(),pos=new Float32Array(3*b.verts),nor=new Float32Array(3*b.verts),uv=new Float32Array(2*b.verts);
  const idx=b.verts<65536?new Uint16Array(b.indices):new Uint32Array(b.indices);
  let off=0,ptr=0;
  for(const a of b.parts){
   pos.set(a.attributes.position.array,3*off);nor.set(a.attributes.normal.array,3*off);
   if(a.attributes.uv)uv.set(a.attributes.uv.array,2*off);
   const count=a.index?.count??a.attributes.position.count;
   if(a.index){
    const local=a.index.array;
    for(let i=0;i<count;i++)idx[ptr++]=off+local[i];
   }else for(let i=0;i<count;i++)idx[ptr++]=off+i;
   off+=a.attributes.position.count;a.dispose();
  }
  g.setAttribute('position',new T.BufferAttribute(pos,3));g.setAttribute('normal',new T.BufferAttribute(nor,3));g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(new T.BufferAttribute(idx,1));g.computeBoundingSphere();
  mesh(root,g,mat);
 }
 return root;
}
function wheelAssembly(style,r,w,parked){
 const spin=new T.Group(),hw=w/2,sport=style===1,retro=style===2,truck=style<0;
 const mini=style===4,rally=style===5,wagon=style===6,open=style===7,trail=style===8,ev=style===9;
 spin.userData.parked=parked;
 const rr=r*(retro?.636:truck?.58:trail?.603:mini?.683:style===0?.704:rally?.697:ev?.811:.76);
 const lip=hw+.007;
 // Outer side faces +X. The entire assembly is mirrored at the other side
 // with a half turn about Y, leaving front steering independent from roll.
 const sections=[[rr-.01,-hw],[r*.862,-hw],[r*.955,-hw+.009],[r*.991,-hw+.023],[r,-hw+.042]];
 if(!parked)for(let i of [-1,0,1]){
  const off=i*w*.19;
  sections.push([r,off-.007],[r-.009,off-.004],[r-.009,off+.004],[r,off+.007]);
 }
 sections.push([r,hw-.042],[r*.991,hw-.022],[r*.951,hw-.007],[r*.90,hw+.001],[r*.839,hw+.004],[rr,hw],[rr-.01,hw-.005],[rr-.01,-hw]);
 mesh(spin,new T.LatheGeometry(sections.map(v=>new T.Vector2(...v)),parked?28:56),rubber,0,0,0,0,0,-PI/2);
 ring(spin,sidewall,hw+.003,0,0,r*.88,.0025);
 ring(spin,black,hw+.003,0,0,r*.84,.003);
 if(!parked)for(let k=0;k<48;k++){
  const a=TAU*k/48;
  for(const side of pair){
   const f=(u,v)=>{const rad=r*(.997-.038*u*u),ang=a+v*.012+.037*u;
    return [side*(hw-.061+.055*u),cos(ang)*rad,sin(ang)*rad];};
   patch(spin,black,4,1,f);
  }
 }
 cyl(spin,black,-.012,0,0,rr+.001,w-.05);
 cyl(spin,disc,hw-.039,0,0,rr*.817,.025,'x',48);
 ring(spin,alloy,hw-.027,0,0,rr*.784,.003);
 if(!parked)for(let i=0;i<24;i++){
  let a=i*TAU/24;
  cyl(spin,black,hw-.025,rr*.690*cos(a),rr*.690*sin(a),r*.011,.003,'x',6);
  if(sport){
   // Paired staggered drillings in the swept area of the brake rotor.
   const b=a+.109;
   cyl(spin,black,hw-.025,rr*.583*cos(b),rr*.583*sin(b),r*.010,.003,'x',6);
  }
 }
 if(sport){
  cyl(spin,carbon,hw-.024,0,0,rr*.47,.014,'x',36);
  ring(spin,silver,hw-.018,0,0,rr*.446,.003);
  ring(spin,disc,hw-.019,0,0,rr*.499,.003);
  ring(spin,chrome,hw-.012,0,0,rr*.902,.004);
 }
 ring(spin,carbon,lip-.006,0,0,rr*.96,.016);
 ring(spin,retro?chrome:alloy,lip+.004,0,0,rr*.976,.008);
 const slots=truck?10:[6,5,12,10,6,12,9,5,6,7][style];
 if(mini){
  cyl(spin,white,lip-.018,0,0,rr*.94,.024);
  ring(spin,silver,lip+.002,0,0,rr*.706,.005);
 }else if(trail){
  ring(spin,carbon,lip+.012,0,0,rr*.912,.022);
  for(let k=0;k<16;k++){
   const a=k*TAU/16;
   cyl(spin,alloy,lip+.031,cos(a)*rr*.91,sin(a)*rr*.91,.007,.008,'x',6);
  }
  if(!parked)for(let i=0;i<38;i++){
   const a=i*TAU/38;
   const pad=cube(spin,sidewall,hw-.023,(r-.022)*cos(a),(r-.022)*sin(a),.057,.047,.042);
   pad.rotation.x=a;
  }
 }
 if(retro){
  ring(spin,white,hw+.002,0,0,r*.785,.017);
  cyl(spin,white,hw-.004,0,0,rr*.934,.019);
  cyl(spin,chrome,lip+.009,0,0,rr*.54,.024);
  mesh(spin,new T.SphereGeometry(1,parked?18:32,parked?8:14),chrome,lip+.025,0,0).scale.set(.035,rr*.52,rr*.52);
 }else if(truck){
  cyl(spin,alloy,hw-.008,0,0,rr*.91,.026);
  cyl(spin,carbon,hw+.004,0,0,rr*.51,.032);
 }
 for(let k=0;k<slots;k++){
  const a=k*TAU/slots;
  if(mini){
   const y=cos(a)*rr*.688,z=sin(a)*rr*.688;
   cyl(spin,carbon,lip-.003,y,z,rr*.19,.011,'x',18);
   ring(spin,alloy,lip+.002,y,z,rr*.192,.003,'x',20);
  }else if(rally||wagon||open||trail||ev){
   // Directional aero vanes, paired milled spokes and deep off-road hubs.
   const blade=(u,v)=>{
    const radius=rr*mix(.177,.953,u);
    const width=ev?.495-.217*u:trail?.159-.081*u:open?.076+.015*u:wagon?.037+.017*u:.029+.019*u;
    const sweep=ev?.385*u:trail?0:open?.069*sin(u*PI):rally?-.067*u:.16*u;
    const ang=a+sweep+(v-.5)*(ev?width:width/radius);
    return [lip+.002+(ev?.031*v:.017*sin(PI*u))-.024*(1-u)**5,radius*cos(ang),radius*sin(ang)];
   };
   patch(spin,trail?carbon:rally?white:ev?alloy:chrome,7,4,blade);
   for(const v of [0,1])patch(spin,carbon,6,1,(u,q)=>{const p=blade(u,v);p[0]-=.026*q;return p;});
   if(wagon||open||ev||trail)patch(spin,ev?glassEdge:trail?alloy:carbon,6,2,(u,v)=>{
    const p=blade(mix(ev?.19:.292,.967,u),ev?.68+.29*v:.39+.22*v);
    p[0]+=.002;return p;
   });
  }else if(retro||truck){
   cyl(spin,black,lip+.002,cos(a)*rr*.74,sin(a)*rr*.74,rr*.087,.006,'x',12);
  }else if(sport){
   // Forged Y spoke: a recessed broad root rises into two milled ribs.
   // Use a solid return under each rib so the rim also reads in profile.
   const blade=(fork,u,v)=>{
    const t=fork?mix(.423,.973,u):mix(.187,.46,u);
    const width=fork?.027-.006*u+.007*u**9:.079-.028*u;
    const rad=t*rr;
    const divide=fork*(.091+.134*ease(u)+.023*u);
    const angle=a+divide+.081*t+(v-.5)*width/rad;
    const lift=.011*sin(t*PI)-.017*(1-t)**4+.005*(1-abs(2*v-1)**3);
    return [lip+lift,rad*cos(angle),rad*sin(angle)];
   };
   for(const fork of [0,-1,1]){
    patch(spin,silver,9,6,(u,v)=>blade(fork,u,v));
    for(const v of [0,1])patch(spin,carbon,9,2,(u,t)=>{
     const p=blade(fork,u,v);p[0]-=.027*t;return p;
    });
   }
   patch(spin,carbon,6,2,(u,v)=>{
    const p=blade(0,.21+.649*u,.41+.18*v);p[0]+=.002;return p;
   });
  }else{
   const wedge=(u,v)=>{
    const radius=rr*mix(.155,.965,u),width=(style===0?.067:style===3?.028:.03)*(1-.33*u);
    let an=a+(v-.5)*width/radius+(style===3?.24*u:0);
    return [lip+.008+.013*sin(u*PI)-.009*u,radius*cos(an),radius*sin(an)];
   };
   patch(spin,style===0?alloy:chrome,6,2,wedge);
   for(const v of [0,1])patch(spin,carbon,5,1,(u,f)=>{let pt=wedge(u,v);pt[0]-=.031*f;return pt;});
   if(style===0)patch(spin,carbon,3,1,(u,v)=>{let pt=wedge(.45+u*.44,.3+v*.4);pt[0]+=.002;return pt;});
  }
 }
 if(!retro){
  cyl(spin,style===0||sport?alloy:carbon,lip+.003,0,0,rr*.292,.026);
  if(sport)ring(spin,carbon,lip+.015,0,0,rr*.268,.004);
  for(let k=0;k<(truck?8:5);k++){
   let a=(k+(sport?.5:0))*TAU/(truck?8:5);
   if(sport)cyl(spin,black,lip+.016,cos(a)*rr*.204,sin(a)*rr*.204,.013,.005,'x',12);
   cyl(spin,truck?silver:dark,lip+.019,cos(a)*rr*.204,sin(a)*rr*.204,.009,.012,'x',6);
  }
  cyl(spin,black,lip+.018,0,0,.033,.016);
  ring(spin,style===1?amber:chrome,lip+.026,0,0,.031,.003);
  cube(spin,style===0?tangerine:silver,lip+.028,0,0,.004,.012,.035).rotation.x=.25;
 }
 return weld(spin);
}
function addWheels(g,style,x,r,zs,width){
 let spinner=wheelAssembly(style,r,width,g.userData.parked),wheels=[];
 for(const side of pair)for(const z of zs){
  const hub=new T.Group();hub.userData.parked=g.userData.parked;hub.position.set(side*x,r,z);g.add(hub);
  const spin=spinner.clone();hub.add(spin);spin.scale.x=side;
  if(style!==2&&style>=0){
   const caliper=cube(hub,brakes,side*(width/2-.012),.012,-r*.42,.042,r*.415,r*.183,.016);
   caliper.rotation.x=-.1;
  }
  wheels.push({hub,spin,front:z>0,radius:r});
 }
 g.userData.wheels=wheels;
}
// Smooth Hermite interpolation keeps the curvature continuous between stations.
function profile(samples){
 const slopes=samples.map(([x,y],i)=>{
  const [a,b]=samples[max(0,i-1)],[c,d]=samples[min(i+1,samples.length-1)];
  return (y-b)*(d-y)<0?0:(d-b)/(c-a);
 });
 return u=>{
  let i=0;while(i<samples.length-2&&u>samples[i+1][0])i++;
  const [a,b]=samples[i],[c,d]=samples[i+1],t=sat((u-a)/(c-a));
  return mix(b,d,ease(t))+t*(1-t)*(c-a)*mix(slopes[i],-slopes[i+1],t);
 };
}
const designs=[
 // Rear glass toe, C-pillar crown, A-pillar crown, windshield toe, roof, rear axle, front axle, tire.
 [-.919,-.710,.055,.443,1.435,-.647,.591,.347],
 [-.668,-.237,.079,.513,1.186,-.581,.587,.362],
 [-.870,-.565,.093,.405,1.453,-.634,.611,.333],
 [-.790,-.402,.053,.362,1.275,-.615,.628,.369],
 [-.920,-.738,.159,.553,1.548,-.657,.657,.302],
 [-.898,-.625,.048,.431,1.402,-.640,.606,.348],
 [-.935,-.761,.027,.407,1.468,-.622,.604,.344],
 [-.424,-.248,-.014,.302,1.225,-.614,.618,.325],
 [-.943,-.829,.157,.419,1.702,-.623,.610,.389],
 [-.806,-.315,.034,.532,1.307,-.606,.617,.361]
];
const belts=[
 [[-1,.885],[-.88,.958],[-.46,.946],[.14,.905],[.53,.851],[.82,.813],[1,.777]],
 [[-1,.861],[-.974,.88],[-.913,.848],[-.794,.852],[-.67,.909],[-.36,.88],[-.15,.83],[.27,.779],[.49,.74],[.69,.668],[.89,.556],[1,.495]],
 [[-1,.716],[-.85,.884],[-.56,.928],[.05,.916],[.51,.896],[.82,.805],[1,.693]],
 [[-1,.83],[-.77,.944],[-.47,.932],[.02,.899],[.44,.836],[.72,.775],[1,.683]],
 [[-1,.824],[-.88,.940],[-.38,.936],[.13,.901],[.46,.868],[.82,.779],[1,.725]],
 [[-1,.876],[-.87,.974],[-.48,.939],[.10,.873],[.57,.842],[.88,.753],[1,.697]],
 [[-1,.877],[-.81,.981],[-.34,.933],[.08,.925],[.49,.908],[.78,.825],[1,.736]],
 [[-1,.745],[-.79,.825],[-.57,.840],[-.29,.802],[.13,.764],[.52,.746],[.84,.672],[1,.593]],
 [[-1,1.012],[-.86,1.086],[-.60,1.066],[.05,1.031],[.49,1.020],[.86,.969],[1,.910]],
 [[-1,.812],[-.85,.904],[-.54,.896],[-.32,.851],[.16,.769],[.47,.812],[.71,.744],[.90,.637],[1,.558]]
];

// Mid-engine berlinetta. Work from longitudinal stations instead of one
// constant extrusion. Each section has its own belt height, plan width,
// crown and return, with a rolled, concave door leading into the rear hip.
function coupePanels(W,L,deck,sill){
 const width=profile([[-1,.789],[-.91,.886],[-.76,.958],[-.585,.973],[-.47,.955],
  [-.3,.915],[-.045,.885],[.22,.902],[.425,.94],[.576,.955],[.741,.924],[.916,.858],[1,.767]]);
 const shoulder=profile([[-1,.793],[-.91,.868],[-.795,.905],[-.614,.965],[-.523,.959],
  [-.384,.887],[-.204,.777],[.036,.711],[.243,.716],[.43,.77],[.58,.811],[.713,.756],[.902,.55],[1,.446]]);
 const edge=u=>W*width(u),sq=x=>x*x,bell=x=>Math.exp(-x*x);
 const crown=(t,u)=>{
  const x=abs(t),f=bell((u-.59)/.262),hip=bell((u+.58)/.32);
  const peak=.044+.032*f+.041*hip;
  return deck(u)+sq(x)*(shoulder(u)-deck(u)+peak)-peak*x**13
   +.018*bell((x-.73)/.112)*f-.033*bell((x-.516)/.179)*f
   -.024*bell((x-.543)/.169)*hip+.023*bell((x-.769)/.138)*hip;
 };
 // Roll the rear corners into a shorter, upswept bumper below the lamp
 // blade. The length map leaves the circular wheel apertures untouched.
 const endCut=(u,t,y)=>{
  const a=abs(u),v=sat((a-.764)/.236),e=v*v*(1.92-.92*v),x=abs(t);
  if(u>=0)return e*(.098*x*x+.109*x**6+.017*ease((.343-y)/.14));
  const roll=.078*x*x+.098*x**6;
  const recess=.049*ease((.791-y)/.176)+.154*ease((.59-y)/.41)+.015*bell((y-.663)/.057);
  return -e*(roll+recess);
 };
 const hood=(t,u,off=0)=>{
  let y=crown(t,u);return [edge(u)*t,y+off,L*u-endCut(u,t,y)-.028*ease((u-.885)/.115)*ease((y-.363)/.12)*(1-abs(t)**4)];
 };
 const bottom=u=>sill+.171*ease((-u-.772)/.22)+.021*ease((u-.8)/.20);
 const channel=u=>.245+.389*ease((.381-u)/.895);
 const stations=new Map();
 const skin=(s,u,y,off=0)=>{
  let section=stations.get(u);
  if(!section){
   section={h:crown(1,u),x:edge(u),arch:bell((u+.581)/.19)+bell((u-.587)/.19),
    door:ease((u+.442)/.268)*ease((.436-u)/.448),belt:channel(u)};
   stations.set(u,section);
  }
  const {h,x,arch,door,belt}=section,d=max(0,h-y);
  const rise=1-Math.exp(-d*29);
  const fold=-.091*bell((y-belt)/.151)+.019*bell((y-belt+.147)/.075)
   -.030*bell((y-.27)/.119);
  const rocker=.015*bell((y-.218)/.044);
  const flank=.044-.035*ease((d-.09)/.35)+.012*arch-.009*bell((d-.125)/.051);
  const tail=ease((-u-.748)/.252)*(-.082*ease((.715-y)/.355)+.02*bell((y-.70)/.052));
  const k=rise*(flank+door*fold+rocker+tail-.030*ease((.23-y)/.12));
  return [s*(x+k+off),y,L*u-endCut(u,1,y)];
 };
 const face=(end,t,y,off=0)=>{
  const x=skin(1,end,y)[0],a=abs(t);
  const curve=end===1?.028*ease((y-.363)/.12)*(1-a**4):0;
  return [t*x,y,end*(L+off-curve)-endCut(end,t,y)];
 };
 return {crown,hood,bottom,skin,face};
}

function coupeTail(g,{face,skin,bottom},L,axle,r,rim){
 // Layered rear fascia, with rounded light guides that turn onto the
 // quarter panels. The metal between light and diffuser rolls inwards.
 const at=(x,y,off=0)=>face(-1,x,y,off);
 const strip=(m,x0,x1,cy,h,offset,round=.025)=>{
  patch(g,m,48,10,(a,b)=>{
   const t=mix(x0,x1,a)+(1-2*a)*round*(2*b-1)**6;
   return at(t,cy(abs(t))+(b-.5)*h*(1-.38*(2*a-1)**8),offset+.0035*sin(PI*b));
  });
 };
 const lightY=x=>.667+.036*x*x;
 strip(black,-1,1,lightY,.153,.006,.003);
 strip(lens,-.993,.993,x=>lightY(x)+.013,.103,.011,.005);
 strip(carbon,-.85,.85,x=>.599+.017*x*x,.013,.014);
 // The lower valance curls up around both outlets. Use the same transverse
 // stations for the rim and the inset so their reveals stay even on a turn.
 const ventY=x=>.323+.069*ease((x-.35)/.43);
 strip(carbon,-.969,.969,ventY,.124,.010,.063);
 strip(black,-.953,.953,ventY,.103,.016,.058);
 for(let j=0;j<2;j++)line(g,dark,a=>{
  const t=(2*a-1)*.57;
  return at(t,ventY(abs(t))+.012-j*.024,.023);
 },.004,34);
 const heat=metal(0x836554,.77,.285);
 for(const s of pair){
  for(const m of [reflector,red,brakeCore]){
   const outer=m===reflector,core=m===brakeCore;
   line(g,m,q=>{const t=.152+.834*q;return at(s*t,lightY(t)+.022+(core?.003:0),outer?.017:core?.032:.026);},outer?.017:core?.003:.008,44);
  }
  line(g,red,q=>{const t=.445+.539*q;return at(s*t,lightY(t)-.029+.052*q**6,.024);},.007,26);
  for(let j=0;j<3;j++){
   const t=.657+.082*j;
   line(g,reflector,q=>at(s*(t+.028*q),lightY(t)-.015+.032*q,.021),.007,5);
  }
  const wrap=(m,h,offset)=>patch(g,m,26,8,(a,b)=>{
   const u=-1+.123*a,y=.703+.025*a+(b-.5)*h*(1-a**1.42);
   return skin(s,u,y,offset);
  });
  wrap(glassEdge,.109,.006);wrap(reflector,.055,.011);
  const bridge=(a,b)=>{
   const y=.703+(b-.5)*.101;
   const from=at(s*.984,y,.012),to=skin(s,-.993,y,.011);
   return from.map((k,i)=>mix(k,to[i],a));
  };
  patch(g,lens,5,6,bridge);
  line(g,red,q=>bridge(q,.72),.008);
  line(g,red,q=>skin(s,-.993+.111*q,.725+.003*q,.014),.008);
  // End the shut line inside the moulding, following the rise of the
  // painted wheel-arch return rather than disappearing under its edge.
  const jointY=.54, jointZ=axle-sqrt((rim+.018)**2-(jointY-r)**2);
  line(g,seal,q=>{
   const z=mix(-.883*L,jointZ,q),y=mix(.728,jointY,q)-.012*sin(PI*q);
   const lip=sat((rim+.052-Math.hypot(z-axle,y-r))/.031);
   return skin(s,z/L,y,.0036+.016*lip*lip);
  },.00265,40);
  // The reflector is a lens set into the body. A tube here would float
  // over the concave lower corner when seen from behind.
  for(const [m,h,d] of [[seal,.030,.0035],[reflector,.017,.006]]){
   patch(g,m,18,6,(a,b)=>{
    const q=a+.047*(1-2*a)*(2*b-1)**4;
    return skin(s,-.951+.106*q,.394-.041*q+h*(b-.5),d);
   });
  }
  // Lower quarter: return the painted bumper into the upward kick of
  // the carbon venturi, leaving a low, taut edge behind the rear tire.
  patch(g,carbon,36,12,(a,b)=>{
   const u=mix(-1,(axle-rim)/L,a),pt=skin(s,u,bottom(u),.001);
   pt[0]-=s*.063*b;pt[1]-=b*(.026+.091*(1-a));
   pt[2]+=.093*b*(1-a);return pt;
  });
  // Sections from bumper to rolled metal tip, then back into the bore.
  // The outer socket hugs the changing bumper depth. The cut of the pipe
  // is less steep, giving the lower half a small, visible overhang.
  const [cx,cy,cz]=at(s*.698,.37);
  const outlet=(a,[radius,offset,blend])=>{
   const dx=radius*cos(TAU*a),dy=radius*sin(TAU*a);
   const x=cx+s*dx,y=cy+dy;
   const behind=at(x/at(1,y)[0],y)[2];
   return [x,y,mix(behind,cz+.21*dx-.24*dy,blend)-offset];
  };
  let section=[.105,.002,0];
  for(const [m,next] of [
   [dark,[.096,.022,0]],[carbon,[.089,.028,.12]],
   [black,[.075,.019,.1]],[heat,[.072,.049,.85]],
   [silver,[.068,.061,1]],[chrome,[.063,.063,1]],
   [alloy,[.059,.059,1]],[dark,[.055,.036,.63]],
   [ink,[0,.029,0]]
  ]){
   patch(g,m,44,1,(a,b)=>outlet(a,b?next:section));
   section=next;
  }
  line(g,reverseLamp,t=>at(s*(.244+.169*t),.639+.011*t,.024),.006,14);
 }
 const diffuser=(t,b)=>{
  const p=at(t,bottom(-1),.003),k=abs(t);
  p[0]*=1-.081*b;
  p[1]-=b*(.167-.055*k**5);
  p[2]+=.093*b-.062*(1-k*k)*sin(PI*b);
  return p;
 };
 patch(g,carbon,52,14,(a,b)=>diffuser(a*2-1,b));
 patch(g,black,52,2,(a,b)=>{const p=diffuser(a*2-1,1);p[2]+=.50*b;return p;});
 for(const t of [-.91,-.55,-.31,0,.31,.55,.91]){
  patch(g,dark,12,5,(a,b)=>{
   const pt=diffuser(t,.21+.76*a);
   pt[2]-=.067*b*sin(PI*a*.75);pt[1]-=b*.014;return pt;
  });
  line(g,carbon,a=>{const pt=diffuser(t,.21+.76*a);pt[2]-=.067*sin(PI*a*.75);pt[1]-=.014;return pt;},.008);
 }
}

// Only the active and showroom models need an open cabin on the three
// closed-roof cars. The glass, seats and steering wheel are real geometry.
// A rolled lip, recessed seal and a slightly convex rear optic share one
// perimeter. The painted fairing closes towards +Z, the driver looks into -Z.
const mirrorOptic=metal(0x94bbcf,.79,.078,{envMapIntensity:1.35,emissive:0x0d2335,emissiveIntensity:.34});
function mirrorPod(g,s,kind,cap){
 const classic=kind===2,compact=kind===4,blade=kind===3||kind===7||kind===9;
 const truck=kind<0,tall=kind===8,round=classic||compact;
 const w=truck?.101:classic?.094:compact?.101:tall?.122:blade?.122:.114;
 const h=truck?(kind===-1?.195:.081):classic?.087:compact?.078:tall?.081:blade?.056:.067;
 const depth=truck?.126:round?.112:blade?.137:.145;
 const n=32,z0=-depth*.45;
 // A smooth oval for the vintage/compact models. The other caps sweep up
 // towards a narrower outer tip. All coordinates are local to the swivel.
 const section=(angle,r,z)=>{
  const a=cos(angle),b=sin(angle),sq=truck?.45:tall?.34:round?0:.285;
  const x=a*r*(1+sq*b*b),y=b*r*(1+sq*a*a);
  return [s*w*(x+(truck||round?0:.055*y)),h*y*(truck||round?1:1-.142*x)+(blade?.016:round||truck?0:.009)*x,z+z0];
 };
 const skin=(a,v)=>{
  const q=v*PI*.5,r=cos(q)*(.985+.066*sin(PI*v));
  const p=section(a,r,depth*sin(q));
  if(!round&&!truck)p[0]-=s*.022*sin(q)**2;
  return p;
 };
 if(round||truck)patch(g,cap,n,8,(u,v)=>skin(u*TAU,v));
 else{
  patch(g,cap,n/2,9,(u,v)=>skin(PI*u,v));
  patch(g,carbon,n/2,9,(u,v)=>skin(PI*(1+u),v));
  line(g,kind===5?amber:dayLamp,t=>{
   const p=skin(.055,.105+.385*t);p[0]+=s*.0015;p[2]+=.0017;return p;
  },.0038,12);
 }
 patch(g,classic?chrome:glassEdge,n,4,(u,v)=>section(TAU*u,.985-.096*v+.042*sin(PI*v),-.015*sin(v*PI*.5)));
 patch(g,seal,n,2,(u,v)=>section(TAU*u,.890-.061*v,-.015+.006*v));
 if(!g.userData.parked){
  line(g,classic?alloy:carbon,u=>section(u*TAU,.916,-.014),.0029,n);
  if(classic)line(g,chrome,u=>section(u*TAU,1.002,-.004),.0051,n);
 }
 patch(g,mirrorOptic,n,6,(u,v)=>section(TAU*u,.836*v,-.009-.009*(1-v*v)));
}
function wingMirror(g,s,style,W,foot,paint){
 const vintage=style===2,tall=style===8,high=vintage?.142:tall?.123:.098;
 const x=W+(vintage?.109:tall?.105:.111),y=foot[1]+high,z=foot[2]-(vintage?.086:.107);
 const pod=new T.Group();pod.userData.parked=g.userData.parked;
 pod.position.set(s*x,y,z);pod.rotation.y=s*(vintage?.265:.196);pod.rotation.x=.047;
 g.add(pod);
 const base=[foot[0]-s*.013,foot[1]-.014,foot[2]+.006];
 const joint=[s*(x-(vintage?.044:.069)),y-(vintage?.068:tall?.043:.029),z+.014];
 if(vintage){
  const ankle=[foot[0]+s*.042,foot[1]-.007,foot[2]-.017];
  tube(g,seal,[base,ankle],.029,6,10);
  tube(g,chrome,[ankle,[s*(W-.02),y-.126,z+.028],joint],.0155,14,10);
  mesh(g,new T.SphereGeometry(.028,12,8),chrome,...joint);
 }else{
  // Flatten the mount at the glass and narrow it as it leaves the pillar.
  patch(g,glassEdge,12,12,(u,v)=>{
   const a=u*TAU,b=.022+.013*v**6+.024*(1-v)**6;
   return [mix(base[0],joint[0],v),mix(base[1],joint[1],v)-.017*sin(v*PI)+b*sin(a),
    mix(base[2],joint[2],v)+b*(1.45-.4*v)*cos(a)];
  },s<0);
  tube(g,seal,[base,[foot[0]+s*.023,foot[1]-.006,foot[2]]],.044,6,10);
 }
 mirrorPod(pod,s,style,vintage?chrome:style===5?tangerine:style===8?carbon:paint);
}

function passengerInterior(g,{H,W,L,frontFoot,rearFoot,wind,footPt,style,sideGlass}){
 const spider=style===7,high=H-1.18,seatY=spider?.713:.78+.38*high;
 const headY=H-(spider?.192:.237),seatZ=spider?-.315:style===0?-.257:-.217;
 const textile=metal(spider?0x854026:style===6?0x67422b:0x293340,.055,.81,{envMapIntensity:.28});
 const bolsters=metal(0x111c25,.09,.66,{envMapIntensity:.32});
 const seams=metal(spider?0xffd795:style===0?0x54bdac:style===2?0xc9ac81:0x98afc6,.25,.58);
 const lining=basic(0x071421);
 // Seat the window sill and firewall inside the opening to prevent paint
 // showing through the glass where the door meets the roof.
 for(const side of pair){
  for(const across of [true,false]){
   const lip=u=>across?footPt(side<0?0:1,u*2-1):footPt(u,side);
   patch(g,lining,30,2,(u,v)=>{
    const p=lip(u);p[0]*=1-.21*v;p[1]=mix(p[1]+.014,.28,v);
    p[2]*=1-.048*v;return p;
   });
   patch(g,seal,32,2,(u,v)=>{
    const p=lip(u),q=across?wind(side,u,.045):sideGlass(side,u,.05);
    p[1]+=.016;return p.map((x,k)=>mix(x,q[k],v));
   });
  }
 }
 const tailZ=L*rearFoot,frontZ=frontFoot*L;
 cube(g,lining,0,.29,(tailZ+frontZ)*.5,1.46,.034,frontZ-tailZ);
 const top=footPt(1,0)[1];
 patch(g,bolsters,24,7,(a,b)=>{
  const x=2*a-1,w=wind(1,.042+.916*a,.025);
  return [mix(.683*x,w[0],b),mix(top+.054+.035*x*x,w[1],b)+.014*sin(b*PI),mix(frontZ-.375,w[2],b)];
 });
 cube(g,bolsters,0,top-.024,frontZ-.325,W*1.43,.16,.151,.027);
 cube(g,seal,.359,top+.046,frontZ-.379,.365,.112,.189,.043);
 const wheel=new T.Group();g.add(wheel);wheel.position.set(.36,top+.012,frontZ-.543);wheel.rotation.x=.33;
 ring(wheel,seal,0,0,0,.152,.017,'z',32);cyl(wheel,bolsters,0,0,0,.061,.058,'z',16);
 for(const a of [PI+.09,-.09,-PI/2])tube(wheel,bolsters,[[0,0,0],[.15*cos(a),.15*sin(a),0]],.014);
 cube(wheel,seams,0,.151,0,.011,.027,.034);
 for(const s of pair){
  const x=s*W*.406;
  cube(g,textile,x,seatY,seatZ,.448,.616,.152,.068).rotation.x=-.17;
  cube(g,bolsters,x,headY,seatZ-.081,.246,.198,.135,.055).rotation.x=-.211;
  cube(g,seams,x,headY+.012,seatZ-.009,.071,.009,.006);
  for(const q of pair){
   cube(g,bolsters,x+q*.179,seatY+.03,seatZ+.055,.107,.491,.157,.046).rotation.x=-.17;
   tube(g,seams,[[x+q*.131,seatY-.103,seatZ+.119],[x+q*.144,seatY+.144,seatZ+.069],
    [x+q*.113,seatY+.257,seatZ+.029],[x+q*.087,seatY+.291,seatZ+.012]],.004,10,5);
  }
 }
 if(spider){
  // Exposed seat cushions, console and rear bulkhead with two roll hoops.
  for(const s of pair){
   const x=s*W*.406;
   cube(g,textile,x,.426,-.057,.448,.132,.501,.062);
   for(const k of pair)cube(g,bolsters,x+k*.196,.469,-.051,.091,.122,.476,.04);
   tube(g,alloy,[[x-.179,.797,-.626],[x-.155,1.122,-.644],[x-.092,1.168,-.636],
    [x+.092,1.168,-.636],[x+.155,1.122,-.644],[x+.179,.797,-.626]],.027,24,10);
   cube(g,bolsters,x,.949,-.651,.269,.316,.044,.019);
   line(g,chrome,q=>sideGlass(s,q,.02,.004),.009);
   line(g,textile,q=>sideGlass(s,q,.022,-.027),.025);
   for(let j=0;j<5;j++)cube(g,textile,x,.594+j*.052,seatZ+.112-j*.009,.264,.045,.02,.009);
   cube(g,seal,x,.995,-.438,.2,.15,.059,.027);
  }
  cube(g,bolsters,0,.63,-.737,1.318,.377,.165,.071);
  cube(g,bolsters,0,.49,-.018,.19,.31,1.208,.05);
  cube(g,alloy,0,.648,.105,.136,.016,.317,.007);
  cube(g,seal,0,.651,.08,.086,.018,.167,.007);
  cyl(g,chrome,0,.713,.094,.012,.11,'y',12);
  mesh(g,new T.SphereGeometry(.034,12,8),bolsters,0,.77,.094);
  for(const x of [.291,.414]){
   cyl(g,black,x,top+.031,frontZ-.48,.052,.046,'z');
   ring(g,alloy,x,top+.031,frontZ-.506,.052,.006,'z',18);
   tube(g,red,[[x,top+.032,frontZ-.507],[x+.032,top+.047,frontZ-.507]],.003);
  }
  const anchor=wind(1,.5,.982);
  tube(g,carbon,[anchor,[0,anchor[1]-.059,anchor[2]-.059]],.011);
  cube(g,seal,0,anchor[1]-.064,anchor[2]-.072,.215,.056,.027,.013);
  cube(g,mirrorOptic,0,anchor[1]-.064,anchor[2]-.087,.193,.044,.006);
  return;
 }
 if(style!==3&&style!==9){
  cube(g,textile,0,seatY+.03,tailZ+.57,1.25,.531,.176,.052);
  for(const s of pair)cube(g,bolsters,s*.351,headY-.096,tailZ+.51,.246,.176,.15,.05);
 }else cube(g,bolsters,0,.78,tailZ+.49,1.29,.27,.76,.035);
 cube(g,seal,0,H-.125,frontZ-.76,.215,.056,.027,.014);
 tube(g,seal,[[0,H-.10,frontZ-.76],[0,H-.035,frontZ-.86]],.009);
}
export function makeCar(info,style=0,parked=false){
 const g=new T.Group(),W=info.w/2,L=info.l/2,paint=enamel(info.color);
 g.userData.parked=parked;
 const hatch=style===0,sport=style===1,retro=style===2,gt=style===3;
 const mini=style===4,rally=style===5,wagon=style===6,open=style===7,trail=style===8,ev=style===9;
 const [rearFoot,rearTop,frontTop,frontFoot,H,rearAxle,frontAxle,r]=designs[style];
 const roof=hatch||rally||ev||trail?glassEdge:retro||mini?white:gt?carbon:paint;
 const rim=r+.031,axles=[rearAxle*L,frontAxle*L],deck=profile(belts[style]);
 const sill=sport?.134:retro?.205:trail?.241:open||ev?.149:.17;
 const flare=u=>Math.exp(-((min(abs(u*L-axles[0]),abs(u*L-axles[1]))/.525)**2));
 const taper=retro?.214:mini?.167:trail?.081:open?.155:ev?.189:.121;
 const edge=u=>W*((trail?.952:open||ev?.911:.932)+(sport?.048:rally?.061:open||ev?.063:.029)*flare(u)-taper*pow(abs(u),11));
 const cut=t=>(retro?.155:mini||open||ev?.136:trail?.047:.080)*t**2+(retro?.105:trail?.043:.063)*t**8;
 const coupe=sport?coupePanels(W,L,deck,sill):null;
 const crown=coupe?.crown??((t,u)=>deck(u)-.014*t*t+(retro?.087:gt?.083:open?.104:ev?.093:rally?.054:.038)*flare(u)*t**4
  -.048*t**16+(retro?.005:.014)*Math.exp(-(((abs(t)-.66)/.09)**2))*ease((u-frontFoot)*6));
 const hood=coupe?.hood??((t,u,off=0)=>[t*edge(u),crown(t,u)+off,u*L-u**11*cut(t)]);
 const bottom=coupe?.bottom??(()=>sill);
 // Reuse exact longitudinal stations within this body only. The same
 // section is sampled at many heights and on both sides of the car.
 const stations=new Map();
 const skin=coupe?.skin??((side,u,y,off=0)=>{
  let section=stations.get(u);
  if(!section){
   section={h:crown(1,u),x:edge(u),bulge:flare(u),sweep:u**11};
   stations.set(u,section);
  }
  const d=max(0,section.h-y);
  const k=.034*(1-Math.exp(-d*60))-.011*ease((d-.072)/.045)
   -.043*ease((d-.12)/.49)+.018*ease((.343-y)/.083)-.045*ease((.245-y)/.095)
   +.009*section.bulge*ease(d*12)
   +(ev||open?-.035*sin(PI*sat(d/.58))*Math.exp(-((u/.42)**2))+.016*ease((d-.38-.078*u)/.045):0)
   +(trail?.012*ease((d-.205)/.045)-.014*ease((d-.257)/.045):0);
  return [side*(section.x+k+off),y,u*L-section.sweep*(cut(1)+.04*ease((.31-y)/.18))];
 });
 const face=coupe?.face??((side,t,y,off=0)=>{
  const x=skin(1,side,y)[0];
  return [t*x,y,side*(L-cut(t)-.04*ease((.31-y)/.18)+off)];
 });
 // A crown, a subtle shoulder break and separate stamped quarters over actual wheel openings.
 const interior=sport||open||!parked;
 const footWidth=retro?.871:sport?.849:.905;
 const opening=(t,v)=>{
  const k=1-min(1,abs(t)/footWidth)**2;
  return mix(rearFoot-.024*k,frontFoot+.024*k,v);
 };
 if(sport){
  // Follow the cowl and sill in a continuous grid and omit the cockpit
  // cells. Keeping the surround indexed preserves the fender normals.
  patch(g,paint,96,144,(a,b)=>{
   const i=a*96-48,j=b*144;
   const t=Math.sign(i)*(abs(i)<=40?footWidth*abs(i)/40:mix(footWidth,1,(abs(i)-40)/8));
   const u=j<24?mix(-1,opening(t,0),j/24):j>108?mix(opening(t,1),1,(j-108)/36):opening(t,(j-24)/84);
   return hood(t,u);
  },true,(i,j)=>i>=8&&i<88&&j>=24&&j<108);
 }else if(interior){
  // Centre the aperture on the actual A/C pillar footprint. The shared rim
  // is sampled by integer grid coordinates so it stays watertight.
  patch(g,paint,64,80,(a,b)=>{
   const i=a*64-32,j=Math.round(b*80);
   const x=abs(i),t=Math.sign(i)*(x<=26?footWidth*x/26:mix(footWidth,1,(x-26)/6));
   const u=j<10?mix(-1,opening(t,0),j/10):j>58?mix(opening(t,1),1,(j-58)/22):opening(t,(j-10)/48);
   return hood(t,u);
  },true,(i,j)=>i>=6&&i<58&&j>=10&&j<58);
 }else patch(g,paint,56,68,(a,b)=>hood(a*2-1,b*2-1),true);
 for(const s of pair){
  patch(g,paint,60,sport?34:24,(a,b)=>{const t=2*a-1,y=mix(bottom(s),crown(t,s),b);return face(s,t,y);},s<0);
  const sidePatch=(f,n)=>patch(g,paint,sport?max(n,42):n,sport?42:26,(v,t)=>{
   const [z,base]=f(v),u=z/L;
   return skin(s,u,mix(max(base,bottom(u)),crown(1,u),1-(1-t)**(sport?1.35:1)));
  },s>0);
  let start=-L;
  for(const axle of axles){
   let end=axle-rim;
   sidePatch(v=>[mix(start,end,v),sill],24);
   const arch=(q,offset=0)=>{
    if(q<0||q>1)return [axle+(q<0?-1:1)*(rim+offset),mix(r,sill,abs(q<0?q:q-1)*4)];
    return [axle-(rim+offset)*cos(PI*q),r+(rim+offset)*sin(PI*q)];
   };
   sidePatch(v=>arch(v),48);
   const lip=(a,b,off)=>{
    const [z,y]=arch(a*1.5-.25,b);return skin(s,z/L,y,off);
   };
   patch(g,black,72,2,(a,b)=>lip(a,0,-b*.24));
   const archWidth=trail?.062:rally?.037:retro?.012:.021;
   patch(g,retro?chrome:trail||rally?carbon:dark,72,4,(a,b)=>lip(a,mix(-.006,archWidth,b),.006+(trail?.023:.008)*sin(b*PI)));
   patch(g,trail?dark:paint,72,5,(a,b)=>lip(a,mix(archWidth,trail?.075:.052,b),.003+.016*(1-b)**2));
   start=axle+rim;
  }
  sidePatch(v=>[mix(start,L,v),sill],24);
  // Dark wheel liners and a returned bottom edge at the rocker panel.
  for(const z of axles)cyl(g,black,s*(W-.227),r,z,rim+.008,.025);
  if(sport){
   // Close the lower returns and inner arch cheeks. These are visible at
   // a grazing angle between the front splitter and the tire.
   for(const end of pair){
    const start=axles[end>0?1:0]+end*rim;
    const lip=(a,b)=>{
     const u=mix(start/L,end,a),pt=skin(s,u,bottom(u));
     pt[0]-=s*b*.36;pt[1]-=.014*b;return pt;
    };
    patch(g,dark,32,3,lip);
    patch(g,carbon,32,4,(a,b)=>{
     const p=lip(a,0);p[1]-=(end===1?.038:.024)*b;p[0]+=s*.008*sin(PI*b);return p;
    });
   }
   for(const z of axles)for(const dir of pair)patch(g,black,4,6,(a,b)=>{
    const pt=skin(s,(z+dir*rim)/L,mix(.108,r+.012,b));
    pt[0]-=s*.285*a;return pt;
   });
   // A swept rocker blade rises into the rear wheelhouse. The inner edge
   // follows the door instead of exposing a straight bar in side elevation.
   const rocker=(a,t)=>{
    const u=mix((axles[0]+rim)/L,(axles[1]-rim)/L,a);
    const aft=(1-a)**5,nose=a**5,base=.102+.024*mix(aft,nose,.43);
    let y=base+t*(.088+.144*aft+.033*nose+.025*sin(PI*a));
    const outer=W-.016-.028*sin(PI*a),inner=skin(1,u,y)[0];
    return [s*(mix(outer,inner+.002,t**1.77)+.011*sin(PI*t)),y,u*L];
   };
   patch(g,carbon,48,5,(a,t)=>rocker(a,t*.28));
   patch(g,paint,48,10,(a,t)=>rocker(a,.28+.72*t));
   patch(g,black,48,2,(a,t)=>{const v=rocker(a,0);v[0]-=s*t*.35;return v;});
   for(const a of [0,1])patch(g,black,16,2,(t,q)=>{
    const p=rocker(a,t);p[0]-=s*.312*q;return p;
   });
  }else{
   cube(g,dark,s*(W-.074),sill+.02,(axles[0]+axles[1])/2,.104,.09,axles[1]-axles[0]-rim*2+.04,.022);
   cube(g,retro?chrome:paint,s*(W-.037),sill+.056,(axles[0]+axles[1])/2,.069,.052,axles[1]-axles[0]-rim*2-.03,.019);
  }
 }
 // Pull the floor pan back behind the curved nose and tail. Its corners
 // must stay inside the stamped returns, especially on short overhangs.
 cube(g,black,0,sill+.071,sport?.072:0,W*(sport?1.50:1.364),.169,L*(sport?1.685:1.743),.041);
 // The glasshouse has matching roof and foot boundaries. Each window is
 // surrounded by its own seal and includes a gently curved outer surface.
 const rear=(t)=>mix(rearFoot,rearTop,t)-(retro?.045:.011)*sin(PI*t);
 const front=t=>mix(frontFoot,frontTop,t)+.029*sin(PI*t);
 const roofWidth=u=>W*((retro?.767:sport?.709:gt||ev?.70:trail?.869:wagon?.803:open?.764:.786)-(sport?.035:trail?.034:.055)*(2*u-1)**4);
 const roofY=(a,t)=>H-(sport?.026:mini?.072:ev?.065:trail?.019:.035)*(2*a-1)**2-.035*t*t-.023*t**10;
 const headPt=(a,t)=>[t*roofWidth(a),roofY(a,t),mix(rearTop,frontTop,a)*L+(.070-.070*t*t)*(2*a-1)];
 const footPt=(a,t)=>{
  const u=opening(t*footWidth,a);
  const [x,y,z]=hood(t*footWidth,u);return [x,y-.014,z];
 };
 // A formed screen has a smooth optical surface. The end points still
 // land on the fenders, without copying the stamped hood flutes into glass.
 const glassBase=sport?[0,1].map(a=>[footPt(a,0),footPt(a,1)]):null;
 const wind=(end,u,v,off=0)=>{
  const t=2*u-1,a=end<0?0:1,b=footPt(a,t),e=headPt(a,t),bulge=sin(PI*v);
  if(sport){
   const [mid,corner]=glassBase[a],d=t*t;
   b[0]=t*corner[0];
   b[1]=mix(mid[1],corner[1],d)+(end===1?.006:.011)*(1-d);
   b[2]=mix(mid[2],corner[2],d);
  }
  return [mix(b[0],e[0],v)+t*.016*bulge,
   mix(b[1],e[1],v)+.018*bulge+off*.5,
   mix(b[2],e[2],v)+end*((end>0?.029:retro?.045:.011)*L*bulge+off+.020*bulge*(1-t*t))];
 };
 const sideGlass=(s,u,v,off=0)=>{
  const a=footPt(u,1),b=headPt(u,1);
  if(sport){
   const r=glassBase[0][1],f=glassBase[1][1];
   // A single convex section between pillars, seated in the belt seal.
   a[0]=mix(r[0],f[0],u)+.008*sin(PI*u);
  }
  return [s*(mix(a[0],b[0],v)+.016*sin(v*PI)+off),
   mix(a[1],b[1],v)+.018*sin(v*PI),
   L*mix(rear(v),front(v),u)+(a[2]-L*mix(rearFoot,frontFoot,u))*(1-v)];
 };
 // Dark inner lining on the far side keeps the cabin shaded. The near
 // pane shows the bucket seats and binnacle beneath the sky reflection.
 const tint=interior?metal(sport?0x1b344e:0x254461,sport?.56:.45,.103,{
  envMapIntensity:sport?1.32:1.19,side:open?T.DoubleSide:T.FrontSide,transparent:true,opacity:open?.36:sport?.67:.485,depthWrite:false
 }):glass;
 const lining=interior?new T.MeshBasicMaterial({color:0x07111c,side:T.BackSide}):null;
 const framed=(surface,u0,u1,v0,v1,flip)=>{
  if(!open)patch(g,lining,sport?40:24,sport?18:10,surface,flip);
  for(const [l,r,t,b] of [[0,1,0,v0],[0,1,v1,1],[0,u0,v0,v1],[u1,1,v0,v1]]){
   patch(g,glassEdge,l===0&&r===1?(sport?42:25):(sport?4:3),l===0&&r===1?(sport?4:3):(sport?18:14),
    (u,v)=>surface(mix(l,r,u),mix(t,b,v)),flip);
  }
 };
 if(sport){
  const suede=metal(0x111924,.03,.85,{envMapIntensity:.25}),thread=metal(0xad2237,.07,.69);
  const shadow=basic(0x05111f);
  // Turn the painted lips down into a deep tub and roll the top edge
  // into the window seals. Nothing spans the cabin at shoulder height.
  for(const s of pair){
   const a=s<0?0:1;
   for(const end of [false,true]){
    const lip=q=>end?footPt(a,2*q-1):footPt(q,s);
    patch(g,shadow,end?80:84,3,(q,k)=>{
     const p=lip(q);p[0]*=1-.181*k;p[1]=mix(p[1]+.014,.27,k);return p;
    });
    patch(g,seal,end?80:84,6,(q,k)=>{
     const p=lip(q),b=end?wind(s,q,.047):sideGlass(s,q,.043);
     p[1]+=.014;
     return p.map((v,i)=>mix(v,b[i],k));
    });
   }
   const rail=q=>sideGlass(s,q,.018,-.015);
   line(g,suede,rail,.017,40);
   line(g,thread,q=>{const p=rail(.32+.51*q);p[1]-=.028;return p;},.004,24);
  }
  cube(g,shadow,0,.274,-.09,W*1.411,.018,2.99);
  cube(g,shadow,0,.663,-.769,1.32,.730,.158,.067);
  // Sculpted dashboard, instrument hood, hub and a three-spoke wheel.
  patch(g,suede,40,14,(u,v)=>{
   const t=2*u-1,p=wind(1,.046+.908*u,.028);
   return [mix(.685*t,p[0],v),mix(.79+.048*t*t,p[1],v)+.024*sin(PI*v),mix(.504+.106*t*t,p[2],v)];
  });
  cube(g,suede,0,.674,.661,1.321,.247,.321,.053);
  cube(g,seal,.323,.821,.638,.381,.134,.237,.051);
  cube(g,shadow,.323,.83,.519,.321,.092,.014,.006);
  const handwheel=new T.Group();g.add(handwheel);
  handwheel.position.set(.326,.833,.393);handwheel.rotation.x=.205;
  ring(handwheel,seal,0,0,0,.150,.017,'z');
  for(const a of [-.17,PI+.17,-PI*.5]){
   tube(handwheel,suede,[[0,0,0],[.075*cos(a),.065*sin(a),.008],[.147*cos(a),.147*sin(a),0]],.017);
  }
  cyl(handwheel,suede,0,0,0,.062,.063,'z',16);
  cube(handwheel,thread,0,.15,0,.014,.030,.037,.006);
  cube(g,seal,0,.52,.111,.185,.273,.837,.044);
  for(const side of pair){
   const x=side*.337;
   cube(g,suede,x,.759,-.274,.423,.592,.142,.061).rotation.x=-.2;
   cube(g,suede,x,1.034,-.345,.231,.167,.121,.056).rotation.x=-.2;
   cube(g,suede,x,.433,.036,.438,.125,.532,.055);
   for(const k of pair){
    cube(g,seal,x+k*.181,.76,-.193,.091,.482,.173,.042).rotation.x=-.19;
    tube(g,thread,[[x+k*.178,.642,-.072],[x+k*.189,.906,-.139],[x+k*.168,.978,-.159],[x+k*.097,1.048,-.267],[x+k*.082,1.095,-.283]],.006);
   }
   cube(g,thread,x,1.064,-.282,.087,.010,.010,.004);
  }
 }
 if(!sport&&interior)passengerInterior(g,{H,W,L,frontFoot,rearFoot,wind,footPt,style,sideGlass});
 const mirrorGlass=sport?metal(0x8ba8c2,.86,.103,{envMapIntensity:1.48}):mirrorOptic;
 for(const s of pair){
  const rimMat=retro?chrome:glassEdge;
  if(!open||s>0){
   if(interior&&(!sport||s>0))framed((u,v)=>wind(s,u,v),.046,.954,.065,.928,s<0);
   else patch(g,glassEdge,sport?52:32,16,(u,v)=>wind(s,u,v),s<0);
   patch(g,interior&&(!sport||s>0)?tint:glass,sport?52:32,sport?28:16,(u,v)=>wind(s,.045+.91*u,.063+.867*v,.0045),s<0);
   for(const f of [0,1])line(g,rimMat,u=>wind(s,u,f,.004),retro?.014:.009);
   if(s>0){
    for(const off of [.188,.563]){
     line(g,seal,u=>wind(1,off-.085+u*.333,.066+.029*u,.010),.009);
     line(g,seal,u=>wind(1,off+u*.079,.017+.062*u,.013),.006);
    }
   }else{
    for(let i=0;i<6;i++)line(g,carbon,u=>wind(-1,.067+.866*u,.18+i*.112,.006),.0018);
    if(hatch)line(g,seal,u=>wind(-1,.49+.34*u,.091+.043*u,.015),.012);
   }
  }
  const B=hatch?.461:retro?.45:mini?.422:rally?.385:wagon?.502:trail?.543:open?.185:ev?.347:.283;
  const cEnd=hatch?.095:retro?.082:sport?.207:trail||wagon?.056:ev?.15:rally?.132:.126;
  if(!open){
   if(interior)framed((u,v)=>sideGlass(s,u,v),cEnd+.006,.955,.067,.887,s>0);
   else patch(g,glassEdge,44,16,(u,v)=>sideGlass(s,u,v),s>0);
   const borders=sport?[[cEnd,.961]]:[[cEnd,B-.020],[B+.021,.958]];
   for(const [l,h] of borders)patch(g,tint,sport?42:18,sport?22:13,(u,v)=>{
    let q=.062+.833*v,bevel=.018*(2*v-1)**8;
    return sideGlass(s,mix(l+bevel,h-bevel,u),q,.005);
   },s>0);
   if(!sport)patch(g,retro?paint:roof,5,14,(u,v)=>sideGlass(s,B+(u-.5)*.037,v,.007),s>0);
   if(wagon||trail)patch(g,glassEdge,4,14,(a,b)=>sideGlass(s,(trail?.225:.211)+(a-.5)*.021-b*.024,b,.010),s>0);
  }
  // Filleted, body-coloured A and C pillars wrap from the side to the screen.
  for(const end of open?[1]:pair){
   const a=end<0?0:1,b=s<0?0:1;
   const post=(u,v)=>{
    const from=sideGlass(s,end<0?u*cEnd*.91:1-u*.030,v,.008);
    const to=wind(end,b+(s<0?1:-1)*.034*(1-u),v,.009);
    return [mix(to[0],from[0],u)+s*.024*sin(PI*u),mix(to[1],from[1],u),mix(to[2],from[2],u)+end*.017*sin(PI*u)];
   };
   patch(g,retro||end===-1?paint:hatch?glassEdge:paint,9,16,post);
   line(g,seal,v=>post(0,v),.005);
   line(g,retro?chrome:seal,v=>post(1,v),.006);
  }
  line(g,rimMat,u=>sideGlass(s,u,.045,.012),retro?.014:.010);
  if(!open)line(g,rimMat,u=>sideGlass(s,u,.956,.008),.010);
  line(g,seal,u=>sideGlass(s,u,0,.001),.009);
  // Door hems and panel joints follow the quarter panel at every height.
  const rearDoor=sport?-.359:open?-.368:mix(rearFoot,frontFoot,B-(wagon||trail?.019:.083)),frontDoor=min(min(.381,frontFoot-.033),frontAxle-(rim+.056)/L);
  const rearHem=sport?.146:.022,frontHem=sport?-.084:-.035;
  const hemY=u=>sport?.219+.115*(1-u)**2.24+.028*u**8:trail?.322:.258;
  for(const [z,delta] of [[rearDoor,rearHem],[frontDoor,frontHem]]){
   line(g,seal,v=>{
    const u=z+delta*(1-v)**(sport?2.1:2),y=mix(hemY(z===rearDoor?0:1),crown(1,z),v);
    return skin(s,u,y,.003);
   },.0042);
   line(g,seal,v=>{
    // Stay on the near shoulder all the way to the glass, on either side.
    if(sport)return hood(s*mix(1,footWidth,v),z,.003);
    const a=skin(s,z,crown(1,z)),b=footPt((z-rearFoot)/(frontFoot-rearFoot),s);
    return [mix(a[0],b[0],v),mix(a[1],b[1]+.015,v)+.019*sin(v*PI)+.004,mix(a[2],b[2],v)];
   },.004,8);
  }
  line(g,seal,v=>skin(s,mix(rearDoor+rearHem,frontDoor+frontHem,v),hemY(v),.004),.0035);
  const handle=rearDoor+(sport?.063:.089),hy=crown(1,handle)-(sport?.077:.129),hx=skin(1,handle,hy)[0];
  if(sport){
   for(const [m,w,h,d] of [[seal,.076,.025,.005],[paint,.067,.016,.009]]){
    patch(g,m,16,5,(a,b)=>skin(s,handle+(a-.5)*w,hy+(b-.5)*h-.019*(a-.5),d));
   }
  }else{
   cube(g,seal,s*hx,hy,L*handle,.026,.039,.188,.009);
   cube(g,retro?chrome:carbon,s*(hx+.013),hy+.004,L*handle,.018,.022,.166,.008);
  }
  if(trail||wagon){
   // The rear door bends around the front of the rear wheel opening.
   const top=mix(rearFoot,frontFoot,trail?.22:.207),base=rearAxle+(rim+.067)/L;
   const h=crown(1,top)-.124;
   line(g,seal,q=>skin(s,mix(base,top,ease((q-.46)/.54)),mix(hemY(0),crown(1,top),q),.005),.0045);
   line(g,seal,q=>skin(s,mix(base,rearDoor+rearHem,q),hemY(0),.004),.004);
   line(g,seal,q=>hood(s*mix(1,footWidth,q),top,.003),.004);
   for(const [m,d,z] of [[seal,.006,.019],[wagon?alloy:carbon,.014,.011]]){
    patch(g,m,14,4,(a,b)=>skin(s,top+.066+a*.078,h+z*(2*b-1),d+.003*sin(b*PI)));
   }
  }
  if(trail){
   // Hinge pins straddle each actual leading door seam. Keep clear of
   // the front door handle, which is above and behind the B-pillar.
   for(const [u,k] of [[rearDoor,rearHem],[frontDoor,frontHem]])for(const y of [.464,.709]){
    const seam=u+k*((crown(1,u)-y)/(crown(1,u)-hemY(0)))**2;
    for(const q of pair)patch(g,dark,5,4,(a,b)=>skin(s,seam+q*(.004+.019*a),y+(b-.5)*(.051-.016*a),.009));
    const [x,,z]=skin(s,seam,y,.021);
    cyl(g,carbon,x,y,z,.014,.066,'y',12);
    for(const q of pair)cyl(g,disc,x,y+.029*q,z,.015,.008,'y',12);
   }
  }
  // A door-mounted mirror with rubber foot, blade, lower shell and reflective inset.
  const mp=sideGlass(s,.927,.095,.002),mz=mp[2]-.05;
  if(sport){
   tube(g,seal,[mp,[s*(W+.009),mp[1]+.035,mz],[s*(W+.057),mp[1]+.064,mz-.046]],.025);
   const mirror=new T.Group();g.add(mirror);mirror.position.set(s*(W+.084),mp[1]+.087,mz-.047);mirror.rotation.y=-s*.25;
   // Sweep a tapered mirror shell around an oblique, nearly flat glass.
   const housing=(u,v)=>{
    const t=u*2-1,h=sqrt(max(0,1-t**4)),a=(v-.5)*PI;
    return [s*.114*t,.011*t+.054*h*sin(a),-.055-.021*t+.126*h*cos(a)];
   };
   patch(mirror,carbon,24,8,(u,v)=>housing(u,v*.473));
   patch(mirror,paint,24,10,(u,v)=>housing(u,.473+.527*v));
   for(const [m,r,off] of [[seal,1,0],[silver,.918,.001],[mirrorGlass,.863,.002]]){
    patch(mirror,m,24,6,(u,v)=>{
     const t=2*u-1,a=(1+r*t)/2,p=housing(a,0);
     p[1]=.011*t*r+.054*r*sqrt(max(0,1-t**4))*(2*v-1);
     p[2]-=off*(1+2*(1-t*t));
     return p;
    });
   }
   line(mirror,dayLamp,q=>{const pt=housing(.39+.55*q,.48+.058*q);pt[2]+=.0015;return pt;},.003,16);
  }else wingMirror(g,s,style,W,mp,paint);
  // Hood shut lines and paired stamped longitudinal ridges.
  if(sport){
   line(g,seal,q=>hood(s*(.569-.129*ease(q)),mix(.499,.981,q),.003),.0036);
   continue;
  }
  const t0=retro?.57:.695;
  line(g,seal,v=>hood(s*(t0+.057*(1-v)),mix(frontFoot-.04,.991,v),.003),.004);
  if(!retro)line(g,paint,v=>hood(s*(t0-.032+.042*(1-v)),mix(frontFoot+.02,.944,v),.001),.009);
 }
 if(!open){
  patch(g,roof,26,30,(u,v)=>headPt(v,2*u-1),true);
  for(const s of pair)line(g,retro?chrome:roof,v=>headPt(v,s),retro?.016:.014);
 }else{
  line(g,seal,q=>wind(1,q,1,.004),.024,40);
  line(g,alloy,q=>wind(1,q,1,.022),.009,40);
  for(const s of pair){
   patch(g,paint,26,20,(a,b)=>{
    const p=hood(s*(.46+(2*a-1)*.279),mix(-.81,rearFoot-.009,b),.001);
    p[1]+=.158*sin(PI*a)**1.52*ease(b);return p;
   });
   patch(g,carbon,26,6,(a,b)=>{
    const p=hood(s*(.46+(2*a-1)*.279),rearFoot-.009,.002);
    p[1]+=.158*sin(PI*a)**1.52*b;return p;
   });
  }
 }
 if(sport)line(g,seal,q=>hood(.44*(q*2-1),.981+.007*sin(q*PI),.003),.0036);
 if(!retro&&!sport&&!open&&!trail&&!ev){
  const base=headPt(.21,0);cube(g,carbon,0,base[1]+.008,base[2],.052,.051,.131,.022).rotation.x=.23;
 }
 if(wagon||trail){
  // Three real feet per rail, anchored on the crown. The rack sits on
  // two crossbars and clears the curved roof even at the centre.
  const z=q=>mix(rearTop,frontTop,q)*L,h=H+(trail?.089:.058);
  for(const s of pair){
   const rail=q=>{
    const foot=headPt(q,s*.823);
    return [s*W*.623,mix(foot[1],h,ease(min(q-.028,.972-q)/.143)),z(q)];
   };
   line(g,trail?carbon:alloy,q=>rail(.028+.944*q),trail?.025:.018,34);
   for(const q of [.153,.46,.847]){
    const p=rail(q),b=headPt(q,s*.81);b[1]-=.016;
    tube(g,glassEdge,[b,p],.022);
   }
  }
  if(trail){
   for(const a of [.23,.706])tube(g,carbon,[[-.658,h,z(a)],[.658,h,z(a)]],.026);
   for(let i=-4;i<=4;i++)tube(g,carbon,[[i*.14,h+.031,z(.099)],[i*.14,h+.031,z(.812)]],.014);
   for(const s of pair){
    for(const a of [.098,.415,.81])tube(g,carbon,[[s*.567,h,z(a)],[s*.622,h+.141,z(a)]],.017);
    tube(g,carbon,[[s*.622,h+.141,z(.097)],[s*.622,h+.141,z(.811)]],.02);
   }
   for(const a of [.097,.811])tube(g,carbon,[[-.622,h+.14,z(a)],[.622,h+.14,z(a)]],.02);
   // A bank of protected roof lamps throws a distinctive front silhouette.
   cube(g,glassEdge,0,h+.097,z(.815),1.04,.096,.083,.028);
   for(let i=-5;i<=5;i++)cube(g,i%3?warm:amber,i*.09,h+.097,z(.815)+.045,.076,.04,.009,.003);
   const boxZ=z(.292);
   cube(g,carbon,0,h+.148,boxZ,.998,.206,.54,.053);
   cube(g,seal,0,h+.249,boxZ,1.005,.061,.555,.025);
   for(const s of pair)cube(g,dark,s*.337,h+.178,boxZ,.047,.217,.565,.011);
  }else{
   // A shallow visor above the tailgate, shaped to the roof.
   patch(g,paint,36,5,(a,b)=>{
    const p=headPt(.053*b,(2*a-1)*.984);
    p[2]-=.102*(1-b);p[1]+=.011+.012*sin(PI*b);return p;
   });
   line(g,red,q=>{const p=headPt(0,(q-.5)*.903);p[2]-=.104;return p;},.008,24);
   line(g,seal,q=>wind(-1,.46+.423*q,.112+.013*q,.015),.012);
  }
 }else if(rally){
  const z=L*rearTop;
  for(const s of pair){
   const from=headPt(.043,s*.757);
   tube(g,carbon,[from,[s*.507,H+.067,z-.198]],.035);
   cube(g,glassEdge,s*.795,H+.069,z-.184,.024,.147,.256,.011).rotation.x=.139;
  }
  patch(g,carbon,32,8,(a,b)=>[(2*a-1)*.792,H+.064+.033*(1-b)+.012*sin(b*PI),z-.291+.202*b]);
  tube(g,white,[[-.786,H+.096,z-.291],[.786,H+.096,z-.291]],.011);
  // The scoop follows the crown over its full footprint. A formed rim
  // turns down into the inlet instead of balancing on a bounding box.
  const scoop=(a,b,k=1)=>{
   const t=a*2-1,q=.49+.316*b;
   const p=headPt(q,t*mix(.296,.434,ease(b)));
   p[1]+=.001+.092*ease(b)*(1-t**6)*k;
   return p;
  };
  patch(g,glassEdge,24,12,scoop,true);
  patch(g,seal,24,4,(u,v)=>scoop(u,1,v));
  line(g,carbon,u=>scoop(u,1),.006,24);
  line(g,disc,u=>scoop(.13+.74*u,1,.35),.003,14);
 }else if(mini){
  for(const s of pair)line(g,white,q=>{const p=headPt(q,s*.979);p[1]+=.004;return p;},.019,26);
  line(g,red,q=>wind(-1,.267+.466*q,.905,.009),.008,26);
 }else if(ev){
  for(const s of pair){
   line(g,silver,q=>headPt(q,s*.992),.011,30);
   line(g,seal,q=>{const p=headPt(q,s*.856);p[1]+=.005;return p;},.009,32);
  }
  patch(g,glassEdge,38,5,(a,b)=>{
   const p=hood((a*2-1)*.949,-.94-.053*b,.005+b*.028);
   p[2]-=.014*b;return p;
  });
 }
 if(hatch){
  const z=L*rearTop-.132;
  for(const s of pair)cube(g,glassEdge,s*W*.61,H-.061,z+.076,.071,.095,.188,.018).rotation.x=-.21;
  cube(g,carbon,0,H-.006,z,1.48,.055,.234,.022).rotation.x=.116;
  cube(g,red,0,H-.009,z-.119,.646,.014,.012);
 }else if(sport){
  // Integrated ducktail and a recessed mid-engine cover. Each rib runs over
  // the deck curvature, bounding a pair of buttresses behind the glass.
  patch(g,glassEdge,44,16,(a,b)=>hood((2*a-1)*(.536-.06*b),-.653-b*.227,.006));
  for(let i=0;i<6;i++)patch(g,carbon,30,6,(a,b)=>hood((2*a-1)*(.515-.009*i),-.673-i*.035-b*.021,.012+.018*b));
  for(const s of pair){
   line(g,seal,t=>hood(s*mix(.586,.512,t),mix(-.665,-.924,t),.004),.004);

  }
  patch(g,carbon,68,9,(a,b)=>{
   const t=(a*2-1)*.944,p=hood(t,-.984-.015*b,.003+.010*b);
   p[2]-=.022*b;return p;
  });
 }else if(gt){
  cube(g,carbon,0,.886,-L*.932,1.48,.043,.143,.018).rotation.x=.26;
 }
 
 // A parametrically chamfered inset conforming to either bumper. Small offset
 // layers model the gasket, silver optics, individual projectors, then DRL.
 function inset(end,mat,x1,x2,y,h,depth=.006,bevel=.045,taper=0,sweep=0){
  return patch(g,mat,28,10,(a,b)=>{
   let t=mix(x1,x2,a),shape=pow(abs(2*a-1),8),q=pow(abs(2*b-1),5);
   t+=(1-2*a)*(bevel*q+taper*(b-.5));
   return face(end,t,y+(b-.5)*h*(1-shape*.25)+sweep*abs(t),depth+.002*sin(PI*b));
  },end<0);
 }
 function orb(end,t,y,r,base,glow,round=false){
  const [x,,z]=face(end,t,y,round?-.008:-.004);
  const o=new T.Group();g.add(o);o.position.set(x,y,z);o.rotation.y=(end<0?PI:0)+end*t*(round?.34:.21);
  cyl(o,black,0,0,0,r*1.22,.055,'z');
  cyl(o,base,0,0,.023,r*1.12,.026,'z');
  cyl(o,lens,0,0,.036,r*.99,.01,'z');
  ring(o,glow,0,0,.046,r*.84,r*.095,'z',32);
  if(round){
   cyl(o,warm,0,0,.049,r*.68,.013,'z');
   for(let j=-2;j<=2;j++)cube(o,alloy,.028*j,0,.058,.003,r*1.05,.003);
  }else{
   cyl(o,end>0?dayLamp:reverseLamp,0,0,.043,r*.52,.012,'z',20);
   ring(o,chrome,0,0,.051,r*.51,r*.055,'z',24);
  }
 }
 // Lower diffuser, blade splitter, integrated brake ducts and grille vanes.
 for(const end of sport?[1]:pair){
  const ht=retro?.088:.060;
  patch(g,retro?chrome:carbon,44,6,(a,b)=>face(end,(a*2-1)*1.025,sill-.032+ht*b,.024+.010*sin(PI*b)));
  patch(g,retro?chrome:black,44,4,(a,b)=>face(end,(a*2-1)*1.025,sill-.028,.035-b*.203));
  if(sport)for(const s of pair){
   patch(g,carbon,10,5,(a,b)=>{
    const y=mix(sill-.032,sill+.028,b);
    const from=face(1,s*1.025,y,.024+.010*sin(PI*b));
    const to=skin(s,.973,mix(bottom(.973)-.038,bottom(.973)+.020,b),.003);
    return from.map((c,i)=>mix(c,to[i],a));
   });
  }
 }
 if(style>=4){
  // Keep lamp guides, grille surrounds and bumper inserts on the same surface
  // as their fenders. Both orientations use the same handed corner radii.
  const strip=(end,s,m,a,b,y,h,d=.019,r=.014,k=0)=>inset(end,m,s*a,s*b,y,h,d,r*s,0,k);
  const flush=(s,w,start,depth)=>{
   const lobe=(a,b,d)=>{
    const t=.43+w*a-.057*b,p=.981-start*a-depth*b;
    return hood(s*t,p-.023*sin(a*PI),d);
   };
   for(const [m,k,z] of [[seal,0,.005],[silver,.045,.009],[glassEdge,.083,.013]]){
    patch(g,m,24,8,(a,b)=>lobe(k+a*(1-2*k)+.068*(1-2*a)*(2*b-1)**6,k+b*(1-2*k),z));
   }
   line(g,dayLamp,q=>lobe(.119+.762*q,.197+.05*sin(q*PI),.019),.008,16);
   for(const x of [.275,.504,.731])patch(g,light,14,3,(a,b)=>lobe(x+.061*b*cos(TAU*a),.548+.158*b*sin(TAU*a),.021));
  };
  const pipe=(s,t,r,y)=>{
   const [x,,z]=face(-1,s*t,y,.012);
   cyl(g,chrome,x,y,z,r,.077,'z',24);cyl(g,black,x,y,z-.041,r*.807,.009,'z',20);
  };
  if(mini){
   for(const e of pair){
    inset(e,glassEdge,-.792,.792,.304,.186,.012,.061,.076);
    inset(e,white,-.683,.683,.222,.029,.021,.018);
    for(const s of pair)strip(e,s,e===1?amber:reflector,.593,.751,.337,.024,.026);
   }
   for(const s of pair){
    orb(1,s*.703,.549,.128,glassEdge,dayLamp);
    orb(-1,s*.714,.606,.109,glassEdge,red);
    strip(1,s,silver,.177,.481,.549,.012);
   }
   inset(-1,red,-.315,.315,.771,.018,.022,.001);
  }else if(rally){
   inset(1,carbon,-.639,.639,.364,.358,.014,.043,.173);
   inset(1,black,-.585,.585,.365,.306,.022,.035,.173);
   for(let j=-3;j<=3;j++)inset(1,disc,-.511+j*.019,.511-j*.019,.357+j*.039,.008,.029,.006);
   inset(1,white,-.976,.976,.170,.029,.046,.012);
   inset(-1,glassEdge,-.977,.977,.682,.175,.011,.049);
   for(const s of pair){
    strip(1,s,glassEdge,.441,.977,.519,.108,.017,.039,.094);
    strip(1,s,dayLamp,.507,.934,.541,.017,.029,.006,.094);
    strip(1,s,carbon,.698,.932,.356,.159,.014,.020);
    for(const t of [.192,.441])orb(1,s*t,.522,.074,carbon,warm,true);
    for(let j=0;j<3;j++)strip(-1,s,red,.458+.155*j,.533+.155*j,.669,.094,.028,.012,.024);
    strip(-1,s,reverseLamp,.445,.669,.628,.015,.032);
    pipe(s,.714,.057,.261);
    for(let j=0;j<4;j++){
     patch(g,carbon,14,4,(u,v)=>hood(s*(.246+.266*u),.522+.041*j+.025*v-.037*u,.006+.011*v));
    }
   }
  }else if(wagon){
   inset(1,alloy,-.51,.51,.513,.212,.013,.035,.063);
   inset(1,glassEdge,-.485,.485,.513,.181,.020,.021,.061);
   for(let j=-8;j<=8;j++)inset(1,disc,j*.052-.006,j*.052+.006,.518,.163,.027,.002);
   inset(1,carbon,-.887,.887,.295,.140,.016,.039);
   inset(-1,alloy,-.789,.789,.627,.017,.014,.004);
   inset(-1,carbon,-.95,.95,.277,.150,.017,.048);
   for(const s of pair){
    strip(1,s,glassEdge,.489,.988,.478,.127,.015,.019,.132);
    strip(1,s,dayLamp,.521,.956,.513,.016,.024,.006,.132);
    strip(1,s,dayLamp,.612,.898,.457,.019,.025,.005,.132);
    strip(-1,s,glassEdge,.389,.971,.726,.132,.015,.023);
    strip(-1,s,red,.423,.939,.751,.028,.023);
    strip(-1,s,red,.763,.938,.702,.061,.026);
    strip(-1,s,reverseLamp,.444,.711,.694,.019,.029);
    strip(-1,s,alloy,.519,.82,.274,.064,.027);
    strip(-1,s,black,.539,.796,.274,.046,.032);
   }
  }else if(open){
   inset(1,carbon,-.666,.666,.338,.207,.015,.076,.098);
   inset(1,black,-.615,.615,.334,.164,.024,.072,.085);
   for(let j=-2;j<=2;j++)inset(1,disc,-.536,.536,.321+j*.027,.007,.033,.002);
   inset(-1,carbon,-.824,.824,.236,.142,.015,.052);
   for(const s of pair){
    flush(s,.487,.125,.108);
    strip(1,s,glassEdge,.714,.91,.318,.120,.02,.045);
    strip(1,s,dayLamp,.744,.897,.331,.011,.03);
    orb(-1,s*.779,.566,.092,glassEdge,red);
    orb(-1,s*.516,.546,.061,glassEdge,red);
    pipe(s,.104,.060,.249);
   }
  }else if(trail){
   inset(1,dark,-.951,.951,.725,.316,.012,.055);
   for(let i=-4;i<=4;i++){
    inset(1,disc,i*.106-.039,i*.106+.039,.72,.254,.019,.017);
    inset(1,black,i*.106-.028,i*.106+.028,.72,.218,.024,.013);
   }
   for(const e of pair){
    inset(e,carbon,-1.013,1.013,.375,.231,.021,.088);
    inset(e,alloy,-.584,.584,.295,.134,.028,.035,.142);
    for(const s of pair){
     strip(e,s,black,.62,.904,.397,.106,.031,.021);
     strip(e,s,e>0?warm:reflector,.672,.849,.411,.026,.041);
    }
   }
   for(const s of pair){
    orb(1,s*.724,.726,.121,carbon,dayLamp);
    strip(1,s,amber,.898,.973,.733,.115,.027);
    strip(-1,s,glassEdge,.668,.927,.745,.387,.019,.044);
    for(let j=0;j<2;j++)strip(-1,s,red,.698,.898,.782+j*.095,.069,.029);
    strip(-1,s,reverseLamp,.7,.899,.638,.058,.027);
   }
  }else{
   // Wraparound optics with a separate floating lower blade and side scoops.
   for(const e of pair){
    const h=e>0?.445:.706;
    inset(e,glassEdge,-.97,.97,h,.083,.017,.026,0,.036);
    inset(e,e>0?dayLamp:red,-.955,.955,h+.012,.021,.027,.005,0,.039);
    inset(e,carbon,-.937,.937,.238,.169,.012,.056,.086);
    inset(e,silver,-.824,.824,.189,.013,.023,.004);
    for(const s of pair){
     for(let j=0;j<6;j++)strip(e,s,e>0?light:brakeCore,.511+j*.07,.55+j*.07,h-.019,.019,.029,.004,.036);
     strip(e,s,lens,.697,.929,.297,.129,.024,.029,.026);
     if(e<0)strip(-1,s,reverseLamp,.712,.882,.302,.016,.034,.004,.032);
    }
   }
   for(const s of pair)line(g,dayLamp,q=>hood(s*(.695+.178*q),.975-.217*q,.008),.008,16);
  }
 }else if(retro){
  inset(1,chrome,-.485,.485,.50,.216,.012,.062);
  inset(1,black,-.455,.455,.50,.176,.020,.052);
  for(let i=-9;i<=9;i++)inset(1,silver,i*.044-.008,i*.044+.008,.5,.15,.031,.002);
  for(const end of pair)inset(end,chrome,-.985,.985,.343,.078,.037,.041);
  for(const s of pair){
   orb(1,s*.777,.590,.111,chrome,warm,true);
   orb(-1,s*.794,.564,.090,chrome,red);
   inset(1,amber,s*.671,s*.845,.400,.037,.023,.021);
   inset(-1,reflector,s*.67,s*.886,.55,.144,.029,.019);
   cube(g,dark,s*.347,.328,L-.012,.059,.13,.144,.017);
   cube(g,chrome,s*.347,.328,L+.053,.041,.098,.031,.012);
  }
  cube(g,chrome,0,.691,L+.004,.202,.024,.024,.009);
 }else{
  const inlet=sport?.531:gt?.64:.548;
  inset(1,dark,-inlet,inlet,sill+.155,sport?.193:.236,.012,sport?.023:.052,sport?.174:.095);
  inset(1,black,-inlet+.028,inlet-.028,sill+.154,sport?.162:.196,.017,sport?.021:.046,sport?.158:.087);
  for(let k=0;k<5;k++){
   const t=inlet-(sport?.008:.031)-k*(sport?.032:.016);
   inset(1,carbon,-t,t,sill+.080+.035*k,.009,.024,.004);
  }
  if(hatch)inset(1,tangerine,-.49,.49,sill+.017,.018,.036,.004);
  if(hatch){
   inset(1,seal,-.977,.977,.612,.198,.009,.057);
   inset(1,glassEdge,-.957,.957,.611,.160,.015,.045);
   inset(1,carbon,-.422,.422,.571,.042,.023,.019);
   inset(1,dayLamp,-.476,.476,.654,.012,.023,.006);
  }
  for(const side of pair){
   const duct=sport?.585:gt?.727:.682;
   inset(1,carbon,side*duct,side*.968,sill+.15,sport?.231:.19,.014,(sport?.011:.035)*side,-side*(sport?.122:.033));
   inset(1,black,side*(duct+.025),side*.946,sill+.15,sport?.202:.154,.019,(sport?.012:.025)*side,-side*(sport?.101:.028));
   if(sport){
    for(let n=0;n<3;n++)line(g,carbon,a=>face(1,side*(.704+.181*a),.246-.022*n+.033*a,.022),.005,12);
    line(g,carbon,a=>face(1,side*(.545+.388*a),.294+.062*a,.038),.012);
    line(g,paint,a=>face(1,side*(.556+.432*a),.275+.076*a,.038),.009);
   }else for(let i=0;i<3;i++)inset(1,carbon,side*(duct+.035),side*.935,sill+.106+i*.043,.014,.026,.004*side);
   if(hatch){
    for(const t of [.562,.764])orb(1,side*t,.613,.063,disc,light);
    inset(1,amber,side*.87,side*.921,.613,.109,.040,.006*side);
    inset(1,light,side*.759,side*.920,.320,.022,.034,.004*side);
    inset(1,light,side*.453,side*.865,.701,.014,.032,.009*side);
   }else if(gt){
    inset(1,dark,side*.412,side*.981,.496,.126,.012,.023*side,0,.075);
    for(const k of [0,1])inset(1,light,side*.48,side*.94,.482+k*.047,.017,.031,.012*side,0,.074);
    for(let k=0;k<3;k++)inset(1,dayLamp,side*(.695+k*.065),side*(.721+k*.065),.505,.075,.027,.004*side,0,.076);
    inset(1,amber,side*.92,side*.96,.50,.067,.022,.006*side,0,.076);
   }else{
    // Racetrack light guide and three separate LED projectors. All the
    // optical layers follow the crowned fender and its shut line.
    const optic=(u,v,off)=>{
     const x=mix(.61-.117*v,.942-.026*v,u);
     const z=mix(.866-.098*u,.976-.067*u,v)-.014*sin(PI*u);
     return hood(side*x,z,off);
    };
    for(const [m,d,k] of [[seal,.005,0],[silver,.007,.014],[glassEdge,.009,.024],[lens,.011,.055]]){
     patch(g,m,24,12,(a,b)=>{
      const u=k+a*(1-2*k)+.061*(1-2*a)*(2*b-1)**6;
      const v=k+b*(1-2*k)+.105*(1-2*b)*(2*a-1)**8;
      return optic(u,v,d);
     });
    }
    for(let k=0;k<3;k++){
     const cx=.226+.211*k,cy=.437-.038*k;
     for(const [m,d,r] of [[alloy,.014,1.1],[glassEdge,.017,.91],[dayLamp,.02,.635]]){
      patch(g,m,14,3,(a,b)=>optic(cx+.079*r*b*cos(TAU*a),cy+.119*r*b*sin(TAU*a),d+.003*(1-b)));
     }
    }
    line(g,light,a=>optic(.064+.749*a,.834+.038*sin(a*PI),.017),.0065,22);
    line(g,light,a=>optic(.813+.083*sin(PI*a/2),.834-.137*(1-cos(PI*a/2)),.017),.0065,8);
    line(g,light,a=>optic(.896,.697-.548*a,.017),.006,14);
    line(g,alloy,a=>optic(.131+.666*a,.198-.045*a,.014),.0038,16);
   }
  }
  // Rear signatures: full-width smoked lens plus distinct illuminated pixels.
  if(sport)coupeTail(g,coupe,L,axles[0],r,rim);
  else{
  const tail=hatch?.733:.708;
  inset(-1,black,-.997,.997,tail,.169,.009,.028);
  inset(-1,reflector,-.982,.982,tail,.123,.016,.037);
  inset(-1,red,-.962,.962,tail+.033,.021,.023,.018);
  for(const side of pair){
   for(let k=0;k<(gt?3:5);k++){
    const x=.494+k*(gt?.142:.089);
    inset(-1,red,side*x,side*(x+(gt?.082:.061)),tail-.014,.052,.024,side*.008,side*.019);
   }
   inset(-1,reverseLamp,side*.476,side*.726,tail-.053,.013,.027,.001);
   inset(-1,amber,side*.78,side*.947,tail-.053,.013,.027,.001);
   inset(-1,reflector,side*.659,side*.924,.361,.026,.014,.015*side);
   if(gt)for(const delta of [-.045,.045]){
    const t=side*(.703+delta),[x,y,z]=face(-1,t,sill+.083,.012);
    cyl(g,chrome,x,y,z,.053,.078,'z',28);cyl(g,black,x,y,z-.042,.044,.017,'z',24);
   }
  }
  inset(-1,carbon,-.975,.975,sill+.092,.157,.011,.065,.049);
  for(let k=-3;k<=3;k++){
   const [x,y,z]=face(-1,k*.153,sill+.051,.028);
   cube(g,black,x,y,z,.017,.145,.131,.005).rotation.x=-.317;
  }
  if(hatch){
   const [x,y,z]=face(-1,.701,.266,.032);
   cyl(g,silver,x,y,z,.062,.076,'z');cyl(g,black,x,y,z-.041,.050,.015,'z');
  }
  }
 }
 // The club's twin chevron marque and an embossed plate.
 for(const end of pair){
  const y=end===1?(retro?.654:sport?.41:hatch?.616:trail?.724:rally?.631:mini?.551:ev?.457:open?.509:.562)
   :retro?.603:hatch?.729:trail?.856:open?.622:ev?.715:.70;
  const [x,,z]=face(end,0,y,.039);cube(g,glassEdge,0,y,z,.149,.064,.019,.008);
  for(const k of [-1,1])tube(g,k===1?white:tangerine,[[k*.032+.02,y+.02,z+end*.013],[k*.032-.012,y,z+end*.013],[k*.032+.02,y-.020,z+end*.013]],.006,6);
 }
 const paintPlate=(c,w,h,styleSet)=>{
  c.fillStyle=styleSet?.base??'#f5f1df';c.fillRect(0,0,w,h);c.fillStyle=styleSet?.ink??'#163553';c.fillRect(0,0,58,h);
  c.font='900 99px Arial';c.textAlign='center';c.fillText(['REV  01','RS  02','CLUB  03','GT  04','POP  05','RX  06','TOUR  07','SPY  08','4X4  09','ION  10'][style],284,103,416);
  if(styleSet?.stars){
   c.fillStyle=styleSet.base;c.font='900 43px Arial';c.fillText('★',29,56,48);
   c.font='900 35px Arial';c.fillText(styleSet.stars,29,103,48);
  }
 };
 const plate=stamp(paintPlate,512,128);
 if(!parked)g.userData.setPlate=styleSet=>{
  const canvas=plate.map.image;
  paintPlate(canvas.getContext('2d'),512,128,styleSet);
  plate.map.needsUpdate=true;
 };
 function withPlate(end,y){
  const z=sport?face(end,0,y,.029)[2]:end*(L+.033);
  cube(g,black,0,y,z,.474,.139,.032,.011);
  mesh(g,new T.PlaneGeometry(.442,.111),plate,0,y,z+.019*end,0,end===1?0:PI);
  for(const s of pair)cyl(g,carbon,s*.184,y+.045,z+end*.020,.005,.005,'z',8);
 }
 withPlate(-1,retro?.474:sport?.497:trail?.626:open?.462:.496);
 if(hatch||gt||wagon||trail)withPlate(1,trail?.447:.343);
 // Motorsport stripes are UVs on the sheet metal, never flat floating cards.
 if(hatch||gt){
  const decal=stamp((c,w,h)=>{
   c.fillStyle=hatch?'#fcf6de':'#bcd6ff';c.fillRect(0,0,w,h);
   c.fillStyle=hatch?'#132433':'#151c38';c.fillRect(0,0,w*.34,h);
   c.fillStyle=hatch?'#fa4925':'#468de7';c.fillRect(0,0,w*.21,h);
  },128,64);
  patch(g,decal,8,32,(a,b)=>hood(mix(-.444,-.268,a),mix(frontFoot+.006,.995,b),.004));
  if(gt)patch(g,decal,8,18,(a,b)=>headPt(b,mix(-.444,-.268,a)).map((x,i)=>i===1?x+.004:x));
 }
 for(const s of pair){
  if(hatch){
   const rally=stamp((c,w,h)=>{
    c.fillStyle='#fbf1d1';c.fillRect(0,0,w,h);
    c.fillStyle='#102537';c.fillRect(0,0,w,35);
    c.fillStyle='#ffffff';c.font='bold 25px Arial';c.textAlign='center';c.fillText('R E V E R S E',w/2,26,w-24);
    c.font='italic 1000 209px Arial';c.fillStyle='#122233';c.fillText('01',w*.476,222,w*.828);
    c.fillStyle='#f55a27';c.fillRect(0,h-11,w,11);
   },256,256);
   patch(g,rally,12,18,(u,v)=>skin(s,.022+(u-.5)*-s*.376/L,.362+.376*v,.006));
   for(const [y,h,m] of [[.282,.051,carbon],[.334,.019,white]]){
    patch(g,m,24,3,(u,v)=>skin(s,mix(-.458,.409,u),y+h*v,.005));
   }
   for(const [a,m] of [[-.437,tangerine],[-.364,white],[-.292,carbon]]){
    patch(g,m,6,14,(u,v)=>skin(s,a+.052*u+.074*v,.278+.389*v,.006));
   }
  }else if(sport){
   for(let i=0;i<3;i++)line(g,carbon,u=>hood(s*(.737+.122*u),.588+.032*i,.005),.006);
  }else if(gt){
   for(let i=0;i<3;i++)line(g,carbon,u=>skin(s,.324+i*.039+.028*u,.452+.217*u,.006),.014);
  }else if(mini){
   line(g,white,q=>skin(s,mix(-.413,.414,q),.306+.019*sin(PI*q),.005),.013);
   for(let k=0;k<3;k++)line(g,white,q=>skin(s,.25+k*.054+.014*q,.666+.066*q,.005),.012,5);
  }else if(rally){
   // Flush racing livery. Follow the door curvature and stop short of each arch.
   for(const [start,width,m] of [[-.402,.204,glassEdge],[-.198,.045,white],[-.148,.026,glassEdge]]){
    patch(g,m,9,26,(a,b)=>skin(s,start+width*a+b*.204,.268+b*.57,.006));
   }
   for(const [m,y,h] of [[white,.27,.057],[glassEdge,.332,.017]]){
    patch(g,m,38,2,(a,b)=>skin(s,mix(-.426,.394,a),y+b*h,.011));
   }
   const sign=stamp((c,w,h)=>{
    c.fillStyle='#fcf5d8';c.fillRect(0,0,w,h);c.fillStyle='#192333';c.fillRect(0,0,w,46);
    c.fillStyle='#ff8424';c.font='900 31px Arial';c.textAlign='center';c.fillText('HILL CLIMB',w/2,35,w-12);
    c.fillStyle='#172333';c.font='italic 900 192px Arial';c.fillText('06',w*.474,218,w*.88);
   },256,256);
   patch(g,sign,14,18,(a,b)=>skin(s,.079+(.5-a)*s*.398/L,.383+.398*b,.013));
   for(const z of axles)cube(g,carbon,s*(W-.114),.225,z-r-.047,.235,.286,.033,.007).rotation.x=-.119;
  }else if(wagon){
   line(g,alloy,q=>skin(s,mix(-.434,.424,q),.279,.008),.012);
   line(g,chrome,q=>skin(s,mix(-.904,.855,q),.797-.026*(q*2-1)**2,.005),.005,50);
   line(g,chrome,q=>sideGlass(s,q,.044,.021),.009,42);
  }else if(open){
   const vent=(a,b,d)=>skin(s,.289+.119*a+.008*b,.504+.058*a+(b-.5)*.088*sin(PI*a)**.51,d);
   patch(g,carbon,24,6,(a,b)=>vent(a,b,.006));
   line(g,alloy,q=>vent(.01+.98*q,.96,.009),.006,18);
   line(g,disc,q=>vent(.18+.721*q,.38,.008),.004,13);
   line(g,silver,q=>skin(s,mix(-.418,.396,q),.256,.009),.009);
  }else if(trail){
   cube(g,carbon,s*(W-.038),.234,-.025,.164,.081,1.752,.033);
   for(let j=-8;j<=8;j++)cube(g,disc,s*(W+.023),.268,j*.09,.041,.011,.033);
   patch(g,carbon,32,4,(a,b)=>skin(s,mix(-.387,.375,a),.304+.108*b,.012));
   line(g,alloy,q=>skin(s,mix(-.361,.341,q),.355,.02),.006);
  }else if(ev){
   patch(g,carbon,48,4,(a,b)=>skin(s,mix(-.431,.41,a),.209+b*(.032+.122*(1-a)**4),.005));
   line(g,silver,a=>skin(s,mix(-.415,.397,a),.246+.109*(1-a)**4,.009),.006,32);
   for(let j=0;j<3;j++)line(g,carbon,q=>skin(s,.303+.023*j+.021*q,.379+.206*q,.007),.007,12);
  }else if(retro){
   line(g,chrome,u=>skin(s,mix(-.909,.898,u),.759-.035*(u*2-1)**2,.004),.010,58);
  }
 }
 weld(g);
 addWheels(g,style,W-(mini?.101:.119),r,axles,retro?.197:mini?.179:trail?.246:.224);
 return g;
}

export function makeTruck(){
 const tractor=new T.Group(),trailer=new T.Group(),cab=enamel(0xf55b20),band=enamel(0x14334b),cream=metal(0xffedd1,.18,.42);
 const fascia=(m,x,y,z,w,h,d,r)=>cube(tractor,m,x,y,z,w,h,d,r);
 // Cab-over tractor with a high sleeper roof and split, raked windshield.
 fascia(carbon,0,.572,-.071,1.953,.403,3.06,.061);
 fascia(cab,0,1.807,.429,2.095,1.901,2.312,.115);
 fascia(cream,0,2.738,.239,2.024,.308,1.939,.146);
 fascia(cab,0,2.891,.021,1.997,.186,1.429,.088);
 fascia(black,0,1.984,1.551,1.968,.924,.179,.080).rotation.x=-.114;
 fascia(glass,0,1.988,1.574,1.874,.817,.166,.076).rotation.x=-.114;
 fascia(black,0,2.489,1.552,2.069,.076,.279,.027).rotation.x=.097;
 fascia(cream,0,2.586,1.516,2.041,.147,.163,.059);
 for(const x of [-.845,-.417,0,.417,.845])fascia(amber,x,2.602,1.606,.113,.041,.029,.012);
 fascia(band,0,.921,1.486,2.100,.694,.214,.076);
 fascia(cab,0,.539,1.478,2.151,.543,.292,.076);
 fascia(carbon,0,.327,1.462,2.151,.139,.348,.048);
 fascia(black,0,.983,1.577,1.276,.814,.121,.050);
 for(let i=0;i<8;i++)fascia(i%2?disc:silver,0,.648+i*.091,1.638,1.183,.034,.043,.009);
 fascia(cream,0,1.076,1.660,.418,.132,.032,.011);
 const name=stamp((g,w,h)=>{g.fillStyle='#112633';g.font='italic 900 82px Arial';g.textAlign='center';g.fillText('REV',w/2,95,w-27);},384,128);
 mesh(tractor,new T.PlaneGeometry(.399,.134),name,0,1.078,1.679);
 for(const s of pair){
  fascia(dark,s*1.033,1.961,.839,.073,.902,1.336,.028);
  fascia(glass,s*1.056,1.981,.859,.044,.791,1.173,.017);
  fascia(cream,s*1.042,1.329,.421,.028,.136,2.179);
  fascia(black,s*1.056,1.452,.295,.048,.058,.232,.016);
  for(const z of [.109,1.435])fascia(dark,s*1.049,1.278,z,.014,.624,.009);
  for(let i=0;i<3;i++)fascia(carbon,s*1.047,2.16-i*.23,-.30,.019,.135,.389,.007);
  tube(tractor,dark,[[s*.911,2.432,1.534],[s*1.189,2.404,1.490],[s*1.195,1.545,1.502],[s*.961,1.481,1.487]],.028);
  for(const [height,type] of [[2.012,-1],[1.694,-2]]){
   const pod=new T.Group();tractor.add(pod);
   pod.position.set(s*1.195,height,1.452);pod.rotation.y=s*.198;
   if(type===-2)pod.rotation.x=-.213;
   mirrorPod(pod,s,type,type===-1?band:dark);
  }
  fascia(black,s*.828,.647,1.594,.436,.299,.094,.039);
  fascia(silver,s*.828,.677,1.644,.369,.153,.029,.012);
  fascia(light,s*.823,.689,1.662,.342,.092,.019,.008);
  fascia(amber,s*.827,.546,1.643,.344,.042,.018,.007);
  for(let i=0;i<2;i++)fascia(silver,s*1.001,.410+.173*i,-.040,.195,.041,.794,.016);
  cyl(tractor,silver,s*.789,.901,-1.168,.16,.723,'z');
  for(const z of [-1.05,.944])patch(tractor,carbon,28,3,(a,b)=>[s*(.818+.294*b),.46+.526*sin(a*PI),z+.526*cos(a*PI)]);
  tube(tractor,black,[[s*.273,1.531,1.700],[s*.429,1.634,1.694],[s*.812,1.669,1.691]],.014);
 }
 cyl(tractor,carbon,0,.969,-1.242,.433,.094,'y');
 weld(tractor);addWheels(tractor,-1,.958,.456,[-1.05,.944],.281);
 // Fluted box, chassis, side underrun bars and independent hinged door hardware.
 cube(trailer,carbon,0,.713,0,2.26,.265,6.154,.069);
 cube(trailer,cream,0,2.206,0,2.312,2.444,6.123,.043);
 cube(trailer,band,0,.930,0,2.348,.153,6.184,.028);
 cube(trailer,cab,0,3.401,0,2.364,.086,6.194,.026);
 for(const s of pair){
  const art=stamp((g,w,h)=>{
   g.fillStyle='#173148';g.fillRect(0,0,w,h);
   g.fillStyle='#f55121';g.fillRect(0,h*.835,w,h*.165);
   g.fillStyle='#ffca51';g.fillRect(0,h*.775,w,h*.052);
   g.fillStyle='#ffefce';g.font='italic 900 164px Arial';g.textAlign='center';g.fillText('R E V E R S E',w*.49,h*.516,w*.775);
   g.font='bold 45px Arial';g.fillText('C O A S T A L    •    E X P R E S S',w*.5,h*.711,w*.612);
  },1536,384);
  const panel=mesh(trailer,new T.PlaneGeometry(5.847,1.474),art,s*1.165,2.19,0,0,s*PI/2);
  for(let j=0;j<=19;j++){
   const z=-2.934+j*.309;
   for(const y of [1.225,3.123])cube(trailer,silver,s*1.164,y,z,.026,.406,.022);
   if(j%3===0)cube(trailer,amber,s*1.182,.932,z,.013,.051,.184);
  }
  for(const z of [-3.040,3.045])cube(trailer,silver,s*1.157,2.212,z,.054,2.355,.077,.014);
  for(const y of [.381,.596])cube(trailer,alloy,s*1.055,y,1.099,.054,.098,3.366,.013);
  for(let i=0;i<2;i++)cube(trailer,carbon,s*.945,.54,2.436+i*.32,.102,.852,.143,.016);
  cube(trailer,cream,s*.572,2.169,-3.065,1.129,2.291,.040,.016);
  for(const dx of [.244,.878]){
   cyl(trailer,silver,s*dx,2.177,-3.117,.027,2.232,'y',14);
   for(const y of [1.158,1.868,2.496,3.183])cube(trailer,carbon,s*dx,y,-3.127,.086,.068,.093,.015);
   cube(trailer,carbon,s*dx,1.533,-3.142,.204,.049,.049,.010);
  }
  for(const y of [1.38,2.176,2.95])cube(trailer,silver,s*1.05,y,-3.119,.21,.076,.045);
  cube(trailer,black,s*.789,.73,-3.076,.647,.231,.087,.026);
  for(let j=0;j<3;j++)cube(trailer,j===2?amber:j===0?reverseLamp:red,s*(.605+.186*j),.738,-3.125,.154,.101,.017,.008);
  for(const z of [-2.149,-1.236])cube(trailer,black,s*.994,.279,z-.435,.285,.441,.041);
 }
 cube(trailer,silver,0,.414,-3.011,2.26,.106,.130,.028);
 weld(trailer);addWheels(trailer,-1,1.013,.419,[-2.149,-1.236],.279);
 return {tractor,trailer};
}
