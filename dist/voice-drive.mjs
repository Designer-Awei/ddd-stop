// Control values are fractions, except for the maximum turn extension in ms.
// Sensitivity normalizes the input, while the three output controls scale it independently.
export const defaults={gain:1,steer:1,speed:.84,hold:900};
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export function tuning(input={}){
 const read=(k,a,b)=>Number.isFinite(input?.[k])?clamp(input[k],a,b):defaults[k];
 return {gain:read('gain',.35,2.4),steer:read('steer',.2,1),speed:read('speed',.2,1),hold:read('hold',0,1600)};
}
export function powerFromRms(rms,gate,gain){
 return Math.pow(clamp((rms-gate)*gain/.145),.58);
}
export function response(amp,cfg){
 const a=clamp(amp);
 if(a<=.016)return {volume:0,steerPower:0,hold:0};
 // physics.step maps [0,1] to 20–100% wheel lock and a nonlinear speed curve.
 // Undo those maps so the sliders express fractions of physical limits.
 const turn=clamp(cfg.steer*(.34+.66*a),.20,1);
 const speed=clamp(cfg.speed*(.16+.84*a**.85),.16,1);
 return {volume:Math.pow((speed-.13)/.87,1/.85),steerPower:(turn-.2)/.8,
  hold:Math.round(cfg.hold*(.5+.5*a))};
}
export function readout(amp,cfg,car,truck=false){
 const q=response(amp,cfg),on=q.volume>.016;
 return {...q,angle:on?Math.round((truck?.52:car.steer)*(.2+.8*q.steerPower)*180/Math.PI):0,
  speed:on?(truck?2.25:car.speed)*(.13+.87*q.volume**.85)*3.6:0};
}
const idle=()=>({volume:0,steerPower:0,direction:0,phase:'quiet',resetSteer:true,remaining:0});
export class VoiceMotion{
 constructor(){this.cancel();}
 cancel(){this.id=null;this.peak=0;this.lastAt=-Infinity;this.until=0;this.tail=0;this.strength=0;this.remaining=0;}
 // Each new utterance invalidates the old turn even before a label is known.
 begin(){this.cancel();}
 sample(level,t){
  const dt=clamp(t-this.lastAt,0,1000);
  this.peak=Math.max(level,this.peak*Math.exp(-dt/520));this.lastAt=t;
 }
 commit(id,t,cfg){
  if(!['left','right','reverse','forward'].includes(id)){this.cancel();return;}
  this.id=id;
  this.refresh(t,cfg);
 }
 refresh(t,cfg){
  this.strength=clamp(Math.max(this.peak,this.strength*.985,.18));
  const hold=response(this.strength,cfg).hold;
  // A short gear tap should engage even when its vowel ended just before detection.
  this.tail=this.turning?hold:Math.min(205,Math.round(hold*.24));
  this.until=t+this.tail;
 }
 get turning(){return this.id==='left'||this.id==='right';}
 drive(signal,t,cfg,pose){
  if(!this.id){
   this.remaining=0;
   const m=response(signal.volume,cfg);
   return {...signal,...m,remaining:0};
  }
  const voice=signal.live===true;
  if(voice&&!signal.clocked)this.refresh(t,cfg);
  const ms=Math.max(0,this.until-t);
  if(!voice&&(!ms||!this.tail)){this.cancel();return idle();}
  const coast=!voice,dir=this.id==='left'?-1:this.id==='right'?1:0;
  // Never complete an automatic extension into the wall. The player's own
  // sustained input and normal free-throttle braking rules are untouched.
  if(coast&&pose&&pose.gear==='R'){
   const v=Math.max(0,pose.v),brake=pose.level.truck?5.2:pose.car.brake;
   if(pose.dist<=.16+v*.10+v*v/(2*brake)){this.cancel();return idle();}
  }
  const r=coast?clamp(ms/this.tail):1;
  const fade=clamp(r/.38),soft=fade*fade*(3-2*fade);
  const scale=coast?(.87+.13*r)*(.25+.75*soft):1;
  const q=response(this.strength*scale,cfg);
  this.remaining=coast?ms:0;
  return {volume:q.volume,steerPower:q.steerPower,direction:dir,phase:this.id,
    remaining:this.remaining,tail:this.tail,resetSteer:dir===0};
 }
}
