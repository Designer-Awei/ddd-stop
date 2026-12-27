// The distant city is a small, self-contained mesh set. Tile a facade by
// physical window spacing, never stretch a whole block into one texture.
import * as T from './vendor/three.module.min.js';
import {stream,districtPlan} from './district.mjs';
import {trafficFaces} from './traffic.mjs';

const TAU=Math.PI*2;
const palettes=[
 {pave:'#a3a6a6',road:'#626873',curb:'#dedcca',shadow:'#26374c',paint:'#f7edcf',green:'#557b62',light:'#f9e6bb',roof:0x96a4aa,rim:0xdde0d9,dark:0x415364,sky:0xdee8f0},
 {pave:'#25344c',road:'#141e32',curb:'#657385',shadow:'#030918',paint:'#b2ada0',green:'#20483e',light:'#ffb45c',roof:0x293c55,rim:0x566a80,dark:0x122237,sky:0x6b97be},
 {pave:'#ab8e7b',road:'#665966',curb:'#e6cba6',shadow:'#392736',paint:'#ffdfbc',green:'#4d634e',light:'#ff9d5f',roof:0xa08b83,rim:0xf4d2af,dark:0x57485c,sky:0xf3d6b6}
];
function paint(w,h,fn){
 const c=document.createElement('canvas');c.width=w;c.height=h;
 fn(c.getContext('2d'),w,h);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
 t.wrapS=t.wrapT=T.RepeatWrapping;return t;
}
// A lane network at grade, independent of the wall/track meshes. Paint road
// seams and the smallest props once in plan view to avoid 1000s of draws.
function pavement(L,plan,P){
 const {half:b,pitch:d,road,blocks}=plan;
 const night=L.theme===1,twilight=L.theme===2;
 const scale=d*4;
 const map=paint(1536,1536,(g,W)=>{
  const r=stream(L.scenery*3+25);
  g.translate(W*.5,W*.5);g.scale(W/scale,W/scale);
  const rect=(x,z,w,h,c)=>{g.fillStyle=c;g.fillRect(x,z,w,h);};
  function light(x,z,radius,opacity){
   const glow=g.createRadialGradient(x,z,0,x,z,radius);
   glow.addColorStop(0,P.light);glow.addColorStop(1,P.light+'00');g.fillStyle=glow;
   g.globalAlpha=opacity;g.fillRect(x-radius,z-radius,2*radius,2*radius);g.globalAlpha=1;
  }
  rect(-scale,-scale,2*scale,2*scale,P.road);
  for(let a=0;a<2;a++){
   for(let i=-2;i<2;i++){
    const x=(i+.5)*d;
    for(const j of [-2,-1,0,1,2]){
     const z=j*d;
     // Sidewalk shadows, bus lane and double centre lines.
     for(const sign of [-1,1]){
      rect(x+sign*road*.47-.4,z-b+.82,.88,2*b-1.64,P.shadow+'55');
      rect(x-.068+sign*road*.418,z-b+.55,.136,2*b-1.1,P.paint);
      rect(x-.07+sign*.163,z-b+1.6,.14,2*b-3.2,'#efb149');
      for(let k=-b+3;k<b-2;k+=3)rect(x-.054+sign*road*.216,z+k,.108,1.4,P.paint);
      rect(x+(sign<0?.44:-road*.41),z+sign*(b-2.65),road*.37,.29,P.paint);
      for(let k=-road*.39;k<road*.42;k+=.84)rect(x+k,z-.8+sign*(b-.65),.41,1.6,P.paint);
     }
     if(j===2)continue;
     if(night||twilight)for(let k=-1;k<=1;k++)light(x+road*.36,z+k*9,6.5,night?.35:.19);
    }
   }
   g.rotate(Math.PI/2);
  }
  for(let i=-2;i<=2;i++)for(let j=-2;j<=2;j++){
   const x=i*d,z=j*d;
   g.fillStyle=P.curb;g.beginPath();g.roundRect(x-b,z-b,b*2,b*2,1.44);g.fill();
   g.fillStyle=P.pave;g.beginPath();g.roundRect(x-b+.21,z-b+.21,b*2-.42,b*2-.42,1.3);g.fill();
   for(let q=-b+1.2;q<b;q+=2.16){
    rect(x+q,z-b+.23,.044,2*b-.46,P.shadow+'45');
    rect(x-b+.23,z+q,2*b-.46,.044,P.shadow+'45');
   }
   for(let k=0;k<4;k++){
    g.save();g.translate(x,z);g.rotate(k*Math.PI/2);
    for(let v=-1;v<2;v++){
     const z0=v*b*.6;
     rect(b-1.49,z0-.57,1.12,1.14,P.shadow);
     rect(b-1.37,z0-.46,.87,.91,P.green);
     if(night||twilight)light(b-.45,z0+.88,5,night?.46:.21);
    }
    g.restore();
   }
  }
  g.globalAlpha=.43;
  for(const block of blocks)for(const lot of block.lots){
   const x=lot.x-lot.w*.5,z=lot.z-lot.d*.5;
   rect(x-1,z-1,lot.w+2,lot.d+2,P.shadow);
   if(!night)rect(x+1.1,z-3.3,lot.w+1,lot.d+2,P.shadow);
  }
  g.globalAlpha=.16;
  for(let n=0;n<4500;n++)rect((r()-.5)*scale,(r()-.5)*scale,.06+r()*.15,.06+r()*.21,n%2?P.shadow:P.curb);
  g.globalAlpha=1;
 });
 map.repeat.set(2,2);map.offset.set(.5,.5);
 const ground=new T.Mesh(new T.PlaneGeometry(scale*2,scale*2),new T.MeshBasicMaterial({map,toneMapped:false}));
 ground.rotation.x=-Math.PI/2;ground.position.y=plan.street;
 ground.name='City streets';return ground;
}

