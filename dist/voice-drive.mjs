// Sensitivity maps loudness to strength. Old saved 'hold' values are ignored.
export const defaults={gain:1,steer:1,speed:.84};
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function tuning(input={}){
 const read=(k,a,b)=>Number.isFinite(input?.[k])?clamp(input[k],a,b):defaults[k];
 return {gain:read('gain',.35,2.4),steer:read('steer',.2,1),speed:read('speed',.2,1)};
}
export function powerFromRms(rms,gate,gain){
 return Math.pow(clamp((rms-gate)*gain/.20),.62);
}
export function response(amp,cfg){
 const a=clamp(amp);
 if(a<=.016)return {volume:0,steerPower:0};
 // Undo physics.step's nonlinear input maps so these are fractions of physical limits.
 const turn=clamp(cfg.steer*(.25+.75*a),.20,1);
 const speed=clamp(cfg.speed*(.16+.84*a**.85),.16,1);
 return {volume:Math.pow((speed-.13)/.87,1/.85),steerPower:(turn-.2)/.8};
}
export function readout(amp,cfg,car,truck=false){
 const q=response(amp,cfg),on=q.volume>.016;
 return {...q,angle:on?Math.round((truck?.52:car.steer)*(.2+.8*q.steerPower)*180/Math.PI):0,
  speed:on?(truck?2.25:car.speed)*(.13+.87*q.volume**.85)*3.6:0};
}
export function commandId(id){
 if(typeof id!=='string')return null;
 const key=id.trim().toLowerCase();
 if(['停','挺','停车','停下','stop'].includes(key))return 'stop';
 return ['left','right','reverse','forward'].includes(key)?key:null;
}
// Acoustic segmentation and the vehicle have independent lifetimes. A new
// phrase starts an empty level meter. Only a confirmed command changes drive.
export class VoiceMotion{
 constructor(){this.cancel();}
 cancel(){this.id=null;this.strength=0;this.lastDecision=-Infinity;this.begin();}
 begin(){this.levels=[];}
 sample(level,t){
  if(!Number.isFinite(level)||!Number.isFinite(t))return;
  this.levels.push({level:clamp(level),t});
  while(this.levels.length>16||this.levels[0].t<t-300)this.levels.shift();
 }
 commit(word,t,pose=null){
  const id=commandId(word);
  if(!id||!Number.isFinite(t)||t<this.lastDecision||t===this.lastDecision&&id!=='stop')return false;
  this.lastDecision=t;
  // Clear steering and curve assist before the first new physics slice.
  // Leave velocity to physics.step so braking and gear changes have runout.
  if(pose&&(id!==this.id||id==='stop')){
   pose.steer=0;pose.bend=pose.bendExit=false;
  }
  this.id=id==='stop'?null:id;
  // A paired peak rejects isolated clicks. Silence, later noise and the
  // length of a vowel cannot change a committed command. No PCM is stored.
  const v=this.levels.filter(x=>x.t>=t-300&&x.t<=t).map(x=>x.level);
  let peak=v.length===1?v[0]:0;
  for(let i=1;i<v.length;i++)peak=Math.max(peak,(v[i-1]+v[i])*.5);
  this.strength=this.id?Math.max(.08,peak):0;
  this.begin();
  return true;
 }
 get direction(){return this.id==='left'?-1:this.id==='right'?1:0;}
 drive(cfg){
  const direction=this.direction;
  return {...response(this.strength,cfg),direction,phase:this.id||'quiet',
    resetSteer:!direction,assist:!!direction};
 }
}
