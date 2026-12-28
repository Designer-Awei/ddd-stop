import assert from 'node:assert/strict';
import {stageAt} from './dist/courses.mjs';
import {state,step,clearance} from './dist/physics.mjs';
import {
 readBook,available,resumeAt,routeStars,starCount,starsAt,plateFor,dayJob,
 job,newRun,observe,checkSkill,runTime,brakeCue,steeringHint,settle
} from './dist/career.mjs';

// A former save can contain gaps, including very large numeric keys.
const old=Object.freeze({0:true,1:true,3:true,5:true,'90071992547409930':true});
assert.equal(readBook(null,{}),'');
assert.equal(readBook(null,old),'00');
assert.equal(readBook({version:1,stamps:'32'},old),'32');
assert.equal(readBook({version:1,stamps:'30x'},old),'00');
assert.equal(readBook({version:1,stamps:'3333'},old),'33');
assert.equal(readBook({version:1,stamps:'321'},{...old,2:true}),'321');
assert.equal(available('','1'),false);
assert.equal(available('00','02'),true);
assert.equal(resumeAt('00','90071992547409930'),2);
assert.equal(resumeAt('00','1'),1);
for(let i=0;i<400;i++){
 const book='0'.repeat(i),date=new Date(Date.UTC(2026,11,i+1)).toISOString().slice(0,10);
 const today=dayJob(book,date,{date,level:i+2});
 assert.ok(available(book,today.level));
 assert.deepEqual(dayJob(book+'3',date,today),today);
 assert.deepEqual(job(stageAt(i)),job(stageAt(String(i))));
}
function win(book,i,gold,skill){
 const s=state(i,0),run=newRun(s.level);
 s.status='parked';s.dist=gold?.08:.45;
 run.task='clean';run.resumed=!skill;
 return settle(book,run,s);
}
const s=state(0,0),run=newRun(s.level);
s.status='crashed';assert.equal(settle('',run,s),null);
s.status='parked';s.trial=true;assert.equal(settle('',run,s),null);
assert.equal(win('',1,true,true),null);
const a=win('',0,false,true),b=win(a.stamps,0,true,false),c=win(b.stamps,0,true,true);
assert.deepEqual([a.stamps,b.stamps,c.stamps],['2','3','3']);
assert.deepEqual([a.extra,b.extra,c.extra],[25,25,0]);
assert.equal(c.first,false);
let book='',cash=0;
for(const [gold,skill,reward] of [[false,false,60],[false,true,120],[true,false,240],[true,true,0]]){
 let paid=0;
 for(let i=0;i<7;i++){
  const x=win(book,i,gold,skill);book=x.stamps;paid+=x.bonus;cash+=x.bonus+x.extra;
  assert.equal(starsAt(book,i),1+[0,1,1,2][+book[i]]);
 }
 assert.equal(paid,reward);
}
assert.equal(cash,770);
assert.equal(routeStars(book,6),21);
assert.equal(routeStars(book,7),0);
assert.equal(starCount(book),21);
assert.equal(win(book,7,true,true).stamps,book+'3');
assert.deepEqual([0,2,3,9,14,21,42,999].map(plateFor),[0,0,1,2,3,4,5,5]);

const sim={...state(0,0),dist:.7},r=newRun(sim.level);
const sample=(v,t)=>{sim.v=v;sim.elapsed=t;observe(r,sim)};
sample(0,30);sample(.3,32);sample(0,35);sample(0,36);
assert.equal(runTime(r,sim),3);
assert.ok(checkSkill(r,sim));
sample(.5,37);assert.ok(!checkSkill(r,sim));
sample(-1.5,38);
for(const task of ['reverse','soft'])assert.ok(!checkSkill({...r,task},sim));
assert.ok(!checkSkill({...r,task:'dash',seconds:5},sim));
assert.ok(!checkSkill({...r,task:'hitch'},{...sim,h:.15,t:0}));
assert.ok(!checkSkill({...r,task:'center'},{...sim,x:.36,h:0}));
const ramp=state(5,0),arc=newRun(ramp.level);
ramp.v=1;observe(arc,ramp);ramp.v=0;observe(arc,ramp);
assert.equal(checkSkill(arc,ramp),false);
for(const [dist,zone] of [[1,'far'],[.63,'safe'],[.22,'gold'],[.02,'red']])
 assert.equal(brakeCue({...sim,dist,v:1},r).zone,zone);

// Follow visible directions through the three teaching stages. Delay all
// steering changes and brake from the gauge using ordinary player inputs.
let guided=0;
for(const delay of [9,15,21])for(const i of [1,2,3]){
 const car=state(i,0),history=[];
 car.dist=clearance(car);
 let last=0;
 const task=newRun(car.level);
 for(let tick=0;tick<1800&&car.status==='running';tick++){
  last=car.dist>1.66?steeringHint(car,last):0;
  history.push(last);
  const direction=history.length>delay?history.shift():0;
  step(car,1/60,{direction,volume:brakeCue(car,task).rest>30?.32:0,gear:'R'});
 }
 assert.equal(car.status,'parked','stage '+(i+1)+' at '+delay+' ticks');
 guided++;
}
console.log('Career OK: 400 dates, legacy, gates, stars, rewards, skills and',guided,'guided runs');
