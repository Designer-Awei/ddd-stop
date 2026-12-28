import {newRun,observe,checkSkill} from './dist/career.mjs';
const stars=process.argv.includes('--stars');
import assert from 'node:assert/strict';
import {stageIndex,stageAt,advance,stageLabel,numberOf,parseStageNumber} from './dist/courses.mjs';
import {state,boxes,cars,corners,step,overlap,clearance,clamp} from './dist/physics.mjs';
import {guideBlocked} from './dist/guide.mjs';
import {roadEnd,deckCorners,surface,altitude} from './dist/road.mjs';

assert.equal(stageIndex('0007'),7);
assert.equal(advance(0,-1),0);
assert.equal(parseStageNumber('００１２'),11);
assert.equal(parseStageNumber('4.9'),null);
assert.equal(parseStageNumber('0'),null);
const huge='123456789012345678901234567890123456789';
assert.equal(numberOf(advance(huge,-1)),huge);
assert.equal(advance(Number.MAX_SAFE_INTEGER),'9007199254740992');
assert.equal(advance('9007199254740992',-1),Number.MAX_SAFE_INTEGER);
const count=Number(process.argv[2]||80),runs=Number(process.argv[3]||count);
const also=[4294967296,Number.MAX_SAFE_INTEGER,advance(Number.MAX_SAFE_INTEGER),'123456789012345678901234567890',huge];
const examples=[...Array.from({length:count},(_,i)=>i),...also];
const seeds=new Map(),types=new Set(),themes=new Set(),venues=new Set();
const fingerprint=l=>JSON.stringify([l.start,l.obstacles,l.side,l.lane,l.tol,l.park,l.align,l.theme,l.ramp]);
const first=examples.slice(0,40).map(i=>JSON.stringify(stageAt(i)));
let spawnChecks=0;
for(const i of examples){
 const l=stageAt(i);
 types.add(l.type);themes.add(l.theme);venues.add(l.scene);
 assert.equal(l.id,numberOf(i));assert.ok(Object.isFrozen(l.start));
 const stageSignature=fingerprint(l);
 assert.equal(seeds.has(stageSignature),false,'duplicate #'+l.id+' #'+seeds.get(stageSignature));seeds.set(stageSignature,l.id);
 assert.ok(l.path.every(leg=>leg[0]>0));
 assert.ok(l.side<10&&l.tol>.38&&l.align>.10);
 const onDeck=b=>deckCorners(l,b).every(v=>Math.abs(v.x)<l.side-.06&&v.z>0&&v.z<roadEnd(l)-.30);
 if(l.ramp){
  const z=l.ramp.flat+l.ramp.ease;
  const a=surface(l,0,z),c=surface(l,0,z+2*Math.PI*l.ramp.radius);
  assert.ok(Math.hypot(a.x-c.x,a.z-c.z)<1e-7&&c.y-a.y>4);
  assert.ok(altitude(l,l.start.z)>3.8);
 }
 for(const [n,b] of l.obstacles.entries()){
  assert.ok(onDeck(b),l.id+' obstacle outside');
  for(const next of l.obstacles.slice(n+1))assert.ok(!overlap(b,next),l.id+' obstacle intersection');
 }
 for(const car of l.truck?[0]:cars.keys()){
  const s=state(i,car),label=l.id+' car '+car;
  assert.ok(!guideBlocked(s,s.guide.x,s.guide.z),'guide blocked '+label);
  assert.ok(clearance(s)>4,'spawn depth '+label);
  // Cab and trailer may overlap one another at the articulation.
  for(const body of boxes(s)){
   assert.ok(onDeck(body),label+' outside');
   for(const other of l.obstacles)assert.ok(!overlap(body,other),label+' intersection at spawn');
  }
  spawnChecks++;
 }
}
assert.deepEqual(examples.slice(0,40).map(i=>JSON.stringify(stageAt(i))),first);
if(count>=32){assert.equal(types.size,9);assert.equal(venues.size,7);}
console.log('Stable, distinct and clear at spawn:',seeds.size,'types',types.size,'themes',themes.size,'venues',venues.size,'vehicle starts',spawnChecks);
// Follow the generated exit in reverse through the real physics. The driver
// only sets direction and power. It never teleports the car or edits a pose.
function solve(i,car,hz){
 const s=state(i,car),truck=s.level.truck;
 const run=newRun(s.level);
 const path=s.level.path.slice().reverse(),dt=1/hz;
 s.dist=clearance(s);
 let left=path[0][0],idx=0;
 for(let n=0;n<(s.level.ramp?200:45)*hz&&s.status==='running';n++){
  while(idx<path.length-1&&left<=s.v*.09){left+=path[++idx][0];}
  const k=path[idx][1],dir=-Math.sign(k);
  const angle=Math.atan(Math.abs(k)*(truck?2.35:2.64));
  const power=clamp((angle/(truck?.52:s.car.steer)-.2)/.8,0,1);
  const volume=stars?(s.dist>1.75?.88:s.dist>.107?.1:0):s.dist>1.62?.64:s.dist>.27?.11:0;
  step(s,dt,{gear:'R',direction:s.level.ramp&&n>hz?0:dir,volume,steerPower:power});
  if(stars)observe(run,s);
  left-=s.v*dt;
 }
 if(stars){
  assert.ok(checkSkill(run,s),run.task+' #'+s.level.id+' car '+car);
  assert.ok(s.dist*100<=run.gold,'gold #'+s.level.id+' car '+car);
 }
 return s;
}
let ok=0,failed=[],minScore=1000;
for(const i of [...examples.slice(0,Math.min(count,runs)),...also]){
 const l=stageAt(i);
 for(let c=0;c<(l.truck?1:cars.length);c++){
  const s=solve(i,c,60);
  if(s.status==='parked'){ok++;minScore=Math.min(minScore,s.score);}
  else failed.push([numberOf(i),c,l.type,s.status,s.hit,...[s.x,s.h,s.t,s.dist].map(n=>n.toFixed(3))]);
 }
}
console.log('Driving checks (stars='+stars+'):',{ok,minScore,failed:failed.length},failed.slice(0,6));
assert.equal(failed.length,0);
