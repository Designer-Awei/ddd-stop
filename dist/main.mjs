import {routeSize,routeStart,payouts,readBook,resumeAt,available,starCount,routeStars,starsAt,plates,plateFor,dayJob,job,newRun,observe,checkSkill,runTime,steeringHint,brakeCue,settle} from './career.mjs';
import {store} from './save-store.mjs';
import {altitude,offsetPoint,rampTurn} from './road.mjs';
import {tr,locale,bindLabels,setLocale} from './i18n.mjs';
import {walkGuide,aimAtBay} from './guide.mjs';
import {ParkingRender} from './render.mjs';
import {stageAt,advance,stageIndex,stageLabel,compactLabel,numberOf,parseStageNumber} from './courses.mjs';
import {cars,truckSpec,garageStats,brakingDistance,state,clearance,boxes,step,clamp,score,isParked} from './physics.mjs';
import {COMMANDS,feature,train,validModel,loadModel,Segmenter,RealtimeVoice,PersonalDecisions} from './voice.mjs';
import {VoiceMotion,tuning,defaults,response,readout,powerFromRms} from './voice-drive.mjs';
import {PackVoice,words,commandIds as ids} from './command-pack.mjs';
import {samplePlayer} from './voice-samples.mjs';
bindLabels();
const $=id=>document.getElementById(id), app=$('game'), overlay=$('overlay'), modal=$('modal');
// A persistent, non-modal failure notice avoids pretending that progress was saved.
const saveNotice=document.createElement('div');
saveNotice.id='saveNotice';saveNotice.setAttribute('role','status');saveNotice.hidden=true;
document.body.append(saveNotice);
function refreshSaveNotice(){
 const st=store.status();
 saveNotice.hidden=st.errors.length===0&&st.pending===0;
 saveNotice.dataset.pending=String(st.errors.length===0);
 saveNotice.textContent=st.errors.length?(locale==='en'?'Progress not saved. Keep this session open; check storage.':'进度尚未保存，请保留当前页面并检查存储权限。'):(locale==='en'?'Saving progress…':'正在保存进度…');
 saveNotice.title=st.errors.join('\n');
}
store.subscribe(refreshSaveNotice);

