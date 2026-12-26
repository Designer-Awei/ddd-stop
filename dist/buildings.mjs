import * as T from './vendor/three.module.min.js';
import {surface,roadGrade} from './road.mjs';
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
  const o=new T.Mesh(g,typeof m==='number'?matter(m):m);o.position.set(x,y,z);o.rotation.y=ry;
  o.castShadow=cast;o.receiveShadow=true;p.add(o);return o;
 }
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
 return {box,pipe,place,plate,sign,pool,rng,once,matter,luminous};
}

function parkingGarage(p,L,K){
 const {box,pipe,sign,pool,rng,luminous,matter}=K;
 const top=3.82,side=L.side,accent=L.accent,code='B'+Math.abs(L.floor);
 const snow=0xe7e6d8,wall=0x969da0,steel=0x314050,rubber=0x202a38;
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
  for(let i=0;i<3;i++){
   const x=signX*(side-.52+i*.23);
   pipe(overhead,[0xa34233,0x607681,0x607681][i],[x,top-.65,-5],[x,top-.65,23],i?.047:.091);
  }
 }
 for(const b of L.obstacles.filter(o=>o.pillar)){
  const {x,z}=b;
  box(p,0xb1b4ae,.65,top,.65,x,top/2,z,0,true);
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
 box(p,0x6f7c87,side*2+16,top,.28,0,top/2,-2);
 box(p,accent,side*2+16,.86,.24,0,1.39,-1.83);
 box(p,0x73818a,side*2+16,top,.28,0,top/2,22);
 box(p,accent,side*2+16,.86,.24,0,1.39,21.84);
 for(let i=-2;i<=2;i++){
  const x=i*4.7;
  sign(p,code,'PARKING',1.98,.96,x,1.59,-1.68,0,zone,'#172c39');
  sign(p,'EXIT  →',null,2.7,.66,x,1.65,21.69,PI,'#006a5b');
 }
 box(overhead,0x707987,side*2+17,.22,29,0,top+.08,9);
 for(let j=-1;j<5;j++){
  const z=1.85+j*L.spacing;
  box(overhead,0x7d8994,side*2+15,.42,.59,0,top-.195,z);
  box(overhead,0x505c62,side*2+15,.065,.61,0,top-.398,z);
  for(const x of [-side-2.6,-2.55,2.55,side+2.6]){
   box(overhead,rubber,3.4,.10,.28,x,top-.52,z+.58);
   for(const q of [-.078,.078])box(overhead,white,3.26,.045,.059,x,top-.58,z+.58+q);
   if(Math.abs(x)<side&&z>0&&z<15)pool(p,x,z+.6,5.7,4.75,'#c0e2ec',.23,.008);
  }
 }
 // HVAC ducts, sprinkler pipes and suspended wayfinding signs.
 box(overhead,matter(0x687887,.51,.46),1.27,.36,29,-.53,top-.66,9);
 for(let z=-2;z<=21;z+=1.44)box(overhead,0x354353,1.32,.4,.046,-.53,top-.66,z);
 for(let j=0;j<3;j++)pipe(overhead,j===0?0x952923:steel,[1.56+j*.20,top-.64,-4],[1.56+j*.20,top-.64,23],.066,10);
 for(const z of [1.14,11.80,18]){
  box(overhead,steel,3.75,.51,.17,0,2.62,z);
  sign(overhead,code+'   /   EXIT  →',null,3.62,.43,0,2.62,z+.091);
  sign(overhead,'P    ←   '+code,null,3.62,.43,0,2.62,z-.091,PI);
  box(overhead,amber,3.65,.035,.21,0,2.34,z);
 }
 return overhead;
}

