// Local feature extraction for built-in command packs and optional personal templates.
export const COMMANDS=[
 {id:'left',word:'左',count:3},
 {id:'right',word:'右',count:3},
 {id:'reverse',word:'倒',count:2},
 {id:'forward',word:'前进',count:2},
 {id:'stop',word:'停',count:2}
];
const RATE=16000,N=512,W=400,M=22,C=12;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mel=x=>2595*Math.log10(1+x/700),hz=x=>700*(10**(x/2595)-1);
const bins=Array.from({length:M+2},(_,i)=>Math.floor((N+1)*hz(mel(100)+(mel(7600)-mel(100))*i/(M+1))/RATE));
const win=Float32Array.from({length:W},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(W-1)));
const cos=Array.from({length:C},(_,k)=>Float32Array.from({length:M},(_,j)=>Math.cos(Math.PI*(k+1)*(j+.5)/M)*Math.sqrt(2/M)));
const scales=[7,5,4,3.2,2.7,2.4,2.1,1.9,1.8,1.7,1.6,1.5];
function fft(re,im){for(let i=1,j=0;i<N;i++){let b=N>>1;while(j&b){j^=b;b>>=1;}j^=b;if(i<j){let r=re[i];re[i]=re[j];re[j]=r;}}
 for(let l=2;l<=N;l*=2){let a=-2*Math.PI/l,wr=Math.cos(a),wi=Math.sin(a);for(let i=0;i<N;i+=l){let ar=1,ai=0;for(let j=0;j<l/2;j++){let u=i+j,v=u+l/2,br=re[v]*ar-im[v]*ai,bi=re[v]*ai+im[v]*ar;re[v]=re[u]-br;im[v]=im[u]-bi;re[u]+=br;im[u]+=bi;let t=ar*wr-ai*wi;ai=ar*wi+ai*wr;ar=t;}}}}
