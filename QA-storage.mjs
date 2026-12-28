import assert from 'node:assert/strict';
import {createSaveStore,keyFor,keys} from './dist/save-store.mjs';
const memory=()=>{const data=new Map();return {data,getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}};
const makeProgress=()=>({coins:71,owned:[0,2],selected:2,best:{'0':900,'90071992547409931234567890':812},cleared:{'0':true,'2':true,'90071992547409931234567890':true},wins:3,streak:2,bestStreak:2,medals:['first'],daily:'2026-12-26'});
const key=keys[0],raw=JSON.stringify(makeProgress());
let local=memory(),s;
local.setItem(key,raw);local.setItem('dao-language-v1','en');
s=createSaveStore({localStorage:local});await s.ready;
assert.deepEqual(JSON.parse(s.getItem(key)),makeProgress());assert.equal(s.getItem('dao-language-v1'),'en');
assert.equal(local.getItem(key),raw);
const saved=JSON.parse(local.getItem(keyFor(key)));assert.equal(saved.version,1);assert.equal(saved.value.stages.length,3);assert(!('cleared' in saved.value));
const changed={...makeProgress(),career:{version:1,stamps:'2'},dayJob:{date:'2026-12-28',level:1},coins:97};
assert(await s.setItem(key,JSON.stringify(changed)));
s=createSaveStore({localStorage:local});await s.ready;
assert.deepEqual(JSON.parse(s.getItem(key)),changed);
assert.equal(local.getItem(key),raw);
// A later schema must not be reset even if a legacy record exists.
local.setItem(keyFor(key),JSON.stringify({...saved,version:99}));
s=createSaveStore({localStorage:local});await s.ready;assert(s.status().errors.length);assert(!await s.setItem(key,raw));assert.equal(JSON.parse(local.getItem(keyFor(key))).version,99);
// Simulated native containers have isolated storage, with no web fallback.
for(const kind of ['wx','tt']){
 const m=memory();s=createSaveStore({[kind]:{getStorageSync:m.getItem,setStorageSync:m.setItem},localStorage:local});await s.ready;
 assert.equal(s.getItem(key),null);assert(await s.setItem(key,raw));s=createSaveStore({[kind]:{getStorageSync:m.getItem,setStorageSync:m.setItem}});await s.ready;assert.deepEqual(JSON.parse(s.getItem(key)),makeProgress());
}
function fakeXhs({fail=false,delay=0}={}){
 const m=memory(),log=[];
 return {m,log,xhs:{launchOptions:{miniToolEnv:{buildVersion:9510001}},miniTool:{
  async getStorage({key}){if(fail)throw Error('denied');return {errMsg:'getStorage:ok',data:m.getItem(key)||''}},
  async getStorageInfo(){if(fail)throw Error('denied');return {errMsg:'getStorageInfo:ok',keys:[...m.data.keys()]}},
  async setStorage({key,data}){log.push(key);if(delay)await new Promise(r=>setTimeout(r,delay));m.setItem(key,data);return {errMsg:'setStorage:ok'}}
 }}};
}
let x=fakeXhs({delay:2}),legacy=memory();legacy.setItem(key,raw);
s=createSaveStore({xhs:x.xhs,localStorage:legacy});await s.ready;
assert.deepEqual(JSON.parse(s.getItem(key)),makeProgress());assert.equal(x.m.getItem(keyFor(key))!==null,true);assert.equal(legacy.getItem(key),raw);
await Promise.all([s.setItem(key,JSON.stringify(changed)),s.setItem(key,JSON.stringify({...changed,coins:109}))]);await s.flush();
s=createSaveStore({xhs:x.xhs,localStorage:legacy});await s.ready;
assert.equal(JSON.parse(s.getItem(key)).coins,109);assert.equal(legacy.getItem(key),raw);
x=fakeXhs({fail:true});s=createSaveStore({xhs:x.xhs,localStorage:legacy});await s.ready;assert.equal(s.getItem(key),null);assert(!await s.setItem(key,raw));assert.equal(x.log.length,0);assert.equal(legacy.getItem(key),raw);
s=createSaveStore({xhs:{miniTool:{}},localStorage:legacy});await s.ready;assert(!await s.setItem(key,raw));assert.equal(legacy.getItem(key),raw);
// A failed native write leaves the previous confirmed snapshot unchanged and
// blocks later queued writes to avoid the stale-response race.
x=fakeXhs();s=createSaveStore({xhs:x.xhs});await s.ready;
assert(await s.setItem(key,raw));const prior=x.m.getItem(keyFor(key));let tryWrites=0;
x.xhs.miniTool.setStorage=async()=>{tryWrites++;throw Error('write unconfirmed');};
const results=await Promise.all([s.setItem(key,JSON.stringify(changed)),s.setItem(key,JSON.stringify({...changed,coins:99}))]);
assert.deepEqual(results,[false,false]);assert.equal(tryWrites,1);assert.equal(x.m.getItem(keyFor(key)),prior);
assert.equal(JSON.parse(s.getItem(key)).coins,99);
// Large sparse records preserve decimal keys without BigInt JSON serialization.
local=memory();s=createSaveStore({localStorage:local});await s.ready;
const huge=makeProgress();for(let i=0;i<20000;i++){huge.best[String(i)]=i%1000;huge.cleared[String(i)]=true}
assert(await s.setItem(key,JSON.stringify(huge)));const bytes=Buffer.byteLength(local.getItem(keyFor(key)));
s=createSaveStore({localStorage:local});await s.ready;assert.equal(Object.keys(JSON.parse(s.getItem(key)).cleared).length,20001);assert.equal(JSON.parse(s.getItem(key)).best['90071992547409931234567890'],812);
console.log({storage:'pass',hosts:['browser','wx mock','tt mock','xhs mock'],stages:20001,bytes,corruptionProtected:true,failedHostProtected:true,serialWrites:true});