function singleLane(p,L,K){
 const {box,pipe,sign,luminous,rng,pool,matter}=K;
 const colors=[0xd6b88e,0xa6a697,0xc48365,0xd4cbbc,0x88a0a3,0x89969a];
 const accents=[0x985337,0x125e6a,0xa4703b,0x404f5e];
 const cement=0x8f908c,trim=0x404c52,metal=matter(0x667277,.5,.52),yellow=0xfcc649;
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
   box(p,color,4.7,H,width-.075,x,H*.5,z,0,true);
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
// Three reusable window atlases. Geometry, roof profiles and glazing vary by lot.
function skyline(p,L,K,cx,cz,start=19,base=-48){
 const {box,pipe,rng,once,luminous}=K,night=L.theme===1;
 const glass=[0,1,2].map(k=>once('city'+k,()=>{
  const map=canvasMap(256,512,(g,w,h)=>{
   const r=random(L.scenery+112*k),fade=g.createLinearGradient(0,0,0,h);
   fade.addColorStop(0,night?['#283857','#263452','#374364'][k]:['#bfdce9','#dfdfd1','#89acca'][k]);
   fade.addColorStop(1,night?'#0a132b':'#466078');
   g.fillStyle=fade;g.fillRect(0,0,w,h);
   const ww=k===2?32:16;
   for(let y=0;y<h;y+=16)for(let x=0;x<w;x+=ww){
    const lit=night&&r()>.72;
    g.fillStyle=lit?r()>.4?'#fed699':'#ace0ff':night?'#09162b':k===1?'#44596a':'#284b69';
    g.globalAlpha=lit?.68+r()*.32:.24+r()*.49;
    g.fillRect(x+2,y+2,ww-3,k===1?8:12);
    if(k!==1){g.fillStyle='#d4ebff';g.globalAlpha=night?.046:.20;g.fillRect(x+2,y+2,ww-3,2);}
   }
   g.globalAlpha=1;
  });
  const m=new T.MeshBasicMaterial({map});m.fog=true;return m;
 }));
 const cap=night?0x1b2d4a:0x838d9a,spire=luminous(0xff6040,1.8);
 for(let j=0;j<2;j++){
  const n=j?21:12;
  for(let i=0;i<n;i++){
   const a=TAU*(i+rng()*.39)/n+j*.15,r=start+j*19+10*rng();
   const x=cx+r*Math.sin(a),z=cz+r*Math.cos(a);
   const top=(j?9:-1)+rng()*(j?26:15)-6,w=5+rng()*6,d=5+rng()*7;
   const tower=new T.Group();tower.position.set(x,0,z);tower.rotation.y=Math.round(rng()*3)*.42;p.add(tower);
   box(tower,glass[(i+j)%3],w,top-base,d,0,(top+base)/2,0);
   box(tower,cap,w+.21,.23,d+.21,0,top,0);
   if(i%3===0){
    box(tower,glass[(i+1)%3],w*.73,4,d*.73,0,top+2,0);
    box(tower,cap,w*.57,.84,d*.57,0,top+4.37,0);
    pipe(tower,cap,[0,top+4,0],[0,top+8.4,0],.082);
    box(tower,spire,.14,.24,.14,0,top+8.4,0);
   }else box(tower,cap,w*.38,1.22,d*.45,w*.1,top+.61,0);
   if(night||i%3===2){
    for(const s of [-1,1])box(tower,luminous(i%2?0xafe2f4:0xffca75),.086,.17,d+.31,s*w*.5,top-.32,0);
   }
  }
 }
}
function rooftop(p,L,K){
 const {box,pipe,sign,luminous,matter}=K;
 const steel=matter(0x637483,.42,.55),dull=0x637281,ivory=0xd9d5c6,w=L.side;
 skyline(p,L,K,0,7,18,-L.floor*3.25);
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
 box(p,0xa6a7a4,4.08,3.08,3.8,x,1.54,-2.95);
 box(p,0x2c4357,4.36,.26,4,x,3.08,-2.95);
 box(p,0x486275,3.61,.21,3.66,x,3.37,-2.95);
 sign(p,L.floor+'F    LIFT',null,2.63,.55,x,2.66,-1.04,0,'#2a4756');
 for(let i=0;i<5;i++)box(p,steel,1.03,.06,.61,x+1.31,.5+i*.15,-.97);
}

// A ribbon follows unwrapped road distance. The two edges may have different
// heights, so the same builder handles deck, curbs, guardrails and paint.
function strip(p,L,m,start,end,x0,x1,y0,y1=y0){
 const steps=Math.max(1,Math.ceil((end-start)/.46)),pos=[],uv=[],ix=[];
 for(let i=0;i<=steps;i++){
  const z=start+(end-start)*i/steps;
  const a=surface(L,x0,z,y0),b=surface(L,x1,z,y1);
  pos.push(a.x,a.y,a.z,b.x,b.y,b.z);
  uv.push(0,z/5,Math.max(.3,Math.abs(x1-x0)/5),z/5);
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
 const concrete=matter(0x979e9d),paint=matter(0xffc353,.51),ivory=matter(0xececd8);
 const dark=matter(0x344457),shadow=matter(0x485460),rail=matter(0x50606a,.36,.58);
 const led=luminous(0xffd464,1.47),mint=luminous(0x51ebcf,1.55);
 const cavity=matter(0x6e777a);cavity.side=T.DoubleSide;
 const decks=[],span=TAU*radius;
 skyline(staticGroup,L,K,center,r.flat,radius+17,-42);
 // The elevator core, light well and two texture-free structural rings.
 const core=radius*.37;
 place(staticGroup,new T.CylinderGeometry(core,core,38,24),dark,center,1,r.flat);
 for(let i=0;i<14;i++){
  const a=TAU*i/14;
  const x=center+Math.sin(a)*core,z=r.flat+Math.cos(a)*core;
  box(staticGroup,i%4===0?mint:concrete,.148,31,.135,x,1,z,a);
 }
 for(let n=-3;n<=4;n++){
  const y=n*h;
  place(staticGroup,new T.CylinderGeometry(core+.29,core+.29,.28,24),concrete,center,y-.07,r.flat);
  place(staticGroup,new T.CylinderGeometry(core+.34,core+.34,.071,24),mint,center,y+.10,r.flat);
  for(let i=0;i<4;i++){
   const a=i*PI/2;
   sign(staticGroup,(L.floor+n)+'F','PARK',1.86,1.35,center+Math.sin(a)*(core+.08),y+1.58,r.flat+Math.cos(a)*(core+.08),a,'#184355','#d2fdf7');
  }
 }
 // Separate runs make a cutaway possible in chase view without touching physics.
 const len=span/9,cutoff=r.end;
 for(let j=0;j*len<cutoff;j++){
  const start=j*len,end=Math.min(cutoff,start+len);
  const g=new T.Group();decks.push({g,start,end});
  strip(g,L,deck,start,end,-s-.22,s+.22,-.009);
  strip(g,L,cavity,start,end,-s-.21,s+.21,-.285);
  for(const d of [-1,1]){
   const x=d*s;
   strip(g,L,cavity,start,end,x+d*.2,x+d*.2,-.29,.48);
   strip(g,L,cavity,start,end,x,x,0,.47);
   strip(g,L,concrete,start,end,Math.min(x,x+d*.22),Math.max(x,x+d*.22),.475);
   strip(g,L,paint,start,end,x-d*.24-.055,x-d*.24+.055,.012);
   strip(g,L,ivory,start,end,d*L.lane-.033,d*L.lane+.033,.018);
   strip(g,L,rail,start,end,x-.054,x+.054,1.09);
   strip(g,L,cavity,start,end,x,x,1.01,1.095);
   strip(g,L,led,start,end,x-.038,x+.038,.502);
  }
  const startPost=Math.ceil(start/2.7);
  for(let i=startPost;i*2.7<end;i++){
   const z=i*2.7;
   for(const d of [-1,1]){
    const x=d*s,a=surface(L,x,z);
    box(g,rail,.08,.66,.11,a.x,a.y+.77,a.z,a.h);
    box(g,d===Math.sign(r.k)?mint:led,.09,.13,.125,a.x,a.y+.89,a.z,a.h);
    if(i%3===1&&d===-Math.sign(r.k)){
     const u=surface(L,x+d*.30,z);
     box(g,shadow,.33,3.03,.28,u.x,u.y+1.24,u.z,u.h);
     const c=surface(L,x,z);
     sign(g,r.k>0?'› › ›':'‹ ‹ ‹',null,1.45,.57,c.x,c.y+1.62,c.z,c.h-d*PI/2,'#152539','#ffcd38');
     box(g,led,.23,.12,.53,u.x,u.y+2.67,u.z,u.h);
    }
   }
   if(z<1.2)continue;
   const v=surface(L,0,z);
   const o=new T.Group();g.add(o);o.position.set(v.x,v.y+.024,v.z);o.rotation.set(-Math.atan(roadGrade(L,z)),v.h,0,'YXZ');
   for(const d of [-1,1])box(o,ivory,.09,.014,.65,d*.185,.003,0,d*.6);
   box(o,ivory,.086,.014,.84,0,0,.42);
  }
  const points=Math.ceil(start/5.4);
  for(let i=points;i*5.4<end;i++){
   const z=i*5.4+.22;
   if(z<2)continue;
   const f=surface(L,0,z),no=L.floor+Math.ceil(Math.max(0,z-r.flat)/span);
   const d=Math.sign(r.k),c=surface(L,d*s,z);
   if(i%2===1){
    box(g,concrete,.26,1.92,.20,c.x,c.y+.95,c.z,c.h);
    sign(g,String(no)+'F','↓  P'+L.floor,1.21,.74,c.x,c.y+1.61,c.z,c.h-d*PI/2,'#164c56');
   }
   const col=surface(L,d*(s+.56),z);
   if(z>=r.flat-.15){
    box(g,concrete,.74,h+.1,.78,col.x,col.y-h/2,col.z,col.h);
    box(g,paint,.8,.35,.82,col.x,col.y-.52,col.z,col.h);
    box(g,shadow,s*2+.5,.27,.36,f.x,f.y-.36,f.z,f.h);
   }
  }
  batchScenery(g);
 }
 // Lower levels continue underneath the approach. They stop at the centre
 // atrium and never intersect the straight parking bay at the landing.
 for(let k=1;k<=2;k++){
  const off=-k*h;
  strip(staticGroup,L,concrete,r.flat,r.flat+span,-s-.25,s+.25,off-.22);
  for(const d of [-1,1]){
   strip(staticGroup,L,cavity,r.flat,r.flat+span,d*s,d*s,off-.36,off+.4);
   strip(staticGroup,L,mint,r.flat,r.flat+span,d*s-.036,d*s+.036,off+.44);
  }
 }
 return decks;
}
export function buildArchitecture(p,L,roadMaterial){
 const K=kit(L),cutaways=[],decks=[];
 if(L.scene==='basement')cutaways.push(parkingGarage(p,L,K));
 if(L.scene==='alley')singleLane(p,L,K);
 if(L.scene==='roof')rooftop(p,L,K);
 if(L.ramp)decks.push(...spiral(p,L,K,roadMaterial));
 for(const g of cutaways)batchScenery(g);
 return {cutaways,decks};
}
export function setCutaway(parts,L,z,chase){
 if(!parts)return;
 for(const g of parts.cutaways)g.visible=!chase;
 if(!L.ramp)return;
 const span=TAU*L.ramp.radius;
 for(const {g,start,end} of parts.decks){
  g.visible=!chase||start<z+span*.59&&end>z-span*.9;
 }
}