function pitch(y){ // Normalized autocorrelation, decimated to 8 kHz for inexpensive voicing/pitch.
 let z=Float32Array.from({length:W/2},(_,i)=>(y[i*2]+y[i*2+1])/2),mean=z.reduce((a,b)=>a+b,0)/z.length;
 for(let i=0;i<z.length;i++)z[i]-=mean;
 let corr=[];for(let d=18;d<=105;d++){let xy=0,xx=0,yy=0;for(let j=0;j<z.length-d;j++){let a=z[j],b=z[j+d];xy+=a*b;xx+=a*a;yy+=b*b;}corr[d]=xy/Math.sqrt(xx*yy+1e-12);}
 let best=0,idx=0;for(let d=19;d<105;d++)if(corr[d]>best&&corr[d]>corr[d-1]&&corr[d]>=corr[d+1]){best=corr[d];idx=d;}
 if(best<.57||!idx)return [0,0];
 for(let d=19;d<idx;d++)if(corr[d]>=best*.88&&corr[d]>.6&&corr[d]>corr[d-1]&&corr[d]>=corr[d+1]){idx=d;break;}
 return [clamp(Math.log2(8000/idx/160),-1.25,1.5),1];
}
// Use the same speech band across wideband microphones and 8 kHz training sources.
const packBins=Array.from({length:26},(_,i)=>Math.floor((N+1)*hz(mel(90)+(mel(3650)-mel(90))*i/25)/RATE));
function packedFeature(pwr){
 const band=new Float32Array(24);
 let peak=-Infinity;
 for(let b=0;b<24;b++){
  const l=packBins[b],m=packBins[b+1],r=packBins[b+2];
  let sum=0;
  for(let k=l;k<m;k++)sum+=pwr[k]*(k-l)/(m-l);
  for(let k=m;k<=r;k++)sum+=pwr[k]*(r-k)/(r-m);
  band[b]=Math.log(Math.max(1e-10,sum));peak=Math.max(band[b],peak);
 }
 let mean=0;
 for(let i=0;i<24;i++){band[i]=Math.max(band[i],peak-14);mean+=band[i];}
 for(let i=0;i<24;i++)band[i]=clamp((band[i]-mean/24)*.25,-3.5,3.5);
 return band;
}
export function feature(pcm,sampleRate,packed=false){
 const y=new Float32Array(W),re=new Float64Array(N),im=new Float64Array(N),pwr=new Float32Array(N/2+1);
 const ratio=sampleRate/RATE,start=Math.max(0,pcm.length-W*ratio);
 let rms=0;for(let i=0;i<W;i++){let ix=start+i*ratio,k=Math.floor(ix),f=ix-k;y[i]=(pcm[k]||0)*(1-f)+(pcm[k+1]||0)*f;rms+=y[i]*y[i];}
 if(rms/W<1e-10)return null;
 for(let i=0;i<W;i++)re[i]=(y[i]-.95*(i?y[i-1]:y[i]))*win[i];
 fft(re,im);for(let i=0;i<pwr.length;i++)pwr[i]=re[i]**2+im[i]**2;
 if(packed)return packedFeature(pwr);
 const log=new Float32Array(M);for(let b=0;b<M;b++){let l=bins[b],m=bins[b+1],r=bins[b+2],a=0;for(let k=l;k<m;k++)a+=pwr[k]*(k-l)/Math.max(1,m-l);for(let k=m;k<=r;k++)a+=pwr[k]*(r-k)/Math.max(1,r-m);log[b]=Math.log(Math.max(1e-10,a));}
 let v=[];for(let k=0;k<C;k++){let a=0;for(let j=0;j<M;j++)a+=log[j]*cos[k][j];v.push(clamp(a/scales[k],-5,5));}
 const [f0,voiced]=pitch(y);v.push(f0,voiced);return v;
}
function frameCost(a,b){let ss=0;for(let i=0;i<C;i++)ss+=(a[i]-b[i])**2;return Math.sqrt(ss/C)*.9+(a[C+1]&&b[C+1]?Math.abs(a[C]-b[C])*.50:Math.abs(a[C+1]-b[C+1])*.12);}
export function reduce(frames,max=64){if(frames.length<=max)return frames;return Array.from({length:max},(_,i)=>frames[Math.round(i*(frames.length-1)/(max-1))]);}
export function distance(a,b){if(!a?.length||!b?.length)return Infinity;let n=a.length,m=b.length,prev=new Float64Array(m+1).fill(Infinity),cur=new Float64Array(m+1);prev[0]=0;
 for(let i=1;i<=n;i++){cur.fill(Infinity);let lo=Math.max(1,Math.floor(i*m/n-m*.32)),hi=Math.min(m,Math.ceil(i*m/n+m*.32));for(let j=lo;j<=hi;j++){let weight=.85+.35*(i/n+j/m)/2;let cost=frameCost(a[i-1],b[j-1])*weight;cur[j]=cost+Math.min(prev[j-1],prev[j]+.04,cur[j-1]+.04);}let tmp=prev;prev=cur;cur=tmp;}
 return prev[m]/Math.max(n,m)+.16*Math.abs(Math.log(n/m));
}
// Older profiles use two-syllable turns with a shared prefix. Keep their
// scoring unchanged. New turns distinguish the consonant at the beginning.
function commandDistance(a,b,id,shortTurns){
 const full=distance(a,b);
 if(shortTurns||id!=='left'&&id!=='right')return full;
 return .62*full+.38*distance(a.slice(Math.floor(a.length*.46)),b.slice(Math.floor(b.length*.46)));
}
// Worklet pre-roll can contain typed silence frames. JSON requires plain rows.
export function train(samples,shortTurns=true){let out={version:3,shortTurns,templates:{},thresholds:{},quality:{}};for(const cmd of COMMANDS){let arr=samples[cmd.id]||[];if(arr.length<2)return null;out.templates[cmd.id]=arr.map(x=>reduce(x).map(row=>Array.from(row,n=>Math.round(n*1000)/1000)));}
 for(const cmd of COMMANDS){let key=cmd.id,arr=out.templates[key],intra=arr.map((a,i)=>Math.min(...arr.filter((_,j)=>i!==j).map(b=>commandDistance(a,b,key,shortTurns))));let other=arr.map(a=>Math.min(...Object.entries(out.templates).filter(([k])=>k!==key).flatMap(([k,bs])=>bs.map(b=>commandDistance(a,b,k,shortTurns)))));let typical=Math.max(...intra),gap=Math.min(...other);
 // A personalized envelope plus a separation check; uncertain commands never change gear or turn.
 out.thresholds[key]=clamp(Math.min(typical*1.45+.12,gap*.91+.04),.20,1.25);
 out.quality[key]=Math.min(...other.map((x,i)=>x-intra[i]));
 }return out;}
