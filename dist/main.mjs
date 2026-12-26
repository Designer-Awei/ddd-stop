import {walkGuide,aimAtBay} from './guide.mjs';
import {ParkingRender} from './render.mjs';
import {levels,cars,state,clearance,boxes,step,clamp,score,isParked} from './physics.mjs';
import {COMMANDS,feature,train,recognize,validModel,Segmenter,RealtimeVoice} from './voice.mjs';
const $=id=>document.getElementById(id), app=$('game'), overlay=$('overlay'), modal=$('modal');
let progress={coins:0,owned:[0],selected:0,best:levels.map(()=>0),cleared:levels.map(()=>false),wins:0,streak:0,bestStreak:0,medals:[],daily:''};
try{let v=JSON.parse(localStorage.getItem('dao-parking-v1')||'null');if(v&&Array.isArray(v.owned)&&Array.isArray(v.best)&&Array.isArray(v.cleared)){progress={...progress,coins:Math.max(0,Math.floor(+v.coins||0)),owned:[...new Set([0,...v.owned.filter(x=>Number.isInteger(x)&&x>=0&&x<cars.length)])],selected:0,best:levels.map((_,i)=>clamp(Math.floor(+v.best[i]||0),0,1000)),cleared:levels.map((_,i)=>!!v.cleared[i]),wins:Math.max(0,Math.floor(+v.wins||0)),streak:Math.max(0,Math.floor(+v.streak||0)),bestStreak:Math.max(0,Math.floor(+v.bestStreak||0)),daily:typeof v.daily==='string'?v.daily:'',medals:Array.isArray(v.medals)?v.medals.filter(x=>['first','three','six','perfect'].includes(x)):[]};if(progress.owned.includes(v.selected))progress.selected=v.selected;}}catch{}
const grade=n=>n>=900?'S+':n>=800?'S':n>=650?'A':n>=450?'B':'C';
const localDay=()=>{let d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function daily(){let date=localDay(),t=Number(date.replaceAll('-',''));return {date,level:t%levels.length,target:650+50*(t%3),reward:80};}
const medals=[{id:'first',title:'初次入库',desc:'成功停车 1 次',goal:1,reward:25,val:()=>progress.wins},{id:'three',title:'全天候车手',desc:'通过任意 3 个关卡',goal:3,reward:70,val:()=>progress.cleared.filter(Boolean).length},{id:'six',title:'职业代泊员',desc:'通过全部 6 个关卡',goal:6,reward:180,val:()=>progress.cleared.filter(Boolean).length},{id:'perfect',title:'毫米级神手',desc:'任意关卡达到 900 分',goal:900,reward:100,val:()=>Math.max(...progress.best)}];
function save(){try{localStorage.setItem('dao-parking-v1',JSON.stringify(progress));}catch{}}
let micSensitivity=1;let level=0,s, renderer, running=false, paused=false, modalType='welcome', mode='mic', power=.32, touchGas=false, shoutTill=0, manualDir=0, keyDir=0, keys=new Set(), volume=0,micLevel=0, micStatus='等待开启', micStream=null,audioContext=null,analyser=null,buffer=null,micCal=0,baseline=.012,recording=false,recognizer=null,speechOn=false,speechDir=0,speechUntil=0,speechLast='',speechLastTime=0,peak=0,lastPeak=0, replay=null,resultTimer=0, resultPaid=false, elapsedDraw=0,last=performance.now(), lastUI=0, toastUntil=0, audioRequest=0, waveData=new Float32Array(50);
let joystick={x:0,y:0},jumpHeld=false,jumpQueued=false,lookDX=0,lookDY=0,walkPointer=null,lookPointer=null;
let gasHeld=false,steerHeld=new Map(),heldEpoch=0;
function syncDriveHeld(){manualDir=[...steerHeld.values()].at(-1)||0;touchGas=mode==='touch'&&(gasHeld||steerHeld.size>0);}
function resetDriveHeld(){heldEpoch++;gasHeld=false;steerHeld.clear();touchGas=false;manualDir=0;document.querySelectorAll('.steer.pressed,.gas.pressed').forEach(el=>el.classList.remove('pressed'));}
let trialCar=-1;
let uiScreen='lobby',viewedCar=progress.selected,initialView=innerWidth<innerHeight?2:0,lobbyAngle=.985,showroomDrag=null,showroomMoved=0,starting=false,settingsOpen=false;
try{let opts=JSON.parse(localStorage.getItem('dao-ui-v6')||'{}');if(opts.mode==='touch'||opts.mode==='mic')mode=opts.mode;micSensitivity=clamp(Number(opts.sensitivity)||1,.5,1.8);power=clamp(Number(opts.power)||.32,.08,1);level=clamp(Math.floor(Number(opts.level)||0),0,levels.length-1);if([0,1,2].includes(opts.view))initialView=opts.view;}catch{}
function saveUI(){try{localStorage.setItem('dao-ui-v6',JSON.stringify({mode,sensitivity:micSensitivity,power,level,view:initialView}));}catch{}}
let gear='R',voiceDir=0,voiceModel=null,cal=null,voiceTest=false,featureAt=0,featureNode=null,featureActive=false,earlyCandidate=null,earlyCount=0,earlyApplied=null,lastVoice='方向待命',limitNotified=0,rtVoice=null,rtModel=null,rtReceived=-Infinity,rawVoice=false,rtPhase='quiet',rawQuietAt=-Infinity,workletCutoff=-Infinity;
try{let model=JSON.parse(localStorage.getItem('dao-voice-v2')||'null');if(validModel(model))voiceModel=model;}catch{}
function setGear(g,clear=true){gear=g==='D'?'D':'R';if(clear)voiceDir=0;for(let v of ['R','D']){let el=$('gear'+v);el.classList.toggle('active',v===gear);el.setAttribute('aria-pressed',String(v===gear));}$('gearHint').textContent=gear==='D'?'发声前进':'发声倒车';$('gas').innerHTML=gear==='D'?'进！<small>按住前进</small>':'倒！<small>按住倒车</small>';}
function clearDirection(){steerHeld.clear();syncDriveHeld();resetVoiceSegment();voiceDir=0;speechDir=0;speechUntil=0;manualDir=0;notify('方向回正',650);refreshHud();}
function applyVoice(id,preview=false,latency=null){const label=COMMANDS.find(x=>x.id===id)?.word;if(!label)return;
 if(preview){lastVoice=id==='other'?'普通发声 · 直行':'识别：「'+label+'」'+(Number.isFinite(latency)?' · '+Math.round(latency)+'ms':'');if($('voiceStatus'))$('voiceStatus').textContent=lastVoice;return;}
 if(!running||paused||modalType||s.status!=='running')return;
 if(id==='left'||id==='right')voiceDir=id==='left'?-1:1;else voiceDir=0;
 if(id==='reverse')setGear('R');if(id==='forward')setGear('D');
 lastVoice=id==='other'?'普通发声 · 直行':'实时：'+label;if(id!=='other')notify(lastVoice,600);if($('speechstatus'))$('speechstatus').textContent=lastVoice;
}
function ensureRealtime(){if(!voiceModel)return null;if(rtVoice&&rtModel===voiceModel)return rtVoice;
 rtModel=voiceModel;rtVoice=new RealtimeVoice(voiceModel,{
 start:()=>{voiceDir=0;rtPhase='listening';if(!voiceTest){$('toast').classList.remove('show');toastUntil=0;}if(s&&!voiceTest&&!paused&&!manualDir)s.steer=0;if($('speechstatus')&&!voiceTest)$('speechstatus').textContent='正在听当前声令…';},
 quiet:()=>{voiceDir=0;rtPhase='quiet';if(!voiceTest&&$('speechstatus'))$('speechstatus').textContent='已释放 · 待下一条';if(s&&!voiceTest&&!paused&&!manualDir)s.steer=0;},
 command:e=>{applyVoice(e.id,voiceTest,e.latency);},
 end:()=>{voiceDir=0;rtPhase='quiet';},
 final:e=>{if(!e.id){if(voiceTest&&$('voiceStatus'))$('voiceStatus').textContent=e.reason==='other'?'普通发声 · 直行':'未确定，请自然地再说一遍';return;}
   if(voiceTest){if($('voiceStatus'))$('voiceStatus').textContent='识别：「'+COMMANDS.find(x=>x.id===e.id)?.word+'」（完整读音）';return;}
   // Late results are only diagnostic; never adjust steering, gear or throttle.
   if($('speechstatus'))$('speechstatus').textContent='声令结束 · 无延续动作';
 }
 });return rtVoice;}
const segmenter=new Segmenter(frames=>{if(cal?.recording){cal.recording=false;let task=cal.tasks[cal.index];if(!task)return;(cal.samples[task.id]??=[]).push(frames);cal.index++;if(cal.index>=cal.tasks.length){let model=train(cal.samples);if(model&&validModel(model)){voiceModel=model;try{localStorage.setItem('dao-voice-v2',JSON.stringify(model));}catch{}cal=null;voiceTest=true;let bad=['left','right'].some(id=>model.quality[id]<.06);showVoicePanel(bad?'左右读音的样本较接近；先试说，必要时单独重录左右。':'训练完成，试说四种指令检验效果。');}else{cal=null;showVoicePanel('样本不足，请重新训练。');}}else showVoicePanel('录制成功，继续下一条。');}});
function wantsFeatures(){return !!(recording&&(cal?.recording||voiceTest||voiceModel&&!speechOn&&!paused&&running&&!modalType&&s?.status==='running'));}
function feedFeatures(f,rms,time){if(!wantsFeatures()||performance.now()<micCal)return;const loud=rms>Math.max(.008,baseline*1.4+.003);
 if(cal?.recording)segmenter.push(f,loud,time);else{rtReceived=performance.now();ensureRealtime()?.feed(f,loud,time);}
}
async function startFeatureWorklet(ctx,source,stream){try{if(!ctx.audioWorklet||!window.AudioWorkletNode)return;await ctx.audioWorklet.addModule('./voice-worklet.mjs');if(ctx!==audioContext||stream!==micStream)return;
 const node=new AudioWorkletNode(ctx,'dao-voice-features',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});const silent=ctx.createGain();silent.gain.value=0;source.connect(node);node.connect(silent);silent.connect(ctx.destination);node.port.onmessage=e=>{if(node!==featureNode)return;let {f,rms,time}=e.data;
 // Audio timestamps, not message-arrival time. A slow render thread can queue
 // frames; reject old commands instead of replaying them in the next utterance.
 let audioNow=ctx.currentTime*1000;if(time<workletCutoff||audioNow-time>95){if(!cal?.recording){rtVoice?.reset();voiceDir=0;rtReceived=-Infinity;}return;}feedFeatures(f,rms,time);};featureNode=node;featureActive=false;workletCutoff=-Infinity;resetVoiceSegment();
 }catch(e){console.warn('AudioWorklet unavailable; using local analyser fallback',e);}}