let progress={coins:0,owned:[0],selected:0,best:{},cleared:{},wins:0,streak:0,bestStreak:0,medals:[],daily:''};
const natural=n=>Math.max(0,Math.floor(Number(n)||0));
let book='',totalStars=0;
const clearedCount=()=>book.length;
// A stage key may be much larger than an array index. Keep only stages played.
// Old six-position arrays can be migrated without losing purchases or cleared flags.
try{
 const v=JSON.parse(store.getItem('dao-parking-v1')||'null');
 if(v&&Array.isArray(v.owned)){
  const p=progress;
  for(const key of ['coins','wins','streak','bestStreak'])p[key]=natural(v[key]);
  p.owned=[...new Set([0,...v.owned.filter(i=>Number.isInteger(i)&&i>=0&&i<cars.length)])];
  if(p.owned.includes(v.selected))p.selected=v.selected;
  p.dayJob=v.dayJob;
  p.daily=typeof v.daily==='string'?v.daily:'';
  p.medals=(Array.isArray(v.medals)?v.medals:[]).filter(k=>['first','three','six','perfect'].includes(k));
  for(const [key,value] of Object.entries(v.best||{})){
   if(!/^\d+$/.test(key))continue;
   const n=Math.min(1000,natural(value));
   if(n){p.best[key]=n;p.cleared[key]=true;}
  }
  for(const [key,value] of Object.entries(v.cleared||{}))if(value&&/^\d+$/.test(key))p.cleared[key]=true;
  book=readBook(v.career,p.cleared);totalStars=starCount(book);
 }
}catch{}
const grade=n=>n>=900?'S+':n>=800?'S':n>=650?'A':n>=450?'B':'C';
const localDay=()=>{let d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function daily(){
 const today=dayJob(book,localDay(),progress.dayJob);
 progress.dayJob={date:today.date,level:today.level};
 return today;
}
const medals=[{id:'first',title:'初次入库',desc:'成功停车 1 次',goal:1,reward:25,val:()=>progress.wins},{id:'three',title:'全天候车手',desc:'通过任意 3 个关卡',goal:3,reward:70,val:()=>clearedCount()},{id:'six',title:'职业代泊员',desc:'通过任意 6 个关卡',goal:6,reward:180,val:()=>clearedCount()},{id:'perfect',title:'毫米级神手',desc:'任意关卡达到 900 分',goal:900,reward:100,val:()=>Object.values(progress.best).reduce((m,n)=>Math.max(m,n),0)}];
function save(){progress.career={version:1,stamps:book};try{store.setItem('dao-parking-v1',JSON.stringify(progress));}catch{}}
let micSensitivity=1;let level=0,s, renderer, running=false, paused=false, modalType='welcome', mode='touch', power=.32, touchGas=false, manualDir=0, keyDir=0, keys=new Set(), volume=0,micLevel=0, micStatus=tr('等待开启'), micStream=null,audioContext=null,analyser=null,buffer=null,micCal=0,baseline=.012,recording=false,peak=0, replay=null,resultTimer=0, resultPaid=false, elapsedDraw=0,last=performance.now(), lastUI=0, toastUntil=0, audioRequest=0, waveData=new Float32Array(50);
let joystick={x:0,y:0},jumpHeld=false,jumpQueued=false,lookDX=0,lookDY=0,walkPointer=null,lookPointer=null;
let gasHeld=false,steerHeld=new Map(),heldEpoch=0;
function syncDriveHeld(){manualDir=[...steerHeld.values()].at(-1)||0;touchGas=mode==='touch'&&(gasHeld||steerHeld.size>0);}
function resetDriveHeld(){heldEpoch++;gasHeld=false;steerHeld.clear();touchGas=false;manualDir=0;document.querySelectorAll('.steer.pressed,.gas.pressed').forEach(el=>el.classList.remove('pressed'));}
let trialCar=-1;
let uiScreen='lobby',viewedCar=progress.selected,viewManual=false,initialView=innerWidth<innerHeight?2:0,lobbyAngle=.985,showroomDrag=null,showroomMoved=0,starting=false,settingsOpen=false;
try{let opts=JSON.parse(store.getItem('dao-ui-v6')||'{}');if(opts.mode==='touch'||opts.mode==='mic')mode=opts.mode;micSensitivity=clamp(Number(opts.sensitivity)||1,.5,1.8);power=clamp(Number(opts.power)||.32,.08,1);level=stageIndex(opts.level);if([0,1,2].includes(opts.view))initialView=opts.view;viewManual=opts.viewManual===true;}catch{}
const sharedStage=parseStageNumber(new URL(location.href).searchParams.get('stage')||'');
const entryRequest=sharedStage??level;
level=resumeAt(book,entryRequest);
function saveUI(resumeLevel=level){
 // A shared challenge follows a confirmed change of stage, including Next.
 if(sharedStage!==null&&trackOrigin===null){
  try{const url=new URL(location.href),num=numberOf(resumeLevel);
   if(url.searchParams.get('stage')!==num){url.searchParams.set('stage',num);history.replaceState(history.state,'',url);}
  }catch{}
 }
 try{store.setItem('dao-ui-v6',JSON.stringify({mode,sensitivity:micSensitivity,power,level:resumeLevel,view:initialView,viewManual}));}catch{}}
let gear='R',voiceDir=0,voiceModel=null,cal=null,voiceTest=false,featureAt=0,featureNode=null,featureActive=false,lastVoice=tr('方向待命'),limitNotified=0,rtVoice=null,rtModel=null,rtReceived=-Infinity,rawVoice=false,rtPhase='quiet',workletCutoff=-Infinity;
try{let model=JSON.parse(store.getItem('dao-voice-v2')||'null');voiceModel=loadModel(model);}catch{}
let firstVisit=!voiceModel,profile=voiceModel?'personal':locale,cfg=tuning({gain:micSensitivity});
try{
 firstVisit=firstVisit&&!['dao-first-v1','dao-parking-v1','dao-ui-v6','dao-drive-v1'].some(key=>store.getItem(key));
 const saved=JSON.parse(store.getItem('dao-drive-v1')||'null');
 if(saved){
  cfg=tuning(saved);
  if(['zh','en'].includes(saved.profile)||saved.profile==='personal'&&voiceModel)profile=saved.profile;
  if(saved.duration!==cfg.duration)store.setItem('dao-drive-v1',JSON.stringify({...saved,duration:cfg.duration}));
 }
}catch{}
micSensitivity=cfg.gain;
let welcome=firstVisit;
const motion=new VoiceMotion(),player=samplePlayer();
const language=()=>profile==='en'?'en':'zh',packTitle=()=>profile==='personal'?tr('个人普通话'):language()==='zh'?tr('内置普通话'):'English';
const usingPack=()=>!cal?.recording&&!(voiceModel&&(profile==='personal'||modalType==='voice'));
const labelFor=id=>words[language()][ids.indexOf(id)];
const secondsLabel=()=>cfg.duration.toFixed(1)+(locale==='zh'?' 秒':' s');
const timingHint=()=>tr('每次 {time}，重复口令可续时。').replace('{time}',secondsLabel());
const driveMotto=()=>tr('说一次，开 {time}。').replace('{time}',secondsLabel());
const stopCue=()=>language()==='zh'?tr('说「停」或「挺」刹车。'):tr('说「stop」刹车。');
const stopHint=()=>tr('说「')+labelFor('stop')+tr('」刹车');
function syncVoiceHints(){
 $('stopCue').textContent=stopCue();
 $('hint').textContent=mode==='touch'?tr('松开油门刹车'):stopHint();
 if(mode==='mic'&&uiScreen==='lobby')$('slogan').textContent=driveMotto();
}
const micGate=()=>Math.max(.005,baseline*1.38+.0028);
let audioInput=null,audioStamp=-Infinity,tickOrigin=0,deliveredAt=-Infinity,deliveryMs=0;
const personalDecisions=new PersonalDecisions();
let fallbackSupport=null,featurePersonal=false,pendingVoice=null;
// AudioContext time advances even while the main thread compiles shaders.
// A continuous queue is safe to replay at capture time. A broken capture
// clock, missing track, or genuinely stale queue must cancel the session.
const audioTimeout=260,queueLimit=1250;
let waitingAt=null,preparingStage=false;
const healthyMic=()=>recording&&audioContext?.state==='running'&&
 micStream?.getAudioTracks().some(t=>t.readyState==='live'&&!t.muted);
let captureSession=0,lastSession=-1,lastGate=0,featurePacked=true,practice='',probeAt=-Infinity,probeLevel=0,soundAt=-Infinity,initialMode=mode,hadMic=false;
let soundPending=false,override=false,calibration=[],lastInstruction=null;
function saveTuning(){
 micSensitivity=cfg.gain;
 try{store.setItem('dao-drive-v1',JSON.stringify({...cfg,profile}));}catch{}
 saveUI();
}
function choosePack(value){
 if(!['zh','en'].includes(value)&&!(voiceModel&&value==='personal'))return;
 profile=value;player.stop();resetVoiceSegment();practice='';probeLevel=0;lastInstruction=null;
 saveTuning();updateMicUI();syncTuning();
}
function setGear(g,clear=true){if(s&&(g==='D'||clear))s.bend=s.bendExit=false;gear=g==='D'?'D':'R';if(clear)voiceDir=0;for(let v of ['R','D']){let el=$('gear'+v);el.classList.toggle('active',v===gear);el.setAttribute('aria-pressed',String(v===gear));}$('gearHint').textContent=gear==='D'?tr('前进挡'):tr('倒车挡');$('gas').innerHTML=gear==='D'?tr('进！<small>按住前进</small>'):tr('倒！<small>按住倒车</small>');}
function brakeNow(){
 resetDriveHeld();keys.clear();keyDir=0;override=false;
 resetVoiceSegment();
 notify(tr('刹车'),600);refreshHud();
}
function applyVoice(id,preview=false,latency=null,at=performance.now()){
 const word=modalType==='voice'?COMMANDS.find(x=>x.id===id)?.word:labelFor(id);
 if(!word||id==='other')return;
 if(!preview){
  if(mode!=='mic'||!running||paused||modalType||s.status!=='running'||manualDir||keyDir||override||!healthyMic())return;
  if(!motion.commit(id,at,s,cfg.duration))return;
  if(id==='reverse')setGear('R',false);
  if(id==='forward')setGear('D',false);
  voiceDir=motion.direction;
  rtPhase=motion.id||'braking';
 }
 lastInstruction={id,latency,at,expiresAt:preview?null:motion.expiresAt,deliveryMs:Math.round(deliveryMs),preview,
  strength:preview?0:motion.strength,speedBefore:preview?0:s.v};
 if(preview){
  lastVoice=tr('听到「')+word+tr('」')+(Number.isFinite(latency)?' · '+Math.round(latency)+' ms':'');
  if($('voiceStatus'))$('voiceStatus').textContent=lastVoice;
  $('speechstatus').textContent=lastVoice+tr(' · 试音中，车不会动');
  previewHit(id,word);
  return;
 }
 lastVoice=tr('「')+word+tr('」')+(id==='forward'?tr(' · D 挡'):id==='reverse'?tr(' · R 挡'):id==='stop'?tr(' · 刹车'):'');
 if(id==='stop')notify(lastVoice,650);
}
function ensureRealtime(){
 const model=usingPack()?language():voiceModel;
 if(!model)return null;
 if(rtVoice&&rtModel===model)return rtVoice;
 rtModel=model;
 const hooks={
  start:()=>{
   motion.begin();if(!motion.id)rtPhase='listening';
  },
  command:e=>{pendingVoice=e;},
  end:()=>{if(!motion.id)rtPhase='quiet';},
  final:e=>{
   // A decision after the utterance is feedback only. Never steer on a late result.
   if(!voiceTest)return;
   let msg=e.id?tr('完整读音「')+labelFor(e.id)+tr('」'):tr('没有听清口令，试着再说一次');
   if($('voiceStatus'))$('voiceStatus').textContent=msg;
   if(!e.id){
    if(modalType==='lesson')lessonMessage(tr('没听清，稍停一下，再说「')+labelFor('left')+tr('」'));
    else $('speechstatus').textContent=msg;
   }
  }
 };
 rtVoice=typeof model==='string'?new PackVoice(model,hooks):new RealtimeVoice(model,hooks);
 return rtVoice;
}
const segmenter=new Segmenter(frames=>{if(cal?.recording){cal.recording=false;let task=cal.tasks[cal.index];if(!task)return;(cal.samples[task.id]??=[]).push(frames);cal.index++;if(cal.index>=cal.tasks.length){let model=train(cal.samples);if(model&&validModel(model)){voiceModel=model;choosePack('personal');try{store.setItem('dao-voice-v2',JSON.stringify(model));}catch{}cal=null;voiceTest=true;let bad=['left','right'].some(id=>model.quality[id]<.06);showVoicePanel(bad?tr('左右读音的样本较接近；先试说，必要时单独重录左右。'):tr('训练完成，试说五种口令。'));}else{cal=null;showVoicePanel(tr('样本不足，请重新训练。'));}}else showVoicePanel(tr('录制成功，继续下一条。'));}});
function wantsFeatures(){
 return !!(healthyMic()&&!document.hidden&&(cal?.recording||voiceTest||!preparingStage&&!override&&!manualDir&&!keyDir&&!paused&&running&&!modalType&&s?.status==='running'));
}
function feedFeatures(f,rms,time,capture=performance.now(),supportHit=null){
 if(!wantsFeatures()||performance.now()<micCal||f?.length!==(usingPack()?24:14))return;
 const gate=micGate(),loud=rms>gate;
 if(cal?.recording){segmenter.push(f,loud,time);return;}
 rtReceived=capture;
 const rt=ensureRealtime();
 pendingVoice=null;
 rt?.feed(f,loud,time);
 recordPower(rms,loud,gate);
 const hit=usingPack()?pendingVoice:personalDecisions.choose(pendingVoice,supportHit,loud,time);
 if(hit)applyVoice(hit.id,voiceTest,hit.latency,capture);
}
function recordPower(rms,loud,gate){
 if(loud){
  const level=powerFromRms(rms,gate,cfg.gain);
  if(voiceTest){
   if(rtReceived-probeAt>270)probeLevel=0;
   probeLevel=Math.max(rms,probeLevel);probeAt=rtReceived;
  }else motion.sample(level,rtReceived);
 }
}

function syncProcessor(){
 if(!featureNode)return;
 const active=wantsFeatures()&&performance.now()>=micCal,packed=usingPack(),personal=!packed&&!cal?.recording,gate=micGate();
 if(active===featureActive&&packed===featurePacked&&personal===featurePersonal&&captureSession===lastSession&&lastGate===gate)return;
 featurePersonal=personal;featurePacked=packed;featureActive=active;lastSession=captureSession;lastGate=gate;
 featureNode.port.postMessage({active,packed,personal,session:captureSession,lang:language(),gate});
}
function receiveFrame(m,clock){
 if(m.session!==captureSession||!wantsFeatures())return;
 if(m.lost){resetVoiceSegment();return;}
 if(!Number.isFinite(m.time)||
    m.time<workletCutoff||m.time<=audioStamp)return;
 const now=performance.now();
 deliveryMs=Math.max(0,clock-m.time);
 // Quiet frames advance the timer on the audio clock. Missing frames or
 // a backlog must brake and invalidate every queued decision in the batch.
 if(deliveryMs>queueLimit||Number.isFinite(audioStamp)&&m.time-audioStamp>audioTimeout){
  resetVoiceSegment();return;
 }
 if(!Number.isFinite(audioStamp))tickOrigin=now-clock;
 const at=tickOrigin+m.time;
 if(at<micCal||!!m.state!==usingPack())return;
 deliveredAt=now;waitingAt=null;
 const dt=Number.isFinite(audioStamp)?Math.min(.05,(m.time-audioStamp)*.001):.020;
 audioStamp=m.time;
 if(m.state){
  rtReceived=at;
  const rt=ensureRealtime();
  Object.assign(rt,m.state);
  if(m.end)rt.hooks.end(m.end);
  if(m.final)rt.hooks.final(m.final);
  if(m.start)rt.hooks.start(m.start);
  recordPower(m.rms,m.state.loud,micGate());
  if(m.hit)applyVoice(m.hit.id,voiceTest,m.hit.latency,at);
 }else feedFeatures(m.f,m.rms,m.time,at,m.supportHit);
 if(!voiceTest&&!cal?.recording)tickSound(dt,at);
}
function voiceInput(at){
 const out=motion.drive(cfg,at);
 voiceDir=out.direction;
 rtPhase=motion.id||(Math.abs(s.v)>.002?'braking':rtVoice?.active?'listening':'quiet');
 return {...out,gear};
}
// A sound frame drives two 10 ms slices, independent of renderer FPS.
// Old audio sessions cannot step the simulation after a takeover or pause.
function tickSound(dt,at){
 if(mode!=='mic'||voiceTest||paused||!running||modalType||s.status!=='running'||override||manualDir||keyDir)return;
 audioInput={...voiceInput(at),clocked:true};
 advanceDriving(dt,audioInput,at,false);
 if(lastInstruction?.at===at)lastInstruction.speedAfter=s.v;
}
async function startFeatureWorklet(ctx,source,stream){
 try{
  if(!ctx.audioWorklet||!window.AudioWorkletNode)return;
  await ctx.audioWorklet.addModule('./voice-worklet.mjs');
  if(ctx!==audioContext||stream!==micStream)return;
  const node=new AudioWorkletNode(ctx,'dao-voice-features',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
  const silent=ctx.createGain();silent.gain.value=0;
  source.connect(node);node.connect(silent);silent.connect(ctx.destination);
  node.port.onmessage=e=>{if(node===featureNode)receiveFrame(e.data,ctx.currentTime*1000);};
  node.onprocessorerror=()=>{
   if(node!==featureNode)return;
   node.disconnect();featureNode=null;resetVoiceSegment();
   console.warn('Using the main-thread voice fallback');
  };
  featureNode=node;featureActive=false;
  resetVoiceSegment();
 }catch(e){console.warn('AudioWorklet unavailable; using local analyser fallback',e);}
}
function resetVoiceSegment(){
 captureSession++;audioStamp=-Infinity;audioInput=null;segmenter.reset();rtVoice?.reset();motion.cancel();voiceDir=0;rtReceived=-Infinity;
 deliveredAt=-Infinity;waitingAt=null;deliveryMs=0;pendingVoice=null;personalDecisions.reset();fallbackSupport?.reset();
 if(s&&mode==='mic'){s.steer=0;s.bend=s.bendExit=false;}
 rawVoice=false;workletCutoff=audioContext?audioContext.currentTime*1000:-Infinity;rtPhase='quiet';
 $('driveState').hidden=true;
 syncProcessor();
}
function closeVoicePanel(){cal=null;voiceTest=false;voiceDir=0;resetVoiceSegment();updateMicUI();resume();setSettings(true);}
function startTraining(leftRight=false){stopSpeech();voiceTest=false;let subset=leftRight&&voiceModel?COMMANDS.filter(c=>['left','right'].includes(c.id)):COMMANDS;let samples=leftRight&&voiceModel?Object.fromEntries(Object.entries(voiceModel.templates).filter(([k])=>!['left','right'].includes(k))):{};cal={samples,index:0,tasks:subset.flatMap(c=>Array.from({length:c.count},(_,i)=>({...c,take:i+1}))),recording:false,deadline:0};resetVoiceSegment();showVoicePanel();}
function showVoicePanel(message=''){paused=true;if(s)s.v=0;let task=cal?.tasks[cal.index],total=cal?.tasks.length||12,done=cal?.index||0;let quality=voiceModel&&Object.entries(voiceModel.quality||{}).filter(([,gap])=>gap<.06).length;
 openModal('voice',`<div class="label">${tr("LOCAL VOICE · 本地声学匹配")}</div><h2>${task?tr('训练你的中文声令'):voiceModel?tr('你的声音已训练'):tr('个人普通话训练')}</h2><p>${task?tr('按下录制后自然说一次词语，停一下。不要刻意拉长。'):voiceModel?tr('试说「左、右、倒、前进、停」。试音时车不会动。'):tr('只有内置语音识别不准时才需要录制。训练后可在语音包中切换。')}</p>
 <div class="voice-card">${task?`<div class="voice-track"><i style="width:${done/total*100}%"></i></div><small>${done+1} / ${total} ${tr("· 第")} ${task.take} ${tr("次")}</small><div class="voice-word">${task.word}</div><small>${task.id==='stop'?tr('说「停」，识别后立即开始减速'):tr('保持自然音量，和游戏中一样说')}</small>`:`<div class="voice-word">${voiceModel?tr('试说声令'):'左 · 右'}</div><div class="voice-steps">${COMMANDS.map(c=>`<b class="${voiceModel?'done':''}">${c.word}</b>`).join('')}</div>`}
 <div class="voice-meter"><i id="voiceMeter"></i></div><div id="voiceStatus" class="voice-status">${message||(task?tr('准备录制'):voiceModel?(quality?tr('个别读音较接近；试说检查，必要时重训。'):tr('已保存音色特征，可直接试说。')):tr('约 30 秒，一次训练，保存在本机。'))}</div></div>
 ${task?`<button id="recordWord" class="cta">${tr("录制「")}${task.word}${tr("」")}</button>`:`<button id="trainVoice" class="cta">${voiceModel?tr('重新训练'):tr('开始 12 次录制')}</button>`}
 <div class="voice-actions"><button id="voiceBack">${task?tr('取消训练'):tr('返回')}</button>${!task?(voiceModel?tr('<button id="retrainLR">仅重录左右</button>'):'')+tr('<button id="nativeVoice">手动转向备用</button>'):''}</div>
 <p class="caption2">${tr("仅在本机保存声音特征。「停」和「挺」都能刹车。")}</p>`);
 if(task)$('recordWord').onclick=()=>{if(cal.recording)return;resetVoiceSegment();cal.recording=true;cal.deadline=performance.now()+5000;$('recordWord').disabled=true;$('recordWord').textContent=tr('正在听…');$('voiceStatus').textContent=tr('请现在说出「')+task.word+tr('」');};
 else{$('trainVoice').onclick=()=>startTraining(false);if($('retrainLR'))$('retrainLR').onclick=()=>startTraining(true);$('nativeVoice').onclick=()=>{closeVoicePanel();notify(tr('可用下面左右按钮立即微调方向'),1600);};}
 $('voiceBack').onclick=closeVoicePanel;
}
async function openVoice(){if(!micStream){await enableMic();if(!micStream||!settingsOpen)return;}setSettings(false,false);stopSpeech();voiceTest=!!voiceModel;cal=null;resetVoiceSegment();showVoicePanel();}
function notify(msg,ms=1700){let t=$('toast');t.textContent=msg;t.classList.add('show');toastUntil=performance.now()+ms;if(uiScreen==='lobby')$('lobbyStatus').textContent=msg;if(settingsOpen)$('settingsFeedback').textContent=msg;}
// Keep the preview, the equipped car and the saved challenge distinct.
// Browsing a track changes the lighting and model immediately. Cancel restores both.
let trackOrigin=null,inspecting=false,orbiting=false,orbitSpeed=0,zoom=1,tilt=0,pinch=null;
const angleKeys=[...document.querySelectorAll('#angleBar [data-angle]')],studioTouches=new Map();
let highlighted=-2;
let studioTheme=null;
function studioLight(theme){
 studioTheme=theme;
 const actual=theme??stageAt(level).theme;
 const icon=['sun','moon','dusk'][actual],name=[tr('晴天'),tr('夜景'),tr('日落')][actual];
 document.body.dataset.theme=actual;
 const button=$('studioLight');
 button.querySelector('use').setAttribute('href','#i-'+icon);
 button.querySelector('span').textContent=name;
 button.setAttribute('aria-label',tr('切换赏车光线，当前')+name);
}
$('studioLight').onclick=()=>studioLight(((studioTheme??stageAt(level).theme)+1)%3);
function markView(){
 const degrees=Math.acos(Math.cos(lobbyAngle))*180/Math.PI;
 const active=orbiting?-1:angleKeys.findIndex(b=>Math.abs(+b.dataset.angle-degrees)<2);
 if(active===highlighted)return;
 highlighted=active;
 angleKeys.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)));
}
function setElevation(t){
 tilt=clamp(t,-4,13);
 if(renderer){
  renderer.studio=inspecting?{tilt}:null;
  renderer.showroomFrame=null;renderer.showroomDirty=true;
 }
}
function pointAt(degrees){
 turntable(false);
 lobbyAngle=degrees*Math.PI/180;
 if(renderer){
  renderer.snapAngle=reduced();
  renderer.showroomDirty=true;
 }
 markView();
}
function releaseTurntable(){
 showroomDrag=null;studioTouches.clear();pinch=null;orbitSpeed=0;
}
for(const b of angleKeys)b.onclick=()=>pointAt(+b.dataset.angle);
function locationTitle(l){
 return tr(l.venue)+(l.scene==='basement'?' · B'+Math.abs(l.floor):l.scene==='roof'?' · '+l.floor+'F':'');
}
function entryView(l=stageAt(level)){
 return !viewManual&&['spiral','alley','basement','roof'].includes(l.scene)?2:initialView;
}

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const two=n=>String(n).padStart(2,'0');
function lockLobby(){
 const locked=settingsOpen||trackOrigin!==null;
 document.body.dataset.panel=locked?(settingsOpen?'settings':'tracks'):'';
 for(const el of [$('lobbyUI'),document.querySelector('.header.lobby-only'),$('venue')])el.inert=locked;
 document.body.dataset.drawer=locked?'true':'false';
}
function setSettings(open,focus=true){
 const previous=settingsOpen;settingsOpen=!!open&&uiScreen==='lobby'&&mode==='mic';
 $('settingsPanel').hidden=$('settingsScrim').hidden=!settingsOpen;
 $('voiceSettings').setAttribute('aria-expanded',String(settingsOpen));
if(previous!==settingsOpen){
  voiceTest=settingsOpen;practice='';resetVoiceSegment();probeAt=-Infinity;
  if(settingsOpen){syncTuning();updateMicUI();}
  else if(soundPending)disableMic();
 }
 lockLobby();
 if(settingsOpen){
  $('settingsFeedback').textContent='';
  $('settingsPanel').scrollTop=0;
  if(focus)$('settingsClose').focus({preventScroll:true});
 }else if(focus&&uiScreen==='lobby'&&mode==='mic'&&!modalType)$('voiceSettings').focus({preventScroll:true});
}
function tracks(open,commit=false,focus=true){
 if(open){
  if(starting||trackOrigin!==null||settingsOpen||modalType||inspecting)return;
  trackOrigin=level;
  $('trackPanel').hidden=$('trackScrim').hidden=false;
  $('trackPicker').setAttribute('aria-expanded','true');
  lockLobby();renderLevelList();
  $('levelSteps').querySelector('.active')?.focus({preventScroll:true});
  $('trackPanel').scrollTop=0;
 }else if(trackOrigin!==null){
  const keep=commit?level:trackOrigin;trackOrigin=null;
  $('trackPanel').hidden=$('trackScrim').hidden=true;
  $('trackPicker').setAttribute('aria-expanded','false');
  lockLobby();selectLobbyLevel(keep);
  if(focus)$('trackPicker').focus({preventScroll:true});
 }
}
const pageStart=routeStart;
const lastStops=new Map();
const plate=()=>plates[plateFor(totalStars)];
const plateTitle=p=>tr(p.name)+tr('车牌');
function plateCaption(){
 const next=plates[plateFor(totalStars)+1];
 return next?tr('再拿 ')+(next.stars-totalStars)+' ★ · '+plateTitle(next):tr('全车牌达成');
}
function stampLine(r,show){
 const labels=[tr('停稳'),goldText(r),skillText(r)];
 return labels.map((label,k)=>{
  const bit=1<<(k-1),lit=!k||!!(show.bits&bit),now=!k||!!(show.earned&bit);
  return `<span class="${now?'hit':lit?'previous':''}">${starGlyph(lit)}${label}</span>`;
 }).join('');
}