export function recognize(frames,model,early=false){if(!model||frames.length<7)return {id:null,reason:'short'};let a=reduce(frames);let scores=Object.entries(model.templates).map(([id,arr])=>{let d=arr.map(b=>commandDistance(a,b,id,model.shortTurns)).sort((x,y)=>x-y);return {id,cost:d[0]*.78+(d[1]??d[0])*.22};}).sort((a,b)=>a.cost-b.cost);
 const best=scores[0],second=scores[1],gap=second.cost-best.cost,ratio=best.cost/(second.cost+1e-9);
 // Early decisions deliberately require stronger evidence and a nearly full-duration match.
 let enough=!early||model.templates[best.id].some(b=>a.length>=b.length*.82);
 const accept=enough&&best.cost<(model.thresholds[best.id]||.6)*(early?.76:1)&&gap>(early?.12:.065)&&ratio<(early?.73:.88);
 return {id:accept?best.id:null,candidate:best.id,cost:best.cost,margin:gap,reason:accept?'accepted':'uncertain'};
}
// V2 asked for two actual pronunciations of 停 but stored them under
// 'other'. Reuse those templates without prompting for, or saving, any audio.
export function loadModel(m){
 if(m?.version===2){
  const renamed=group=>Object.fromEntries(COMMANDS.map(({id})=>[id,group?.[id==='stop'?'other':id]]));
  m={version:3,shortTurns:false,templates:renamed(m.templates),thresholds:renamed(m.thresholds),quality:renamed(m.quality)};
 }
 return validModel(m)?m:null;
}
export function validModel(m){return m?.version===3&&Object.keys(m.templates||{}).length===COMMANDS.length&&COMMANDS.every(c=>Array.isArray(m.templates?.[c.id])&&m.templates[c.id].length>=2&&m.templates[c.id].length<=4&&m.templates[c.id].every(t=>Array.isArray(t)&&t.length>=7&&t.length<=64&&t.every(f=>Array.isArray(f)&&f.length===14&&f.every(Number.isFinite)))&&Number.isFinite(m.thresholds?.[c.id]));}
// Voice activity segmentation uses pre-roll, short internal pause tolerance and a duration cap.
export class Segmenter{
 constructor(onSegment,onPartial=()=>{}){this.onSegment=onSegment;this.onPartial=onPartial;this.reset();}
 reset(){this.frames=[];this.pre=[];this.active=false;this.voiceCount=0;this.hot=0;this.lastLoud=0;this.start=0;this.partialAt=0;}
 push(f,loud,now){if(!f)return;if(!this.active){this.pre.push(f);if(this.pre.length>4)this.pre.shift();this.hot=loud?this.hot+1:0;if(this.hot<2)return;this.active=true;this.start=now;this.lastLoud=now;this.frames=this.pre.slice(-3);this.voiceCount=2;this.partialAt=now;return;}
 this.frames.push(f);if(loud){this.lastLoud=now;this.voiceCount++;}
 if(now-this.lastLoud>=125||now-this.start>=2100){const end=this.frames.length-Math.min(8,Math.max(0,Math.round((now-this.lastLoud)/18)));let out=this.frames.slice(0,Math.max(1,end));let valid=this.voiceCount>=7&&out.length>=7&&now-this.start>=125;this.reset();if(valid)this.onSegment(out);return;}
 if(this.voiceCount>=13&&now-this.partialAt>=105){this.partialAt=now;this.onPartial(this.frames.slice());}
 }
}

