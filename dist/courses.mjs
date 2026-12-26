// Course numbers are one-based for players. The engine uses zero-based keys.
// Preserve large decimal keys exactly in URLs, JSON and local storage.
export const COURSE_FORMAT=1;
const MAX=BigInt(Number.MAX_SAFE_INTEGER);
export function stageIndex(value){
 if(typeof value==='number')return Number.isSafeInteger(value)&&value>=0?value:0;
 if(typeof value!=='bigint'&&(typeof value!=='string'||!/^\d+$/.test(value)))return 0;
 const n=BigInt(value);
 return n<0n?0:n<=MAX?Number(n):String(n);
}
export const advance=(i,n=1)=>stageIndex(BigInt(stageIndex(i))+BigInt(n));
export const numberOf=i=>String(BigInt(stageIndex(i))+1n);
export const stageLabel=i=>numberOf(i).padStart(2,'0');
export function parseStageNumber(text){
 const value=String(text).trim().replace(/[０-９]/g,c=>String(c.charCodeAt(0)-65296));
 if(!/^\d+$/.test(value)||BigInt(value)===0n)return null;
 return stageIndex(BigInt(value)-1n);
}
export function compactLabel(i,max=6){
 const text=stageLabel(i);
 return text.length<=max?text:text.slice(0,2)+'…'+text.slice(3-max);
}
// Two distinct 32-bit streams hash every decimal digit, including digits above 2^53.
// Use integer operations for choices. No clock, language, save or device state.
function randomFor(key,stream){
 let a=0x742bc8bd,b=0x51bd0287;
 for(const c of 'ddd-stop/v'+COURSE_FORMAT+'/'+key+'/'+stream){
  a=Math.imul(a^c.charCodeAt(0),16777619);
  b=Math.imul(b+c.charCodeAt(0),0x85ebca77);b^=b>>>13;
 }
 return ()=>{
  a=(a+0x9e3779b9)|0;
  b=(Math.imul(b,1664525)+1013904223)|0;
  let x=a^b;x=Math.imul(x^(x>>>16),0x7feb352d);
  x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
 };
}
const round=(n,p=1e5)=>Math.round(n*p)/p||0;
const sin=a=>a*(1-a*a*(1/6-a*a*(1/120-a*a*(1/5040-a*a/362880))));
const cos=a=>1-a*a*(.5-a*a*(1/24-a*a*(1/720-a*a/40320)));
const palette=[0xf4b44a,0x2463ab,0x812163,0x68988d,0xbd3926,0xb4b8cd,0xe7d2a8,0x436171,0xdde4df];
const scenes=['coast','basement','port','alley','roof','spiral','night'];
export const venueTitles={coast:'滨海驾考场',night:'午夜豪车馆',port:'日落物流港',basement:'地下车库',alley:'单向窄径',roof:'高层停车场',spiral:'螺旋停车楼'};
const groups={coast:[3,6,1],night:[1,4,7],port:[2,5],basement:[1,7,4],alley:[3,6],roof:[4,6,7,3]};
function sceneFor(index){
 const n=BigInt(index),block=n/7n,order=scenes.slice();
 // One of each setting per seven-stage run. The first run teaches mechanics
 // in order. Later runs use an independent per-block shuffle.
 if(block>0n){
  const pick=randomFor(block,'order');
  for(let j=order.length-1;j>0;j--){const k=Math.floor(pick()*(j+1));[order[k],order[j]]=[order[j],order[k]];}
 }
 return order[Number(n%7n)];
}
function roadDecor(id,scene){
 const rnd=randomFor(id,'architecture');
 const base=Math.floor(rnd()*4);
 return {scene,venue:venueTitles[scene],floor:scene==='basement'?-(1+base):scene==='roof'?12+Math.floor(rnd()*34):scene==='spiral'?3+base:0,
  accent:[0xf0ac2e,0x10a89d,0xe66937,0x427fe6][base],
  spacing:4.38+Math.round(rnd()*143)*.01,scenery:Math.floor(rnd()*10000000)};
}
function makeRamp(index,id,info,theme){
 const r=randomFor(id,'spiral'),hand=r()<.5?-1:1;
 const radius=8.75+Math.floor(r()*320)/100;
 const height=4.15+Math.floor(r()*54)/100;
 const turns=index<7?1:1+Math.floor(r()*5)/4;
 const flat=8.4+Math.floor(r()*140)/100;
 const k=hand/radius,ease=3.2;
 const arc=round(radius*6.283185307179586*turns,1000);
 const grade=height/(6.283185307179586*radius);
 const lane=1.54,side=round(2.64+r()*.47,1000);
 const start={x:0,z:flat+arc,h:0};
 const ramp={radius,height,flat,k,ease,turns,grade,arc,end:start.z+8};
 return {index,id,version:COURSE_FORMAT,...info,type:8,theme,ramp,truck:false,
  name:turns>1?'跨层回旋':'盘旋入库',label:'螺旋下坡',tag:compactLabel(index)+' / 螺旋下坡',
  desc:hand===1?'倒车时先向右转入弯。循弯后保持倒车，下到平层再贴墙。':'倒车时先向左转入弯。循弯后保持倒车，下到平层再贴墙。',
  side,wall:0,park:1,align:.19,tol:.71,lane,start,obstacles:[],
  path:[[round(flat-2.45),0],[arc,round(k,1e8)]]};
}
const kindNames=[
 ['贴墙极限','直线停车','对准中央，倒到墙边，安静停稳 1.3 秒。'],
 ['双车夹击','精准入库','在两辆车之间倒入车位，车身摆正后再贴墙。'],
 ['长车入港','半挂倒库','先观察挂车尾部，小幅修方向，对准卸货口。'],
 ['斜线入位','斜角倒车','先让车尾指向车位，进线前反打方向，把车身调直。'],
 ['错位穿行','错位倒库','两侧入口深浅不同，留意伸出的车头和护栏。'],
 ['弯道卸货','半挂弯道','先摆正挂车，再让车头跟上。折角太大就挂 D 挡拉直。'],
 ['单侧绕行','侧方避让','给靠近障碍的一侧留足空间，绕过它再回正。'],
 ['窄门挑战','窄位倒车','留意入口两侧的短护栏，放轻声音，小幅转向。']
];
function body(x,z,h,w,l){
 const a=sin(h),b=cos(h);
 return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[x+i*w*.5*b+j*l*.5*a,z-i*w*.5*a+j*l*.5*b]);
}
// Trace the exit in equal increments of distance. Cab, hitch and trailer use
// the same wheelbase and hitch geometry as physics.step. Parked obstacles are
// clipped against the entire swept footprint of the largest selectable body.
function trace(truck,legs){
 let x=0,z=truck?8:2.45,h=0,t=0;
 const sweep=[];
 function pose(){
  if(!truck){sweep.push(body(x,z,h,2.02,4.84));return;}
  const tx=x-1.55*sin(h)-3.1*sin(t),tz=z-1.55*cos(h)-3.1*cos(t);
  sweep.push(body(x,z,h,2.22,3.34),body(tx,tz,t,2.46,6.3));
 }
 pose();
 for(const [length,k] of legs){
  const count=Math.ceil(length/.12),ds=length/count;
  for(let j=0;j<count;j++){
   const beforeX=x-1.55*sin(h),beforeZ=z-1.55*cos(h);
   x+=ds*sin(h);z+=ds*cos(h);h+=ds*k;
   if(truck){
    const dx=x-1.55*sin(h)-beforeX,dz=z-1.55*cos(h)-beforeZ;
    t+=(dx*cos(t)-dz*sin(t))/4.7;
   }
   pose();
  }
 }
 return {start:{x:round(x),z:round(z),h:round(h),...(truck?{t:round(t)}:{})},sweep};
}
function edge(sweep,side,low,high){
 let max=0;
 for(const box of sweep){
  for(let i=0;i<4;i++){
   const [a,z]=box[i],[b,w]=box[(i+1)%4];
   if(z>=low&&z<=high)max=Math.max(max,side*a);
   for(const fence of [low,high]){
    if((z<fence)!==(w<fence))max=Math.max(max,side*(a+(b-a)*(fence-z)/(w-z)));
   }
  }
 }
 return max;
}
function makeStage(index){
 const id=numberOf(index),scene=sceneFor(index),info=roadDecor(id,scene);
 const variety=randomFor(id,'style');
 const theme=scene==='coast'?0:scene==='port'?2:scene==='night'||scene==='basement'?1:Math.floor(variety()*3);
 if(scene==='spiral')return makeRamp(index,id,info,theme);
 const type=index===0?0:groups[scene][index<6?0:Math.floor(variety()*groups[scene].length)];
 const truck=scene==='port';
 const rnd=randomFor(id,'layout'),decor=randomFor(id,'surface');
 const r=(a,b)=>round(a+(b-a)*rnd(),1000);
 const sideOfTurn=rnd()<.5?-1:1;
 const tier=Math.min(1,Number(BigInt(index)>45n?45n:BigInt(index))/45);
 const demand=index===0?0:Math.min(1,.20+.64*tier+rnd()*.22);

 const straight=type===0,angleEntry=type===3||type===5||type===6;
 const length=straight?6.55:truck?r(10.2,12.65):r(7.62,9.48);
 const driveOut=truck?r(1.4,2.5):r(1.06,1.85);
 const bend=truck?r(1.35,1.83):r(1.72,2.19);
 const middle=truck?r(1,2.14):r(.55,1.04);
 const curve=round(sideOfTurn*(truck?r(.058,.070)+.013*demand:r(.094,.118)+.039*demand));
 const exitCurve=angleEntry?Math.abs(curve)*.88:Math.abs(curve);
 const exitLength=angleEntry?round(bend*r(.22,.49),1000):bend;
 const exit=round(-sideOfTurn*exitCurve);
 const legs=straight?[[length,0]]:[
  [driveOut,0],[bend,curve],[middle,0],[exitLength,exit],
  [round(length-driveOut-bend-middle-exitLength,1000),0]
 ];
 const {start,sweep}=trace(truck,legs);
 const tol=round((truck?.88:.79)-.32*demand+r(-.038,.035),1000);
 const align=round((truck?.235:.22)-.075*demand+r(-.012,.012),1000);
 const lane=round(straight?2.26:truck?2.71-.36*demand:type===3?1.96:type===7?1.42-.16*demand:1.59-.22*demand,100);
 const park=round(straight?2.08:truck?lane-.67:lane-.46,100);
 const obstacles=[];
 function place(sign,from,length,width,inner,barrier=false){
  const margin=round(.15+(1-demand)*.16,1000);
  const boundary=Math.max(inner,edge(sweep,sign,from-.15,from+length+.15)+margin);
  const x=round(sign*(boundary+width*.5),1000),z=round(from+length*.5,1000);
  const color=barrier?0x717f8b:palette[Math.floor(decor()*palette.length)];
  obstacles.push({x,z,h:0,w:width,l:length,color,barrier,model:barrier?0:Math.floor(decor()*4)});
 }
 for(const side of [-1,1]){
  if(scene==='alley'){
   // Gates follow the inner edge of the swept driving corridor. They are
   // physical obstacles, so a corner can clip one even with clear wheels.
   const offset=side===sideOfTurn?r(1.2,1.75):r(4.75,5.49);
   place(side,offset,r(1.2,1.65),.32,1.48+r(.02,.18),true);
  }else if(truck){
   const inset=type===5&&side===sideOfTurn?r(.68,1.45):r(.08,.38);
   const length=r(5.5,7.18);
   place(side,inset,length,r(1.46,2.14),lane+r(.20,.52),true);
   if(type===5||demand>.59&&rnd()<.68)
    place(side,inset+length+r(1.13,2.25),r(1.85,3.7),r(.60,.95),lane+r(.1,.7),true);
  }else if(type===1||type===4||type===7){
   const stagger=type===4&&side===sideOfTurn?r(.84,1.34):0;
   const inset=r(.21,.4)+stagger,length=r(4.56,4.93);
   place(side,inset,length,r(1.84,2.02),lane+r(.0,.075));
   if(type===7||type===4&&side!==sideOfTurn||demand>.65&&rnd()<.55)
    place(side,inset+length+r(.74,1.33),r(.83,1.85),r(.4,.68),lane+r(.06,.33),true);
  }else if(type===6){
   if(side===sideOfTurn)place(side,r(.24,.7),r(4.15,4.7),r(1.85,2),lane+r(0,.16));
   else place(side,r(3.4,5.9),r(1.4,3.2),r(.66,1.36),lane+.08,true);
  }else if(type===3){
   place(side,r(.24,.94),r(1.65,3.05),r(.56,.89),lane+r(.18,.56),true);
  }
 }
 const outer=obstacles.reduce((m,b)=>Math.max(m,Math.abs(b.x)+b.w*.5),0);
 const extent=Math.max(edge(sweep,-1,-1,16),edge(sweep,1,-1,16));
 const side=scene==='alley'?round(Math.max(2.17,outer+.08,extent+.3),100):
  round(Math.max(outer+(scene==='basement'?2.35:1.62),truck?r(7.15,8.22):r(5.65,6.8)),100);
 if(scene==='basement'){
  for(const sideSign of [-1,1])for(let z=1.85;z<14.6;z+=info.spacing)
   obstacles.push({x:sideSign*(side-1.66),z:round(z,100),w:.65,l:.65,h:0,pillar:true});
 }
 const [name,label,desc]=kindNames[type];
 return {index,id,version:COURSE_FORMAT,theme,type,name,label,tag:compactLabel(index)+' / '+label,desc,truck,
  side,wall:0,park,align,tol,lane,obstacles,start,
  path:legs,...info};
}
// Keep only a small window of immutable descriptions, never a list of all courses.
const cache=new Map();
function freeze(item){
 if(!item||typeof item!=='object')return item;
 for(const child of Object.values(item))freeze(child);
 return Object.freeze(item);
}
export function stageAt(input){
 const index=stageIndex(input);
 if(!cache.has(index)){
  if(cache.size>=32)cache.delete(cache.keys().next().value);
  cache.set(index,freeze(makeStage(index)));
 }
 return cache.get(index);
}
