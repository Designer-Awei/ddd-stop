import {finish as scanned,metricUV,wear} from './materials.mjs';
import {trafficFaces} from './traffic.mjs';
import * as T from './vendor/three.module.min.js';
import {surface,roadGrade,rampTurn} from './road.mjs';
import {buildDistrict} from './city.mjs';
import {districtPlan,helixFrame} from './district.mjs';
import {batchScenery} from './scenery.mjs';

// Building kits share shapes and materials within a stage. Geometry is joined
// before the first frame. Only the cutaway roof and deck sections stay separate.
const PI=Math.PI,TAU=PI*2;
const V=(...p)=>new T.Vector3(...p);
function random(seed){
 let n=seed|0;
 return ()=>((n=(Math.imul(1664525,n)+1013904223)>>>0)/4294967296);
}
function canvasMap(w,h,paint){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 paint(c.getContext('2d'),w,h);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
function kit(level){
 const rng=random(level.scenery),cache=new Map();
 const once=(key,fn)=>{if(!cache.has(key))cache.set(key,fn());return cache.get(key);};
 const matter=(c,rough=.74,metal=.055)=>once('m'+c+','+rough+','+metal,()=>new T.MeshStandardMaterial({color:c,roughness:rough,metalness:metal}));
 const luminous=(c,power=1)=>once('l'+c+','+power,()=>new T.MeshBasicMaterial({color:new T.Color(c).multiplyScalar(power)}));
 function place(p,g,m,x,y,z,ry=0,cast=false){
  const o=new T.Mesh(metricUV(g,m,x,y,z),typeof m==='number'?matter(m):m);o.position.set(x,y,z);o.rotation.y=ry;
  o.castShadow=cast;o.receiveShadow=true;p.add(o);return o;
 }
 const finish=(type,tint=0xffffff)=>once('scan'+type+tint,()=>scanned(type,tint));
 const box=(p,m,w,h,d,...args)=>place(p,new T.BoxGeometry(w,h,d),m,...args);
 const plate=(p,m,w,h,...args)=>place(p,new T.PlaneGeometry(w,h),m,...args);
 function pipe(p,m,a,b,r,n=8){
  const u=V(...a),v=V(...b),d=v.clone().sub(u);
  const o=place(p,new T.CylinderGeometry(r,r,d.length(),n),m,...u.lerp(v,.5).toArray());
  o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;
 }
 function sign(p,text,sub,w,h,x,y,z,ry=0,bg='#10263a',fg='#fffbe8'){
  const m=once([text,sub,bg,fg,w/h].join('/'),()=>{
   const map=canvasMap(w/h>2.5?768:384,192,(g,a,b)=>{
    g.fillStyle=bg;g.fillRect(0,0,a,b);g.fillStyle=fg;
    g.textAlign='center';g.textBaseline='middle';
    g.font='1000 '+(sub?117:140)+'px Arial, sans-serif';g.fillText(text,a*.5,sub?74:101,a*.9);
    if(sub){g.font='800 43px Arial, sans-serif';g.fillText(sub,a*.5,158,a*.89);}
   });
   return new T.MeshBasicMaterial({map,toneMapped:false});
  });
  return plate(p,m,w,h,x,y,z,ry);
 }
 function pool(p,x,z,w,d,color='#000000',opacity=.52,y=.018,angle=0){
  const m=once('shade'+color+opacity,()=>{
   const map=canvasMap(192,192,g=>{
    const grad=g.createRadialGradient(96,96,1,96,96,96);
    grad.addColorStop(0,color);grad.addColorStop(.34,color+'98');grad.addColorStop(1,color+'00');
    g.fillStyle=grad;g.fillRect(0,0,192,192);
   });
   return new T.MeshBasicMaterial({map,opacity,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  });
  const o=plate(p,m,w,d,x,y,z);o.rotation.set(-PI/2,angle,0,'YXZ');return o;
 }
 return {box,pipe,place,plate,sign,pool,rng,once,matter,luminous,finish};
}

// Collision extents stay at w × l. The foot reaches that rectangle,
// while the sloping shoulder, recesses and reflectors sit inside it.
export function buildBarrier(o,L){
 const {place,box,finish,matter,pool,plate}=kit(L),p=new T.Group();
 const a=o.w/2,b=o.l/2,cap=a*.62;
 const outline=[[-a,.05],[-a,.22],[-a*.91,.27],[-cap,.445],[-cap,.778],
  [-cap+.026,.81],[cap-.026,.81],[cap,.778],[cap,.445],[a*.91,.27],[a,.22],[a,.05]];
 const g=new T.ExtrudeGeometry(new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y))),
  {depth:o.l-.056,bevelEnabled:false,steps:1});
 const concrete=finish('form',0xfff9e3),{normal,position,uv}=g.attributes;
 for(let i=0;i<position.count;i++){
  uv.setXY(i,(Math.abs(normal.getZ(i))>.7?position.getX(i):position.getZ(i))/2.3,
   (Math.abs(normal.getY(i))>.9?position.getX(i):position.getY(i))/2.3);
 }
 place(p,g,concrete,0,0,-b+.028,0,true);
 const rubber=matter(0x1b232a,.84),steel=finish('zinc',0x85929a);
 const amber=matter(0xf7b123,.38),ivory=matter(0xfff6d6,.39);
 const stripe=canvasMap(256,128,(g,w,h)=>{
  g.fillStyle='#19202a';g.fillRect(0,0,w,h);
  g.fillStyle='#ffb31e';
  for(let x=-128;x<=w+128;x+=128){
   g.beginPath();g.moveTo(x,h);g.lineTo(x+64,h);g.lineTo(x+128,0);g.lineTo(x+64,0);g.fill();
  }
  g.fillStyle='#fff6cc';for(const y of [4,h-8])g.fillRect(0,y,w,4);
 });
 stripe.wrapS=T.RepeatWrapping;stripe.repeat.x=Math.max(1,Math.round((o.l-.14)/.52));
 const warning=new T.MeshStandardMaterial({map:stripe,roughness:.6});
 box(p,rubber,o.w,.074,o.l,0,.046,0);
 for(const d of [-1,1]){
  box(p,rubber,.026,.264,o.l-.106,d*(cap+.013),.62,0);
  plate(p,warning,o.l-.124,.231,d*(cap+.027),.62,0,d*PI/2);
  box(p,rubber,cap*1.75,.287,.025,0,.61,d*(b-.015));
  for(const y of [.54,.677])box(p,y>.6?amber:ivory,cap*1.47,.083,.018,0,y,d*(b-.009));
  for(const q of [-1,1]){
   const z=q*(b-.092);
   box(p,steel,.062,.013,.08,d*(a-.033),.225,z);
   place(p,new T.CylinderGeometry(.018,.018,.014,6),rubber,d*(a-.033),.238,z);
  }
 }
 pool(p,0,0,o.w+.86,o.l+.82,'#09111c',.83,.032);
 return p;
}