// Causal, open-ended DTW: each 20ms acoustic frame extends one row per template.
// Do not compare short prefixes against complete words (that was the main source
// of waiting until the end). Alignment can end anywhere on the template.
class PrefixPath{
 constructor(id,frames){this.id=id;this.frames=frames;this.n=0;this.prev=new Float32Array(frames.length+1).fill(Infinity);this.row=new Float32Array(frames.length+1);this.prev[0]=0;}
 push(f){const b=this.frames,m=b.length,i=++this.n,row=this.row,prev=this.prev;row.fill(Infinity);
  // Broad speech-rate tolerance, while keeping the beginning aligned.
  let lo=Math.max(1,Math.floor(i*.44)-2),hi=Math.min(m,Math.ceil(i*1.88)+2);
  if(lo>m)return {cost:Infinity,progress:1};
  for(let j=lo;j<=hi;j++){
   let c=frameCost(f,b[j-1]);row[j]=c+Math.min(prev[j-1],prev[j]+.045,row[j-1]+.045);
  }
  this.prev=row;this.row=prev;
  let best=Infinity,at=0;let a=Math.max(lo,Math.floor(i*.65)-1),z=Math.min(hi,Math.ceil(i*1.58)+1);
  // A small penalty prevents extremely short endpoints dominating.
  for(let j=a;j<=z;j++){let v=row[j]/Math.max(i,j)+.07*Math.abs(Math.log(i/j));if(v<best){best=v;at=j;}}
  return {cost:best,progress:at/m};
 }
}
export class StreamingMatcher{
 constructor(model){this.model=model;this.paths=[];for(const [id,arr] of Object.entries(model.templates))for(let b of arr)this.paths.push(new PrefixPath(id,b));this.count=0;}
 push(f){this.count++;let groups={};for(const p of this.paths)(groups[p.id]??=[]).push(p.push(f));
 const rank=Object.entries(groups).map(([id,values])=>{values.sort((a,b)=>a.cost-b.cost);let a=values[0],b=values[1]||a;return {id,cost:a.cost*.86+b.cost*.14,progress:a.progress};}).sort((a,b)=>a.cost-b.cost);
 let best=rank[0],next=rank[1];if(!best||!Number.isFinite(best.cost)||this.count<4)return {id:null,candidate:null,turn:false,progress:0,strong:false};
 const limit=this.model.thresholds[best.id]||.6,gap=next.cost-best.cost,ratio=best.cost/(next.cost+1e-9);
 const turn=rank.slice(0,2).some(x=>['left','right'].includes(x.id)&&x.cost<Math.max(.26,(this.model.thresholds[x.id]||.6)*1.22)&&x.cost-best.cost<.075);
 // Keep the longer prefix guard for v2/v3 profiles trained on two words.
 const turnProgress=this.model.shortTurns?.40:.55;
 const minProgress={left:turnProgress,right:turnProgress,reverse:.29,forward:.48,stop:.32}[best.id]||.55;
 // A weak partial match can be the final syllable of a longer command.
 // Near the edge of a personal template, require a clearer lead over other
 // words. The independent built-in brake detector still fires immediately.
 const close=best.cost<limit*.80;
 const accept=best.progress>=minProgress&&best.cost<limit*1.10&&gap>(close?.040:.13)&&ratio<.89;
 const strong=accept&&gap>.09&&ratio<.77;
 return {id:accept?best.id:null,candidate:best.id,turn,progress:best.progress,strong,cost:best.cost,margin:gap};
 }
}

// Personal templates can predate single-syllable turns. Let the built-in
// recognizer fill those gaps, without counting two matches of the same word
// as two presses. A second hit from the same detector is a real renewal.
export class PersonalDecisions{
 constructor(){this.reset();}
 reset(){this.last=null;this.braked=false;}
 choose(personal,pack,loud,t){
  if(!loud)this.braked=false;
  const stop=pack?.id==='stop'?pack:personal?.id==='stop'?personal:null;
  if(stop){
   const emit=!this.braked;
   this.braked=true;this.last=null;
   return emit?stop:null;
  }
  const turn=pack?.id==='left'||pack?.id==='right'?pack:null;
  if(this.braked&&!turn)return null;
  if(turn)this.braked=false;
  const hit=turn||personal;
  if(!hit)return null;
  const source=turn?'pack':'personal';
  if(this.last?.id===hit.id&&t-this.last.t<420&&this.last.source!==source){
   this.last=null;
   return null;
  }
  this.last=turn&&personal?null:{id:hit.id,t,source};
  return hit;
 }
}

