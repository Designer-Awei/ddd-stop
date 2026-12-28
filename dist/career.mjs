import {stageIndex} from './courses.mjs';
import {boxes,angle,brakingDistance,truckSpec} from './physics.mjs';
import {offsetPoint} from './road.mjs';

export const routeSize=7;
// One digit per contiguous completion. The parking star is implicit. Bits
// 0 and 1 remember precision and skill, even if earned on separate runs.
export function readBook(snapshot,cleared){
 let n=0;
 while(cleared[n]===true)n++;
 // Legacy one-off clears after a gap keep their scores. They do not
 // automatically open another stage when the player reaches that gap.
 if(snapshot?.version===1&&typeof snapshot.stamps==='string'&&/^[0-3]*$/.test(snapshot.stamps)){
  return snapshot.stamps.slice(0,n);
 }
 return '0'.repeat(n);
}
export function available(book,key){
 const i=stageIndex(key);
 return typeof i==='number'&&i<=book.length;
}
export const resumeAt=(book,key)=>available(book,key)?stageIndex(key):book.length;
export const routeStart=i=>Math.floor(i/routeSize)*routeSize;
export const starsAt=(book,i)=>i<book.length?1+[0,1,1,2][+book[i]]:0;
export function starCount(book,from=0,end=book.length){
 let total=0;
 for(let i=from;i<Math.min(book.length,end);i++)total+=starsAt(book,i);
 return total;
}
export const routeStars=(book,i)=>starCount(book,routeStart(i),routeStart(i)+routeSize);
export const payouts=[[7,60],[14,120],[21,240]];
export const plates=[
 {stars:0,name:'原厂',ink:'#163553',base:'#f5f1df'},
 {stars:3,name:'海风',ink:'#092f48',base:'#72ffe6'},
 {stars:9,name:'落日',ink:'#481e29',base:'#ff9959'},
 {stars:14,name:'极夜',ink:'#efaaff',base:'#25184d'},
 {stars:21,name:'冠军',ink:'#ffda68',base:'#152139'},
 {stars:42,name:'白金',ink:'#072f5b',base:'#c1e6ff'}
];
export function plateFor(total){
 let k=0;
 while(plates[k+1]?.stars<=total)k++;
 return k;
}
// A daily picks from the routes open when the local day starts. Never
// expose a future course via the challenge shortcut or an old daily.
export function dayJob(book,date,prior){
 const n=Number(date.replaceAll('-',''));
 const pinned=prior?.date===date&&Number.isSafeInteger(prior.level)&&prior.level>=0&&prior.level<=book.length;
 return {date,level:pinned?prior.level:(n*37+17)%(book.length+1),target:650+50*(n%3),reward:80};
}
const venues={
 coast:['clean','dash','center'],basement:['center','reverse','soft'],
 port:['hitch','reverse','soft'],alley:['reverse','clean','center'],
 roof:['dash','soft','reverse'],spiral:['flow'],night:['soft','center','clean']
};
export function job(level){
 const variants=venues[level.scene],cycle=BigInt(level.index)/7n;
 const task=variants[Number(cycle%BigInt(variants.length))];
 // At default throttle the introductory gold band gives ~330 ms
 // to lift after the marker enters gold. Later tasks reward anticipation.
 const gold=level.index===0?42:Math.max(10,Math.round(level.tol*(level.truck?32:27)));
 // A tight turn limits reverse speed to 46% of straight-line speed.
 // Include the length driven under steering, even on a short route.
 const effort=level.path.reduce((m,[length,k])=>m+length*(k?1/.46:1),0);
 return {task,gold,seconds:Math.ceil(effort/1.85)+4};
}
export function newRun(level){
 return {...job(level),started:null,stopped:null,forward:false,resumed:false,interrupted:false,peak:0};
}
// Sample actual motion inside fixed physics steps. Looking around at the
// start and the mandatory settle interval don't run the delivery clock.
export function observe(run,s){
 const moving=Math.abs(s.v)>.015;
 if(run.started===null){
  if(!moving)return;
  run.started=s.elapsed;
 }
 if(moving){
  if(run.stopped!==null)run.resumed=true;
  run.stopped=null;
  if(s.v<-.015)run.forward=true;
 }else{
  if(run.stopped===null)run.stopped=s.elapsed;
  if(s.level.ramp&&s.z>s.level.ramp.flat)run.interrupted=true;
 }
 if(s.dist<=1)run.peak=Math.max(run.peak,Math.abs(s.v)*3.6);
}
export function checkSkill(run,s){
 switch(run.task){
 case 'clean':return !run.resumed&&!run.forward;
 case 'reverse':return !run.forward;
 case 'hitch':return Math.abs(angle(s.h-s.t))<=5*Math.PI/180;
 case 'center':{
  const b=boxes(s).at(-1);
  return Math.abs(offsetPoint(s.level,b,-Math.sin(b.h)*b.l/2,-Math.cos(b.h)*b.l/2).x)<=.25;
 }
 case 'flow':return !run.interrupted&&!run.forward;
 case 'dash':return runTime(run,s)<=run.seconds;
 case 'soft':return run.peak<=4;
 default:return false;
 }
}
export const runTime=(run,s)=>run.started===null?0:(run.stopped??s.elapsed)-run.started;
// First encounters only. A suggestion, never a steering input. Aim the
// tail at the bay, then unwind. On the semi aim the cab past the trailer
// heading to arrest the growing hinge angle while travelling backwards.
export function steeringHint(s,previous=0){
 const b=boxes(s).at(-1),tail=b.x-Math.sin(b.h)*b.l/2;
 const target=s.level.truck?2.35*s.t:Math.max(-.18,Math.min(.18,tail/Math.max(1.05,s.dist-3)));
 const error=s.h-target,dir=Math.sign(error);
 const threshold=(s.level.truck?.026:.032)*(dir===previous?.75:1.25);
 return Math.abs(error)<threshold?0:dir;
}
export function brakeCue(s,run){
 const v=Math.max(0,s.v),slide=brakingDistance(s.level.truck?truckSpec:s.car,v);
 const rest=(s.dist-slide)*100;
 return {rest,zone:rest<=0?'red':rest<=run.gold?'gold':rest<=s.level.tol*100?'safe':'far'};
}
export function settle(book,run,s){
 const i=s.levelIndex;
 if(s.trial||s.status!=='parked'||!available(book,i))return null;
 const first=i===book.length;
 const earned=(s.dist>0&&s.dist*100<=run.gold?1:0)|(checkSkill(run,s)?2:0);
 const old=first?0:+book[i],bits=old|earned;
 const stamps=book.slice(0,i)+bits+book.slice(i+1);
 const before=routeStars(book,i),after=routeStars(stamps,i);
 const bonus=payouts.reduce((sum,[goal,cash])=>sum+(before<goal&&after>=goal?cash:0),0);
 return {first,earned,bits,old,stamps,after,bonus,extra:25*((after-before)-(first?1:0))};
}