function parkingGarage(p,L,K){
 const {box,pipe,sign,pool,rng,luminous,matter}=K;
 const top=3.82,side=L.side,accent=L.accent,code='B'+Math.abs(L.floor);
 const snow=0xe7e6d8,wall=K.finish('form',0xd0dcee),steel=K.finish('zinc',0x506579),rubber=0x202a38;
 const white=luminous(0xe4ffff,2.35),amber=luminous(0xffce70,1.5);
 const zone='#'+accent.toString(16).padStart(6,'0');
 const overhead=new T.Group();
 // A second row of bays, a marked basement core and a continuous service trench.
 box(p,0x535e67,side*2+20,.2,35,0,-.15,9);
 for(const signX of [-1,1]){
  const x=signX*(side+6.6);
  box(p,wall,.26,top,33,x,top/2,9);
  box(p,accent,.285,.72,33,x,.91,9);
  box(p,rubber,.30,.22,33,x,.13,9);
  for(let k=0;k<7;k++){
   const z=k*3.02-1.1;
   box(p,snow,5.25,.014,.085,signX*(side+3.3),-.038,z);
   box(p,rubber,.16,.14,2,signX*(side+5.35),.026,z+1.4);
   if(k%2===0)sign(p,code+'  /  '+String(10+k),null,2.0,.55,x-signX*.16,1.99,z+1.5,-signX*PI/2,'#253443');
  }
  for(let i=0;i<4;i++){
   const x=signX*(side+2.26),z=1.85+L.spacing*i;
   box(p,wall,.60,top,.60,x,top/2,z);
   box(p,accent,.61,1.1,.61,x,.73,z);
   box(p,steel,.67,.15,.67,x,.15,z);
  }
  for(let j=0;j<5;j++){
   const x=signX*(side-.29),z=1.85+j*L.spacing;
   box(overhead,steel,.88,.07,.066,x,top-.774,z);
   for(const d of [-1,1])box(overhead,steel,.033,.37,.037,x+d*.39,top-.573,z);
  }
  for(let i=0;i<3;i++){
   const x=signX*(side-.52+i*.23);
   for(const z of [-1.78,21.65])pipe(overhead,steel,[x,top-.65,z-.13],[x,top-.65,z+.13],i?.071:.126);
   pipe(overhead,[0xa34233,0x607681,0x607681][i],[x,top-.65,-5],[x,top-.65,23],i?.047:.091);
  }
 }
 for(const b of L.obstacles.filter(o=>o.pillar)){
  const {x,z}=b;
  box(p,wall,.65,top,.65,x,top/2,z,0,true);
  box(p,accent,.66,1.62,.66,x,1.32,z);
  box(p,rubber,.69,.46,.69,x,.23,z);
  box(p,snow,.67,.055,.67,x,.59,z);
  for(const s of [-1,1]){
   for(let j=0;j<3;j++)box(p,0xf1bd45,.055,.062,.70,x+s*.32,.10+j*.13,z);
   sign(p,code,null,.6,.45,x,1.74,z+s*.34,s>0?0:PI,zone,'#142435');
   sign(p,code,null,.6,.45,x+s*.34,1.74,z,s*PI/2,zone,'#142435');
  }
  pool(p,x,z,2.55,2.55,'#071019',.89);
 }
 // Service stair at the far end. The door reveal, jambs and recessed
 // glazing provide depth cues through the windscreen, even with the roof cut.
 box(p,wall,side*2+16,top,.28,0,top/2,-2);
 box(p,accent,side*2+16,.63,.24,0,1.24,-1.83);
 box(p,wall,side*2+16,top,.28,0,top/2,22);
 box(p,accent,side*2+16,.63,.24,0,1.24,21.84);
 box(p,rubber,side*2+16,.32,.23,0,.14,21.73);
 box(p,steel,side*2+16,.052,.19,0,1.65,21.78);
 const iron=matter(0x435365,.43,.45),panel=K.finish('zinc',0x597d8f);
 const exitLight=luminous(0x86ffdf,1.55);
 for(const d of [-1,1]){
  sign(p,code,'PARKING',1.98,.96,d*5.6,1.59,-1.68,0,zone,'#172c39');
  for(let k=0;k<3;k++){
   const x=d*(2.65+3.82*k);
   box(p,wall,.43,top,.73,x,top/2,21.54);
   box(p,iron,.47,.36,.75,x,.17,21.54);
   box(p,accent,.45,.63,.75,x,1.24,21.54);
   pool(p,x,21.05,2.5,2.35,'#091624',.77,-.032);
  }
 }
 const doorX=-.22;
 box(p,steel,3.85,top,.36,doorX,top/2,21.45);
 box(p,0x162330,2.36,2.68,.18,doorX,1.34,21.19);
 box(p,rubber,2.8,.075,.69,doorX,0,21.01);
 for(const d of [-1,1]){
  const x=doorX+d*.534;
  box(p,panel,1.05,2.47,.075,x,1.28,21.072);
  box(p,0x1d3342,.36,.92,.09,x,1.75,21.027);
  box(p,matter(0x4e7b82,.19,.43),.29,.84,.08,x,1.75,21.008);
  box(p,0x485969,.77,.14,.085,x,1.07,21.008);
  box(p,0xb2c2c5,.71,.045,.064,x,1.10,20.96);
  box(p,0x96a5ab,1.04,.235,.034,x,.185,21.016);
  box(p,iron,.135,2.67,.36,doorX+d*1.18,1.34,21.09);
  for(const h of [.36,1.12,2.37])box(p,0x9cabb4,.04,.105,.036,doorX+d*1.06,h,21.024);
 }
 box(p,iron,2.73,.13,.58,doorX,2.69,21.04);
 box(p,exitLight,2.48,.036,.08,doorX,2.613,20.86);
 box(p,rubber,1.61,.48,.20,doorX,3,21.12);
 sign(p,'EXIT   ↗',null,1.49,.37,doorX,3,21.008,PI,'#008263');
 sign(p,code,'STAIRS',.51,.6,doorX+1.59,1.76,21.247,PI,zone,'#172935');
 const wash=(x,y,z,w,h,color,alpha)=>pool(p,x,z,w,h,color,alpha,y).rotation.set(0,PI,0);
 wash(doorX,2.45,20.732,3.98,2.45,'#71f4d3',.21);
 // Vent banks, a standpipe and the fire cabinet occupy different bays.
 for(const [x,w] of [[-4.55,2.8],[8.32,2.55],[-8.43,2.2]]){
  box(p,steel,w,1.78,.29,x,1.52,21.51);
  box(p,rubber,w-.14,1.61,.11,x,1.52,21.33);
  for(let k=0;k<12;k++)box(p,iron,w-.18,.056,.15,x,.82+k*.126,21.245).rotation.x=-.42;
  for(const d of [-1,1])box(p,steel,.032,1.59,.114,x+d*w/6,1.52,21.223);
 }
 box(p,0x792d27,1.19,1.57,.42,3.98,1.21,21.39);
 box(p,0xb73c2b,1.08,1.46,.04,3.98,1.21,21.16);
 sign(p,'FIRE',null,.69,.25,3.98,1.67,21.13,PI,'#a22519');
 box(p,0x2a3340,.47,.7,.06,4,1.06,21.13);
 box(p,0xc64432,.25,.53,.04,4,.99,21.096);
 for(const x of [5.23,5.66]){
  pipe(p,0x963128,[x,0,21.3],[x,top,21.3],.105,12);
  for(const y of [.26,1.65,2.92])pipe(p,steel,[x,y,21.3],[x,y+.08,21.3],.125);
 }
 for(const x of [-8.4,-4.6,4.6,8.4]){
  box(p,iron,2.03,.11,.31,x,2.97,21.55);
  box(p,white,1.91,.058,.16,x,2.919,21.43);
  wash(x,2.47,21.12,3.7,2.38,'#b3e4ff',.24);
 }
 box(overhead,K.finish('form',0x9caab2),side*2+17,.22,29,0,top+.08,9);
 for(let j=-1;j<5;j++){
  const z=1.85+j*L.spacing;
  box(overhead,wall,side*2+15,.42,.59,0,top-.195,z);
  box(overhead,0x505c62,side*2+15,.065,.61,0,top-.398,z);
  for(const x of [-side-2.6,-3.78,3.78,side+2.6]){
   for(const d of [-1,1])box(overhead,steel,.039,.51,.04,x+d*1.41,top-.25,z+.58);
   box(overhead,rubber,3.4,.10,.28,x,top-.52,z+.58);
   box(overhead,steel,3.44,.044,.32,x,top-.548,z+.58);
   for(const q of [-.078,.078])box(overhead,white,3.26,.045,.059,x,top-.58,z+.58+q);
   if(Math.abs(x)<side&&z>0&&z<15)pool(p,x,z+.6,5.7,4.75,'#c0e2ec',.23,.008);
  }
 }
 // HVAC ducts, sprinkler pipes and suspended wayfinding signs.
 box(overhead,K.finish('zinc',0x939eaa),1.18,.31,29,-1.78,top-.64,9);
 for(let z=-2;z<=21;z+=1.44)box(overhead,0x354353,1.23,.35,.046,-1.78,top-.64,z);
 for(let j=0;j<3;j++)pipe(overhead,j===0?0x952923:steel,[1.56+j*.20,top-.64,-4],[1.56+j*.20,top-.64,23],.066,10);
 for(const z of [1.14,11.80,18]){
  const x=z===18?3.22:0;
  for(const d of [-1,1])box(overhead,steel,.045,.956,.044,x+d*1.33,top-.478,z);
  box(overhead,steel,3.75,.51,.17,x,2.62,z);
  sign(overhead,code+'   /   EXIT  →',null,3.62,.43,x,2.62,z+.091);
  sign(overhead,z===18?'P     /     '+code:'P    ←   '+code,null,3.62,.43,x,2.62,z-.091,PI);
  box(overhead,amber,3.65,.035,.21,x,2.34,z);
 }
 return overhead;
}