const routeNo=i=>Math.floor(i/routeSize)+1;
const nextReward=count=>payouts.find(([n])=>n>count);
function skillText(r){
 switch(r.task){
 case 'clean':return tr('一把倒入');
 case 'reverse':return tr('全程不前进');
 case 'hitch':return tr('挂车折角 ≤ 5°');
 case 'center':return tr('车尾偏差 ≤ 25 cm');
 case 'dash':return r.seconds+tr(' 秒内入位');
 case 'soft':return tr('末米 ≤ 4 km/h');
 case 'flow':return tr('下坡不停');
 }
}
const goldText=r=>tr('金区 ≤ ')+r.gold+' cm';
function starGlyph(on){
 return `<svg class="career-star ${on?'lit':''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.9l3.1 6.4 7 1-5.1 5 1.2 7-6.2-3.35L5.8 21.3l1.2-7-5.1-5 7-1z"/></svg>`;
}
function starRow(i){
 const n=starsAt(book,i);
 return `<span class="star-row" aria-label="${n} / 3">${[0,1,2].map(k=>starGlyph(k<n)).join('')}</span>`;
}
function renderLevelList(){
 if(trackOrigin===null)return;
 const list=$('levelSteps'),active=document.activeElement?.closest('[data-level]')?.dataset.level;
 const first=pageStart(level),count=routeStars(book,level),reward=nextReward(count);
 $('prevStages').disabled=first===0;
 $('nextStages').disabled=first+routeSize>book.length;
 $('routeName').textContent=locale==='zh'?'第 '+routeNo(level)+' 程':'Route '+routeNo(level);
 $('routeStars').innerHTML=starGlyph(true)+count+' / 21';
 $('routeReward').textContent=reward?reward[0]+' ★  +'+reward[1]+' R':tr('全星达成');
 $('toFrontier').textContent=tr('继续第 ')+numberOf(book.length)+(locale==='zh'?' 关':'');
 $('toFrontier').disabled=level===book.length;
 list.innerHTML=Array.from({length:routeSize},(_,offset)=>{
  const i=first+offset,l=stageAt(i),locked=i>book.length,passed=i<book.length;
  const best=progress.best[i],stamp=locked?tr('未解锁'):passed?starsAt(book,i)+' / 3 ★':tr('本关');
  const record=best?grade(best)+' · '+best:'';
  return `<button class="map-btn ${i===level?'active':''}" data-level="${i}" data-cleared="${passed}" ${locked?'disabled':''} aria-pressed="${i===level}" aria-label="${tr("第")} ${numberOf(i)} ${tr("关")} ${tr(l.name)} · ${stamp} ${record}">
    <span class="map-num theme-${l.theme}" data-scene="${l.scene}" data-digits="${Math.min(5,stageLabel(i).length)}" title="${numberOf(i)}">${compactLabel(i,6)}</span><span class="map-name">${tr(l.name)}<small>${locationTitle(l)}</small></span>
    <span class="map-best">${locked?'<svg class="ico" aria-hidden="true" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>':passed?starRow(i):'<b>'+tr('挑战')+' ›</b>'}${record?'<small>'+record+'</small>':''}</span>
   </button>`;
 }).join('');
 if(active!==undefined)list.querySelector('[data-level="'+active+'"]')?.focus({preventScroll:true});
}
$('prevStages').onclick=()=>selectLobbyLevel(Math.max(0,pageStart(level)-routeSize));
$('nextStages').onclick=()=>selectLobbyLevel(pageStart(level)+routeSize);
$('toFrontier').onclick=()=>selectLobbyLevel(book.length);
function updateCoins(){
 $('coins').textContent=progress.coins;$('streakBadge').textContent=tr('连胜 ')+progress.streak;
 $('challenges').title=tr('驾驶档案 · 已通关 ')+clearedCount()+tr(' 关');
 renderLevelList();let d=daily();
 $('dailyText').textContent=tr(stageAt(d.level).name);
 $('dailyReward').textContent=progress.daily===d.date?tr('已完成'):'+80 R';
 $('dailyLobby').title=tr('今日挑战 · ')+tr(stageAt(d.level).name)+' · '+d.target+tr(' 分');
}
// A common scale for the whole garage, including the articulated stage vehicle.
// Small dimensions, tighter turns and shorter stops score further out. Keep a
// visible hub for the minimum so the outline never degenerates to a line.
const specRows=[...cars,truckSpec].map(garageStats);
const axes=['reverseKph','radiusM','stoppingCm','lengthM','widthM'].map((key,i)=>{
 const values=specRows.map(row=>row[key]);
 const angle=i*Math.PI*.4;
 return {key,x:Math.sin(angle),y:-Math.cos(angle),min:Math.min(...values),max:Math.max(...values)};
});
const radarPoints=row=>axes.map(({key,x,y,min,max},i)=>{
 const t=typeof row==='number'?row:(row[key]-min)/(max-min||1);
 const r=60*(typeof row==='number'?t:.18+.82*(i===0?t:1-t));
 return [(64+x*r).toFixed(2),(65+y*r).toFixed(2)].join(',');
});
const outlines=specRows.map(radarPoints);
$('radarGrid').innerHTML=[1,.75,.5,.25].map(r=>'<polygon points="'+radarPoints(r).join(' ')+'"/>').join('')
 +'<path d="'+radarPoints(1).map(pt=>'M64,65L'+pt).join('')+'"/>';
function drawRadar(truck){
 const id=truck?cars.length:viewedCar,row=specRows[id],a=outlines[id];
 const compare=!truck&&id!==progress.selected;
 $('radarFill').setAttribute('points',a.join(' '));
 $('radarReference').setAttribute('points',compare?outlines[progress.selected].join(' '):'');
 $('compareKey').hidden=!compare;
 $('radarDots').innerHTML=a.map(pt=>{
  const [x,y]=pt.split(',');
  return '<circle cx="'+x+'" cy="'+y+'" r="2.45"/>';
 }).join('');
 $('radiusName').textContent=tr(truck?'车头半径':'转弯半径');
 const rows=[
  ['statSpeed','倒车极速',row.reverseKph.toFixed(1),' km/h'],
  ['statRadius',truck?'车头半径':'转弯半径',row.radiusM.toFixed(2),' m'],
  ['statBrake','制动距离','≈'+row.stoppingCm.toFixed(1),' cm'],
  ['statLength','车长',row.lengthM.toFixed(2),' m'],
  ['statWidth','车宽',row.widthM.toFixed(2),' m']
 ];
 for(const [id,,value,unit] of rows)$(id).innerHTML=value+'<small>'+unit+'</small>';
 const label=rows.map(([,k,n,u])=>tr(k)+' '+n+u).join(' · ');
 const note=tr('从 7.2 km/h 制动至停稳。外圈表示倒车更快、转弯半径更小、制动更短或车身更短窄。');
 $('vehicleChart').setAttribute('aria-label',label+tr('。')+' '+note+(compare?' '+tr('虚线对比')+tr(cars[progress.selected].name):''));
 $('vehicleChart').title=note;
}

function updateCarPanel(){
 const l=stageAt(level),truck=l.truck,c=cars[viewedCar],owned=progress.owned.includes(viewedCar),selected=progress.selected===viewedCar;
 document.body.dataset.theme=studioTheme??l.theme;$('lobbyUI').dataset.truck=String(truck);
 const contract=job(l);
 $('missionType').textContent=goldText(contract)+' · '+skillText(contract);
 $('routeBadge').innerHTML=starRow(level);
 $('missionNum').textContent=compactLabel(level,5);
 $('missionNum').dataset.digits=Math.min(5,stageLabel(level).length);
 $('missionNum').title=numberOf(level);
 $('missionName').textContent=tr(l.name);$('missionLoc').textContent=locationTitle(l);
 $('trackPicker').setAttribute('aria-label',tr('切换关卡，当前第 ') +numberOf(level)+tr(' 关 ')+tr(l.name));
 $('missionBrief').textContent=stageBrief(l);
 $('slogan').textContent=mode==='mic'?driveMotto():tr('按住就走，松开刹车。');
 $('garageIndex').textContent=truck?'T':two(viewedCar+1);
 $('carName').textContent=truck?tr('专用半挂车'):tr(c.name);
 drawRadar(truck);
 drawCarousel(truck);
 $('carPrev').disabled=$('carNext').disabled=!!truck;
 let btn=$('carSelect');
 btn.textContent=truck?tr('本关固定车型'):selected?tr('已装备'):owned?tr('装备此车'):progress.coins>=c.price?tr('解锁并装备 · ')+c.price+' R':tr('还差 ')+(c.price-progress.coins)+tr(' R 解锁');
 btn.disabled=truck||selected||!owned&&progress.coins<c.price;
 btn.dataset.locked=String(!truck&&!owned);btn.setAttribute('aria-label',btn.textContent);
 const locked=!truck&&!owned;
 $('startGame').disabled=starting||!renderer;
 $('startGame').dataset.locked=String(locked);
 $('startGame').querySelector('span').textContent=starting?tr('正在准备'):!renderer?tr('需要 WebGL'):locked?tr('免费试驾'):tr('开始挑战');
 $('startHint').textContent=locked?tr('试驾不计入积分和纪录'):(mode==='mic'?tr('声控挑战'):tr('触控挑战'))+' · '+tr(l.name);
 $('initialViewName').textContent=[tr('车外'),tr('座舱'),tr('跟车')][entryView()];
 $('viewToggle').setAttribute('aria-label',tr('切换初始视角，当前')+$('initialViewName').textContent);
 $('lobbyStatus').textContent=truck?tr('半挂关使用专用车辆'):!owned?tr('试驾不计入积分和纪录'):tr('进度仅保存本机');
}
function stageBrief(l){
 if(l.index===0)return mode==='mic'?tr('靠近墙边时提前刹车，停稳 1.3 秒。'):tr('按住倒车，松开刹车。在墙前停稳 1.3 秒就能过关。');
 if(l.index===1&&book.length===1)return tr('先向右倒，看提示回正，再贴近墙。');
 if(l.index===2&&book.length===2)return tr('短按向左，让挂车和车头对齐。');
 if(mode==='touch')return tr(l.desc).replace('低声','轻按').replace('小声','轻按');
 return tr(l.desc);
}
// Five interactive positions, plus two inert neighbours at each end for
// the slide. Only the selected vehicle ever needs a live 3D render.
const wrapCar=i=>(i%cars.length+cars.length)%cars.length;
const strip=$('carSlots'),dock=strip.closest('.car-dock');
let swipe=null,slide=null;
function drawCarousel(truck){
 const refocus=strip.contains(document.activeElement);
 if(truck){strip.replaceChildren();return;}
 // Keep the original touch target connected through touchend.
 if(!strip.childElementCount){
  for(let n=-4;n<=4;n++){
   const buffer=Math.abs(n)>2,node=document.createElement(buffer?'span':'button');
   node.className=buffer?'carousel-buffer':'car-slot';
   if(buffer)node.setAttribute('aria-hidden','true');
   else node.setAttribute('aria-pressed',String(n===0));
   node.innerHTML='<i class="car-mini" aria-hidden="true"></i>';
   strip.append(node);
  }
 }
 Array.from(strip.children).forEach((node,n)=>{
  const i=wrapCar(viewedCar+n-4),v=cars[i],owned=progress.owned.includes(i);
  node.firstElementChild.style.setProperty('--pos',i*100/(cars.length-1)+'%');
  if(node.tagName!=='BUTTON')return;
  const status=progress.selected===i?tr('已装备'):owned?tr('已拥有'):tr('未解锁')+' · '+v.price+' R';
  node.dataset.car=i;
  node.title=tr(v.name)+' · '+status;
  node.setAttribute('aria-label',node.title);
 });
 if(refocus)strip.querySelector('[aria-pressed=true]').focus({preventScroll:true});
}
function settleStrip(dx){
 strip.style.transform='';
 slide?.cancel();
 if(!reduced()&&Math.abs(dx)>.5){
  slide=strip.animate([{transform:'translateX('+dx+'px)'},{transform:'none'}],{duration:215,easing:'cubic-bezier(.21,.78,.19,1)'});
 }
}
function previewCar(i,drag=0){
 if(stageAt(level).truck||starting)return;
 const next=wrapCar(i),step=wrapCar(next-viewedCar+cars.length/2)-cars.length/2;
 const distance=step*strip.clientWidth/5+drag;
 if(step){
  viewedCar=next;
  document.querySelector('.drag-hint').classList.add('used');
  updateCarPanel();
  if(renderer)renderer.showroomDirty=true;
 }
 settleStrip(distance);
}
// The name and thumbnails share a gesture area. Keep the 3D model for
// orbit/pinch, and never start a gesture on the purchase or zoom controls.
dock.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0||starting||stageAt(level).truck||!e.target.closest('.garage-strip,.car-title'))return;
 swipe={id:e.pointerId,x:e.clientX,y:e.clientY,pitch:strip.clientWidth/5,dx:0,drag:false};
});
dock.addEventListener('pointermove',e=>{
 if(!swipe||e.pointerId!==swipe.id)return;
 const dx=e.clientX-swipe.x,dy=e.clientY-swipe.y;
 if(!swipe.drag){
  if(Math.max(Math.abs(dx),Math.abs(dy))<7)return;
  if(Math.abs(dy)>Math.abs(dx)){swipe=null;dock.setPointerCapture(e.pointerId);return;}
  swipe.drag=true;slide?.cancel();dock.setPointerCapture(e.pointerId);
 }
 swipe.dx=clamp(dx,-2*swipe.pitch,2*swipe.pitch);
 strip.style.transform='translateX('+swipe.dx+'px)';
});
dock.addEventListener('touchmove',e=>{
 if(swipe?.drag&&e.cancelable)e.preventDefault();
},{passive:false});
function finishSwipe(e){
 // A touch begins with implicit capture on the tapped button. Ignore
 // its bubbling release as control passes to the dock for swiping.
 if(e.type==='lostpointercapture'&&e.target!==dock)return;
 if(!swipe||e.pointerId!==swipe.id)return;
 const {drag,dx,pitch}=swipe;swipe=null;
 if(!drag)return;
 const shift=e.type==='pointerup'&&Math.abs(dx)>=Math.max(14,pitch*.3)?
  Math.sign(dx)*Math.max(1,Math.round(Math.abs(dx)/pitch)):0;
 if(shift)previewCar(viewedCar-shift,dx);
 else settleStrip(dx);
}
for(const evt of ['pointerup','pointercancel','lostpointercapture'])dock.addEventListener(evt,finishSwipe);
function selectLobbyLevel(i){
 if(starting||!available(book,i))return;
 level=stageIndex(i);
 if(trackOrigin===null)saveUI();
 updateCoins();updateCarPanel();
}
function turntable(auto){
 orbiting=auto;orbitSpeed=0;
 $('autoOrbit').setAttribute('aria-pressed',String(auto));
 $('autoOrbit').lastChild.textContent=auto?tr(' 暂停旋转'):tr(' 自动旋转');
}
function setZoom(z){
 zoom=clamp(Number(z)||1,.9,1.75);
 document.body.dataset.closeup=String(zoom>1.12);
 $('zoomRange').value=Math.round(zoom*100);$('zoomValue').textContent=$('zoomRange').value+'%';$('zoomRange').style.setProperty('--fill',100*(zoom*100-90)/85+'%');
 if(renderer){renderer.showroomZoom=zoom;renderer.showroomFrame=null;renderer.showroomDirty=true;}
}
function inspectCar(open){
 if(uiScreen!=='lobby'||modalType||settingsOpen||trackOrigin!==null||starting)return;
 inspecting=open;document.body.dataset.inspect=String(open);
 if(!open)showStats(false);
 studioLight(open?stageAt(level).theme:null);
 releaseTurntable();setElevation(0);markView();
 turntable(false);setZoom(1);document.querySelector('.drag-hint').classList.add('used');
 $('carDetail').setAttribute('aria-label',open?tr('返回大厅'):tr('查看车辆详情'));
 $(open?'exitStudio':'inspectCar').focus({preventScroll:true});
}
$('exitStudio').onclick=()=>inspectCar(false);
$('carDetail').onclick=$('inspectCar').onclick=()=>inspectCar(!inspecting);
$('zoomRange').oninput=e=>setZoom(e.target.value/100);
$('autoOrbit').onclick=()=>turntable(!orbiting);
$('resetOrbit').onclick=()=>{releaseTurntable();pointAt(56);setElevation(0);setZoom(1);};
$('trackPicker').onclick=()=>tracks(true);
$('trackClose').onclick=$('trackScrim').onclick=()=>tracks(false);
$('trackConfirm').onclick=()=>tracks(false,true);
$('settingsDone').onclick=()=>setSettings(false);
$('viewToggle').onclick=()=>{initialView=[2,0,1][entryView()];viewManual=true;saveUI();updateCarPanel();};
function setMode(m){if(s&&m!==mode)s.bend=s.bendExit=false;resetDriveHeld();mode=m;document.body.dataset.mode=m;resetVoiceSegment();voiceDir=0;$('micmode').classList.toggle('active',m==='mic');$('touchmode').classList.toggle('active',m==='touch');$('micmode').setAttribute('aria-pressed',String(m==='mic'));$('touchmode').setAttribute('aria-pressed',String(m==='touch'));syncVoiceHints();if(m==='touch')setSettings(false,false);$('micControls').hidden=m!=='mic';$('touchSetup').hidden=m!=='touch';$('touchControls').hidden=m!=='touch';$('gameMicControls').hidden=m!=='mic';$('gameInput').textContent=m==='mic'?tr('声控'):tr('触控');if(m==='touch')disableMic();touchGas=false;manualDir=0;keyDir=0;saveUI();if(uiScreen==='lobby')updateCarPanel();}
function setScreen(name){setSettings(false,false);uiScreen=name;document.body.dataset.screen=name;document.body.dataset.replay='false';if(renderer)renderer.viewDirty=true;}
function showLobby(){resultTimer=0;preparingStage=false;if(micStream||soundPending)disableMic();studioTheme=null;trialCar=-1;delete document.body.dataset.trial;inspecting=false;document.body.dataset.inspect='false';releaseTurntable();setElevation(0);turntable(false);setZoom(1);resetDriveHeld();running=false;paused=false;replay=null;touchGas=false;manualDir=0;keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;cal=null;voiceTest=false;resetVoiceSegment();if(s)s.v=0;$('skipReplay').hidden=true;setScreen('lobby');hideModal();viewedCar=progress.selected;showroomDrag=null;updateCoins();updateCarPanel();$('toast').classList.remove('show');toastUntil=0;}
async function enterFromLobby(){if(starting||!renderer||uiScreen!=='lobby'||inspecting||settingsOpen||trackOrigin!==null||modalType)return;const truck=stageAt(level).truck;
 trialCar=!truck&&!progress.owned.includes(viewedCar)?viewedCar:-1;
 starting=true;updateCarPanel();
 if(!truck&&trialCar<0){progress.selected=viewedCar;save();}
 let fallback=false;if(mode==='mic'&&!micStream){await enableMic();if(modalType||settingsOpen||trackOrigin!==null||document.hidden){starting=false;trialCar=-1;return;}if(!micStream){setMode('touch');fallback=true;}}
 if(uiScreen!=='lobby'){starting=false;trialCar=-1;return;}
 starting=false;setView(entryView(),false);newGame(level);if(fallback)notify(tr('麦克风不可用，已切换触控'),2000);
}
function newGame(i=level,start=true){
 if(!available(book,i))return;
 // Do not collect drive instructions during a synchronous level rebuild.
 // Start a clean audio epoch once the new scene has actually been drawn.
 preparingStage=start;override=false;lastInstruction=null;
 resetDriveHeld();if(start&&document.activeElement?.tagName==="BUTTON")document.activeElement.blur();if(start)setScreen('play');joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;$('replayHUD').hidden=$('skipReplay').hidden=true;level=stageIndex(i);s=state(level,trialCar<0?progress.selected:trialCar);s.trial=trialCar>=0;
 document.body.dataset.trial=String(s.trial);setGear('R');voiceDir=0;resetVoiceSegment();s.dist=clearance(s);s.entryDistance=s.dist;s.run=newRun(s.level);
 document.querySelector('.goalTrack .zone').style.width=(s.level.tol/s.entryDistance*100)+'%';
 const gauge=document.querySelector('.goalTrack');
 gauge.style.setProperty('--edge',(1-s.level.tol/1.5)*88+'%');
 gauge.style.setProperty('--gold',(1-s.run.gold/150)*88+'%');
 const previous=lastStops.get(level);
 $('lastStop').hidden=previous==null||previous>1.5;
 $('lastStop').style.left=clamp(1-(previous||0)/1.5,0,1)*88+'%';
 $('nearTarget').textContent=goldText(s.run);
 running=start;paused=false;replay=null;resultTimer=0;resultPaid=false;touchGas=false;manualDir=0;keyDir=0;keys.clear();$('stageTag').textContent=locationTitle(s.level)+' · '+compactLabel(level)+' / '+tr(s.level.label);document.body.dataset.theme=s.level.theme;$('stageName').textContent=s.trial?tr('试驾 · ')+tr(s.car.name):tr(s.level.name);updateCoins();$('impact').classList.remove('hit');$('quietstrip').classList.remove('show');if(renderer&&start){renderer.setLevel(s);renderer.restoreStage();}if(start){saveUI();hideModal();syncProcessor();notify(s.trial?tr('免费试驾 · 不消耗积分，不计入纪录'):level===0&&mode==='touch'?tr('按住倒车，白针进金区时松手'):stageBrief(s.level),1900);}refreshHud();}