function glazing(L,k){
 const n=L.theme===1,dusk=L.theme===2;
 return paint(512,512,(g,w,h)=>{
  const r=stream(L.scenery+991*k),dark=n?'#0a1a32':dusk?'#513c52':'#32506a';
  const trims=n?['#233552','#485168','#1e3650','#303c54']:dusk?['#7c6972','#e7bc99','#735665','#b57864']:['#526d8a','#d5d1c1','#456179','#bd9783'];
  g.fillStyle=trims[k];g.fillRect(0,0,w,h);
  // A reflected skyline spans many panes. Wrap the profile so adjacent bays
  // see the same horizon at either end of the tile.
  const recess=stream(1701+k+L.scenery),skyline=Array.from({length:8},()=>.13+recess()*.45);
  for(let y=0;y<h;y+=32){
   const floor=r(),on=n?(floor<.35?.065:.34):dusk?.17:.016;
   for(let x=0;x<w;x+=32){
    const lit=r()<on;
    const mullion=[1,3,1,4][k],sill=[7,11,2,10][k];
    const left=x+mullion,top=y+2,dx=32-2*mullion,dy=30-sill;
    if(lit)g.fillStyle=r()<.7?['#ffd293','#fff0c5','#ffb46c'][Math.floor(r()*3)]:'#b5dfff';
    else g.fillStyle=n?['#0b1c35','#142447','#112842','#10203a'][k]:dusk?['#967f91','#796476','#b09696','#705869'][k]:['#6690af','#577795','#96bfd2','#53768e'][k];
    g.fillRect(left,top,dx,dy);
    // Sky/ground reflection gradient; broad uninterrupted panes no longer read as solid tiles.
    const pane=g.createLinearGradient(left,top,left+dx*.42,top+dy);
    pane.addColorStop(0,lit?'rgba(255,242,199,.48)':'rgba(216,239,255,.30)');
    pane.addColorStop(.43,lit?'rgba(255,215,151,.09)':'rgba(111,163,192,.10)');
    pane.addColorStop(1,'rgba(8,20,39,.35)');
    g.fillStyle=pane;g.fillRect(left,top,dx,dy);
    g.globalAlpha=lit?r()*.51:r()*.22+floor*.16;g.fillStyle=dark;g.fillRect(left,top,dx,dy);
    const column=x/32,row=y/32;
    if(!lit){
     const phase=(column+row*.78)*Math.PI/8;
     g.globalAlpha=(.5+.5*Math.cos(phase+k))*(n?.045:.22);
     g.fillStyle=n?'#91d1f4':dusk?'#ffdbb6':'#ddf5ff';g.fillRect(left,top,dx,dy);
     const shade=skyline[((column+1)>>1)%8]-row/16;
     g.globalAlpha=Math.max(0,.26-Math.abs(shade)*.75);
     g.fillStyle='#041b32';g.fillRect(left,top+dy*.15,dx,dy*.85);
    }
    if(recess()<(lit?.75:.28)){
     const low=3+recess()*(dy-3);
     g.globalAlpha=lit?.51:.24;g.fillStyle=lit?'#655548':dark;
     for(let i=2;i<low;i+=3)g.fillRect(left,top+i,dx,1);
     g.fillRect(left,top+low,dx,1.3);
     if(lit){
      g.globalAlpha=.47;g.fillRect(left+dx*.28,top,1.45,dy);
      g.fillRect(left+dx*.62,top+dy*.69,dx*.28,dy*.31);
     }
    }
    g.fillStyle=dark;g.globalAlpha=.66;
    if(lit&&r()<.64)g.fillRect(left,top+dy*(.38+r()*.46),dx,dy*.28);
    if(k===1||k===3)g.fillRect(x+15,top,2,dy);
    g.globalAlpha=n?.37:.57;g.fillRect(x,y+30-sill,32,k===1?6:2);
    g.fillStyle='#e3edf9';g.globalAlpha=n?.074:.32;
    g.fillRect(left,top,dx,k===2?2:1);
    if(k===1||k===3)g.fillRect(0+x,y+31,32,1);
    if(k===2)g.fillRect(x+31,y,1,32);
    g.globalAlpha=1;
   }
  }
 });
}
// Offline vertex shading and a small number of draw calls for the whole
// neighbourhood. Face colours include aspect, ambient occlusion and haze.
function layer(root,map,name){
 const pos=[],rgb=[],uv=[],ids=[],color=new T.Color();
 function poly(points,tint,brightness=1,st=null,lower=1){
  const off=pos.length/3;
  color.setHex(tint);
  for(let n=0;n<points.length;n++){
   const f=brightness*(n<2?lower:1);
   pos.push(...points[n]);rgb.push(color.r*f,color.g*f,color.b*f);
   if(map)uv.push(st[n][0],st[n][1]);
   if(n>=2)ids.push(off,off+n-1,off+n);
  }
 }
 function finish(){
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  if(map)g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setIndex(ids);g.computeBoundingSphere();
  const mesh=new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,toneMapped:false,map:map||null,side:map?T.FrontSide:T.DoubleSide}));
  // Keep a trace of the distant windows. At full fog an entire tower used
  // to become a solid rectangle against the separately rendered sky.
  mesh.material.onBeforeCompile=shader=>{
   shader.fragmentShader=shader.fragmentShader.replace('#include <fog_fragment>',`
   #ifdef USE_FOG
    float haze = .69 * smoothstep(fogNear,fogFar,vFogDepth)
               + .21 * smoothstep(fogFar*.94,fogFar*1.96,vFogDepth);
    gl_FragColor.rgb = mix(gl_FragColor.rgb,fogColor,haze);
   #endif`);
  };
  mesh.name=name;root.add(mesh);
 }
 return {poly,finish};
}
function outline(x,z,w,d,c=0){
 const u=x-w*.5,v=x+w*.5,a=z-d*.5,b=z+d*.5;
 return c?[[u+c,b],[v-c,b],[v,b-c],[v,a+c],[v-c,a],[u+c,a],[u,a+c],[u,b-c]]:[[u,b],[v,b],[v,a],[u,a]];
}
function blocks(root,plan,P,L){
 const n=L.theme===1,dusk=L.theme===2,street=plan.street;
 const flat=layer(root,null,'Foundations, roofs, services and traffic');
 const glass=Array.from({length:4},(_,k)=>layer(root,glazing(L,k),'Window bays '+k));
 function solid(points,low,top,tint,face=flat,seed=0,cap=true,under=1){
  const u=(seed%13)*.0625,v=(Math.trunc(seed/13)%15)*.0625;
  const dy=Math.max(1,Math.round((top-low)/3.38))/16;
  for(let i=0;i<points.length;i++){
   const [x,z]=points[i],[a,b]=points[(i+1)%points.length];
   const w=Math.hypot(a-x,b-z),brightness=(.73+(.19*(a-x)+.26*(b-z))/w);
   const dx=Math.max(1,Math.round(w/1.91))/16;
   face.poly([[x,low,z],[a,low,b],[a,top,b],[x,top,z]],tint,brightness,
    face===flat?null:[[u,v],[u+dx,v],[u+dx,v+dy],[u,v+dy]],under);
  }
  if(cap)flat.poly(points.map(([x,z])=>[x,top,z]),face===flat?tint:P.roof);
 }
 function box(x,z,w,d,y,h,c){solid(outline(x,z,w,d),y,y+h,c);}
 const aviation=n?0xff663a:0xf64128;
 const accents=n?[0xffc87e,0x91ece3,0x92bcea,0xff9774]:[0xe5b464,0x78b8bb,0x9cbbcf,0xe38b69];
 function building(b,near,band){
  const {x,z,type,seed,landmark}=b,r=stream(seed),bottom=street+.18;
  let w=b.w,d=b.d,y=bottom,roofs=0;
  const edge=n?0x63768b:dusk?0xf0c5ac:0xc8d4d8;
  const tint=[0xd9e4f8,0xfff7e2,0xb8cde5,0xdce9ea,0xc1d3ce,0xe2dfdd][seed%6];
  const trim=type===1?edge:P.dark;
  const cut=()=>type===2?Math.min(w,d)*.18:type===0?1:0;
  const accent=accents[seed%4];
  function facade(floors,k=type){
   const height=3.38*floors,pt=outline(x,z,w,d,cut());
   solid(pt,y,y+height,tint,glass[k],seed+roofs*7,true,roofs?.88:n?.41:.55);
   if(near&&(landmark||k===2)){
    // Slim fins track the corners of the actual polygon, not the lot bounds.
    for(const [a,b] of pt)box(a,b,.23,.23,y,height,trim);
   }
   if(near&&k===1){
    for(let j=1;j<floors;j+=2){
     const yy=y+3.38*j;
     for(const t of [-1,1]){
      box(x,z+t*(d*.5+.33),w-.8,.89,yy-.25,.28,P.rim);
      box(x,z+t*(d*.5+.69),w-.98,.08,yy,.69,P.dark);
      box(x,z+t*(d*.5+.69),w-.94,.08,yy+.66,.10,edge);
     }
    }
   }
   y+=height;
   solid(outline(x,z,w+.29,d+.29,cut()),y-.27,y+.02,P.rim);
   if(n&&landmark)solid(outline(x,z,w+.31,d+.31,cut()),y-.43,y-.27,accent,flat,0,false);
   roofs++;
  }
  // A lift lobby at sidewalk height, then a tower, a setback and a crown.
  let floors=b.floors;
  if(near&&floors>4){
   facade(1,2);floors--;
   for(const s of [-1,1]){
    box(x,z+s*d*.5,w*.48,1.56,y-.89,.16,P.dark);
    box(x,z+s*(d*.5+.7),w*.44,.14,y-.99,.08,n?0xffda9a:P.rim);
   }
  }
  if((landmark||floors>11)&&band<3&&floors>=5){
   const low=Math.max(2,Math.floor(floors*(.4+r()*.29)));
   facade(low);floors-=low;
   w*=.81;d*=.79;
  }
  facade(floors);
  if(band===3){
   if(seed%3!==1){
    const h=1.6+seed%4;
    box(x,z,w*.56,d*.44,y,h,P.dark);
    box(x,z,w*.56+.36,d*.44+.36,y+h,.19,n?accent:P.rim);
    if(seed%2===0){
     box(x,z,.32,.32,y+h,4.25,P.dark);
     box(x,z,.5,.5,y+h+4.25,.4,aviation);
    }
   }
   return;
  }
  const roof=outline(x,z,w-.64,d-.64,cut()*.88);
  flat.poly(roof.map(([u,v])=>[u,y+.03,v]),P.roof,.77);
  // Stairwells, vents, louvers and a rooftop plant, all seated on the roof.
  const h=landmark?3.4:1.2+r()*1.56;
  solid(outline(x,z,w*.49,d*.44,cut()*.3),y+.02,y+h,P.dark);
  solid(outline(x,z,w*.49+.3,d*.44+.3,cut()*.3),y+h-.2,y+h+.17,landmark?accent:P.rim);
  if(near){
   // Low perimeter coping, plant grilles and conduits visible from above.
   for(const s of [-1,1]){
    box(x,z+s*(d*.5-.32),w-2*cut()-.35,.23,y+.035,.39,P.rim);
    box(x+s*(w*.5-.32),z,.23,d-2*cut()-.35,y+.035,.39,P.rim);
    for(let j=0;j<4;j++)box(x,z+s*(d*.22+.025),w*.45,.077,y+h*(.22+.138*j),.09,P.rim);
    for(let j=0;j<2;j++)box(x+s*(w*.28+.33*j),z,.135,d*.69,y+.048,.16,P.rim);
   }
   for(const s of [-1,1])for(let t=-1;t<=1;t++){
    const u=x+t*w*.132,v=z+s*d*.339;
    box(u,v,1.17,1.17,y+.03,.73,P.rim);
    box(u,v,.84,.84,y+.76,.10,P.dark);
    if(t===0)box(u,v,.44,.44,y+.86,.08,P.roof);
   }
  }
  if(landmark||r()<.32){
   box(x,z,.21,.21,y+h,4.48,trim);
   box(x,z,.28,.28,y+h+4.48,.24,aviation);
   if(landmark)for(let i=-1;i<=1;i++)box(x+i*w*.14,z-.2,.34,.34,y+h+.11,.61+Math.abs(i)*1.53,P.rim);
  }
 }
 for(const block of plan.blocks){
  const {half}=plan;
  // Positions on the outermost ring use simpler massing under the haze.
  solid(outline(block.x,block.z,2*half-2,2*half-2,1.7),street-.14,street+.18,P.roof);
  for(const b of block.lots)building(b,block.near,block.band);
 }
 // Compact planted verges, street lamps and traffic at true street level,
 // with pairs of headlights and rear lamps rather than isolated light dots.
 const rng=stream(L.scenery^0x26a3741),step=plan.pitch;
 const treeColors=n?[0x12323a,0x15383b,0x1b3b39]:dusk?[0x7b684e,0x726b4d,0x4c6958]:[0x3f7659,0x559263,0x699662];
 function tree(x,z){
  const y=street+.19,h=1.46+rng()*.76,R=.83+rng()*.74;
  box(x,z,.25,.25,y,h,P.dark);
  const leaves=treeColors[Math.floor(rng()*3)];
  // Layered rounded canopy; varying radial rings and colour variation break
  // the former geometric prism outline while retaining a single city batch.
  const segments=12,levels=[[-.75,.32],[-.39,.86],[.17,1],[.77,.69],[1.24,.19]];
  const rings=levels.map(([height,width],j)=>Array.from({length:segments},(_,i)=>{
   const phase=(i+j*.23)*TAU/segments,rr=R*width*(.88+rng()*.18);
   return [x+Math.cos(phase)*rr,y+h+height*R,z-Math.sin(phase)*rr];
  }));
  for(let j=0;j<rings.length-1;j++)for(let i=0;i<segments;i++){
   const k=(i+1)%segments;
   flat.poly([rings[j][i],rings[j][k],rings[j+1][k],rings[j+1][i]],leaves,.68+.24*j/(rings.length-1)+.13*(.5+Math.cos(i*TAU/segments)));
  }
  const crown=rings.at(-1);
  flat.poly(crown,leaves,1.04);
 }
 for(let a=0;a<2;a++)for(let i=-1;i<=0;i++)for(let j=-1;j<=1;j++)for(let s of [-1,1]){
  const z=j*step,side=step*(i+.5);
  const x=side+s*(plan.road*.5+1.21);
  const pos=(u,v)=>a?[v,u]:[u,v];
  for(let k=-1;k<=1;k++){
   tree(...pos(x,z+k*plan.half*.58));
   if(k===1)continue;
   const v=z+(k+.5)*plan.half*.86;
   box(...pos(x,v),.122,.122,street+.13,5.04,P.dark);
   box(...pos(x-s*.69,v),a?.34:1.49,a?1.49:.34,street+5.01,.13,P.dark);
   box(...pos(x-s*1.14,v),.54,.54,street+4.95,.1,n?0xffdb92:P.rim);
  }
  for(let k=-1;k<=1;k++){
   if(rng()<.43)continue;
   const lane=side+s*plan.road*(k===0?.113:.301),zz=z+k*plan.half*.46+(rng()-.5)*1.6;
   const paint=[0xc2c5be,0xcd5041,0x557b96,0xe2b855,0x34495f][Math.floor(rng()*5)];
   const [cx,cz]=pos(lane,zz);
   trafficFaces((points,c,brightness)=>flat.poly(points,c,brightness),[cx,street+.10,cz],(a?Math.PI/2:0)+(s<0?Math.PI:0),paint,n);
  }
 }
 // The high-level parking pad belongs to a building, not a raft.
 if(L.scene==='roof'){
  const w=L.side*2+1.76;
  solid(outline(0,.98,w,20.76),street+.17,-1.12,0xd9e4f8,glass[0],L.floor,false,.51);
  solid(outline(0,.98,w+.36,21.04),street-.08,street+.3,P.dark);
  for(const s of [-1,1])for(const z of [-9.23,11.22])box(s*(w*.5-.25),z,.51,.43,street+.23,-street-1.37,P.rim);
 }
 flat.finish();glass.forEach(a=>a.finish());
}
export function buildDistrict(L){
 const plan=districtPlan(L),group=new T.Group();
 group.name='Street grid';group.position.set(plan.cx,0,plan.cz);
 const palette=palettes[L.theme];
 group.add(pavement(L,plan,palette));blocks(group,plan,palette,L);
 return group;
}