function resetVoiceSegment(){segmenter.reset();rtVoice?.reset();voiceDir=0;rtReceived=-Infinity;rawVoice=false;rawQuietAt=-Infinity;workletCutoff=-Infinity;rtPhase='quiet';earlyCandidate=null;earlyCount=0;earlyApplied=null;}
function closeVoicePanel(){cal=null;voiceTest=false;voiceDir=0;resetVoiceSegment();updateMicUI();resume();}
function startTraining(leftRight=false){stopSpeech();voiceTest=false;let subset=leftRight&&voiceModel?COMMANDS.filter(c=>['left','right'].includes(c.id)):COMMANDS;let samples=leftRight&&voiceModel?Object.fromEntries(Object.entries(voiceModel.templates).filter(([k])=>!['left','right'].includes(k))):{};cal={samples,index:0,tasks:subset.flatMap(c=>Array.from({length:c.count},(_,i)=>({...c,take:i+1}))),recording:false,deadline:0};resetVoiceSegment();showVoicePanel();}
function showVoicePanel(message=''){paused=true;if(s)s.v=0;let task=cal?.tasks[cal.index],total=cal?.tasks.length||12,done=cal?.index||0;let quality=voiceModel&&Object.entries(voiceModel.quality||{}).filter(([,gap])=>gap<.06).length;
 openModal('voice',`<div class="label">LOCAL VOICE · 本地声学匹配</div><h2>${task?'训练你的中文声令':voiceModel?'你的声音已训练':'让游戏听懂你的声令'}</h2><p>${task?'按下录制后自然说一次词语，停一下。不要刻意拉长。':voiceModel?'说“往左 / 往右 / 倒 / 前进”试验识别，练习时车不会移动。':'录几组你的读音，比较频谱、音色和声调的时间变化，不再依赖浏览器中文转写。'}</p>
 <div class="voice-card">${task?`<div class="voice-track"><i style="width:${done/total*100}%"></i></div><small>${done+1} / ${total} · 第 ${task.take} 次</small><div class="voice-word">${task.word}</div><small>${task.id==='other'?'负例：防止“停”被误判为方向':'保持自然音量，和游戏中一样说'}</small>`:`<div class="voice-word">${voiceModel?'试说声令':'往左 · 往右'}</div><div class="voice-steps">${COMMANDS.map(c=>`<b class="${voiceModel?'done':''}">${c.word}</b>`).join('')}</div>`}
 <div class="voice-meter"><i id="voiceMeter"></i></div><div id="voiceStatus" class="voice-status">${message||(task?'准备录制':voiceModel?(quality?'个别读音较接近；试说检查，必要时重训。':'已保存音色特征，可直接试说。'):'约 30 秒，一次训练，保存在本机。')}</div></div>
 ${task?`<button id="recordWord" class="cta">录制「${task.word}」</button>`:`<button id="trainVoice" class="cta">${voiceModel?'重新训练':'开始 12 次录制'}</button>`}
 <div class="voice-actions"><button id="voiceBack">${task?'取消训练':'返回'}</button>${!task?(voiceModel?'<button id="retrainLR">仅重录左右</button>':'')+'<button id="nativeVoice">手动转向备用</button>':''}</div>
 <p class="caption2">仅保存声音特征，不保存录音、不上传。每次发声只执行本次识别到的动作，声音一停立即回正刹车。说“倒”直行并挂 R，“前进”挂 D，其余声音是当前挡位直行油门。</p>`);
 if(task)$('recordWord').onclick=()=>{if(cal.recording)return;resetVoiceSegment();cal.recording=true;cal.deadline=performance.now()+5000;$('recordWord').disabled=true;$('recordWord').textContent='正在听…';$('voiceStatus').textContent='请现在说出「'+task.word+'」';};
 else{$('trainVoice').onclick=()=>startTraining(false);if($('retrainLR'))$('retrainLR').onclick=()=>startTraining(true);$('nativeVoice').onclick=()=>{closeVoicePanel();notify('可用下面左右按钮立即微调方向',1600);};}
 $('voiceBack').onclick=closeVoicePanel;
}
async function openVoice(){if(!micStream){await enableMic();if(!micStream)return;}stopSpeech();voiceTest=!!voiceModel;cal=null;resetVoiceSegment();showVoicePanel();}
function notify(msg,ms=1700){let t=$('toast');t.textContent=msg;t.classList.add('show');toastUntil=performance.now()+ms;if(uiScreen==='lobby')$('lobbyStatus').textContent=msg;if(settingsOpen)$('settingsFeedback').textContent=msg;}
// Keep the preview, the equipped car and the saved challenge distinct.
// Browsing a track changes the lighting and model immediately. Cancel restores both.
let trackOrigin=null,inspecting=false,orbiting=false,orbitSpeed=0,zoom=1,tilt=0,pinch=null;
const angleKeys=[...document.querySelectorAll('#angleBar [data-angle]')],studioTouches=new Map();
let highlighted=-2;
let studioTheme=null;
function studioLight(theme){
 studioTheme=theme;
 const actual=theme??levels[level].theme;
 const icon=['sun','moon','dusk'][actual],name=['晴天','夜景','日落'][actual];
 document.body.dataset.theme=actual;
 const button=$('studioLight');
 button.querySelector('use').setAttribute('href','#i-'+icon);
 button.querySelector('span').textContent=name;
 button.setAttribute('aria-label','切换赏车光线，当前'+name);
}
$('studioLight').onclick=()=>studioLight(((studioTheme??levels[level].theme)+1)%3);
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
const locations=['滨海驾考场','午夜豪车馆','日落物流港'];
const controlHints=['出声就走，闭嘴刹车。','按住就走，松开刹车。'];
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const two=n=>String(n).padStart(2,'0');
function lockLobby(){
 const locked=settingsOpen||trackOrigin!==null;
 document.body.dataset.panel=locked?(settingsOpen?'settings':'tracks'):'';
 for(const el of [$('lobbyUI'),document.querySelector('.header.lobby-only'),$('venue')])el.inert=locked;
 document.body.dataset.drawer=locked?'true':'false';
}
function setSettings(open,focus=true){
 settingsOpen=!!open&&uiScreen==='lobby'&&mode==='mic';
 $('settingsPanel').hidden=$('settingsScrim').hidden=!settingsOpen;
 $('voiceSettings').setAttribute('aria-expanded',String(settingsOpen));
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
function renderLevelList(){
 const list=$('levelSteps'),active=document.activeElement?.closest('[data-level]')?.dataset.level;
 list.innerHTML=levels.map((l,i)=>{
  let best=progress.best[i],passed=!!progress.cleared[i]||best>0,stamp=best?grade(best)+' · '+best:passed?'已通关':'未通关';
  return `<button class="map-btn ${i===level?'active':''}" data-level="${i}" data-cleared="${passed}" aria-pressed="${i===level}" aria-label="第 ${i+1} 关 ${l.name} · ${stamp}">
    <span class="map-num theme-${l.theme}">${two(i+1)}</span><span class="map-name">${l.name}<small>${locations[l.theme]}</small></span>
    <span class="map-best" aria-hidden="true">${stamp}</span>
   </button>`;
 }).join('');
 if(active!==undefined)list.querySelector('[data-level="'+active+'"]')?.focus({preventScroll:true});
}
function updateCoins(){
 $('coins').textContent=progress.coins;$('streakBadge').textContent='连胜 '+progress.streak;
 $('challenges').title='驾驶档案 · 已通关 '+progress.cleared.filter(Boolean).length+' / 6';
 renderLevelList();let d=daily();
 $('dailyText').textContent=levels[d.level].name;
 $('dailyReward').textContent=progress.daily===d.date?'已完成':'+80 R';
 $('dailyLobby').title='今日挑战 · '+levels[d.level].name+' · '+d.target+' 分';
}
function updateCarPanel(){
 const l=levels[level],truck=l.truck,c=cars[viewedCar],owned=progress.owned.includes(viewedCar),selected=progress.selected===viewedCar;
 document.body.dataset.theme=studioTheme??l.theme;$('lobbyUI').dataset.truck=String(truck);
 $('missionType').textContent=l.tag;
 $('missionNum').textContent=two(level+1);$('missionName').textContent=l.name;$('missionLoc').textContent=locations[l.theme];
 $('trackPicker').setAttribute('aria-label','切换关卡，当前第 '+(level+1)+' 关 '+l.name);
 $('missionBrief').textContent=stageBrief(l);
 $('slogan').textContent=controlHints[mode==='mic'?0:1];
 $('garageIndex').textContent=truck?'T':two(viewedCar+1);
 $('carName').textContent=truck?'专用半挂车':c.name;
 $('carSpec').textContent=truck?'铰接运输 · 固定车型':c.desc;
 $('carFlag').textContent=truck?'关卡指定':selected?'已装备':owned?'已拥有':'未解锁';
 $('carFlag').style.color=truck||owned?'#84f4ca':'#ffcd50';
 $('statSpeed').textContent=((truck?2.25:c.speed)*3.6).toFixed(1)+' km/h';
 $('statBrake').textContent=(truck?5.2:c.brake).toFixed(1)+' m/s²';
 $('statSteer').textContent=Math.round((truck?.52:c.steer)*180/Math.PI)+'°';
 const focusedCar=document.activeElement?.closest('[data-car]')?.dataset.car;
 $('carSlots').innerHTML=cars.map((v,i)=>`<button class="car-slot ${!truck&&i===viewedCar?'active':''}" data-car="${i}" title="${v.name} · ${progress.owned.includes(i)?'已拥有':v.price+' R'}" aria-pressed="${!truck&&i===viewedCar}" aria-label="${v.name}${progress.owned.includes(i)?' 已拥有':' 未解锁'}" ${truck?'disabled':''}><i class="swatch" style="background:#${v.color.toString(16).padStart(6,'0')}"></i>${progress.owned.includes(i)?'':'<span class="lock" aria-hidden="true"><svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="5" width="8" height="6" rx="1.4"/><path d="M4 5V3a2 2 0 1 1 4 0v2"/></svg></span>'}</button>`).join('');
 if(focusedCar!==undefined&&!truck)$('carSlots').querySelector('[data-car="'+focusedCar+'"]')?.focus({preventScroll:true});
 $('carPrev').disabled=$('carNext').disabled=!!truck;
 let btn=$('carSelect');
 btn.textContent=truck?'本关固定车型':selected?'已装备':owned?'装备此车':progress.coins>=c.price?'解锁并装备 · '+c.price+' R':'还差 '+(c.price-progress.coins)+' R 解锁';
 btn.disabled=truck||selected||!owned&&progress.coins<c.price;
 btn.dataset.locked=String(!truck&&!owned);btn.setAttribute('aria-label',btn.textContent);
 const locked=!truck&&!owned;
 $('startGame').disabled=starting||!renderer;
 $('startGame').dataset.locked=String(locked);
 $('startGame').querySelector('span').textContent=starting?'正在准备':!renderer?'需要 WebGL':locked?'免费试驾':'开始挑战';
 $('startHint').textContent=locked?'试驾不计入积分和纪录':(mode==='mic'?'声控挑战':'触控挑战')+' · '+l.name;
 $('initialViewName').textContent=['车外','座舱','跟车'][initialView];
 $('viewToggle').setAttribute('aria-label','切换初始视角，当前'+$('initialViewName').textContent);
 $('lobbyStatus').textContent=truck?'半挂关使用专用车辆':!owned?'试驾不计入积分和纪录':'进度仅保存本机';
}
function stageBrief(l){
 if(l===levels[0])return mode==='mic'?'倒到墙边，安静停稳 1.3 秒。注意，喊「停」也会加速！':'按住倒车，松开刹车。在墙前停稳 1.3 秒就能过关。';
 if(mode==='touch')return l.desc.replace('低声','轻按').replace('小声','轻按');
 return l.desc;
}
function previewCar(i){
 if(levels[level].truck||starting)return;
 viewedCar=(i+cars.length)%cars.length;document.querySelector('.drag-hint').classList.add('used');updateCarPanel();
 if(renderer)renderer.showroomDirty=true;
 if(!reduced())$('view').animate([{transform:'translateX(9px)'},{transform:'translateX(0)'}],{duration:255,easing:'cubic-bezier(.16,.8,.3,1)'});
}
function selectLobbyLevel(i){
 if(starting)return;
 level=clamp(i,0,levels.length-1);
 if(trackOrigin===null)saveUI();
 updateCoins();updateCarPanel();
}
function turntable(auto){
 orbiting=auto;orbitSpeed=0;
 $('autoOrbit').setAttribute('aria-pressed',String(auto));
 $('autoOrbit').lastChild.textContent=auto?' 暂停旋转':' 自动旋转';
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
 studioLight(open?levels[level].theme:null);
 releaseTurntable();setElevation(0);markView();
 turntable(false);setZoom(1);document.querySelector('.drag-hint').classList.add('used');
 $('carDetail').setAttribute('aria-label',open?'返回大厅':'查看车辆详情');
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
$('viewToggle').onclick=()=>{initialView=[2,0,1][initialView];saveUI();updateCarPanel();};
function setMode(m){resetDriveHeld();mode=m;document.body.dataset.mode=m;resetVoiceSegment();voiceDir=0;$('micmode').classList.toggle('active',m==='mic');$('touchmode').classList.toggle('active',m==='touch');$('micmode').setAttribute('aria-pressed',String(m==='mic'));$('touchmode').setAttribute('aria-pressed',String(m==='touch'));$('hint').textContent=m==='touch'?'松开油门刹车':'保持安静刹车';if(m==='touch')setSettings(false,false);$('micControls').hidden=m!=='mic';$('touchSetup').hidden=m!=='touch';$('touchControls').hidden=m!=='touch';$('gameMicControls').hidden=m!=='mic';$('gameInput').textContent=m==='mic'?'声控':'触控';if(m==='touch')disableMic();touchGas=false;manualDir=0;keyDir=0;saveUI();if(uiScreen==='lobby')updateCarPanel();}
function setScreen(name){setSettings(false,false);uiScreen=name;document.body.dataset.screen=name;document.body.dataset.replay='false';if(renderer)renderer.viewDirty=true;}
function showLobby(){studioTheme=null;trialCar=-1;delete document.body.dataset.trial;inspecting=false;document.body.dataset.inspect='false';releaseTurntable();setElevation(0);turntable(false);setZoom(1);resetDriveHeld();running=false;paused=false;replay=null;touchGas=false;manualDir=0;keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;cal=null;voiceTest=false;resetVoiceSegment();if(s)s.v=0;$('skipReplay').hidden=true;setScreen('lobby');hideModal();viewedCar=progress.selected;showroomDrag=null;updateCoins();updateCarPanel();$('toast').classList.remove('show');toastUntil=0;}
async function enterFromLobby(){if(starting||!renderer||uiScreen!=='lobby'||inspecting||settingsOpen||trackOrigin!==null||modalType)return;const truck=levels[level].truck;
 trialCar=!truck&&!progress.owned.includes(viewedCar)?viewedCar:-1;
 starting=true;updateCarPanel();
 if(!truck&&trialCar<0){progress.selected=viewedCar;save();}
 let fallback=false;if(mode==='mic'&&!micStream){await enableMic();if(!micStream){setMode('touch');fallback=true;}}
 if(uiScreen!=='lobby'){starting=false;trialCar=-1;return;}
 starting=false;setView(initialView,false);newGame(level);if(fallback)notify('麦克风不可用，已切换触控',2000);
}
function newGame(i=level,start=true){resetDriveHeld();if(start&&document.activeElement?.tagName==="BUTTON")document.activeElement.blur();if(start)setScreen('play');joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;$('replayHUD').hidden=$('skipReplay').hidden=true;level=clamp(i,0,levels.length-1);s=state(level,trialCar<0?progress.selected:trialCar);s.trial=trialCar>=0;
 document.body.dataset.trial=String(s.trial);setGear('R');voiceDir=0;resetVoiceSegment();s.dist=clearance(s);s.entryDistance=s.dist;
 document.querySelector('.goalTrack .zone').style.width=(s.level.tol/s.entryDistance*100)+'%';
 $('nearTarget').textContent='S 级目标 ≤ '+Math.floor(s.level.tol*20)+' cm';
 running=start;paused=false;replay=null;resultTimer=0;resultPaid=false;touchGas=false;manualDir=0;keyDir=0;shoutTill=0;speechDir=0;speechUntil=0;keys.clear();$('stageTag').textContent=['滨海驾考场','午夜豪车馆','日落物流港'][s.level.theme]+' · '+s.level.tag;document.body.dataset.theme=s.level.theme;$('stageName').textContent=s.trial?'试驾 · '+s.car.name:s.level.name;updateCoins();$('impact').classList.remove('hit');$('quietstrip').classList.remove('show');if(renderer&&start){renderer.setLevel(s);renderer.restoreStage();}if(start){saveUI();hideModal();notify(s.trial?'免费试驾 · 不消耗积分，不计入纪录':stageBrief(s.level),2450);}refreshHud();}
function openModal(type,html){setSettings(false,false);resetDriveHeld();$('toast').classList.remove('show');toastUntil=0;document.body.dataset.replay='false';modal.dataset.type=type;if(type!=='voice')resetVoiceSegment();$('replayHUD').hidden=true;modalType=type;overlay.classList.remove('hidden');modal.innerHTML=html;app.inert=true;modal.scrollTop=0;modal.setAttribute('aria-label',modal.querySelector('h2')?.textContent||'驾驶辅助');modal.focus({preventScroll:true});touchGas=false;manualDir=0;keyDir=0;keys.clear();}
function hideModal(){
 if(renderer&&renderer.finished){renderer.finished=false;renderer.viewDirty=true;}
 delete document.body.dataset.finish;
 app.inert=false;modalType='';modal.dataset.type='';overlay.classList.add('hidden');}
function help(){
 paused=true;
 const touch=mode==='touch',inLobby=uiScreen==='lobby';
 const tips=touch?[
  ['控制油门','按住「倒」开始移动，松开刹车。拖动力度滑杆可以慢慢挪车。'],
  ['转向调位','按住左右键边走边转。方向不合适时，切 D 挡前进调直，再切回 R 挡。'],
  ['小心「喊停」','点它会模拟喊出声音，车会突然加速。']
 ]:[
  ['控制油门','先安静 1 秒校准麦克风。发声移动，音量越大越快，安静刹车。喊「停」也会加速。'],
  ['调整方向','按住左微调或右微调，同时发声。也能在声控设置中训练「往左」「往右」。'],
  ['前进与倒车','R 挡倒车，D 挡前进。训练后说「倒」或「前进」可换挡并回正。']
 ];
 tips.push(['停稳得分','挂 R 挡在停车区内停稳 1.3 秒，车尾越贴墙得分越高。注意避开车辆、护栏和指挥员。']);
 openModal('help',`<div class="label">DRIVER GUIDE</div><h2>${touch?'触控':'声控'}倒车指南</h2>
  <p>跟车视角能看到车尾的预计轨迹，座舱里有实时倒车影像。</p>
  <div class="rule">${tips.map(([key,detail])=>'<div><b>'+key+'</b><span>'+detail+'</span></div>').join('')}</div>
  <p class="caption2">方向键驾驶，C 切视角，R 重来。车外用 WASD 或摇杆移动指挥员，拖动转头，空格跳跃。</p>
  <button class="cta" id="resume">${inLobby?'返回大厅':'回到驾驶'}</button>`);
 $('resume').onclick=resume;
}
function resume(){paused=false;hideModal();if(uiScreen==='lobby')updateCarPanel();}
function pause(){if(!running||s.status!=='running'){return;}paused=true;s.v=0;openModal('pause',`<div class="label">PAUSED</div><h2>喘口气再来</h2><p>暂停期间车辆完全静止。</p><button class="cta" id="resume">继续倒车</button><button class="cta secondary" id="restart">重新挑战本关</button><button class="cta secondary" id="menu">玩法说明</button><button class="cta secondary" id="pauseLobby">回到大厅</button>`);$('resume').onclick=resume;$('restart').onclick=()=>newGame();$('menu').onclick=()=>help();$('pauseLobby').onclick=showLobby;}
function garage(){showLobby();}
function challengePanel(){if(s.status==='running'){paused=true;s.v=0;}let d=daily(),done=progress.daily===d.date,cleared=progress.cleared.filter(Boolean).length;
 openModal('challenges',`<button class="close" id="challengeClose" aria-label="关闭">×</button><div class="challenge-overview"><div class="label">DRIVER CHALLENGES</div><h2>你的驾驶档案</h2><div class="challengeSummary"><div><small>已通关</small><b>${cleared}/6</b></div><div><small>累计成功</small><b>${progress.wins}</b></div><div><small>最高连胜</small><b>${progress.bestStreak}</b></div></div>
 <div class="today"><div><span>今日挑战 · ${done?'已完成':'未完成'}</span><h3>${levels[d.level].name}</h3><p>获得 ${d.target} 分 · 额外 +${d.reward} R</p></div><button id="dailyGo" class="cta">${done?'再挑战':'去挑战'}</button></div></div><div class="challenge-details"><div class="label">DRIVER MEDALS · 成就</div>
 <div class="medalList">${medals.map(m=>{let val=Math.min(m.goal,m.val()),ok=progress.medals.includes(m.id);return `<div class="medalRow"><i>${ok?'✓':'◇'}</i><div><b>${m.title}</b><small>${m.desc}</small><div class="medalTrack"><em style="width:${val/m.goal*100}%"></em></div></div><span>${ok?'已领取':val+'/'+m.goal}<small>+${m.reward} R</small></span></div>`}).join('')}</div>
 <button class="cta secondary" id="challengeBack">返回大厅</button><p class="caption2">成绩与奖励仅保存本机，无需登录。连续成功会获得额外 R 积分。</p></div>`);
 $('dailyGo').onclick=()=>{showLobby();selectLobbyLevel(d.level);};$('challengeClose').onclick=$('challengeBack').onclick=showLobby;}
function showLevel(i){if(uiScreen==='lobby'){selectLobbyLevel(i);return;}if(i===level&&!paused&&running)return;newGame(i);}
async function enableMic(){if(micStream){disableMic();return;}setMode('mic');let ticket=++audioRequest;micStatus='正在请求权限';updateMicUI();if(!navigator.mediaDevices?.getUserMedia){micStatus='此浏览器不支持麦克风';updateMicUI();notify('请用 HTTPS 浏览器或触控模式');return;}
 try{let stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false,channelCount:1}});if(ticket!==audioRequest||mode!=='mic'){stream.getTracks().forEach(t=>t.stop());return;}micStream=stream;let Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw new Error('AudioContext unavailable');audioContext=new Audio();await audioContext.resume();let source=audioContext.createMediaStreamSource(stream);analyser=audioContext.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=0;source.connect(analyser);buffer=new Float32Array(analyser.fftSize);micCal=performance.now()+1050;baseline=.005;micLevel=0;recording=true;startFeatureWorklet(audioContext,source,stream);micStatus='校准环境音 · 请安静';updateMicUI();notify('先闭嘴1秒，校准环境音',1500);for(let t of stream.getTracks())t.onended=()=>{if(micStream===stream){disableMic();micStatus='麦克风已断开';updateMicUI();}};}
 catch(e){disableMic();micStatus=e.name==='NotAllowedError'?'麦克风权限未授权':'麦克风暂不可用';updateMicUI();notify('无法开启麦克风，可先试触控模式',2500);}
}
function disableMic(){audioRequest++;recording=false;resetVoiceSegment();voiceDir=0;featureNode=null;featureActive=false;try{micStream?.getTracks().forEach(t=>t.stop());audioContext?.close().catch(()=>{});}catch{}micStream=null;audioContext=null;analyser=null;buffer=null;micCal=0;volume=0;micLevel=0;peak=0;micStatus='等待开启';stopSpeech();updateMicUI();}
function updateMicUI(){if(!$('mic'))return;$('gameMic').classList.toggle('running',!!micStream);$('gameMicText').textContent=micStream?'麦克风开启':'开启麦克风';$('mic').classList.toggle('running',!!micStream);$('voiceSettings').classList.toggle('running',!!micStream);$('mictext').textContent=micStream?'关闭麦克风':'开启麦克风';$('micdesc').textContent=micStream?'声音已接入 · 本机分析':'发声移动，闭嘴刹车';$('volstatus').textContent=micStatus;$('speechstatus').textContent=speechOn?'手动转向备用':voiceModel?'本机声令已训练':'本机识别 · 未训练';$('enableSpeech').textContent=voiceModel?'声令设置 / 测试':'训练中文声令';$('enableSpeech').classList.toggle('on',!!voiceModel||speechOn);}
function stopSpeech(){speechOn=false;speechDir=0;speechUntil=0;try{recognizer?.abort();}catch{}recognizer=null;if($('enableSpeech')) updateMicUI();}
function readVolume(now,dt){if(!analyser||!buffer||!recording){rawVoice=false;micLevel=0;return 0;}analyser.getFloatTimeDomainData(buffer);let sum=0;for(let i=0;i<buffer.length;i++)sum+=buffer[i]*buffer[i];let rms=Math.sqrt(sum/buffer.length);if(now<micCal){rawVoice=false;baseline=Math.max(baseline,rms);micLevel=0;return 0;}if(micStatus.startsWith('校准')){micStatus='安静 · 已校准';updateMicUI();baseline=clamp(baseline,.004,.055);}let floor=Math.max(.008,baseline*1.4+.003);const isLoud=rms>floor,wasLoud=rawVoice;rawVoice=isLoud;
 if(!isLoud&&wasLoud){rawQuietAt=now;if(!voiceTest&&!cal?.recording){voiceDir=0;if(s&&!manualDir)s.steer=0;}}
 // The analyser is an independent last-line mute gate. A new rising edge
 // after silence must not pick up a queued earlier steering result.
 if(isLoud&&!wasLoud&&now-rawQuietAt>=25&&rtVoice?.command){
   rtVoice.reset();voiceDir=0;rtReceived=-Infinity;
   if(featureNode)workletCutoff=audioContext.currentTime*1000-24;
 }
 let want=wantsFeatures();if(featureNode){if(featureActive!==want){featureActive=want;featureNode.port.postMessage({active:want});}}else if(want&&now-featureAt>=18){
 featureAt=now;let f=feature(buffer,audioContext.sampleRate)||Array(14).fill(0);feedFeatures(f,rms,now);
 }
 if(cal?.recording&&now>cal.deadline){cal.recording=false;resetVoiceSegment();showVoicePanel('没听到完整词语，再录一次。');}
 let actual=clamp((rms-floor)/(.17/micSensitivity),0,1);actual=actual>0?Math.pow(actual,.58):0;micLevel+=(actual-micLevel)*Math.min(1,dt*(actual>micLevel?26:36));if(micLevel<.014)micLevel=0;peak=Math.max(micLevel,peak*Math.exp(-dt*3));if($('voiceMeter'))$('voiceMeter').style.width=Math.round(micLevel*100)+'%';return rawVoice?actual:0;}
