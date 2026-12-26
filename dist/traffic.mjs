// Low-cost rounded silhouette for parked/distant cars, shared across the
// procedural city and parking decks. Face colours carry baked ambient shading.
const PI=Math.PI;
export function trafficFaces(emit,position,heading,color,night=false){
 const [cx,cy,cz]=position,co=Math.cos(heading),si=Math.sin(heading);
 const face=(p,c,b=1)=>emit(p.map(([x,y,z])=>[cx+x*co+z*si,cy+y,cz-x*si+z*co]),c,b);
 const body=color,glass=night?0x19334c:0x28526b;
 const dark=0x19242f,rim=0x919aa1,black=0x151b20;
 // Rounded lower body cross sections. Fore/aft tapers remove the box silhouette.
 const lines=[[-2.12,.67,.73],[-1.94,.83,.84],[-1.36,.91,.86],[-.25,.92,.83],[1.14,.90,.86],[1.86,.81,.70],[2.10,.65,.62]];
 const ring=([z,w,h])=>[[-w*.78,.26,z],[-w,.39,z],[-w,.65,z],[-w*.78,h,z],[w*.78,h,z],[w,.65,z],[w,.39,z],[w*.78,.26,z]];
 const rings=lines.map(ring);
 for(let n=0;n<rings.length-1;n++)for(let j=0;j<7;j++){
  face([rings[n][j],rings[n+1][j],rings[n+1][j+1],rings[n][j+1]],j===0||j===6?dark:body,[.65,.83,.98,1.06,.98,.83,.65][j]);
 }
 face(rings[0].slice().reverse(),body,.75);face(rings.at(-1),body,.8);
 // The glasshouse sits inside the shoulders and slopes into the deck/bonnet.
 const lo=[[-.69,.85,-1.27],[.69,.85,-1.27],[.72,.84,1.06],[-.72,.84,1.06]];
 const hi=[[-.57,1.42,-.78],[.57,1.42,-.78],[.56,1.39,.50],[-.56,1.39,.50]];
 face(hi.slice().reverse(),body,1.09);
 face([hi[0],hi[1],lo[1],lo[0]],glass,.87);
 face([hi[2],hi[3],lo[3],lo[2]],glass,1.12);
 for(const j of [0,1]){
  const k=3-j,bl=lo[j],fl=lo[k],br=hi[j],fr=hi[k];
  const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
  face(j===0?[bl,fl,fr,br]:[br,fr,fl,bl],glass,.91);
  // Roof pillars and individual window frames, inset from hood edge.
  for(const [a,b] of [[0,.12],[.48,.54],[.89,1]]){
   face([mix(bl,fl,a),mix(bl,fl,b),mix(br,fr,b),mix(br,fr,a)].map(p=>[p[0]+(j===0?-.008:.008),p[1],p[2]]),body,.88);
  }
 }
 // Lower bumpers, grille, front/rear lamps and four visible tyres.
 for(const end of [-1,1]){
  const z=end*2.099;
  face([[-.53,.37,z],[.53,.37,z],[.53,.53,z],[-.53,.53,z]],dark,.9);
  for(const s of [-1,1]){
   const x=s*.58,outer=s*.78;
   face([[x,.57,z],[outer,.59,z-end*.07],[outer,.70,z-end*.08],[x,.70,z]],end>0?0xffeacb:0xea4238,1.08);
  }
 }
 for(const s of [-1,1])for(const z of [-1.37,1.29]){
  const x=s*.89,outer=x+s*.09,r=.304;
  const point=(a,xx,radius)=>[xx,.305+Math.sin(a)*radius,z+Math.cos(a)*radius];
  const ring=Array.from({length:12},(_,i)=>point(i*PI/6,outer,r));
  face(s<0?ring:ring.slice().reverse(),black,.73);
  const wheel=Array.from({length:12},(_,i)=>point(i*PI/6,outer+s*.005,.176));
  face(s<0?wheel:wheel.slice().reverse(),rim,.75);
  for(let i=0;i<12;i++)face([point(i*PI/6,x-s*.11,r),point((i+1)*PI/6,x-s*.11,r),ring[(i+1)%12],ring[i]],black,.59+.08*(i%3));
 }
}