// The recognizer reports decisions only. VoiceMotion owns the drive state.
// Final matches from a completed segment are for practice feedback only.
export class RealtimeVoice{
 constructor(model,hooks={}){this.model=model;this.hooks=hooks;this.epoch=0;this.reset();}
 reset(){this.active=false;this.loud=false;this.lastLoud=-Infinity;this.lastFrame=-Infinity;this.started=-Infinity;this.command=null;this.intent=null;this.candidate=null;this.repeats=0;this.matcher=null;this.frames=[];this.pre=null;this.completed=false;this.termAt=Infinity;this.prevFeature=null;this.terminalAnchor=null;this.boundarySuspicion=0;this.quietSince=null;this.epoch++;}
 begin(f,t){this.epoch++;this.active=true;this.loud=true;this.started=t;this.lastLoud=t;this.lastFrame=t;this.command=null;this.intent=null;this.candidate=null;this.repeats=0;this.matcher=new StreamingMatcher(this.model);this.frames=[];this.completed=false;this.termAt=Infinity;this.prevFeature=null;this.terminalAnchor=null;this.boundarySuspicion=0;this.quietSince=null;this.hooks.start?.({epoch:this.epoch,time:t});if(this.pre){this.frames.push(this.pre);this.matcher.push(this.pre);}}
 finish(t,{discard=false}={}){if(!this.active)return;const e=this.epoch,id=this.command,frames=this.frames;this.active=false;this.loud=false;this.command=null;this.candidate=null;this.intent=null;this.matcher=null;this.frames=[];this.hooks.end?.({epoch:e,time:t,command:id});
  if(!discard&&!id&&frames.length>=7){let result=recognize(frames,this.model,false);this.hooks.final?.({...result,epoch:e,time:t});}}
 feed(f,loud,t){if(!f||!Number.isFinite(t))return;this.lastFrame=t;
  if(!loud){if(this.loud)this.hooks.quiet?.({epoch:this.epoch,time:t});this.loud=false;this.pre=f;if(this.active&&t-this.lastLoud>=60)this.finish(t);return;}
  if(!this.active||t-this.lastLoud>=60||!this.loud&&this.command){if(this.active)this.finish(t,{discard:true});this.begin(f,t);}
  // An unmistakable new onset after a complete word (even without a long pause)
  // starts a separate match. Continuous vowel holds do
  // not repeatedly start new commands.
  else if(this.command&&this.completed&&t-this.termAt>=40&&this.prevFeature){
   const jump=frameCost(f,this.prevFeature),shift=this.terminalAnchor?frameCost(f,this.terminalAnchor):0;
   if(shift>.35)this.boundarySuspicion++;else this.boundarySuspicion=0;
   if(jump>.47||this.boundarySuspicion>=2){this.finish(t,{discard:true});this.pre=null;this.begin(f,t);}
  }
  this.loud=true;this.lastLoud=t;this.frames.push(f);if(this.frames.length>104)this.frames.shift();this.prevFeature=f;
  let r=this.matcher.push(f);
  if(!this.command){this.intent=r.turn?'turn':r.candidate;
   if(r.id){if(r.id===this.candidate)this.repeats++;else{this.candidate=r.id;this.repeats=1;}
    if(r.strong||this.repeats>=2){this.command=r.id;this.hooks.command?.({id:r.id,epoch:this.epoch,time:t,latency:t-this.started,progress:r.progress});}
   }else{this.candidate=null;this.repeats=0;}
  }
  if(this.command&&r.candidate===this.command&&r.progress>=.88){if(!this.completed){this.completed=true;this.termAt=t;this.terminalAnchor=f;}}
 }
}