function held(el,down,up){let active=null,epoch=-1;const ondown=e=>{if(epoch!==heldEpoch)active=null;if(el.disabled||active!==null)return;epoch=heldEpoch;active=e.pointerId;e.preventDefault();try{el.setPointerCapture(e.pointerId);}catch{}el.classList.add('pressed');down(e);};const onup=e=>{if(active!==e.pointerId)return;active=null;el.classList.remove('pressed');if(epoch===heldEpoch)up(e);};el.addEventListener('pointerdown',ondown);for(let v of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(v,onup);}
held($('gas'),()=>{gasHeld=true;syncDriveHeld();},()=>{gasHeld=false;syncDriveHeld();});
for(let el of document.querySelectorAll('.steer'))held(el,()=>{steerHeld.delete(el);steerHeld.set(el,+el.dataset.dir);syncDriveHeld();},()=>{steerHeld.delete(el);syncDriveHeld();});
$('power').oninput=()=>{power=+$('power').value/100;$('powertext').textContent=Math.round(power*100)+'%';saveUI();};$('stopShout').onclick=()=>{shoutTill=performance.now()+410;manualDir=0;notify('停——！你又踩油门了',900);};$('sensitivity').oninput=()=>{micSensitivity=+$('sensitivity').value/100;$('sensvalue').textContent=$('sensitivity').value+'%';saveUI();};$('calibrate').onclick=()=>{if(!micStream){notify('请先开启麦克风');return;}micCal=performance.now()+1100;baseline=.005;micLevel=0;micStatus='校准环境音 · 请安静';updateMicUI();notify('安静1秒，校准环境音');};$('mic').onclick=enableMic;$('voiceSettings').onclick=()=>setSettings(!settingsOpen);$('settingsClose').onclick=$('settingsScrim').onclick=()=>setSettings(false);$('enableSpeech').onclick=openVoice;$('gearR').onclick=()=>{resetVoiceSegment();setGear('R');};$('gearD').onclick=()=>{resetVoiceSegment();setGear('D');};$('centerSteer').onclick=clearDirection;$('micmode').onclick=()=>setMode('mic');$('touchmode').onclick=()=>setMode('touch');$('help').onclick=$('lobbyHelp').onclick=()=>help();$('home').onclick=showLobby;$('pause').onclick=pause;$('reset').onclick=()=>newGame();function setView(n,announce=true){
 if(!renderer)return;
 if(uiScreen==="play"&&document.activeElement?.tagName==="BUTTON")document.activeElement.blur();resetDriveHeld();keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;
 renderer.camMode=n;$('venue').dataset.view=['outside','cockpit','follow'][n];
 ['cameraOutside','cameraDriver','cameraFollow'].forEach((id,index)=>{
  $(id).classList.toggle('active',index===n);$(id).setAttribute('aria-pressed',String(index===n));
 });
 renderer.viewDirty=true;if(announce)notify(['车外指挥 · 拖动画面转头','驾驶舱 · 实时倒车影像','跟车 · 同时观察车身和车位'][n],900);
}
$('cameraFollow').onclick=()=>setView(2);
$('cameraOutside').onclick=()=>setView(0);$('cameraDriver').onclick=()=>setView(1);$('challenges').onclick=challengePanel;$('levelSteps').onclick=e=>{let i=e.target.closest('[data-level]')?.dataset.level;if(i!==undefined)showLevel(+i);};
$('gameMic').onclick=enableMic;$('gameInput').onclick=async()=>{if(mode==='mic'){setMode('touch');notify('触控模式');}else{setMode('mic');if(!micStream)await enableMic();if(!micStream){setMode('touch');notify('麦克风不可用，仍使用触控');}}};
$('carPrev').onclick=()=>previewCar(viewedCar-1);$('carNext').onclick=()=>previewCar(viewedCar+1);
$('carSlots').onclick=e=>{let i=e.target.closest('[data-car]')?.dataset.car;if(i!==undefined&&!levels[level].truck)previewCar(+i);};
$('carSelect').onclick=()=>{let c=cars[viewedCar];if(levels[level].truck)return;if(!progress.owned.includes(viewedCar)){if(progress.coins<c.price)return;progress.coins-=c.price;progress.owned.push(viewedCar);}progress.selected=viewedCar;save();updateCoins();updateCarPanel();notify('已装备 '+c.name,1000);};
$('dailyLobby').onclick=()=>{selectLobbyLevel(daily().level);notify('已选择今日挑战',1100);};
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
  const controls=[...target.querySelectorAll('button:enabled,input:enabled')].filter(el=>el.getClientRects().length);
  if(!controls.length)return;
  if(e.shiftKey&&(document.activeElement===controls[0]||document.activeElement===target)){e.preventDefault();controls.at(-1).focus();}
  else if(!e.shiftKey&&document.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}
  return;
 }
 if(form&&!escape)return;
 if(modalType){
  if(!escape||e.repeat)return;
  e.preventDefault();
  if(modalType==='voice')closeVoicePanel();else if(modalType==='result'||modalType==='challenges')showLobby();else resume();
  return;
 }
 if(uiScreen==='lobby'){
  if(starting)return;
  if(settingsOpen){if(escape){e.preventDefault();setSettings(false);}return;}
  if(trackOrigin!==null){
   if(escape){e.preventDefault();tracks(false);}
   else if(k==='ArrowUp'||k==='ArrowDown'){e.preventDefault();selectLobbyLevel((level+(k==='ArrowUp'?5:1))%6);$('levelSteps').querySelector('.active')?.focus();}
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
  else if(!inspecting&&(k==='ArrowUp'||k==='ArrowDown')){e.preventDefault();if(!e.repeat)selectLobbyLevel((level+(k==='ArrowUp'?5:1))%6);}
  else if(k==='Enter'&&!button&&!e.repeat&&!inspecting){e.preventDefault();enterFromLobby();}
  return;
 }
 if(!['Space','ArrowLeft','ArrowRight','ArrowDown','ArrowUp','KeyW','KeyA','KeyD','KeyS','ShiftLeft','ShiftRight','Escape','KeyR','KeyC'].includes(k))return;
 if(k==='Space'&&button&&button.matches(':focus-visible'))return;
 e.preventDefault();
 if(e.repeat)return;
 if(replay){if(escape||k==='Space')skipReplay();return;}
 if(escape){pause();return;}
 if(k==='KeyR'){newGame();return;}
 if(k==='KeyC'){setView([2,0,1][renderer.camMode]);return;}
 if(k==='ArrowUp'||renderer?.camMode===1&&k==='KeyW')setGear('D');
 if(k==='ArrowDown'||renderer?.camMode===1&&k==='KeyS')setGear('R');
 keys.add(k);
}
window.addEventListener('keydown',onKey);
window.addEventListener('keyup',e=>keys.delete(e.code));window.addEventListener('blur',()=>{resetDriveHeld();keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;touchGas=false;manualDir=0;});document.addEventListener('visibilitychange',()=>{if(document.hidden){resetDriveHeld();keys.clear();joystick={x:0,y:0};jumpHeld=false;jumpQueued=false;lookDX=lookDY=0;touchGas=false;manualDir=0;if(s?.status==='running'&&running){paused=true;s.v=0;pause();}if(micStream)disableMic();}});window.addEventListener('pagehide',disableMic);
function inputs(now,dt){let v=readVolume(now,dt);let driver=renderer?.camMode===1,left=keys.has('ArrowLeft')||driver&&keys.has('KeyA'),right=keys.has('ArrowRight')||driver&&keys.has('KeyD'),kbGas=keys.has('ArrowDown')||keys.has('ArrowUp')||driver&&(keys.has('Space')||keys.has('KeyS')||keys.has('KeyW'));keyDir=(right?1:0)-(left?1:0);let keyActive=kbGas||keyDir!==0;let simulateShout=now<shoutTill;
 if(paused||!running||s.status!=='running')return {volume:0,direction:0,gear};if(mode==='touch'||keyActive||simulateShout){let val=simulateShout?1:keys.has('ShiftLeft')||keys.has('ShiftRight')?1:power;let d=simulateShout?0:manualDir||keyDir;return {volume:simulateShout||touchGas||keyActive?val:0,direction:d,steerPower:val,gear};}
 if(manualDir){rtPhase='manual';return {volume:v,direction:manualDir,steerPower:v,gear};}
 if(voiceModel&&!speechOn&&recording){let rt=ensureRealtime(),m=rt.motor(v,rawVoice,rt.lastFrame,now-rtReceived<90,gear);
   voiceDir=m.direction;rtPhase=m.phase;return {...m,steerPower:v,gear};
 }
 voiceDir=0;rtPhase=rawVoice?'straight':'quiet';return {volume:v,direction:0,steerPower:v,gear,resetSteer:true};}
