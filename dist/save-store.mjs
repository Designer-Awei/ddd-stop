// Canonical versioned records, independent of any web/game container.
// The old keys are read only for a one-time migration, never double-written.
export const keys=['dao-parking-v1','dao-ui-v6','dao-drive-v1','dao-voice-v2','dao-language-v1','dao-first-v1'];
export const keyFor=key=>'ddd-stop:v1:'+key;
const maxBytes=900000;
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const record=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const stage=k=>/^(0|[1-9]\d*)$/.test(k);
const size=s=>typeof TextEncoder==='function'?new TextEncoder().encode(s).length:unescape(encodeURIComponent(s)).length;
function decodeLegacy(key,raw){
 if(typeof raw!=='string')throw Error('Malformed legacy record');
 if(key==='dao-language-v1'){if(!['zh','en'].includes(raw))throw Error('Invalid language');return raw;}
 if(key==='dao-first-v1'){if(raw!=='1')throw Error('Invalid onboarding record');return raw;}
 const v=JSON.parse(raw);
 if(!record(v))throw Error('Invalid saved object');
 if(key==='dao-parking-v1'&&(!Array.isArray(v.owned)||!v.owned.every(Number.isInteger)))throw Error('Invalid progress');
 return v;
}
function packProgress(v){
 const b=v.best||{},c=v.cleared||{},rows=new Map();
 for(const k of new Set([...Object.keys(b),...Object.keys(c)])){
  if(!/^\d+$/.test(k))continue;
  const index=k.replace(/^0+(?=\d)/,'');
  const score=Number(b[k]);
  if(c[k]||Number.isFinite(score)&&score>0){
   const n=Number.isFinite(score)?Math.max(0,Math.min(1000,Math.floor(score))):0;
   rows.set(index,Math.max(n,rows.get(index)||0));
  }
 }
 const {best,cleared,...profile}=v;
 return {...profile,stages:[...rows]};
}
function unpackProgress(v){
 if(!record(v)||!Array.isArray(v.owned)||!Array.isArray(v.stages))throw Error('Malformed progress snapshot');
 const {stages,...profile}=v,best=Object.create(null),cleared=Object.create(null);
 for(const pair of stages){
  if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||!stage(pair[0])||!Number.isInteger(pair[1])||pair[1]<0||pair[1]>1000||own(cleared,pair[0]))throw Error('Invalid stage record');
  const [k,n]=pair;cleared[k]=true;if(n)best[k]=n;
 }
 return {...profile,best,cleared};
}
function envelope(key,raw){
 const v=decodeLegacy(key,raw);
 const s=JSON.stringify({format:'ddd-stop',version:1,key,value:key==='dao-parking-v1'?packProgress(v):v});
 if(size(s)>maxBytes)throw Error('Save exceeds per-record storage budget');
 return s;
}
function unpack(key,raw){
 if(typeof raw!=='string'||size(raw)>maxBytes)throw Error('Invalid record size');
 const v=JSON.parse(raw);
 if(!record(v)||v.format!=='ddd-stop'||v.version!==1||v.key!==key||!own(v,'value'))throw Error('Unknown or corrupt save format');
 const r=key==='dao-parking-v1'?unpackProgress(v.value):v.value;
 const s=typeof r==='string'?r:JSON.stringify(r);
 decodeLegacy(key,s);
 return s;
}
function browser(env){
 return {name:'browser',sync:true,read:key=>env.localStorage.getItem(key),write:(key,v)=>env.localStorage.setItem(key,v)};
}
function native(env,kind){
 const api=env[kind];
 if(!api||typeof api.getStorageSync!=='function'||typeof api.setStorageSync!=='function')throw Error(kind+' storage unavailable');
 return {name:kind,sync:true,read:key=>{const v=api.getStorageSync(key);return v===null||v===undefined||v===''?null:v;},write:(key,v)=>api.setStorageSync(key,v)};
}
function version(options){
 const raw=options?.miniToolEnv?.buildVersion;
 if(!/^[1-9]\d{6,}$/.test(String(raw)))return null;
 const v=Number(raw);return Number.isSafeInteger(v)?Math.floor(v/1000):null;
}
const timeout=(promise,ms=3500)=>new Promise((resolve,reject)=>{
 const id=setTimeout(()=>reject(Error('Storage request timed out')),ms);
 Promise.resolve(promise).then(v=>{clearTimeout(id);resolve(v);},e=>{clearTimeout(id);reject(e);});
});
async function xhs(env){
 const x=env.xhs,api=x?.miniTool;
 let build=version(x?.launchOptions);
 if(build===null&&typeof api?.getLaunchOptions==='function')build=version(await timeout(api.getLaunchOptions()));
 if(build===null||build<9460||typeof api?.getStorage!=='function'||typeof api?.setStorage!=='function')throw Error('XHS container storage unavailable');
 return {name:'xhs',sync:false,read:async key=>{
  try{
   const r=await timeout(api.getStorage({key}));
   if(!r||r.errMsg!=='getStorage:ok')throw Error('Storage read unconfirmed');
   if(r.data===null||r.data==='')return null;
   if(typeof r.data!=='string')throw Error('Storage read malformed');
   return r.data;
  }catch(e){
   // Only a successful inventory can prove that a failed get concerned a missing key.
   if(typeof api.getStorageInfo==='function'){
    const info=await timeout(api.getStorageInfo());
    if(info?.errMsg==='getStorageInfo:ok'&&Array.isArray(info.keys)&&!info.keys.includes(key))return null;
   }
   throw e;
  }
 },write:async(key,data)=>{const r=await timeout(api.setStorage({key,data}));if(r?.errMsg!=='setStorage:ok')throw Error('Storage write unconfirmed');}};
}
export function createSaveStore(env=globalThis){
 const cache=new Map(),blocked=new Set(),errors=new Map(),listeners=new Set();
 let backend=null,queue=Promise.resolve(),pending=0,ready=false;
 const emit=()=>{const s={backend:backend?.name||'unavailable',pending,ready,errors:[...errors.values()]};for(const cb of listeners)try{cb(s);}catch{}};
 const fail=(key,e)=>{errors.set(key,key+': '+String(e?.message||e));emit();};
 const clear=key=>{errors.delete(key);emit();};
 async function init(){
  try{
   // An injected host takes precedence; never fall back on failure or unknown versions.
   backend=env.xhs!==undefined?await xhs(env):env.wx!==undefined?native(env,'wx'):env.tt!==undefined?native(env,'tt'):browser(env);
  }catch(e){fail('host',e);ready=true;emit();return;}
  for(const key of keys){
   try{
    const raw=await backend.read(keyFor(key));
    if(raw!==null&&raw!==undefined&&raw!==''){cache.set(key,unpack(key,raw));continue;}
    // Migration reads legacy keys only. Host data, if present, always wins.
    let old=await backend.read(key);
    if((old===null||old===undefined||old==='')&&backend.name==='xhs'){
     try{old=env.localStorage?.getItem(key);}catch{/* restricted webview: no readable legacy cache */}
    }
    if(old===null||old===undefined||old==='')continue;
    const encoded=envelope(key,old);
    cache.set(key,unpack(key,encoded));
    await backend.write(keyFor(key),encoded);
    if(await backend.read(keyFor(key))!==encoded)throw Error('Migration read-back mismatch');
   }catch(e){blocked.add(key);fail(key,e);}
  }
  ready=true;emit();
 }
 const readyPromise=init();
 async function checkedWrite(key,encoded){
  await backend.write(keyFor(key),encoded);
  if(await backend.read(keyFor(key))!==encoded)throw Error('Save verification mismatch');
 }
 function setItem(key,value){
  if(!keys.includes(key))return Promise.resolve(false);
  const raw=String(value);
  // Keep the user's new in-memory state when persistence fails; never destroy previous copies.
  cache.set(key,raw);
  if(!ready||!backend||blocked.has(key)){fail(key,Error('Save unavailable; previous data protected'));return Promise.resolve(false);}
  let encoded;
  try{encoded=envelope(key,raw);}catch(e){fail(key,e);return Promise.resolve(false);}
  if(backend.sync){
   try{backend.write(keyFor(key),encoded);if(backend.read(keyFor(key))!==encoded)throw Error('Save verification mismatch');clear(key);return Promise.resolve(true);}
   catch(e){fail(key,e);return Promise.resolve(false);}
  }
  // Snapshot writes are serialized, preventing a slow older request overwriting a newer one.
  pending++;emit();
  const job=queue.then(async()=>{
   try{
    // A timeout can hide a late native write. Do not issue a newer write
    // to that same key, because a delayed older write could overwrite it.
    if(blocked.has(key))return false;
    await checkedWrite(key,encoded);clear(key);return true;
   }catch(e){blocked.add(key);fail(key,e);return false;}finally{pending--;emit();}
  });
  queue=job.catch(()=>{});
  return job;
 }
 return {ready:readyPromise,getItem:k=>cache.get(k)??null,setItem,flush:()=>queue,
  subscribe(cb){listeners.add(cb);emit();return()=>listeners.delete(cb);},
  status:()=>({backend:backend?.name||'unavailable',ready,pending,errors:[...errors.values()]})};
}
export const store=createSaveStore();