function singleLane(p,L,K){
 const {box,pipe,sign,luminous,rng,pool,matter}=K;
 const colors=[0xd6b88e,0xa6a697,0xc48365,0xd4cbbc,0x88a0a3,0x89969a];
 const accents=[0x985337,0x125e6a,0xa4703b,0x404f5e];
 const cement=K.finish('form',0xc6ccd4),trim=0x404c52,metal=K.finish('zinc',0x879698),yellow=0xfcc649;
 const glass=matter(L.theme===1?0x203a58:0x2c4658,.24,.62),bulb=luminous(0xffeab6,1.5);
 for(const d of [-1,1]){
  const side=L.side*d,rot=-d*PI/2;
  const out=x=>side+d*x;
  box(p,cement,.42,.34,27,out(.16),.17,8);
  box(p,yellow,.43,.05,27,out(.16),.36,8);
  for(let z=-3;z<22;z+=2)box(p,trim,.44,.064,.94,out(.16),.37,z);
  box(p,0x4f5452,.85,1.46,27,out(.49),.69,8);
  pool(p,side,7.7,2,19,'#292524',.82);
  let start=-4;
  for(let n=0;n<6;n++){
   const width=4.1+rng()*1.95,z=start+width/2;
   start+=width;
   const color=colors[Math.floor(rng()*colors.length)],accent=accents[Math.floor(rng()*accents.length)];
   const floors=2+Math.floor(rng()*3),H=floors*2.82+.67;
   const x=out(2.7);
   box(p,K.finish('form',color),4.7,H,width-.075,x,H*.5,z,0,true);
   box(p,trim,4.94,.18,width+.03,x,H,z);
   box(p,color,3.5,.84,width*.54,x,H+.39,z);
   const door=rng()<.58?0x667079:0x607479;
   box(p,trim,.16,2.48,width-.68,out(.27),1.55,z);
   box(p,door,.18,2.26,width-.86,out(.24),1.49,z);
   for(let k=0;k<10;k++)box(p,metal,.032,.022,width-.92,out(.141),.56+k*.21,z);
   box(p,accent,.93,.16,width-.25,out(-.04),2.92,z);
   box(p,accent,.11,.31,width-.25,out(-.486),2.79,z);
   box(p,bulb,.09,.05,width*.50,out(-.21),2.79,z);
   const doorId='0'+(1+((n+L.floor+6)%8));
   sign(p,doorId,null,.62,.49,out(.12),2.01,z-width*.31,rot,'#284351');
   if(n===1||n===3)sign(p,'ONE WAY   →',null,2.3,.42,out(-.555),2.79,z,rot,'#14558b');
   for(let f=1;f<floors;f++){
    const y=3.93+(f-1)*2.82;
    for(const c of [-1,1]){
     const zz=z+c*width*.223;
     box(p,trim,.18,1.52,1.58,out(.27),y,zz);
     box(p,L.theme===1&&rng()<.38?bulb:glass,.12,1.35,1.38,out(.21),y,zz);
     box(p,metal,.19,1.40,.05,out(.20),y,zz);
     box(p,cement,.46,.125,1.75,out(.13),y-.8,zz);
     if(n%2===0&&f%2===1){
      box(p,cement,1.22,.15,1.92,out(-.20),y-.86,zz);
      pipe(p,trim,[out(-.76),y,zz-.94],[out(-.76),y,zz+.94],.039);
      for(let j=-3;j<=3;j++)box(p,trim,.034,.84,.034,out(-.76),y-.4,zz+j*.29);
     }
    }
    if(f===1&&n%2===1){
     box(p,0xd7d9cb,.5,.62,.88,out(.04),y+.94,z);
     box(p,trim,.04,.41,.51,out(-.222),y+.94,z);
     for(let j=-2;j<=2;j++)box(p,metal,.04,.02,.48,out(-.251),y+.94+j*.075,z);
    }
   }
   const drainZ=z+width*.5-.2;
   pipe(p,metal,[out(.09),.19,drainZ],[out(.09),H,drainZ],.081);
   for(let j=0;j<3;j++)box(p,trim,.22,.063,.22,out(.08),.68+j*2.13,drainZ);
  }
  for(let z=1;z<14;z+=1.34)box(p,0xffdf74,.068,.014,.92,side-d*.27,.014,z);
 }
 // Suspended cables have a fixed sag, and stay above the chase camera.
 for(const z of [1.55,9.4,15.5]){
  for(const offset of [0,.28]){
   const at=u=>[L.side*(2*u-1),6.45+offset-.67*4*u*(1-u),z+u*.85+offset];
   for(let i=1;i<=9;i++)pipe(p,0x2e353a,at((i-1)/9),at(i/9),.024,5);
  }
 }
 for(const o of L.obstacles){
  const t=Math.sign(o.x);
  box(p,0x383d42,o.w+.05,.51,o.l+.04,o.x,.88,o.z);
  for(let z=-o.l*.39;z<o.l*.41;z+=.35){
   const mark=box(p,yellow,o.w+.06,.45,.16,o.x,.88,o.z+z);mark.rotation.x=.36;
  }
  box(p,luminous(0xff6431,1.9),.20,.16,.20,o.x,1.25,o.z);
 }
}
function rooftop(p,L,K){
 const {box,pipe,sign,luminous,matter}=K;
 const steel=K.finish('zinc',0x88969f),dull=K.finish('form',0x9db1c0),ivory=K.finish('form',0xf5f7ff),w=L.side;

 // The perimeter projects above the safety wall. The surrounding buildings
 // extend all the way to street level below this slab.
 box(p,dull,2*w+2.2,1.04,21,0,-.64,8);
 for(const d of [-1,1]){
  const x=d*(w+.08);
  box(p,ivory,.24,.69,20,x,.28,8);
  box(p,L.accent,.269,.113,20,x,.49,8);
  for(let z=-1;z<18;z+=2.22)box(p,steel,.065,.66,.063,x,.88,z);
  for(const y of [.85,1.22])pipe(p,steel,[x,y,-1.98],[x,y,18],.043);
  for(const z of [2.3,11.7]){
   pipe(p,dull,[x,.1,z],[x,5.63,z],.067);
   pipe(p,dull,[x,5.6,z],[x-d*.9,5.6,z],.042);
   box(p,dull,.93,.13,.3,x-d*.96,5.58,z);
   box(p,luminous(0xfff7ec,1.72),.89,.046,.28,x-d*.96,5.49,z);
   sign(p,'P'+L.floor,null,1.18,.53,x-d*.09,1.95,z,-d*PI/2,'#255986');
  }
 }
 for(let x=-w;x<w;x+=1.45)box(p,dull,.075,1.3,.075,x,.65,16.75);
 for(const y of [.68,1.26])pipe(p,steel,[-w,y,16.75],[w,y,16.75],.048);
 const x=-w+1.75;
 box(p,K.finish('rib',0xd6dde8),4.08,3.08,3.8,x,1.54,-2.95);
 box(p,0x2c4357,4.36,.26,4,x,3.08,-2.95);
 box(p,0x486275,3.61,.21,3.66,x,3.37,-2.95);
 sign(p,L.floor+'F    LIFT',null,2.63,.55,x,2.66,-1.04,0,'#2a4756');
 for(let i=0;i<5;i++)box(p,steel,1.03,.06,.61,x+1.31,.5+i*.15,-.97);
}