function refreshHud(a=s){
 const d=Math.max(0,a.dist??s.dist),pose=a===s?s:{...s,...a,t:a.th??s.t};
 const g=replay?a.gear:gear,dir=replay?(a.command==='left'?-1:a.command==='right'?1:0):manualDir||keyDir||voiceDir;
 const behind=d<=s.level.tol,closing=a.v>.02&&g==='R';
 const braking=closing?a.v*a.v/(2*(s.level.truck?5.2:s.car.brake)):0;
 const danger=closing&&d<=braking+.04;
 const speed=Math.abs(a.v)*3.6;
 $('distance').textContent=d>=1?d.toFixed(2):d<.1&&d>0?(d*100).toFixed(1):Math.round(d*100);
 $('unit').textContent=d>=1?'m':'cm';
 $('distance').style.color=danger?'#ff906e':behind?'#d7fd66':'#f4f3e8';
 $('speed').firstChild.nodeValue=speed.toFixed(1)+' ';
 $('alignmeter').hidden=s.levelIndex===0;
 if(s.levelIndex>0){
  const b=boxes(pose).at(-1),tx=b.x-Math.sin(b.h)*b.l*.5,m=Math.round(Math.abs(tx)*100);
  $('alignmeter').textContent=s.level.truck?'挂车角 '+Math.round(Math.abs(pose.h-pose.t)*180/Math.PI)+'°':m===0?'车尾居中':'车尾'+(tx>0?'偏右':'偏左')+' '+m+' cm';
 }
 $('direction').textContent=(g==='D'?'D 前进':'R 倒车')+' / '+(dir<0?'左':dir>0?'右':'正');
 $('goalfill').style.width=(clamp(1-d/s.entryDistance,0,1)*100).toFixed(1)+'%';
 const predScore=behind&&isParked(pose)?score(pose):0;
 $('liveGrade').textContent=predScore>0?'预估 '+grade(predScore)+' · '+predScore+'分':s.trial?'自由试驾':progress.best[level]?'最佳 '+progress.best[level]+'分':'尚无纪录';
 $('liveGrade').classList.toggle('hot',predScore>=800);
 const stop=mode==='touch'?'松开油门':'停止发声';
 const closeNow=closing&&d-braking<=s.level.tol;
 const tip=$('quietstrip');
 tip.classList.toggle('show',!replay&&s.status==='running'&&(s.quiet>0||closeNow||behind));
 tip.classList.toggle('danger',danger);
 if(s.quiet>0)$('quiettext').textContent='正在停稳  '+Math.max(0,1.3-s.quiet).toFixed(1)+' s';
 else if(g==='D')$('quiettext').textContent='停稳后切回 R 挡';
 else if(danger)$('quiettext').textContent='离墙过近 · '+stop;
 else if(!closing)$('quiettext').textContent='调整车身位置和角度';
 else $('quiettext').textContent=stop+' · 预计滑行 '+Math.ceil(100*braking)+' cm';
 $('quietfill').style.width=clamp(s.quiet/1.3,0,1)*100+'%';
 $('volval').textContent=Math.round(volume*100)+'%';
 $('volfill').style.width=Math.round(volume*100)+'%';
 const t=Math.floor(s.elapsed);
 $('record').textContent='REC · '+two(Math.floor(t/60))+':'+two(t%60);
}
function wave(){let c=$('wave'),g=c.getContext('2d');g.clearRect(0,0,c.width,c.height);waveData.copyWithin(0,1);waveData[waveData.length-1]=volume;g.strokeStyle='#344b40';g.lineWidth=1;g.beginPath();g.moveTo(0,c.height/2);g.lineTo(c.width,c.height/2);g.stroke();if(buffer&&micStream&&!replay&&mode==='mic'){g.strokeStyle='#d5f68c';g.lineWidth=1.35;g.beginPath();for(let i=0;i<c.width;i++){let k=Math.floor(i*(buffer.length-1)/(c.width-1));let y=c.height/2-clamp(buffer[k]*2.7,-.97,.97)*(c.height/2-2);i?g.lineTo(i,y):g.moveTo(i,y);}g.stroke();return;}let bw=c.width/waveData.length;for(let i=0;i<waveData.length;i++){let v=waveData[i];let h=3+v*(c.height-4)*(.6+.4*Math.sin(i*2.28)**2);g.fillStyle=v>.76?'#ff765c':v>.35?'#f0d36e':'#cfea80';g.globalAlpha=.3+.7*i/waveData.length;g.fillRect(i*bw,c.height/2-h/2,bw-1,h);}g.globalAlpha=1;}
function startResult(){if(resultPaid)return;resetDriveHeld();resultPaid=true;running=false;touchGas=false;keys.clear();manualDir=0;voiceDir=0;resetVoiceSegment();s.award=0;s.bonuses=[];s.newBest=false;
 if(s.trial){
  if(s.status==='parked')notify('试驾完成 · '+grade(s.score)+' 级',1350);
  else{$('impact').classList.add('hit');notify(s.hit,1200);}
 }else if(s.status==='parked'){
  progress.wins++;progress.streak++;progress.bestStreak=Math.max(progress.bestStreak,progress.streak);s.newBest=s.score>progress.best[level];progress.best[level]=Math.max(progress.best[level],s.score);progress.cleared[level]=true;
  let base=Math.max(10,Math.round(s.score/8)),streakBonus=Math.round(base*Math.min(.6,(progress.streak-1)*.12));s.award=base+streakBonus;if(streakBonus)s.bonuses.push('连胜奖励 +'+streakBonus+' R');
  let d=daily();if(d.level===level&&s.score>=d.target&&progress.daily!==d.date){progress.daily=d.date;s.award+=d.reward;s.bonuses.push('今日挑战 +'+d.reward+' R');}
  for(let m of medals)if(!progress.medals.includes(m.id)&&m.val()>=m.goal){progress.medals.push(m.id);s.award+=m.reward;s.bonuses.push(m.title+' +'+m.reward+' R');}
  progress.coins+=s.award;save();updateCoins();notify((s.newBest?'个人纪录！':'停车成功！')+' '+grade(s.score),1400);
 }else{progress.streak=0;save();updateCoins();$('impact').classList.add('hit');notify(s.hit,1400);try{navigator.vibrate?.(90)}catch{}}
 renderer?.burst(s,s.status==='parked');beginReplay(.35);}