function openModal(type,html){releaseMix();setSettings(false,false);resetDriveHeld();$('toast').classList.remove('show');toastUntil=0;document.body.dataset.replay='false';modal.dataset.type=type;if(type!=='voice')resetVoiceSegment();$('replayHUD').hidden=true;modalType=type;overlay.classList.remove('hidden');modal.innerHTML=html;app.inert=true;modal.scrollTop=0;modal.setAttribute('aria-label',modal.querySelector('h2')?.textContent||tr('驾驶辅助'));modal.focus({preventScroll:true});touchGas=false;manualDir=0;keyDir=0;keys.clear();}
function hideModal(){
releaseMix();delete document.body.dataset.lesson;player.stop();
 if(renderer&&renderer.finished){renderer.finished=false;renderer.viewDirty=true;}
 delete document.body.dataset.finish;
 app.inert=false;modalType='';modal.dataset.type='';overlay.classList.add('hidden');modal.replaceChildren();}
function help(){
 paused=true;
 const touch=mode==='touch',inLobby=uiScreen==='lobby';
 const tips=touch?[
  [tr('金区停车'),tr('靠近墙时，白针预估松开油门后的停车位置。进入金区就松手，冲进红区可能撞墙。停稳即过关，星星可分次收集。')],
  [tr('控制油门'),tr('按住「倒」开始移动，松开刹车。拖动力度滑杆可以慢慢挪车。')],
  [tr('转向调位'),tr('按住左右键边走边转。方向不合适时，切 D 挡前进调直，再切回 R 挡。')],
  [tr('紧急刹车'),tr('点「刹车」松开油门、回正车轮，给车辆留出减速距离。')]
 ]:[
  [tr('指令时长'),timingHint()+tr('新口令立即替换，时间到自动回正减速。可在声控设置中调节。')],
  [tr('刹车'),stopCue()+' '+tr('刹车后仍会滑行一小段，也可点「刹车」。')],
  [tr('调整方向'),tr('说「')+labelFor('left')+tr('」或「')+labelFor('right')+tr('」。轻声微调，大声加速、加大转角。')],
  [tr('前进与倒车'),tr('R 挡倒车，D 挡前进。说「')+labelFor('reverse')+tr('」或「')+labelFor('forward')+tr('」换挡并回正。')]
 ];
 if(stageAt(level).ramp)tips.push([tr('坡道转弯'),tr('按提示转入弯道，保持倒车即可循弯。反向转或刹车可以解除辅助。')]);
 tips.push([tr('停稳得分'),tr('挂 R 挡在停车区内停稳 1.3 秒，车尾越贴墙得分越高。注意避开车辆、护栏和指挥员。')]);
 openModal('help',`<div class="label">DRIVER GUIDE</div><h2>${touch?tr('触控'):tr('声控')}${tr("倒车指南")}</h2>
  <p>${tr("跟车视角能看到车尾的预计轨迹，座舱里有实时倒车影像。")}</p>
  <div class="guide-topics">${tips.map(([name],i)=>'<button data-guide="'+i+'" aria-controls="guide-'+i+'" aria-pressed="'+(i===0)+'">'+name+'</button>').join('')}</div>
  <div class="rule">${tips.map(([key,detail],i)=>'<div id="guide-'+i+'" data-active="'+(i===0)+'"><b>'+key+'</b><span>'+detail+'</span></div>').join('')}</div>
  <p class="caption2">${tr("方向键驾驶，C 切视角，R 重来。车外用 WASD 或摇杆移动指挥员，拖动转头，空格跳跃。")}</p>
  <button class="cta" id="resume">${inLobby?tr('返回大厅'):tr('回到驾驶')}</button>`);
 const topics=modal.querySelectorAll('[data-guide]');
 for(const button of topics)button.onclick=()=>{
  for(const other of topics){
   const active=other===button;
   other.setAttribute('aria-pressed',String(active));
   $('guide-'+other.dataset.guide).dataset.active=String(active);
  }
 };
 $('resume').onclick=resume;
}
function resume(){paused=false;hideModal();if(mode==='mic')resetVoiceSegment();if(uiScreen==='lobby')updateCarPanel();}
function pause(){if(!running||s.status!=='running'){return;}paused=true;s.v=0;resetDriveHeld();keys.clear();override=false;keyDir=0;openModal('pause',`<div class="label">PAUSED</div><h2>${tr("喘口气再来")}</h2><p>${tr("暂停期间车辆完全静止。")}</p><button class="cta" id="resume">${tr("继续倒车")}</button>${mode==='mic'?tr('<button class="cta secondary" id="pauseTune">调声控手感</button>'):''}<button class="cta secondary" id="restart">${tr("重新挑战本关")}</button><button class="cta secondary" id="menu">${tr("玩法说明")}</button><button class="cta secondary" id="pauseLobby">${tr("回到大厅")}</button>`);if($('pauseTune'))$('pauseTune').onclick=openMix;$('resume').onclick=resume;$('restart').onclick=()=>newGame();$('menu').onclick=()=>help();$('pauseLobby').onclick=showLobby;}
function garage(){
 const next=s.awarded?.first;
 showLobby();if(next)selectLobbyLevel(book.length);
}
function challengePanel(){if(s.status==='running'){paused=true;s.v=0;}let d=daily(),done=progress.daily===d.date,cleared=clearedCount();
 openModal('challenges',`<button class="close" id="challengeClose" aria-label="${tr("关闭")}">×</button><div class="challenge-overview"><div class="label">DRIVER · ${totalStars} ★</div><h2>${tr("你的驾驶档案")}</h2><div class="challengeSummary"><div><small>${tr("已通关")}</small><b>${cleared}</b></div><div><small>${tr("累计成功")}</small><b>${progress.wins}</b></div><div><small>${tr("最高连胜")}</small><b>${progress.bestStreak}</b></div></div>
 <div class="today"><div><span>${tr("今日挑战 ·")} ${done?tr('已完成'):tr('未完成')}</span><h3>#${numberOf(d.level)} · ${tr(stageAt(d.level).name)}</h3><p>${tr("获得")} ${d.target} ${tr("分 · 额外 +")}${d.reward} R</p></div><button id="dailyGo" class="cta">${done?tr('再挑战'):tr('去挑战')}</button></div></div><div class="challenge-details"><div class="label">${tr("DRIVER MEDALS · 成就")}</div>
 <div class="medalList">${medals.map(m=>{let val=Math.min(m.goal,m.val()),ok=progress.medals.includes(m.id);return `<div class="medalRow"><i>${ok?'✓':'◇'}</i><div><b>${tr(m.title)}</b><small>${tr(m.desc)}</small><div class="medalTrack"><em style="width:${val/m.goal*100}%"></em></div></div><span>${ok?tr('已领取'):val+'/'+m.goal}<small>+${m.reward} R</small></span></div>`}).join('')}</div>
 <button class="cta secondary" id="challengeBack">${tr("返回大厅")}</button><p class="caption2 plate-caption"><b style="background:${plate().base};color:${plate().ink}">${plateTitle(plate())}</b> ${plateCaption()}</p></div>`);
 $('dailyGo').onclick=()=>{showLobby();selectLobbyLevel(d.level);};$('challengeClose').onclick=$('challengeBack').onclick=showLobby;}