// A ribbon follows unwrapped road distance. The two edges may have different
// heights, so the same builder handles deck, curbs, guardrails and paint.
function strip(p,L,m,start,end,x0,x1,y0,y1=y0){
 if(start<L.ramp.flat&&end>L.ramp.flat){
  strip(p,L,m,start,L.ramp.flat,x0,x1,y0,y1);
  strip(p,L,m,L.ramp.flat,end,x0,x1,y0,y1);return;
 }
 const steps=Math.max(1,Math.ceil((end-start)/.39)),pos=[],uv=[],ix=[];
 for(let i=0;i<=steps;i++){
  const z=start+(end-start)*i/steps;
  const a=surface(L,x0,z,y0),b=surface(L,x1,z,y1);
  pos.push(a.x,a.y,a.z,b.x,b.y,b.z);
  const tile=m.userData.metres;
  if(m.userData.wear)uv.push(0,z/14,1,z/14);
  else if(tile)uv.push(0,z/tile,Math.hypot(x1-x0,y1-y0)/tile,z/tile);
  else uv.push(0,z/24,Math.max(.3,Math.abs(x1-x0)/16),z/24);
  const j=2*i;if(i)ix.push(j-2,j,j-1,j-1,j,j+1);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
 g.setIndex(ix);g.computeVertexNormals();
 const mesh=new T.Mesh(g,m);mesh.receiveShadow=true;p.add(mesh);return mesh;
}
function spiral(staticGroup,L,K,deck){
 const r=L.ramp,s=L.side,radius=r.radius,h=r.height,center=1/r.k;
 const {box,pipe,sign,matter,luminous,place,once}=K;
 const concrete=K.finish('form',0xe2e8ed),paint=matter(0xffc353,.51),ivory=matter(0xececd8);
 const dark=K.finish('rib',0x8396a9),shadow=matter(0x364451),rail=K.finish('zinc',0x92a1ac);
 const led=luminous(0xffd464,1.47),mint=luminous(0x51ebcf,1.55);
 const cavity=K.finish('form',0xb3bdc6);cavity.side=T.DoubleSide;
 const weather=wear(L);
 const deckRoot=new T.Group(),{span,stations,posts:helixFrameCount}=helixFrame(L),{street}=districtPlan(L);
 const dir=Math.sign(r.k);
 // A foundation, a lift tower and horizontal floor plates. There is no
 // second wrapping road underneath the tangent or floating in the light well.
 const core=radius*.37,outer=radius+s+1.04;
 const roof=(Math.ceil(r.turns)+.95)*h;
 const topMask=matter(0x3b5060),bearing=matter(0x273240);
 const cap=K.finish('form',0xacb6c3);
 const finish=K.finish('zinc',0x657587);
 function disk(p,rad,thick,y,m){
  return place(p,new T.CylinderGeometry(rad,rad,thick,96),m,center,y-thick*.5,r.flat);
 }
 disk(staticGroup,outer+.26,.42,street+.26,topMask);
 disk(staticGroup,core,roof-street,roof,dark);
 disk(staticGroup,core+.18,.28,roof+.12,cap);
 disk(staticGroup,core-.46,.57,roof+.63,shadow);
 for(let i=0;i<20;i++){
  const a=TAU*i/20,x=center+Math.sin(a)*core,z=r.flat+Math.cos(a)*core;
  box(staticGroup,i%5===0?mint:cap,.096,roof-street,.098,x,(roof+street)*.5,z,a);
 }
 function levelRim(rad,y,m,d,w=.089){
  const o=place(staticGroup,new T.RingGeometry(rad-w,rad,96),m,center,y,r.flat);
  o.rotation.x=-PI/2;
  if(d){
   const wall=new T.CylinderGeometry(rad,rad,d,96,1,true);
   place(staticGroup,wall,m,center,y-.5*d,r.flat);
  }
 }
 for(let n=1-L.floor;n<=Math.ceil(r.turns);n++){
  const y=n*h;
  disk(staticGroup,core+.23,.32,y+.06,cap);
  disk(staticGroup,core+.26,.057,y+.108,mint);
  for(let i=0;i<4;i++){
   const a=i*PI/2;
   sign(staticGroup,(L.floor+n)+'F','PARK',1.76,1.18,center+Math.sin(a)*(core+.09),y+1.65,r.flat+Math.cos(a)*(core+.09),a,'#153646','#cbf8ed');
  }
  if(n>=0)continue;
  disk(staticGroup,outer,.29,y,topMask);
  levelRim(outer+.025,y-.032,cap,.17,.1);
  levelRim(outer-.044,y+.06,paint,.074,.19);
  levelRim(outer-.27,y+.73,rail,.81,.21);
  levelRim(outer-.27,y+.81,mint,.071,.212);
  levelRim(radius-s+.12,y+.014,concrete,0,.074);
  // A painted circulation lane and real parking stalls on the floor below.
  // Shadow bands deepen the recess along the base of the service tower.
  levelRim(core+.88,y+.011,bearing,0,.93);
  levelRim(core+1.12,y+.014,shadow,0,.26);
  levelRim(radius+s-.09,y+.014,finish,0,2*s-.29);
  levelRim(radius+s-.16,y+.019,concrete,0,.084);
  if(n===-1)for(let i=0;i<stations.length;i++){
   const frame=stations[i];if(frame.tier)continue;
   const z=frame.z;
   const a=surface(L,dir*(s-.18),z);
   const gutter=surface(L,-dir*(s-.17),z);
   box(staticGroup,shadow,2*s-.33,.018,.66,frame.mid.x,y+.021,frame.mid.z,frame.mid.h);
   box(staticGroup,concrete,.76,.036,.10,a.x,y+.037,a.z,a.h);
   for(let k=-1;k<=1;k++)box(staticGroup,paint,.14,.026,.16,
    gutter.x+k*.21*Math.sin(gutter.h),y+.033,gutter.z+k*.21*Math.cos(gutter.h),gutter.h);
   if(i%3===0)continue;
   const u=surface(L,0,z+span/helixFrameCount*.5);
   const o=new T.Group();o.position.set(u.x,y+.035,u.z);o.rotation.y=u.h;staticGroup.add(o);
   const body=[0x2f5263,0x9bacae,0x813c3b,0x3b537a][(i+L.floor)%4];
   for(const q of [-1,1])box(o,concrete,4.43,.01,.07,0,0,q*1.43);
   // Batched, rounded parked cars: same low-cost silhouette as city traffic.
   box(o,bearing,4.56,.025,2.05,0,.012,0);
   const vertices=[],colors=[],indices=[],tint=new T.Color();
   trafficFaces((pts,c,brightness)=>{
    tint.setHex(c).multiplyScalar(brightness);const at=vertices.length/3;
    for(const p of pts){vertices.push(...p);colors.push(tint.r,tint.g,tint.b);}
    for(let k=2;k<pts.length;k++)indices.push(at,at+k-1,at+k);
   },[0,.03,0],Math.PI/2,body,L.theme===1);
   const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();
   const mesh=new T.Mesh(g,once('parkedCarMaterial',()=>new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,side:T.DoubleSide})));o.add(mesh);
  }
  // The parking structure has aligned, numbered decks and external fins.
  for(let i=0;i<36;i++){
   const a=i*TAU/36,u=Math.sin(a),v=Math.cos(a),rad=outer-.34;
   const x=center+u*rad,z=r.flat+v*rad;
   box(staticGroup,cap,.12,.48,.12,x,y+.99,z,a);
   if(i%3===0)box(staticGroup,led,.144,.11,.16,x,y+1.18,z,a);
   box(staticGroup,i%6===0?paint:finish,.12,.023,.61,x-u*.93,y+.013,z-v*.93,a);
  }
  levelRim(outer-.31,y+1.25,rail,.07,.074);
 }
 // Only columns beneath the lane centre. A continuous shaft, shaft collar,
 // tapered capital and bearing are all concentric with the deck centreline.
 function pier(group,mid,base,top){
  const length=top-base;
  if(length<.94)throw Error('Invalid bridge pier span');
  const {x,z}=mid,shaft=K.finish('form',0xc9d4df);
  const section=(rTop,rBase,h,y,m)=>place(group,new T.CylinderGeometry(rTop,rBase,h,28),m,x,y,z);
  section(.55,.59,length-.50,base+(length-.50)*.5,shaft);
  section(.71,.90,.24,base+.12,cap);
  section(.616,.71,.24,base+.355,concrete);
  section(.6,.6,.16,base+.61,paint);
  section(.6,.6,.05,base+.81,paint);
  section(.94,.55,.53,top-.39,shaft);
  section(.94,.94,.125,top-.113,cap);
  section(.82,.82,.095,top-.042,bearing);
 }
 for(const b of stations)if(!b.supportedByCore){
  const node=b.mid;
  pier(staticGroup,node,street+.11,-h-.242);
  for(let j=2;j<L.floor;j++){
   place(staticGroup,new T.CylinderGeometry(.62,.62,.18,24),paint,node.x,-j*h+.62,node.z);
   place(staticGroup,new T.CylinderGeometry(.87,.56,.46,24),concrete,node.x,-j*h-.498,node.z);
  }
 }
 // Three central piers cradle the straight parking bay.
 box(staticGroup,cap,s*2+.47,.47,r.flat+.75,0,-.398,(r.flat-.75)*.5);
 for(const z of [.28,r.flat*.52,r.flat-.24]){
  box(staticGroup,shadow,2*s-.25,.35,.90,0,-.78,z);
  pier(staticGroup,{x:0,z},street+.10,-.95);
 }
 // End cap closes the service entry behind the spawn.
 const stop=new T.Group(),edge=surface(L,0,r.end);
 stop.position.set(edge.x,edge.y,edge.z);stop.rotation.y=edge.h;
 box(stop,cap,s*2+.44,1.14,.29,0,.272,.05);
 box(stop,rail,s*2+.46,.084,.37,0,.84,.05);
 for(let k=-3;k<=3;k++){
  const a=box(stop,k%2?ivory:paint,.26,.49,.044,k*.69,.47,-.116);a.rotation.z=.47;
 }
 // Separate runs make a cutaway possible in chase view without touching physics.
 const len=span/9,cutoff=r.end;
 for(let j=0;j*len<cutoff;j++){
  const start=j*len,end=Math.min(cutoff,start+len);
  const g=new T.Group();deckRoot.add(g);
  strip(g,L,deck,start,end,-s-.22,s+.22,-.009);
  strip(g,L,weather,start,end,-s,s,.001);
  // A longitudinal box girder is centred under the surface.
  strip(g,L,cavity,start,end,-1.08,1.08,-.65);
  for(const edge of [-1.08,1.08])strip(g,L,cavity,start,end,edge,edge,-.665,-.266);
  strip(g,L,cavity,start,end,-s-.21,s+.21,-.285);
  for(const d of [-1,1]){
   const x=d*s;
   const lip=x+d*.267;
   strip(g,L,cap,start,end,Math.min(x,lip),Math.max(x,lip),-.16);
   strip(g,L,cavity,start,end,lip,lip,-.455,-.149);
   strip(g,L,shadow,start,end,lip+d*.016,lip+d*.016,-.38,-.291);
   strip(g,L,shadow,start,end,x-d*.185-.039,x-d*.185+.039,.008);
   strip(g,L,cavity,start,end,x+d*.2,x+d*.2,-.29,.48);
   strip(g,L,cavity,start,end,x,x,0,.47);
   strip(g,L,concrete,start,end,Math.min(x,x+d*.22),Math.max(x,x+d*.22),.475);
   strip(g,L,paint,start,end,x-d*.24-.055,x-d*.24+.055,.012);
   strip(g,L,ivory,start,end,d*L.lane-.033,d*L.lane+.033,.018);
   // Continuous tubular guard, low rub rail and recessed reflective tape.
   for(const [y,radius] of [[1.04,.051],[.737,.028]]){
    for(let i=0;i<8;i++){
     const a=i*TAU/8,b=(i+1)*TAU/8;
     strip(g,L,rail,start,end,x+Math.sin(a)*radius,x+Math.sin(b)*radius,
      y+Math.cos(a)*radius,y+Math.cos(b)*radius);
    }
   }
   strip(g,L,led,start,end,x+d*.055-.018,x+d*.055+.018,.484);
  }
  const startPost=Math.ceil(start/2.7);
  for(let i=startPost;i*2.7<end;i++){
   const z=i*2.7;
   for(const d of [-1,1]){
    const x=d*s,a=surface(L,x,z);
    place(g,new T.CylinderGeometry(.048,.06,.63,10),rail,a.x,a.y+.75,a.z);
    place(g,new T.CylinderGeometry(.091,.096,.055,12),rail,a.x,a.y+.504,a.z);
    place(g,new T.CylinderGeometry(.064,.064,.067,12),d===dir?mint:led,a.x,a.y+.92,a.z);
    // Direction markers sit flush against the inside of the concrete kerb.
    if(z>r.flat&&i%2===1&&d===-dir){
     const u=surface(L,x-d*.038,z);
     sign(g,rampTurn(r)>0?'❯ ❯ ❯':'❮ ❮ ❮',null,1.01,.271,u.x,u.y+.254,u.z,u.h-d*PI/2,'#1b3046','#ffd24d');
    }
   }
   if(z<1.2)continue;
   const v=surface(L,0,z);
   const o=new T.Group();g.add(o);o.position.set(v.x,v.y+.024,v.z);o.rotation.set(-Math.atan(roadGrade(L,z)),v.h,0,'YXZ');
   for(const d of [-1,1])box(o,ivory,.09,.014,.65,d*.185,.003,0,d*.6);
   box(o,ivory,.086,.014,.84,0,0,.42);
  }
  for(const b of stations){
   if(b.z<start||b.z>=end)continue;
   const a=b.mid.h,m=b.mid;
   if(!b.supportedByCore){
    box(g,cap,2*s-.41,.37,1.58,m.x,m.y-.457,m.z,a);
    box(g,concrete,2.52,.26,1.85,m.x,m.y-.737,m.z,a);
    pier(g,m,b.foot-.04,m.y-.856);
   }else{
    // A central column at this station would block the active road one
    // turn below. Carry the girder on a beam cantilevered out of the core.
    const inside=radius-core+.15,outside=s-.18;
    const v=surface(L,dir*(inside-outside)/2,b.z);
    box(g,cap,inside+outside,.455,1.15,v.x,v.y-.512,v.z,a);
    const web=surface(L,dir*(inside*.72),b.z);
    box(g,shadow,inside*.59,.36,.806,web.x,web.y-.855,web.z,a);
   }
   // A lamp under each beam and a flush transverse expansion joint.
   if(b.supportedByCore)box(g,led,1.66,.053,.16,m.x,m.y-.766,m.z,a);
   if(b.z>r.flat+.5){
    box(g,dark,2*s-.08,.015,.056,m.x,m.y-.004,m.z,a);
    for(const d of [-1,1]){
     const u=surface(L,d*(s-.102),b.z);
     const drain=box(g,rail,.176,.023,.53,u.x,u.y+.003,u.z,a);
     drain.rotateX(-Math.atan(roadGrade(L,b.z)));
     for(let i=-2;i<=2;i++){
      const v=surface(L,d*(s-.102),b.z+i*.088);
      box(g,dark,.135,.018,.039,v.x,v.y+.019,v.z,a);
     }
    }
   }
  }
  if(end===cutoff)g.add(stop);
  g.traverse(mesh=>{if(mesh.isMesh)mesh.userData.deckStart=start;});
 }
 batchScenery(deckRoot);
 return deckRoot;
}
export function buildArchitecture(p,L,roadMaterial){
 const K=kit(L),cutaways=[];
 if(L.scene==='basement')cutaways.push(parkingGarage(p,L,K));
 if(L.scene==='alley')singleLane(p,L,K);
 if(L.scene==='roof')rooftop(p,L,K);
 const decks=L.ramp?spiral(p,L,K,roadMaterial):null;
 for(const g of cutaways)batchScenery(g);
 const district=L.ramp||L.scene==='roof'?buildDistrict(L):null;
 return {cutaways,decks,district};
}
export function setCutaway(parts,L,z,chase){
 if(!parts)return;
 for(const g of parts.cutaways)g.visible=!chase;
 if(!L.ramp)return;
 const cutoff=chase?z+TAU*L.ramp.radius*.54:Infinity;
 for(const mesh of parts.decks.children){
  const ranges=mesh.userData.ranges;
  let i=ranges.length-1;
  while(i>=0&&ranges[i].start>=cutoff)i--;
  mesh.visible=i>=0;
  mesh.geometry.setDrawRange(0,i<0?0:ranges[i].count);
 }
}