function lastSeconds(){
 const end=s.history.at(-1)?.t??0;
 return s.history.filter(f=>f.t>=end-2.001);
}
function beginReplay(delay){
 document.body.dataset.replay='true';
 $('skipReplay').hidden=false;
 $('graphThrottle').textContent=mode==='mic'?'音量':'油门力度';
 const frames=lastSeconds();
 replay={elapsed:-delay,frames,duration:2.7};
}
function skipReplay(){if(!replay)return;replay=null;document.body.dataset.replay='false';$('skipReplay').hidden=true;finishModal();}
$('skipReplay').onclick=skipReplay;
const view=$('view');
view.addEventListener('wheel',e=>{if(!inspecting)return;e.preventDefault();setZoom(zoom-e.deltaY*.001);},{passive:false});
view.addEventListener('dblclick',()=>{if(uiScreen==='lobby'&&showroomMoved<5)inspectCar(!inspecting);});
function replayFrame(){if(!replay?.frames.length)return s;let f=replay.frames,time=f[0].t+clamp(replay.elapsed/1.25,0,f.at(-1).t-f[0].t);let i=f.findIndex(v=>v.t>=time);if(i<0)i=f.length-1;let b=f[i],a=f[Math.max(0,i-1)],k=b.t===a.t?0:(time-a.t)/(b.t-a.t);return {x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k,h:a.h+(b.h-a.h)*k,th:a.th+(b.th-a.th)*k,v:a.v+(b.v-a.v)*k,steer:a.steer+(b.steer-a.steer)*k,dist:a.dist+(b.dist-a.dist)*k,volume:a.volume+(b.volume-a.volume)*k,command:a.command,gear:a.gear,braking:a.braking,rt:time};}
function drawGraph(id,frames,playTime=null){const c=$(id);if(!c)return;let dpr=Math.min(devicePixelRatio,2),w=c.clientWidth||320,h=c.clientHeight||(id==='liveReplayGraph'?56:110);c.width=w*dpr;c.height=h*dpr;let g=c.getContext('2d');g.scale(dpr,dpr);g.fillStyle='#08172c66';g.fillRect(0,0,w,h);let left=5,right=w-5,top=7,bot=h-(id==='liveReplayGraph'?5:18);for(let i=0;i<4;i++){let y=top+i*(bot-top)/3;g.strokeStyle='#294360';g.beginPath();g.moveTo(left,y);g.lineTo(right,y);g.stroke();}if(!frames.length)return;let t0=frames[0].t,t1=frames.at(-1).t,maxD=Math.max(.6,...frames.map(f=>f.dist));function plot(key,color,max){g.strokeStyle=color;g.lineWidth=2;g.beginPath();frames.forEach((f,i)=>{let x=left+(f.t-t0)/Math.max(.01,t1-t0)*(right-left),y=bot-clamp(f[key]/max,0,1)*(bot-top);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();}plot('volume','#ffcf52',1);plot('dist','#65edd9',maxD);if(playTime!==null){let cursor=left+clamp((playTime-t0)/Math.max(.01,t1-t0),0,1)*(right-left);g.strokeStyle='#fff';g.lineWidth=1;g.beginPath();g.moveTo(cursor,top);g.lineTo(cursor,bot);g.stroke();}if(id!=='liveReplayGraph'){g.fillStyle='#a3bacf';g.font='10px system-ui';g.fillText('-2 秒',left,h-3);g.textAlign='right';g.fillText('结算',right,h-3);}}
function finishTips(win){
 if(win){
  const d=s.dist*100;
  if(s.score>=900)return '贴墙停稳，距离控制得漂亮。';
  const angle=(s.level.truck?s.t:s.h);
  if(Math.abs(angle)>.09)return '下一次试试把车身摆得更正，再贴近一点。';
  const target=s.score>=800?900:s.score>=650?800:s.score>=450?650:450;
  const delta=d-100*s.level.tol*(1-target/(1000*(1-Math.min(.25,Math.abs(angle)*.62))));
  return '保持这个角度，再靠近约 '+Math.max(1,Math.ceil(delta))+' cm 就有机会拿 '+grade(target)+'。';
 }
 if(s.hit.includes('指挥员'))return '先把指挥员移到车道外，再开始倒车。';
 if(s.hit.includes('折叠'))return '挂 D 挡前进，把牵引车和挂车拉直。';
 if(s.hit.includes('护栏'))return '先向前调直，再让车厢尾部对准卸货口。';
 if(s.hit.includes('豪车')||s.hit.includes('侧墙'))return '切到跟车视角，先挂 D 挡调整横向位置。';
 const d=Math.max(1,Math.ceil(100*s.v*s.v/(2*(s.level.truck?5.2:s.car.brake))));
 return (mode==='touch'?'松开油门':'停止发声')+'后还会滑行。按刚才的速度，至少要留 '+d+' cm。';
}
function repaintReview(){
 if(modalType==='result')drawGraph('replayGraph',lastSeconds());
}
window.addEventListener('resize',()=>requestAnimationFrame(repaintReview));
function finishModal(){
 const win=s.status==='parked',cm=Math.max(0,s.dist)*100,hasNext=win&&!s.trial&&level<levels.length-1;
 const badge=win?grade(s.score):'×',stage=(s.trial?'试驾 · '+s.car.name+'　':'')+two(level+1)+' / '+s.level.name;
 const title=win?(s.trial?'试驾完成':s.newBest?'新纪录！':'停车成功！'):s.hit||'未能停稳';
 const go=(id,word)=>'<button class="cta result-go" id="'+id+'">'+word+' <svg class="ico" aria-hidden="true"><use href="#i-next"/></svg></button>';
 const link=(id,icon,label)=>'<button id="'+id+'"><svg class="ico" aria-hidden="true"><use href="#i-'+icon+'"/></svg>'+label+'</button>';
 document.body.dataset.finish=win?'win':'lose';
 if(renderer){renderer.finished=true;renderer.viewDirty=true;}
 openModal('result',`
  <div class="report">
   <div class="record-stage"><i></i>${stage}</div>
   <div class="finish-head"><b class="letter-grade">${badge}</b><div><small>${win?(s.newBest?'PERSONAL BEST':'PARKING COMPLETE'):'COLLISION'}</small><h2>${title}</h2></div></div>
   <div class="final-values">
    <div><small>本次得分</small><strong>${win?s.score:0}</strong></div>
    <div><small>车尾距墙</small><strong>${cm<10&&cm>0?cm.toFixed(1):Math.round(cm)}<em> cm</em></strong></div>
    <div><small>${s.trial?'试驾用时':'积分奖励'}</small><strong>${s.trial?s.elapsed.toFixed(1):'+'+s.award}<em> ${s.trial?'s':'R'}</em></strong></div>
   </div>
   <p class="coach">${finishTips(win)}</p>
   ${s.bonuses?.length?'<p class="winnings">'+s.bonuses.join('　')+'</p>':''}
   <div class="last-run">
    <div class="legend"><b>最后 2 秒</b><span>离墙距离</span><em>${mode==='touch'?'油门力度':'音量'}</em></div>
    <canvas id="replayGraph" aria-label="最后两秒的距离与油门变化"></canvas>
   </div>
   <div class="record-numbers">${s.trial?'试驾不计入积分、连胜或通关纪录。':'本关最佳 '+progress.best[level]+' 分　 ·　连胜 '+progress.streak+'　 ·　余额 '+progress.coins+' R'}</div>
  </div>
  <div class="outcome-actions">
   <div class="finish-links">${link('goGarage','home','大厅')}${link('review','watch','回放')}${link('copy','copy','复制成绩')}</div>
   <div class="finish-advance">${hasNext?'<button class="retry" id="again">再来一次</button>'+go('next','下一关'):go('again','再来一次')}</div>
  </div>`);
 requestAnimationFrame(repaintReview);
 $('again').onclick=()=>newGame();
 $('goGarage').onclick=garage;
 $('copy').onclick=async()=>{
  let url=!location.hostname||location.hostname==='localhost'||location.hostname==='127.0.0.1'?'':' '+location.href;
  const line='《倒倒倒！停！》'+(s.trial?s.car.name+'试驾 · ':'')+s.level.name+' · '+(win?s.score+' 分，车尾距墙 '+cm.toFixed(1)+' 厘米！':s.hit+' 你来试试？')+url;
  const sender=$('copy');
  try{await navigator.clipboard.writeText(line);sender.textContent='已复制';}
  catch{sender.textContent='复制不可用';}
 };
 if($('next'))$('next').onclick=()=>newGame(level+1);
 $('review').onclick=()=>{hideModal();beginReplay(0);};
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
$('lobbyFullscreen').onclick=$('fullscreen').onclick=async()=>{try{if(document.fullscreenElement){await document.exitFullscreen();return;}await document.documentElement.requestFullscreen();await screen.orientation?.lock?.('landscape').catch(()=>{});}catch{notify('请横转手机，获得宽屏视角',1700);}};
function frame(now){requestAnimationFrame(frame);let dt=clamp((now-last)/1000,0,mode==='touch'?.20:.125);last=now;let input=inputs(now,dt);volume=input.volume;
 if(toastUntil&&now>toastUntil){$('toast').classList.remove('show');toastUntil=0;}
 if(uiScreen==='lobby'){volume=micLevel;if(!showroomDrag&&!modalType&&!settingsOpen&&trackOrigin===null){if(orbiting)lobbyAngle+=.364*dt;else if(Math.abs(orbitSpeed)>.008){lobbyAngle+=orbitSpeed*dt;orbitSpeed*=Math.exp(-dt*9);}}if(inspecting)markView();try{renderer?.drawShowroom(levels[level].truck?-1:viewedCar,dt,lobbyAngle,!!showroomDrag,studioTheme??levels[level].theme);}catch(e){console.error('Showroom render',e);renderer=null;$('view').innerHTML='<div class="error-ui">设备暂不支持 3D 预览，仍可选择车辆。</div>';}
 if(settingsOpen&&now-lastUI>50){lastUI=now;$('volval').textContent=Math.round(micLevel*100)+'%';$('volfill').style.width=Math.round(micLevel*100)+'%';if(micStream&&now>micCal)$('volstatus').textContent=micLevel>.015?'已校准 · 正在采集':'已校准 · 安静';else $('volstatus').textContent=micStatus;wave();}return;}
if(running&&!paused&&s.status==='running'){let remaining=dt,walking=walkerInput();while(remaining>0){let slice=Math.min(remaining,1/90);walkGuide(s,slice,walking);jumpQueued=false;walking.lookX=walking.lookY=0;step(s,slice,input);if(s.limit&&now-limitNotified>1800){limitNotified=now;notify('已到调位区边缘，请挂 R 倒车',1200);}remaining-=slice;if(s.status!=='running'){startResult();break;}}}else if(replay){replay.elapsed+=Math.min(.19,dt);if(replay.elapsed>=replay.duration){replay=null;document.body.dataset.replay='false';finishModal();}}
 if(toastUntil&&now>toastUntil){$('toast').classList.remove('show');toastUntil=0;}
 $('skipReplay').hidden=!replay;if(modalType==='result'&&!renderer?.viewDirty)return;let anim=replay&&replay.elapsed>=0?replayFrame():s;if(anim===s&&s.status!=='running')anim={...s,v:0};try{renderer?.draw(s,dt,anim);}catch(e){console.error(e);renderer=null;$('view').innerHTML='<div class="error-ui">3D 渲染已停止，请重新加载页面。</div>';}
 if(!modalType&&now-lastUI>50){lastUI=now;let replaying=!!replay&&replay.elapsed>=0;$('replayHUD').hidden=!replaying;if(replaying){volume=anim.volume??0;let remain=anim.rt===undefined?0:replay.frames.at(-1).t-anim.rt;$('replayclock').textContent='-'+Math.max(0,remain).toFixed(2)+' s';drawGraph('liveReplayGraph',replay.frames,anim.rt??0);}refreshHud(replaying?anim:s);$('gameVolFill').style.width=Math.round(volume*100)+'%';if(micStream&&mode==='mic')$('gameMicText').textContent=rtPhase==='listening'?'正在听指令':volume>.02?'发声中':'安静 · 刹车';} }
try{renderer=new ParkingRender($('view'));}catch(e){console.error('WebGL unavailable',e);$('view').innerHTML='<div class="error-ui">当前设备不支持 WebGL 3D 渲染。请使用 Chrome、Safari 或微信内置浏览器重新打开。</div>';}
newGame(level,false);$('venue').dataset.view='outside';$('sensitivity').value=Math.round(micSensitivity*100);$('sensvalue').textContent=$('sensitivity').value+'%';$('power').value=Math.round(power*100);$('powertext').textContent=$('power').value+'%';setMode(mode);showLobby();updateMicUI();$('boot').hidden=true;requestAnimationFrame(frame);
// Testable status; voice processing is entirely local, no remote transcription.
window.__parkingStatus=()=>({screen:uiScreen,settingsOpen,previewCar:viewedCar,lobbyAngle,inspecting,zoom,tilt,selected:progress.selected,initialView,sensitivity:micSensitivity,level,mode,trial:trialCar>=0,carIndex:s.carIndex,paused,running,modalType,micActive:!!micStream,worklet:!!featureNode,dist:s.dist,v:s.v,status:s.status,score:s.score,coins:progress.coins,owned:progress.owned.slice(),pos:[s.x,s.z,s.h,s.t],renderer:!!renderer,drawCalls:renderer?.renderer?.info?.render?.calls??0,view:['outside','cockpit','follow'][renderer?.camMode||0],gear,voiceDir,voiceTrained:!!voiceModel,voiceTraining:cal?.index??null,rtPhase,guide:{...s.guide},eyeHeight:1.60,voiceEpoch:rtVoice?.epoch??null});