function showLevel(i){if(uiScreen==='lobby'){selectLobbyLevel(i);return;}if(i===level&&!paused&&running)return;newGame(i);}
async function enableMic(){if(micStream||soundPending){disableMic();return;}player.stop();setMode('mic');soundPending=true;let ticket=++audioRequest;micStatus=tr('正在请求权限');updateMicUI();if(!navigator.mediaDevices?.getUserMedia){soundPending=false;micStatus=tr('此浏览器不支持麦克风');updateMicUI();notify(tr('请用 HTTPS 浏览器或触控模式'));return;}
 try{let stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});if(ticket!==audioRequest||mode!=='mic'){stream.getTracks().forEach(t=>t.stop());return;}micStream=stream;let Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw new Error('AudioContext unavailable');audioContext=new Audio();await audioContext.resume();if(ticket!==audioRequest||stream!==micStream)return;soundPending=false;calibration=[];let source=audioContext.createMediaStreamSource(stream);analyser=audioContext.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=0;source.connect(analyser);buffer=new Float32Array(analyser.fftSize);micCal=performance.now()+1050;baseline=.005;micLevel=0;recording=true;startFeatureWorklet(audioContext,source,stream);micStatus=tr('校准环境音 · 请安静');updateMicUI();notify(tr('安静 1 秒，校准环境音'),1500);const ctx=audioContext;
 ctx.onstatechange=()=>{if(ctx===audioContext&&ctx.state!=='running')resetVoiceSegment();};
 for(const track of stream.getAudioTracks()){
  track.onmute=track.onunmute=()=>{if(micStream===stream)resetVoiceSegment();};
  track.onended=()=>{if(micStream===stream){disableMic();micStatus=tr('麦克风已断开');updateMicUI();}};
 }}
 catch(e){if(ticket!==audioRequest)return;disableMic();micStatus=e.name==='NotAllowedError'?tr('麦克风权限未授权'):tr('麦克风暂不可用');updateMicUI();notify(tr('无法开启麦克风，可先试触控模式'),2500);}
}
function disableMic(){audioRequest++;soundPending=false;practice="";probeAt=-Infinity;recording=false;resetVoiceSegment();voiceDir=0;featureNode=null;featureActive=false;try{micStream?.getTracks().forEach(t=>t.stop());audioContext?.close().catch(()=>{});}catch{}micStream=null;audioContext=null;analyser=null;buffer=null;micCal=0;volume=0;micLevel=0;peak=0;micStatus=tr('等待开启');stopSpeech();updateMicUI();}
function updateMicUI(){
 syncVoiceHints();
 const live=!!micStream;
 $('gameMic').classList.toggle('running',live);
 $('gameMicText').textContent=soundPending?tr('请求中…'):live?tr('麦克风开启'):tr('开启麦克风');
 $('mic').classList.toggle('running',live);
 $('voiceSettings').classList.toggle('running',live);
 $('mictext').textContent=soundPending?tr('取消开启'):live?tr('关闭麦克风'):tr('开启麦克风');
 $('micdesc').textContent=live?tr('试说口令，车不会动'):tr('无需录音 · 仅在本机识别');
 $('volstatus').textContent=micStatus;
 $('speechstatus').textContent=packTitle()+' · '+words[language()].slice(1).join(' / ');
 $('enableSpeech').textContent=voiceModel?tr('个人口令 / 重训'):tr('个人中文训练');
 $('enableSpeech').classList.toggle('on',profile==='personal');
 $('calibrate').disabled=!recording;
 $('simulateRow').hidden=live;
 if(modalType==='lesson')updateLesson();
}
function stopSpeech(){if($('enableSpeech')) updateMicUI();}
function readVolume(now,dt){
 if(!analyser||!buffer||!healthyMic()){
  if(motion.id||audioInput)resetVoiceSegment();
  rawVoice=false;micLevel=0;return 0;
 }
 analyser.getFloatTimeDomainData(buffer);
 let sum=0;for(let i=0;i<buffer.length;i++)sum+=buffer[i]*buffer[i];
 const rms=Math.sqrt(sum/buffer.length);
 if(now<micCal){
  rawVoice=false;calibration.push(rms);micLevel=0;return 0;
 }
 if(micStatus===tr('校准环境音 · 请安静')){
  // A cough or a knock during the first second should not mute soft speech.
  calibration.sort((a,b)=>a-b);
  baseline=clamp(calibration[Math.floor(.70*calibration.length)]||.004,.003,.05);
  micStatus=tr('校准完成');updateMicUI();
 }
 const floor=micGate(),isLoud=rms>floor;
 rawVoice=isLoud;
 const want=wantsFeatures(),packed=usingPack();
 if(featureNode){
  syncProcessor();
 }else if(want&&now-featureAt>=18){
  if(now-featureAt>audioTimeout&&Number.isFinite(rtReceived))resetVoiceSegment();
  featureAt=now;deliveryMs=0;
  const f=feature(buffer,audioContext.sampleRate,packed)||new Float32Array(packed?24:14);
  if(!packed&&!cal?.recording){
   fallbackSupport??=new PackVoice('zh',{command:e=>{if(['left','right','stop'].includes(e.id))fallbackSupport.hit=e;}});
   fallbackSupport.hit=null;
   fallbackSupport.feed(isLoud?feature(buffer,audioContext.sampleRate,true):new Float32Array(24),isLoud,now);
  }
  feedFeatures(f,rms,now,now,!packed&&!cal?.recording?fallbackSupport?.hit:null);
 }
 if(cal?.recording&&now>cal.deadline){cal.recording=false;resetVoiceSegment();showVoicePanel(tr('没听到完整词语，再录一次。'));}
 const actual=powerFromRms(rms,floor,cfg.gain);
 micLevel+=(actual-micLevel)*Math.min(1,dt*(actual>micLevel?26:36));
 if(micLevel<.014)micLevel=0;
 peak=Math.max(micLevel,peak*Math.exp(-dt*3));
 if($('voiceMeter'))$('voiceMeter').style.width=Math.round(micLevel*100)+'%';
 return rawVoice?actual:0;
}
function held(el,down,up){let active=null,epoch=-1;const ondown=e=>{if(epoch!==heldEpoch)active=null;if(el.disabled||active!==null)return;epoch=heldEpoch;active=e.pointerId;e.preventDefault();try{el.setPointerCapture(e.pointerId);}catch{}el.classList.add('pressed');down(e);};const onup=e=>{if(active!==e.pointerId)return;active=null;el.classList.remove('pressed');if(epoch===heldEpoch)up(e);};el.addEventListener('pointerdown',ondown);for(let v of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(v,onup);}
held($('gas'),()=>{gasHeld=true;syncDriveHeld();},()=>{gasHeld=false;syncDriveHeld();});
for(let el of document.querySelectorAll('.steer'))held(el,()=>{if(mode==='mic'){override=true;resetVoiceSegment();}steerHeld.delete(el);steerHeld.set(el,+el.dataset.dir);syncDriveHeld();},()=>{steerHeld.delete(el);syncDriveHeld();});
$('power').oninput=()=>{power=+$('power').value/100;$('powertext').textContent=Math.round(power*100)+'%';saveUI();};function bindBrake(button){
 button.addEventListener('pointerdown',e=>{e.preventDefault();brakeNow();});
 button.addEventListener('click',e=>{if(!e.detail)brakeNow();});
}
bindBrake($('stopShout'));bindBrake($('centerSteer'));
$('calibrate').onclick=()=>{if(!micStream){notify(tr('请先开启麦克风'));return;}calibration=[];probeAt=-Infinity;resetVoiceSegment();micCal=performance.now()+1100;baseline=.005;micLevel=0;micStatus=tr('校准环境音 · 请安静');updateMicUI();notify(tr('安静1秒，校准环境音'));};$('mic').onclick=enableMic;$('voiceEntry').onclick=openLesson;$('voiceSettings').onclick=()=>setSettings(!settingsOpen);$('settingsClose').onclick=$('settingsScrim').onclick=()=>setSettings(false);$('enableSpeech').onclick=openVoice;$('gearR').onclick=()=>{resetVoiceSegment();setGear('R');};$('gearD').onclick=()=>{resetVoiceSegment();setGear('D');};$('micmode').onclick=()=>setMode('mic');$('touchmode').onclick=()=>setMode('touch');$('help').onclick=$('lobbyHelp').onclick=()=>help();$('home').onclick=showLobby;$('pause').onclick=pause;$('reset').onclick=()=>newGame();function setView(n,announce=true){
 if(!renderer)return;
 if(uiScreen==="play"&&document.activeElement?.tagName==="BUTTON")document.activeElement.blur();resetDriveHeld();keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;
 renderer.camMode=n;$('venue').dataset.view=['outside','cockpit','follow'][n];
 ['cameraOutside','cameraDriver','cameraFollow'].forEach((id,index)=>{
  $(id).classList.toggle('active',index===n);$(id).setAttribute('aria-pressed',String(index===n));
 });
 renderer.viewDirty=true;
 if(announce)$('viewNotice').textContent=[tr('车外指挥 · 拖动画面转头'),tr('驾驶舱 · 实时倒车影像'),tr('跟车 · 同时观察车身和车位')][n];
}
$('cameraFollow').onclick=()=>setView(2);
$('cameraOutside').onclick=()=>setView(0);$('cameraDriver').onclick=()=>setView(1);$('challenges').onclick=challengePanel;$('levelSteps').onclick=e=>{let i=e.target.closest('[data-level]')?.dataset.level;if(i!==undefined)showLevel(stageIndex(i));};
$('gameMic').onclick=enableMic;$('gameInput').onclick=async()=>{if(mode==='mic'){setMode('touch');notify(tr('触控模式'));}else{setMode('mic');if(!micStream)await enableMic();if(!micStream){setMode('touch');notify(tr('麦克风不可用，仍使用触控'));}}};
$('carPrev').onclick=()=>previewCar(viewedCar-1);$('carNext').onclick=()=>previewCar(viewedCar+1);
$('carSlots').onclick=e=>{
 const item=e.target.closest('[data-car]');
 if(item)previewCar(+item.dataset.car);
};
function showStats(open){
 $('vehicleChart').dataset.details=String(open);
 $('statsToggle').setAttribute('aria-pressed',String(open));
}
$('statsToggle').onclick=()=>showStats($('vehicleChart').dataset.details!=='true');
$('vehicleChart').onclick=$('statsToggle').onclick;
$('carSelect').onclick=()=>{let c=cars[viewedCar];if(stageAt(level).truck)return;if(!progress.owned.includes(viewedCar)){if(progress.coins<c.price)return;progress.coins-=c.price;progress.owned.push(viewedCar);}progress.selected=viewedCar;save();updateCoins();updateCarPanel();notify(tr('已装备 ')+tr(c.name),1000);};
$('dailyLobby').onclick=()=>{selectLobbyLevel(daily().level);notify(tr('已选择今日挑战'),1100);};
$('startGame').onclick=enterFromLobby;
for(const slider of document.querySelectorAll('input[type=range]')){
 const fill=()=>slider.style.setProperty('--fill',100*(slider.value-slider.min)/(slider.max-slider.min)+'%');
 slider.addEventListener('input',fill);requestAnimationFrame(fill);
}
function onKey(e){
 const k=e.code,escape=k==='Escape',form=e.target.matches?.('input,select,textarea'),button=e.target.closest?.('button');
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(k==='Tab'){
  const target=modalType?modal:settingsOpen?$('settingsPanel'):trackOrigin!==null?$('trackPanel'):null;if(!target)return;
  const controls=[...target.querySelectorAll('button:enabled,input:enabled,select:enabled')].filter(el=>el.getClientRects().length);
  if(!controls.length)return;
  if(e.shiftKey&&(document.activeElement===controls[0]||document.activeElement===target)){e.preventDefault();controls.at(-1).focus();}
  else if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}
  return;
 }
 if(form&&!escape)return;
 if(modalType){
  if(modalType==='result'&&!e.repeat&&!button&&(k==='KeyR'||k==='Enter')){
   e.preventDefault();$(k==='KeyR'||!$('next')?'again':'next').click();return;
  }
  if(!escape||e.repeat)return;
  e.preventDefault();
  if(modalType==='lesson')leaveLesson('lobby');else if(modalType==='mix')pause();else if(modalType==='voice')closeVoicePanel();else if(modalType==='result')garage();else if(modalType==='challenges')showLobby();else resume();
  return;
 }
 if(uiScreen==='lobby'){
  if(starting)return;
  if(settingsOpen){if(escape){e.preventDefault();setSettings(false);}return;}
  if(trackOrigin!==null){
   if(escape){e.preventDefault();tracks(false);}
   else if(k==='ArrowUp'||k==='ArrowDown'){e.preventDefault();selectLobbyLevel(advance(level,k==='ArrowUp'?-1:1));$('levelSteps').querySelector('.active')?.focus();}
   else if(k==='Enter'&&!e.repeat&&button?.matches('[data-level]')){e.preventDefault();tracks(false,true);}
   return;
  }
  if(escape&&inspecting){e.preventDefault();inspectCar(false);return;}
  if(inspecting&&k==='KeyL'&&!e.repeat){e.preventDefault();$('studioLight').click();return;}
  if(inspecting&&/^Digit[1-5]$/.test(k)){
   e.preventDefault();
   const key=angleKeys[Number(k.at(-1))-1];key.focus({preventScroll:true});key.click();return;
  }
  if(inspecting&&(k==='ArrowUp'||k==='ArrowDown')){e.preventDefault();setElevation(tilt+(k==='ArrowUp'?1:-1));return;}
  if(k==='ArrowLeft'||k==='ArrowRight'){e.preventDefault();if(!e.repeat)previewCar(viewedCar+(k==='ArrowLeft'?-1:1));}
  else if(!inspecting&&(k==='ArrowUp'||k==='ArrowDown')){e.preventDefault();if(!e.repeat)selectLobbyLevel(advance(level,k==='ArrowUp'?-1:1));}
  else if(k==='Enter'&&!button&&!e.repeat&&!inspecting){e.preventDefault();enterFromLobby();}
  return;
 }
 if(!['Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp','KeyW','KeyA','KeyD','KeyS','ShiftLeft','ShiftRight','Escape','KeyR','KeyC'].includes(k))return;
 if(k==='Space'&&button&&button.matches(':focus-visible'))return;
 e.preventDefault();
 if(e.repeat)return;
 if(replay){if(k==='KeyR')newGame();else if(escape||k==='Space')skipReplay();return;}
 if(escape){pause();return;}
 if(k==='KeyR'){newGame();return;}
 if(resultTimer>0)return;
 if(k==='KeyC'){setView([2,0,1][renderer.camMode]);return;}
 if(mode==='mic'&&(k.startsWith('Arrow')||renderer?.camMode===1&&['Space','KeyW','KeyA','KeyS','KeyD'].includes(k))){
  override=true;resetVoiceSegment();
 }
 if(k==='ArrowUp'||renderer?.camMode===1&&k==='KeyW')setGear('D');
 if(k==='ArrowDown'||renderer?.camMode===1&&k==='KeyS')setGear('R');
 keys.add(k);
}
window.addEventListener('keydown',onKey);
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{resetDriveHeld();resetVoiceSegment();keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;touchGas=false;manualDir=0;if(running&&!paused&&!modalType&&s.status==='running')pause();});document.addEventListener('visibilitychange',()=>{if(document.hidden){resetDriveHeld();keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;touchGas=false;manualDir=0;if(s?.status==='running'&&running&&!paused&&!modalType)pause();if(micStream||soundPending)disableMic();}});window.addEventListener('pagehide',disableMic);
function inputs(now,dt){readVolume(now,dt);let driver=renderer?.camMode===1,left=keys.has('ArrowLeft')||driver&&keys.has('KeyA'),right=keys.has('ArrowRight')||driver&&keys.has('KeyD'),kbGas=keys.has('ArrowDown')||keys.has('ArrowUp')||driver&&(keys.has('Space')||keys.has('KeyS')||keys.has('KeyW'));keyDir=(right?1:0)-(left?1:0);let keyActive=kbGas||keyDir!==0;
 const takingOver=!!(keyActive||manualDir);
 if(takingOver!==override){override=takingOver;if(mode==='mic')resetVoiceSegment();}
 const brake={volume:0,direction:0,gear,resetSteer:true,assist:false};
 if(paused||!running||s.status!=='running')return brake;
 if(mode==='touch'||takingOver){
  const val=keys.has('ShiftLeft')||keys.has('ShiftRight')?1:power;
  if(mode==='mic')rtPhase='manual';
  return {volume:touchGas||takingOver?val:0,direction:manualDir||keyDir,steerPower:val,gear};
 }
 if(healthyMic()&&performance.now()>=micCal){
  if(featureNode&&audioInput){
   const wall=performance.now(),age=Math.max(audioContext.currentTime*1000-audioStamp,wall-deliveredAt);
   if(age<=audioTimeout)return audioInput;
   // Allow queued audio messages one event-loop turn to prove continuity.
   // Freeze instead of advancing the last input on the animation clock.
   waitingAt??=wall;
   if(age<queueLimit&&wall-waitingAt<60)return {...brake,clocked:true};
   resetVoiceSegment();
  }
  if(!featureNode&&performance.now()-rtReceived<=audioTimeout)return voiceInput(now);
 }
 voiceDir=0;rtPhase='quiet';return brake;
}
const hintKeys=document.querySelectorAll('.touchrow .steer');
function refreshHud(a=s){
 const d=Math.max(0,a.dist??s.dist),pose=a===s?s:{...s,...a,t:a.th??s.t};
 const g=replay?a.gear:gear,dir=replay?(a.command==='left'?-1:a.command==='right'?1:0):s.bendExit?0:s.bend?rampTurn(s.level.ramp):manualDir||keyDir||voiceDir;
 const behind=d<=s.level.tol,closing=a.v>.02&&g==='R';
 const braking=closing?brakingDistance(s.level.truck?truckSpec:s.car,a.v):0;
 const danger=closing&&d<=braking+.04;
 const speed=Math.abs(a.v)*3.6;
 $('distance').textContent=d>=1?d.toFixed(2):d<.1&&d>0?(d*100).toFixed(1):Math.round(d*100);
 $('unit').textContent=d>=1?'m':'cm';
 $('distance').style.color=danger?'#ff906e':behind?'#d7fd66':'#f4f3e8';
 $('speed').firstChild.nodeValue=speed.toFixed(1)+' ';
 $('alignmeter').hidden=s.levelIndex===0;
 if(s.levelIndex>0){
  const b=boxes(pose).at(-1),tx=offsetPoint(s.level,b,-Math.sin(b.h)*b.l*.5,-Math.cos(b.h)*b.l*.5).x,m=Math.round(Math.abs(tx)*100);
  $('alignmeter').textContent=s.level.truck?tr('挂车角 ')+Math.round(Math.abs(pose.h-pose.t)*180/Math.PI)+'°':m===0?tr('车尾居中'):tr('车尾')+(tx>0?tr('偏右'):tr('偏左'))+' '+m+' cm';
 }
 $('direction').textContent=(g==='D'?tr('D 前进'):tr('R 倒车'))+' / '+(dir<0?tr('左'):dir>0?tr('右'):tr('正'));
 const active=!replay&&mode==='mic'&&motion.id;
 $('driveState').hidden=!active;
 if(active){
  $('driveLabel').textContent=(s.bendExit?tr('自动回正'):labelFor(motion.id))+' · '+Math.round(motion.strength*100)+'%';
  const clock=featureNode?rtReceived:performance.now();
  $('driveTime').style.transform='scaleX('+(motion.remaining(clock)/motion.durationMs).toFixed(3)+')';
 }
 const ramp=s.level.ramp,onRamp=ramp&&pose.z>ramp.flat-.8;
 $('rampCue').hidden=!onRamp;$('nearTarget').hidden=!!onRamp;
 $('distanceLabel').textContent=onRamp?tr('沿坡距墙'):tr('车尾距墙');
 if(onRamp){
  const remaining=Math.max(0,pose.z-ramp.flat);
  const floor=s.level.floor+Math.ceil(altitude(s.level,pose.z)/ramp.height);
  const right=rampTurn(ramp)>0,sign=right?'→':'←';
  const advice=g==='D'?tr('切回 R 挡下坡'):remaining<1.25?tr('已到平层 · 回正'):
    pose.bend?sign+' '+tr('循弯中 · 保持倒车'):sign+' '+(right?tr('先向右转入弯'):tr('先向左转入弯'));
  $('curveAdvice').textContent=advice;
  $('deckMeter').textContent=floor+'F ↓ '+s.level.floor+'F · '+remaining.toFixed(1)+' m';
 }
 $('goalfill').style.width=(clamp(1-d/s.entryDistance,0,1)*100).toFixed(1)+'%';
 const predScore=behind&&isParked(pose)?score(pose):0;
 const cue=brakeCue(pose,s.run),gauge=document.querySelector('.goalTrack');
 const near=!onRamp&&!replay&&cue.rest<=150;
 gauge.classList.toggle('landing',near);
 gauge.dataset.zone=cue.zone;
 const teach=!near&&!replay&&!s.trial&&s.status==='running'&&g==='R'&&level===book.length&&level>=1&&level<=3;
 const hint=s.run.hint=teach?steeringHint(s,s.run.hint):0;
 for(const key of hintKeys)key.classList.toggle('suggested',hint===+key.dataset.dir);
 $('nearTarget').classList.toggle('coaching',teach);
 if(near){
  $('landingPin').style.left=clamp((1-cue.rest/150)*88,0,98)+'%';
  $('nearTarget').textContent=cue.zone==='red'?tr('刹车！'):cue.zone==='gold'&&closing?
   (mode==='touch'?tr('现在松手！'):stopHint()):cue.zone==='gold'?tr('金区'):goldText(s.run);
 }else if(teach){
  $('nearTarget').textContent=hint<0?tr('← 向左倒'):hint>0?tr('向右倒 →'):tr('↓ 直倒');
 }else if(!onRamp)$('nearTarget').textContent=goldText(s.run);
 $('liveGrade').textContent=predScore>0?tr('预估 ')+grade(predScore)+' · '+predScore+tr('分'):s.trial?tr('自由试驾'):progress.best[level]?tr('最佳 ')+progress.best[level]+tr('分'):tr('尚无纪录');
 const live=!replay&&!s.trial&&s.status==='running'&&!predScore;
 if(live){
  const ok=checkSkill(s.run,s);
  const target=s.run.task==='dash'?Math.max(0,s.run.seconds-runTime(s.run,s)).toFixed(1)+' s':skillText(s.run);
  $('liveGrade').textContent=(ok?'★ ':'☆ ')+target;
  $('liveGrade').classList.toggle('hot',ok);
 }else $('liveGrade').classList.toggle('hot',predScore>=800);
 const stop=mode==='touch'?tr('松开油门'):stopHint();
 const closeNow=closing&&d-braking<=s.level.tol;
 const tip=$('quietstrip');
 tip.classList.toggle('show',!replay&&s.status==='running'&&(s.quiet>0||closeNow||behind));
 tip.classList.toggle('danger',danger);
 if(s.quiet>0)$('quiettext').textContent=(s.dist*100<=s.run.gold?tr('★ 金区停稳  '):tr('正在停稳  '))+Math.max(0,1.3-s.quiet).toFixed(1)+' s';
 else if(g==='D')$('quiettext').textContent=tr('停稳后切回 R 挡');
 else if(danger)$('quiettext').textContent=tr('离墙过近 · ')+stop;
 else if(closing&&cue.zone==='gold')$('quiettext').textContent=stop+tr(' · 金区');
 else if(!closing)$('quiettext').textContent=tr('调整车身位置和角度');
 else $('quiettext').textContent=stop+tr(' · 预计滑行 ')+Math.ceil(100*braking)+' cm';
 $('quietfill').style.width=clamp(s.quiet/1.3,0,1)*100+'%';
 $('volval').textContent=Math.round(volume*100)+'%';
 $('volfill').style.width=Math.round(volume*100)+'%';
 const t=Math.floor(s.elapsed);
 $('record').textContent='REC · '+two(Math.floor(t/60))+':'+two(t%60);
}
const adjustments=[['sensitivity','sensvalue','gain'],['turnPower','turnValue','steer'],['drivePower','driveValue','speed'],['duration','durationValue','duration']];
function syncTuning(){
 $('pack').querySelector('[value=personal]').hidden=!voiceModel;
 $('pack').value=profile;
 for(const [control,output,key] of adjustments){
  const el=$(control),n=cfg[key];
  const timed=key==='duration';
  el.value=timed?n:Math.round(n*100);
  $(output).textContent=timed?secondsLabel():el.value+'%';
  el.setAttribute('aria-valuetext',$(output).textContent);
  el.style.setProperty('--fill',100*(el.value-el.min)/(el.max-el.min)+'%');
 }
 syncVoiceHints();soundAt=-Infinity;
}
for(const [control,output,key] of adjustments){
 $(control).addEventListener('input',()=>{
  cfg=tuning({...cfg,[key]:+$(control).value/(key==='duration'?1:100)});
  syncTuning();saveTuning();
 });
}
$('tuneReset').onclick=()=>{cfg=tuning(defaults);syncTuning();saveTuning();};
$('pack').onchange=()=>choosePack($('pack').value);
function updateSoundUI(now){
 const pct=Math.round(micLevel*100);
 if(modalType==='lesson'){
  $('lessonMeter').style.transform='scaleX('+micLevel.toFixed(3)+')';
  return;
 }
 const simulation=+$('simulate').value;
 $('simValue').textContent=simulation+'%';
 $('volval').textContent=pct+'%';
 $('volfill').style.width=pct+'%';
 $('volstatus').textContent=recording&&now>=micCal?micLevel>.015?tr('正在试音'):now-probeAt<1600?tr('上一次发声'):tr('已校准 · 试说口令'):micStatus;
 wave();
 const strength=recording?Math.max(micLevel,now-probeAt<1600?powerFromRms(probeLevel,micGate(),cfg.gain):0):powerFromRms(simulation*.002,0,cfg.gain);
 const car=uiScreen==='lobby'?cars[viewedCar]:s.car,truck=stageAt(level).truck;
 const stopped=recording&&practice==='stop'&&now-(lastInstruction?.at??0)<1200;
 const q=readout(stopped?0:strength,cfg,car,truck);
 $('demoTurn').textContent=q.angle+'°';
 $('demoSpeed').textContent=q.speed.toFixed(1)+' km/h';
 $('demoBrake').textContent=Math.ceil(100*brakingDistance(truck?truckSpec:car,q.speed/3.6))+' cm';
}
function releaseMix(){
 if(!$('mixHere')||$('tuningHome').contains($('tuning')))return;
 $('tuningHome').append($('tuning'));voiceTest=false;resetVoiceSegment();
 if(soundPending)disableMic();
}
function openMix(){
 if(!running||!paused)return;
 openModal('mix',tr('<header><div><div class="kicker">VOICE CONTROL</div><h2>调声控手感</h2></div><button id="mixClose" class="text-button">返回暂停</button></header><div id="mixHere"></div><button class="cta" id="mixGo">继续倒车</button>'));
 $('mixHere').append($('tuning'));voiceTest=true;
 syncTuning();updateMicUI();probeAt=-Infinity;
 $('mixClose').onclick=pause;$('mixGo').onclick=resume;
}
function lessonMessage(msg){
 if(modalType==='lesson'&&$('lessonStatus'))$('lessonStatus').textContent=msg;
}
function previewHit(id,word){
 practice=id;
 if(modalType!=='lesson')return;
 for(const el of modal.querySelectorAll('[data-sample]'))el.classList.toggle('hit',el.dataset.sample===id);
 const effect=({left:tr('向左转'),right:tr('向右转'),reverse:tr('挂 R 挡倒车'),forward:tr('挂 D 挡前进'),stop:tr('正在减速')})[id];
 lessonMessage(tr('听到「')+word+tr('」 · ')+effect+tr('，试音时车不会动'));
}
function sampleList(){
 const labels=[tr('左转'),tr('右转'),tr('倒车'),tr('前进'),tr('刹车')];
 return words[language()].slice(1).map((word,i)=>`<button data-sample="${ids[i+1]}" type="button"><span lang="${language()}">${word}</span><small>${labels[i]}</small></button>`).join('');
}
function updateLesson(){
 const waiting=soundPending||recording&&performance.now()<micCal;
 const live=recording&&!waiting;
 $('lessonGo').disabled=waiting;
 $('lessonGoText').textContent=soundPending?tr('请允许使用麦克风'):waiting?tr('安静 1 秒，校准中'):live?tr('开始挑战'):tr('开麦试说');
 $('lessonGo').querySelector('use').setAttribute('href',live?'#i-go':'#i-mic');
 $('lessonWords').innerHTML=sampleList();
 for(const el of modal.querySelectorAll('[data-sample]'))el.disabled=!!micStream||soundPending;
 $('lessonWords').classList.toggle('listening',!!micStream);
 $('lessonMeterTrack').hidden=!micStream;
 $('lessonTitle').textContent=live?tr('说「')+labelFor('stop')+tr('」试试'):tr('试试声控倒车');
 $('lessonInfo').textContent=live?tr('试音时车辆静止，随时可以开始。'):tr('点口令听示范，再开麦试试。');
 if(waiting)lessonMessage(micStatus);
 else if(live)lessonMessage(tr('正在听 · 试试刹车口令'));
 else if(micStatus!==tr('等待开启'))lessonMessage(micStatus+tr(' · 可用触控继续'));
 else lessonMessage(tr('声音只在本机处理，无需录音。'));
}
function openLesson(){
 if(starting||settingsOpen||trackOrigin!==null||inspecting||modalType||uiScreen!=='lobby')return;
 initialMode=mode;hadMic=!!micStream;voiceTest=true;practice='';
 openModal('lesson',`<div class="lesson-nav"><button id="lessonLang" class="text-button" lang="en">English</button><button id="lessonSkip" class="text-button">${tr("进入大厅")} <svg class="ico" aria-hidden="true"><use href="#i-go"/></svg></button></div>
  <section class="lesson-content">
   <div class="lesson-logo"><img src="${document.querySelector('.brand img').src}" alt="${tr("倒倒倒！停！")}" draggable="false"></div>
   <div id="soloIntro" hidden><div class="lesson-kicker">SOLO &nbsp; / &nbsp; 01 — 07</div>
    <h2>${tr('松手，刹进金区')}</h2>
    <p>${tr('按住「倒」靠近墙，白针进金区时松手。')}</p>
    <div class="demo-meter" aria-hidden="true"><i></i></div>
    <div class="demo-keys"><span>${tr('倒车')}</span><span>★ ${tr('金区')}</span><span>${tr('撞墙')}</span></div>
    <div class="intro-rule">${tr('停稳解锁下一关。每关三颗星，可分次拿。')}</div>
   </div>
   <div id="voiceLesson">
   <div class="lesson-kicker"><svg class="ico" aria-hidden="true"><use href="#i-wave"/></svg> VOICE DRIVE</div>
   <h2 id="lessonTitle">${tr("试试声控倒车")}</h2>
   <p id="lessonInfo"></p>
   <div id="lessonWords"></div>
   <div id="lessonMeterTrack" hidden><i id="lessonMeter"></i></div>
   <div id="lessonStatus" role="status"></div>
   <div class="lesson-tip">${tr("轻声微调，大声加速、加大转角。")}<br>${timingHint()} <strong>${stopCue()}</strong></div>
   </div>
   <div class="lesson-actions">
    <button class="text-button" id="tryVoice"><svg class="ico" aria-hidden="true"><use href="#i-mic"/></svg> ${tr("试试声控")}</button>
    <button class="cta" id="lessonGo"><svg class="ico" aria-hidden="true"><use href="#i-mic"/></svg> <span id="lessonGoText"></span></button>
    <button class="text-button" id="lessonTouch"><svg class="ico" aria-hidden="true"><use href="#i-pad"/></svg> ${welcome?tr("开始倒车"):tr("用触控玩")}</button>
   </div>
   <button id="lessonTune" class="text-button"><svg class="ico" aria-hidden="true"><use href="#i-tune"/></svg> ${tr("调声控手感")}</button>
  </section>`);
 document.body.dataset.lesson='true';paused=true;
 const showIntro=()=>{
  $('soloIntro').hidden=!welcome;
  $('voiceLesson').hidden=$('lessonGo').hidden=$('lessonTune').hidden=welcome;
  $('tryVoice').hidden=!welcome;
  modal.dataset.intro=String(welcome);
  modal.setAttribute('aria-label',welcome?tr('松手，刹进金区'):tr('试试声控倒车'));
 };
 showIntro();
 $('tryVoice').onclick=()=>{
  welcome=false;showIntro();$('lessonTouch').lastChild.textContent=' '+tr('用触控玩');
  $('lessonGo').focus({preventScroll:true});
 };
 $('lessonWords').onclick=async e=>{
  const button=e.target.closest('[data-sample]');if(!button||micStream||soundPending)return;
  const id=button.dataset.sample;
  for(const el of $('lessonWords').children)el.classList.toggle('hit',el===button);
  lessonMessage(tr('示范 · ')+labelFor(id)+(id==='stop'&&language()==='zh'?' / 挺':''));
  try{await player.play(language(),ids.indexOf(id)-1);}catch{lessonMessage(tr('请检查设备是否允许播放声音'));}
 };
 $('lessonGo').onclick=()=>{if(soundPending)return;if(recording)leaveLesson('race');else enableMic();};
 $('lessonTouch').onclick=()=>leaveLesson('touch');
 $('lessonTune').onclick=()=>leaveLesson('tune');
 $('lessonSkip').onclick=()=>leaveLesson('lobby');
 $('lessonLang').lang=locale==='zh'?'en':'zh-CN';$('lessonLang').textContent=locale==='zh'?'English':'中文';
 $('lessonLang').onclick=()=>switchLanguage(true);
 updateLesson();
}

$('gameLang').onclick=()=>switchLanguage(false);
function switchLanguage(lesson){
 if(starting||settingsOpen||trackOrigin!==null||modalType&&!lesson)return;
 const next=locale==='zh'?'en':'zh';
 const preserve=mode;
 const returnMode=initialMode,wasLive=hadMic;
 player.stop();
 if(lesson){voiceTest=false;resume();}
 if(soundPending)disableMic();
 setLocale(next);
 micStatus=recording?performance.now()<micCal?tr('校准环境音 · 请安静'):tr('校准完成'):tr('等待开启');
 choosePack(next);
 setMode(preserve);setGear(gear);updateCoins();updateCarPanel();updateMicUI();
 if(renderer){renderer.viewDirty=true;renderer.levelIndex=-1;}
 if(lesson){openLesson();initialMode=returnMode;hadMic=wasLive;}
}
function leaveLesson(where){
 if(modalType!=='lesson')return;
 welcome=false;
 try{store.setItem('dao-first-v1','1');}catch{}
 voiceTest=false;practice='';player.stop();
 if(where==='lobby'&&!hadMic||where==='touch'||soundPending)disableMic();
 resetVoiceSegment();resume();
 setMode(where==='touch'?'touch':where==='lobby'?initialMode:'mic');
 if(where==='tune')setSettings(true);
 else if(where==='touch'||where==='race')enterFromLobby();
 else $('voiceEntry').focus({preventScroll:true});
}
function wave(){let c=$('wave'),g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);waveData.copyWithin(0,1);waveData[waveData.length-1]=volume;g.strokeStyle='#344b40';g.lineWidth=1;g.beginPath();g.moveTo(0,c.height/2);g.lineTo(c.width,c.height/2);g.stroke();if(buffer&&micStream&&!replay&&mode==='mic'){g.strokeStyle='#d5f68c';g.lineWidth=1.35;g.beginPath();for(let i=0;i<c.width;i++){let k=Math.floor(i*(buffer.length-1)/(c.width-1));let y=c.height/2-clamp(buffer[k]*2.7,-.97,.97)*(c.height/2-2);i?g.lineTo(i,y):g.moveTo(i,y);}g.stroke();return;}let bw=c.width/waveData.length;for(let i=0;i<waveData.length;i++){let v=waveData[i];let h=3+v*(c.height-4)*(.6+.4*Math.sin(i*2.28)**2);g.fillStyle=v>.76?'#ff765c':v>.35?'#f0d36e':'#cfea80';g.globalAlpha=.3+.7*i/waveData.length;g.fillRect(i*bw,c.height/2-h/2,bw-1,h);}g.globalAlpha=1;}
function startResult(){
 if(resultPaid)return;
 // Preserve the impact speed for coaching and the recorded frames for replay.
 // The live vehicle has stopped. A finished run cannot retain a drive command.
 s.impactSpeed=s.v;s.v=s.volume=s.steer=0;s.command='straight';s.braking=false;
 resetDriveHeld();resultPaid=true;running=false;touchGas=false;keys.clear();manualDir=0;voiceDir=0;resetVoiceSegment();s.award=0;s.bonuses=[];s.newBest=false;
 if(!s.trial&&s.dist<=1.5)lastStops.set(level,Math.max(0,s.dist));
 if(s.trial){
  if(s.status==='parked')notify(tr('试驾完成 · ')+grade(s.score)+tr(' 级'),1350);
  else{$('impact').classList.add('hit');notify(tr(s.hit),1200);}
 }else if(s.status==='parked'){
  const d=daily();
  const award=s.awarded=settle(book,s.run,s);
  const oldPlate=plate();
  book=award.stamps;totalStars=starCount(book);
  s.unlockedPlate=oldPlate!==plate();
  if(s.unlockedPlate)renderer?.setClubPlate(plate());
  progress.wins++;progress.streak++;progress.bestStreak=Math.max(progress.bestStreak,progress.streak);s.newBest=s.score>(progress.best[level]||0);progress.best[level]=Math.max(progress.best[level]||0,s.score);progress.cleared[level]=true;
  let base=Math.max(10,Math.round(s.score/8)),streakBonus=Math.round(base*Math.min(.6,(progress.streak-1)*.12));s.award=base+streakBonus;if(streakBonus)s.bonuses.push(tr('连胜奖励 +')+streakBonus+' R');
  s.award+=award.bonus+award.extra;
  if(award.extra)s.bonuses.push(tr('新星 +')+award.extra+' R');
  if(award.bonus)s.bonuses.push(tr('巡回奖励 +')+award.bonus+' R');
  if(d.level===level&&s.score>=d.target&&progress.daily!==d.date){progress.daily=d.date;s.award+=d.reward;s.bonuses.push(tr('今日挑战 +')+d.reward+' R');}
  for(let m of medals)if(!progress.medals.includes(m.id)&&m.val()>=m.goal){progress.medals.push(m.id);s.award+=m.reward;s.bonuses.push(tr(m.title)+' +'+m.reward+' R');}
  progress.coins+=s.award;save();if(award.first)saveUI(book.length);updateCoins();notify((s.newBest?tr('个人纪录！'):tr('停车成功！'))+' '+grade(s.score),1400);
 }else{progress.streak=0;save();updateCoins();$('impact').classList.add('hit');notify(tr(s.hit),1400);try{navigator.vibrate?.(90)}catch{}}
 renderer?.burst(s,s.status==='parked');
 // Let the impact or confetti land, then offer retry. Full replay is optional.
 resultTimer=.34;
}
function lastSeconds(){
 const end=s.history.at(-1)?.t??0;
 return s.history.filter(f=>f.t>=end-2.001);
}
function beginReplay(delay){
 document.body.dataset.replay='true';
 $('skipReplay').hidden=false;
 $('graphThrottle').textContent=tr('油门力度');
 const frames=lastSeconds();
 replay={elapsed:-delay,frames,duration:2.7};
}
function skipReplay(){if(!replay)return;replay=null;document.body.dataset.replay='false';$('skipReplay').hidden=true;finishModal();}
$('skipReplay').onclick=skipReplay;
const view=$('view');
view.addEventListener('wheel',e=>{if(!inspecting)return;e.preventDefault();setZoom(zoom-e.deltaY*.001);},{passive:false});
view.addEventListener('dblclick',()=>{if(uiScreen==='lobby'&&showroomMoved<5)inspectCar(!inspecting);});
function replayFrame(){if(!replay?.frames.length)return s;let f=replay.frames,time=f[0].t+clamp(replay.elapsed/1.25,0,f.at(-1).t-f[0].t);let i=f.findIndex(v=>v.t>=time);if(i<0)i=f.length-1;let b=f[i],a=f[Math.max(0,i-1)],k=b.t===a.t?0:(time-a.t)/(b.t-a.t);return {x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,h:a.h+(b.h-a.h)*k,th:a.th+(b.th-a.th)*k,v:a.v+(b.v-a.v)*k,steer:a.steer+(b.steer-a.steer)*k,dist:a.dist+(b.dist-a.dist)*k,volume:a.volume+(b.volume-a.volume)*k,command:a.command,gear:a.gear,braking:a.braking,rt:time};}
function drawGraph(id,frames,playTime=null){const c=$(id);if(!c)return;let dpr=Math.min(devicePixelRatio,2),w=c.clientWidth||320,h=c.clientHeight||(id==='liveReplayGraph'?56:110);c.width=w*dpr;c.height=h*dpr;let g=c.getContext('2d');g.scale(dpr,dpr);g.fillStyle='#08172c66';g.fillRect(0,0,w,h);let left=5,right=w-5,top=7,bot=h-(id==='liveReplayGraph'?5:18);for(let i=0;i<4;i++){let y=top+i*(bot-top)/3;g.strokeStyle='#294360';g.beginPath();g.moveTo(left,y);g.lineTo(right,y);g.stroke();}if(!frames.length)return;let t0=frames[0].t,t1=frames.at(-1).t,maxD=Math.max(.6,...frames.map(f=>f.dist));function plot(key,color,max){g.strokeStyle=color;g.lineWidth=2;g.beginPath();frames.forEach((f,i)=>{let x=left+(f.t-t0)/Math.max(.01,t1-t0)*(right-left),y=bot-clamp(f[key]/max,0,1)*(bot-top);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();}plot('volume','#ffcf52',1);plot('dist','#65edd9',maxD);if(playTime!==null){let cursor=left+clamp((playTime-t0)/Math.max(.01,t1-t0),0,1)*(right-left);g.strokeStyle='#fff';g.lineWidth=1;g.beginPath();g.moveTo(cursor,top);g.lineTo(cursor,bot);g.stroke();}if(id!=='liveReplayGraph'){g.fillStyle='#a3bacf';g.font='10px system-ui';g.fillText(tr('-2 秒'),left,h-3);g.textAlign='right';g.fillText(tr('结算'),right,h-3);}}
// Round up at the tenth of a cm so a just-missed goal never reads
// as if it had already been reached.
const reportCm=cm=>(Math.ceil(cm*10)/10).toFixed(1);
function finishTips(win){
 if(win){
  if(s.awarded){
   if(s.unlockedPlate)return tr('解锁')+plateTitle(plate())+tr('，已自动装上。');
   if(!(s.awarded.bits&1))return tr('再靠近 ')+reportCm(s.dist*100-s.run.gold)+tr(' cm 拿金区星。');
   if(!(s.awarded.bits&2))return tr('还差一星 · ')+skillText(s.run);
   return tr('三星集齐！')+'  '+tr('本关最佳 ')+progress.best[level]+tr('分');
  }
  const d=s.dist*100;
  if(s.score>=900)return tr('贴墙停稳，距离控制得漂亮。');
  const angle=(s.level.truck?s.t:s.h);
  if(Math.abs(angle)>.09)return tr('下一次试试把车身摆得更正，再贴近一点。');
  const target=s.score>=800?900:s.score>=650?800:s.score>=450?650:450;
  const delta=d-100*s.level.tol*(1-target/(1000*(1-Math.min(.25,Math.abs(angle)*.62))));
  return tr('保持这个角度，再靠近约 ')+Math.max(1,Math.ceil(delta))+tr(' cm 就有机会拿 ')+grade(target)+tr('。');
 }
 if(s.hit.includes('指挥员'))return tr('先把指挥员移到车道外，再开始倒车。');
 if(s.hit.includes('折叠'))return tr('挂 D 挡前进，把牵引车和挂车拉直。');
 if(s.hit.includes('立柱'))return tr('切到跟车视角，看清立柱与车尾的间距。');
 if(s.level.ramp&&s.hit.includes('护栏'))return tr('在弯道入口按提示转向。保持倒车即可循弯，平层再回正。');
 if(s.hit.includes('护栏'))return tr('先向前调直，再让车厢尾部对准卸货口。');
 if(s.hit.includes('豪车')||s.hit.includes('侧墙'))return tr('切到跟车视角，先挂 D 挡调整横向位置。');
 const d=Math.max(1,Math.ceil(100*brakingDistance(s.level.truck?truckSpec:s.car,s.impactSpeed)));
 return (mode==='touch'?tr('松开油门'):stopHint())+tr('后还会滑行。按刚才的速度，至少要留 ')+d+tr(' cm。');
}
function repaintReview(){
 if(modalType==='result'&&$('replayGraph'))drawGraph('replayGraph',lastSeconds());
}
window.addEventListener('resize',()=>requestAnimationFrame(repaintReview));
function routeSummary(award){
 const next=nextReward(award.after);
 return tr('本程 ')+award.after+'/21 ★'+(next?'　·　'+tr('再拿 ')+(next[0]-award.after)+' ★ +'+next[1]+' R':'　·　'+tr('三星集齐！'));
}
function finishModal(){
 const win=s.status==='parked',cm=Math.max(0,s.dist)*100,hasNext=win&&!s.trial;
 const badge=win?grade(s.score):'×',stage=(s.trial?tr('试驾 · ')+tr(s.car.name)+'　':'')+compactLabel(level)+' / '+tr(s.level.name);
 const title=win?(s.trial?tr('试驾完成'):s.newBest?tr('新纪录！'):tr('停车成功！')):tr(s.hit)||tr('未能停稳');
 const go=(id,word)=>'<button class="cta result-go" id="'+id+'">'+word+' <svg class="ico" aria-hidden="true"><use href="#i-next"/></svg></button>';
 const thirdLabel=!win?tr('撞击速度'):s.trial?tr('试驾用时'):tr('积分奖励');
 const thirdValue=!win?(Math.abs(s.impactSpeed)*3.6).toFixed(1):s.trial?s.elapsed.toFixed(1):'+'+s.award;
 const thirdUnit=!win?'km/h':s.trial?'s':'R';
 const link=(id,icon,label)=>'<button id="'+id+'"><svg class="ico" aria-hidden="true"><use href="#i-'+icon+'"/></svg>'+label+'</button>';
 document.body.dataset.finish=win?'win':'lose';
 if(renderer){renderer.finished=true;renderer.viewDirty=true;}
 openModal('result',`
  <div class="report">
   <div class="record-stage"><i></i>${stage}</div>
   <div class="finish-head"><b class="letter-grade">${badge}</b><div><small>${win?(s.newBest?'PERSONAL BEST':'PARKING COMPLETE'):'COLLISION'}</small><h2>${title}</h2></div></div>
   <div class="final-values">
    <div><small>${tr("本次得分")}</small><strong>${win?s.score:0}</strong></div>
    <div><small>${tr("车尾距墙")}</small><strong>${win?reportCm(cm):cm<10&&cm>0?cm.toFixed(1):Math.round(cm)}<em> cm</em></strong></div>
    <div><small>${thirdLabel}</small><strong>${thirdValue}<em> ${thirdUnit}</em></strong></div>
   </div>
   <p class="coach">${finishTips(win)}</p>
   ${s.bonuses?.length?'<p class="winnings">'+s.bonuses.map(item=>'<span>'+item+'</span>').join('')+'</p>':''}
   ${s.awarded?`<div class="stamp-line">${stampLine(s.run,s.awarded)}</div>`:`<div class="last-run">
    <div class="legend"><b>${tr("最后 2 秒")}</b><span>${tr("离墙距离")}</span><em>${tr('油门力度')}</em></div>
    <canvas id="replayGraph" aria-label="${tr("最后两秒的距离与油门变化")}"></canvas>
   </div>`}
   <div class="record-numbers">${s.awarded?routeSummary(s.awarded):s.trial?tr('试驾不计入积分、连胜或通关纪录。'):tr('本关最佳 ')+(progress.best[level]||0)+tr(' 分　 ·　连胜 ')+progress.streak+tr('　 ·　余额 ')+progress.coins+' R'}</div>
  </div>
  <div class="outcome-actions">
   <div class="finish-links">${link('goGarage','home',tr('大厅'))}${link('review','watch',tr('回放'))}${link('copy','copy',tr('复制成绩'))}</div>
   <div class="finish-advance">${hasNext?tr('<button class="retry" id="again">再来一次</button>')+go('next',tr('下一关')+' '+compactLabel(advance(level))):go('again',tr('再来一次'))}</div>
  </div>`);
 requestAnimationFrame(repaintReview);
 $('again').onclick=()=>newGame();
 $('goGarage').onclick=garage;
 $('copy').onclick=async()=>{
  let url=!location.hostname||location.hostname==='localhost'||location.hostname==='127.0.0.1'?'':' '+location.origin+location.pathname+'?stage='+numberOf(level);
  const line=tr('《倒倒倒！停！》第 ')+numberOf(level)+tr(' 关 · ')+(s.trial?tr(s.car.name)+tr('试驾 · '):'')+tr(s.level.name)+' · '+(win?s.score+tr(' 分，车尾距墙 ')+reportCm(cm)+tr(' 厘米！'):tr(s.hit)+tr(' 你来试试？'))+url;
  const sender=$('copy');
  try{await navigator.clipboard.writeText(line);sender.textContent=tr('已复制');}
  catch{sender.textContent=tr('复制不可用');}
 };
 if($('next'))$('next').onclick=()=>{const i=advance(level);if(!viewManual)setView(entryView(stageAt(i)),false);newGame(i);};
 $('review').onclick=()=>{hideModal();if(renderer)renderer.finished=false;beginReplay(0);};
}
function walkerInput(){const outside=renderer?.camMode===0&&!modalType&&!paused&&running;
 let dx=lookDX,dy=lookDY;lookDX=lookDY=0;
 return outside?{walkYaw:s.guide.looked?undefined:renderer.portraitAim?.yaw,forward:(keys.has('KeyW')?1:0)-(keys.has('KeyS')?1:0)+joystick.y,right:(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+joystick.x,jump:jumpHeld||jumpQueued||keys.has('Space'),sprint:keys.has('ShiftLeft')||keys.has('ShiftRight'),lookX:dx,lookY:dy}:{};}
const joy=$('joystick'),knob=$('joystickKnob');
function joyUpdate(e){let r=joy.getBoundingClientRect(),x=(e.clientX-r.x-r.width/2)/(r.width*.34),y=(e.clientY-r.y-r.height/2)/(r.height*.34),d=Math.max(1,Math.hypot(x,y));joystick={x:x/d,y:-y/d};knob.style.transform='translate('+joystick.x*r.width*.29+'px,'+(-joystick.y)*r.height*.29+'px)';}
joy.addEventListener('pointerdown',e=>{e.preventDefault();walkPointer=e.pointerId;joy.setPointerCapture(e.pointerId);joyUpdate(e);});joy.addEventListener('pointermove',e=>{if(walkPointer===e.pointerId)joyUpdate(e);});for(let ev of ['pointerup','pointercancel','lostpointercapture'])joy.addEventListener(ev,e=>{if(walkPointer!==e.pointerId)return;walkPointer=null;joystick={x:0,y:0};knob.style.transform='';});
held($('jump'),()=>{jumpHeld=true;jumpQueued=true;},()=>jumpHeld=false);
$('faceCar').onclick=()=>{if(renderer?.camMode!==0)return;const p=s.guide;p.looked=false;Object.assign(p,aimAtBay(s,p));renderer.viewDirty=true;};
let lastLook=null;
function pinchSpan(){
 const [a,b]=studioTouches.values();
 return Math.max(8,Math.hypot(b.x-a.x,b.y-a.y));
}
view.addEventListener('pointerdown',e=>{
 if(modalType||e.button!==0)return;
 if(uiScreen==='lobby'){
  e.preventDefault();
  if(starting||studioTouches.size>=(inspecting?2:1))return;
  turntable(false);
  const pt={id:e.pointerId,x:e.clientX,y:e.clientY,ts:e.timeStamp};
  studioTouches.set(e.pointerId,pt);
  view.setPointerCapture(e.pointerId);
  if(studioTouches.size===2){
   pinch={span:pinchSpan(),zoom};showroomMoved=20;return;
  }
  showroomDrag=pt;showroomMoved=0;
  return;
 }
 if(renderer?.camMode!==0||lookPointer!==null)return;
 e.preventDefault();lookPointer=e.pointerId;
 lastLook=[e.clientX,e.clientY];view.setPointerCapture(e.pointerId);
});
view.addEventListener('pointermove',e=>{
 if(uiScreen==='lobby'){
  const p=studioTouches.get(e.pointerId);
  if(!p)return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y,elapsed=e.timeStamp-p.ts;
  p.x=e.clientX;p.y=e.clientY;p.ts=e.timeStamp;
  if(pinch){
   setZoom(pinch.zoom*pinchSpan()/pinch.span);return;
  }
  if(showroomDrag?.id!==e.pointerId)return;
  showroomMoved+=Math.hypot(dx,dy);
  const delta=dx*Math.min(.013,7/Math.max(480,innerWidth*.7));
  lobbyAngle+=delta;
  if(inspecting&&dy)setElevation(tilt+dy*32/Math.max(360,innerHeight));
  orbitSpeed=clamp(delta*1000/Math.max(10,elapsed),-4,4);
  if(showroomMoved>4)document.querySelector('.drag-hint').classList.add('used');
  if(renderer)renderer.showroomDirty=true;
  return;
 }
 if(e.pointerId!==lookPointer||!lastLook)return;
 if(!s.guide.looked&&renderer?.portraitAim)Object.assign(s.guide,renderer.portraitAim);
 s.guide.looked=true;
 lookDX-=(e.clientX-lastLook[0])*.0045;lookDY-=(e.clientY-lastLook[1])*.0045;
 lastLook=[e.clientX,e.clientY];
});
for(const ev of ['pointerup','pointercancel','lostpointercapture'])view.addEventListener(ev,e=>{
 if(studioTouches.delete(e.pointerId)){
  if(pinch||e.timeStamp-(showroomDrag?.ts||0)>80||ev!=='pointerup'||reduced())orbitSpeed=0;
  pinch=null;showroomDrag=studioTouches.values().next().value??null;
 }
 if(e.pointerId===lookPointer){lookPointer=null;lastLook=null;}
});
window.addEventListener('blur',()=>{releaseTurntable();lookPointer=null;lastLook=null;});
// Use the phone's current viewport, including portrait in full screen.
$('lobbyFullscreen').onclick=$('fullscreen').onclick=async()=>{
 try{
  if(document.fullscreenElement)await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
 }catch{notify(tr('当前浏览器不支持全屏，可直接游玩'),1700);}
};
function advanceDriving(dt,input,now,onScreen){
 const walking=onScreen?walkerInput():null;
 for(let left=dt;left>.0000001;){
  const slice=Math.min(left,1/90);left-=slice;
  if(walking){
   walkGuide(s,slice,walking);jumpQueued=false;walking.lookX=walking.lookY=0;
   if(input.clocked)continue;
  }
  step(s,slice,input);
  observe(s.run,s);
  if(s.limit&&now-limitNotified>1800){limitNotified=now;notify(tr('已到调位区边缘，请挂 R 倒车'),1200);}
  if(s.status!=='running'){startResult();break;}
 }
}
function frame(now){requestAnimationFrame(frame);let dt=clamp((now-last)/1000,0,mode==='touch'?.20:.125);last=now;let input=inputs(now,dt);volume=input.volume;
if((settingsOpen||modalType==='lesson'||modalType==='mix')&&now-soundAt>45){soundAt=now;updateSoundUI(now);}
 if(toastUntil&&now>toastUntil){$('toast').classList.remove('show');toastUntil=0;}
 if(uiScreen==='lobby'){volume=micLevel;if(!showroomDrag&&!modalType&&!settingsOpen&&trackOrigin===null){if(orbiting)lobbyAngle+=.364*dt;else if(Math.abs(orbitSpeed)>.008){lobbyAngle+=orbitSpeed*dt;orbitSpeed*=Math.exp(-dt*9);}}if(inspecting)markView();try{renderer?.drawShowroom(stageAt(level).truck?-1:viewedCar,dt,lobbyAngle,!!showroomDrag,studioTheme??stageAt(level).theme);}catch(e){console.error('Showroom render',e);renderer=null;$('view').innerHTML=tr('<div class="error-ui">设备暂不支持 3D 预览，仍可选择车辆。</div>');}
return;}
if(running&&!paused&&s.status==='running'){advanceDriving(dt,input,now,true);}
 else if(resultTimer>0&&uiScreen==='play'&&!modalType){
  resultTimer=Math.max(0,resultTimer-dt);
  if(!resultTimer)finishModal();
 }else if(replay){replay.elapsed+=Math.min(.19,dt);if(replay.elapsed>=replay.duration){replay=null;document.body.dataset.replay='false';finishModal();}}
 if(toastUntil&&now>toastUntil){$('toast').classList.remove('show');toastUntil=0;}
 $('skipReplay').hidden=!replay;if(modalType==='result'&&!renderer?.viewDirty)return;let anim=replay&&replay.elapsed>=0?replayFrame():s;if(anim===s&&s.status!=='running')anim={...s,v:0};try{renderer?.draw(s,dt,anim);}catch(e){console.error(e);renderer=null;$('view').innerHTML=tr('<div class="error-ui">3D 渲染已停止，请重新加载页面。</div>');}
 if(preparingStage){preparingStage=false;if(mode==='mic')resetVoiceSegment();}
 if(!modalType&&(now-lastUI>50||running&&s.dist<2&&s.v>.02)){lastUI=now;let replaying=!!replay&&replay.elapsed>=0;$('replayHUD').hidden=!replaying;if(replaying){volume=anim.volume??0;let remain=anim.rt===undefined?0:replay.frames.at(-1).t-anim.rt;$('replayclock').textContent='-'+Math.max(0,remain).toFixed(2)+' s';drawGraph('liveReplayGraph',replay.frames,anim.rt??0);}refreshHud(replaying?anim:s);$('gameVolFill').style.width=Math.round(micLevel*100)+'%';
  if(micStream&&mode==='mic'){
   $('gameMicText').textContent=now<micCal?tr('安静校准…'):!healthyMic()?tr('麦克风中断'):
    rtPhase==='manual'?tr('手动接管'):motion.id?tr('正在行驶'):rtPhase==='braking'?tr('正在减速'):
    rtPhase==='listening'?tr('正在听'):tr('等待口令');
  }
 }
}
try{renderer=new ParkingRender($('view'));renderer.setClubPlate(plate());}catch(e){console.error('WebGL unavailable',e);$('view').innerHTML=tr('<div class="error-ui">当前设备不支持 WebGL 3D 渲染。请使用 Chrome、Safari 或微信内置浏览器重新打开。</div>');}
newGame(level,false);$('venue').dataset.view='outside';$('sensitivity').value=Math.round(micSensitivity*100);$('sensvalue').textContent=$('sensitivity').value+'%';$('power').value=Math.round(power*100);$('powertext').textContent=$('power').value+'%';setMode(mode);showLobby();syncTuning();updateMicUI();if(firstVisit)openLesson();else if(!available(book,entryRequest))notify(tr('请先通过第 ')+numberOf(book.length)+(locale==='zh'?' 关':''));$('boot').hidden=true;requestAnimationFrame(frame);
// Testable status; voice processing is entirely local, no remote transcription.
window.__parkingStatus=()=>({screen:uiScreen,frontier:numberOf(book.length),stars:totalStars,stageStars:starsAt(book,level),bonus:s.awarded?.bonus??0,task:s.run.task,gold:s.run.gold,skill:checkSkill(s.run,s),locale,settingsOpen,previewCar:viewedCar,lobbyAngle,inspecting,zoom,tilt,selected:progress.selected,initialView,sensitivity:micSensitivity,level,stage:numberOf(level),stageType:stageAt(level).type,venue:stageAt(level).scene,bend:s.bend,bendExit:!!s.bendExit,elevation:altitude(s.level,s.z),entryView:entryView(),cleared:clearedCount(),best:progress.best[level]||0,mode,trial:trialCar>=0,carIndex:s.carIndex,paused,running,modalType,micActive:!!micStream,worklet:!!featureNode,dist:s.dist,v:s.v,status:s.status,score:s.score,coins:progress.coins,owned:progress.owned.slice(),pos:[s.x,s.z,s.h,s.t],renderer:!!renderer,drawCalls:renderer?.renderer?.info?.render?.calls??0,view:['outside','cockpit','follow'][renderer?.camMode||0],gear,voiceDir,voiceTrained:!!voiceModel,voiceTraining:cal?.index??null,rtPhase,pack:profile,cfg:{...cfg},steer:s.steer,command:s.command,voiceLevel:micLevel,gate:micGate(),audioClock:!!audioInput,voiceStrength:motion.strength,braking:!!s.braking,rtCommand:motion.id,voiceRemainingMs:Math.round(motion.remaining(featureNode?rtReceived:performance.now())),lastInstruction,audioSession:captureSession,audioReady:!!healthyMic(),activeSpeech:!!rtVoice?.active,guide:{...s.guide},eyeHeight:1.60,voiceEpoch:rtVoice?.epoch??null});
