"""Opt-in browser regression. Requires Playwright and Chromium. No physical microphone.
Run python QA-voice-browser.py, or append --mobile, --english or --file.
"""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent

class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

# Only replace the input device. Commands must cross the game's actual
# AudioWorklet, classifier, control code, physics, and user-facing buttons.
INPUT = r"""
(() => {
 const qa = window.qa = {delay:[],drop:false,hit:null};
 navigator.mediaDevices.getUserMedia = async () => {
  const ctx=qa.ctx=new AudioContext({sampleRate:48000});
  await ctx.resume();
  qa.dest=ctx.createMediaStreamDestination();
  return qa.dest.stream;
 };
 const Native=window.AudioWorkletNode;
 window.AudioWorkletNode=class extends Native {
  constructor(ctx,name,opts){
   super(ctx,name,opts);
   if(name!=='dao-voice-features')return;
   qa.node=this;
   this.port.addEventListener('message',e=>{
    if(qa.drop){e.stopImmediatePropagation();return;}
    const m=e.data;
    if(m.hit&&m.hit.id!=='stop')qa.hit=m;
    if(m.state)qa.delay.push(Math.max(0,ctx.currentTime*1000-m.time));
   });
  }
 };
 qa.say=async ([id,gain])=>{
  const mod=location.protocol==='file:'?'parking/voice-samples.mjs':'./voice-samples.mjs';
  const {pronunciation}=await import(mod);
  const lang=window.__parkingStatus().pack;
  const pcm=pronunciation(lang,['left','right','reverse','forward','stop','ting'].indexOf(id));
  const ctx=qa.ctx,src=ctx.createBufferSource();
  src.buffer=ctx.createBuffer(1,pcm.length,16000);
  src.buffer.copyToChannel(pcm.map(v=>v*gain),0);
  src.connect(qa.dest);
  await new Promise(done=>{src.onended=done;src.start();});
 };
})();
"""

def run(p, url, lang, mobile):
    errors, events = [], []
    p.on("pageerror", lambda e: errors.append(str(e)))
    p.add_init_script(INPUT)
    p.set_default_timeout(15000)
    p.goto(url, wait_until="load", timeout=60000)
    p.wait_for_selector("#lessonGo")

    def status():
        return p.evaluate("window.__parkingStatus()")

    def press(selector):
        el = p.locator(selector)
        el.tap() if mobile else el.click()

    def until(expr, timeout=8500):
        p.wait_for_function("()=>{if(!window.__parkingStatus)return false;const a=__parkingStatus();return "+expr+"}", timeout=timeout)

    def silent():
        until("!a.rtCommand && !a.voiceDir && !a.steer && !a.v")
        p.wait_for_timeout(180)
        a=status()
        assert a["rtCommand"] is None and a["v"] == a["steer"] == 0

    def say(word, level=.43, preview=False):
        until("a.audioReady && (a.audioClock || a.modalType==='lesson')")
        before=status()["lastInstruction"]
        p.evaluate("args=>qa.say(args)",[word,level])
        expected='stop' if word=='ting' else word
        until("a.lastInstruction?.at>"+str(before["at"] if before else 0)+
              " && a.lastInstruction.id==="+json.dumps(expected), 2200)
        a=status()
        event=a["lastInstruction"]
        assert event["preview"] == preview
        if preview:
            assert not a["running"] and not a["v"] and not a["rtCommand"]
        elif expected == "stop":
            assert not a["rtCommand"] and not a["voiceDir"] and not a["steer"]
            assert 0 < abs(event["speedAfter"]) < abs(event["speedBefore"])
            silent()
        else:
            assert a["rtCommand"] == expected
        events.append((word,round(event["latency"]),event["deliveryMs"]))
        p.wait_for_timeout(280)
        return event

    a=status()
    assert a["locale"]==a["pack"]=="zh" and a["renderer"]
    if lang=="en":
        press("#lessonLang")
    assert status()["pack"]==lang
    assert p.locator("#lessonWords button").count()==5
    press('[data-sample="stop"]')
    p.wait_for_timeout(1350)
    press("#lessonGo")
    until("a.worklet && a.audioReady && !document.querySelector('#lessonGo').disabled")
    say("stop",preview=True)
    press("#lessonGo")
    until("a.running && !a.paused && a.audioClock && !a.modalType")
    p.wait_for_timeout(900)
    left=say("left",.22)
    p.wait_for_timeout(1400)
    a=status()
    assert a["rtCommand"]=="left" and a["steer"]>.01 and a["voiceDir"]==-1
    assert a["voiceStrength"]==left["strength"]
    say("right",.30)
    a=status()
    assert a["voiceDir"]==1 and a["steer"]<0
    say("stop")
    # Replaying the original decision and its timestamp must not restart motion.
    p.evaluate("qa.node.port.dispatchEvent(new MessageEvent('message',{data:qa.hit}))")
    silent()
    say("forward")
    until("a.v<-.15 && a.gear==='D' && a.steer===0")
    say("reverse",.28)
    until("a.v>.15 && a.gear==='R' && a.steer===0")
    say("ting" if lang=="zh" else "stop")
    powers=[]
    for level in (.16,.37,.86):
        press("#reset")
        until("a.running && a.audioClock")
        speak=say("left",level)
        a=status()
        powers.append([speak["strength"],abs(a["steer"]),abs(a["v"])])
        press("#centerSteer")
        silent()
    assert all(a<b<c for a,b,c in zip(*powers)),powers
    press("#reset")
    say("reverse")
    press("#pause")
    assert status()["paused"]
    press("#resume")
    silent()
    say("reverse")
    press("#gameMicControls [data-dir='1']")
    silent()
    say("left")
    p.keyboard.down("ArrowUp")
    p.wait_for_timeout(100)
    p.keyboard.up("ArrowUp")
    silent()
    press("#reset")
    say("reverse")
    p.evaluate("qa.node.context.suspend()")
    silent()
    p.evaluate("qa.node.context.resume()")
    silent()
    say("left")
    p.evaluate("qa.drop=true")
    silent()
    p.evaluate("qa.drop=false")
    silent()
    say("right")
    p.evaluate("window.dispatchEvent(new Event('blur'))")
    assert status()["paused"]
    press("#resume")
    silent()
    say("reverse")
    p.evaluate("qa.dest.stream.getAudioTracks()[0].stop()")
    silent()
    assert not status()["audioReady"]
    press("#gameInput")
    assert status()["mode"]=="touch"
    silent()
    press("#gameInput")
    until("a.worklet && a.audioReady && a.audioClock")
    press("#reset")
    say("reverse",.89)
    until("a.status==='crashed'",12000)
    assert status()["rtCommand"] is None
    until("a.modalType==='result'")
    # Retry through the result page. No direct writes to pose or saved progress.
    press("#again")
    until("a.running && a.audioClock")
    say("reverse",.24)
    until("a.v>.1 && a.dist<.27+.335*a.v+a.v*a.v/15",16000)
    say("stop")
    until("a.status==='parked' && a.modalType==='result'",16000)
    parked=status()
    assert parked["best"]>0 and parked["cleared"]==1 and parked["coins"]>0
    delay=sorted(p.evaluate("qa.delay"))
    p.reload()
    until("a.screen==='lobby' && a.renderer && !a.modalType")
    saved=status()
    assert saved["best"]==parked["best"] and saved["coins"]==parked["coins"]
    assert saved["locale"]==saved["pack"]==lang
    assert not saved["micActive"] and not saved["rtCommand"]
    assert not errors,errors
    return dict(best=saved["best"],clearance=round(parked["dist"],3),lang=lang,mobile=mobile,commands=len(events),events=events,
                power=[[round(n,4) for n in row] for row in powers],
                frames=len(delay),p50=round(delay[len(delay)//2],1),
                p95=round(delay[int(.95*len(delay))],1),max=round(delay[-1],1),
                source="Synthetic MediaStream, actual browser AudioWorklet")

def main():
    parser=argparse.ArgumentParser()
    for opt in ("file","mobile","english"):
        parser.add_argument("--"+opt,action="store_true")
    args=parser.parse_args()
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(Handler,directory=str(ROOT/"dist")))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        target=(ROOT/"倒倒倒停-V11.html").as_uri() if args.file else f"http://127.0.0.1:{server.server_port}/"
        with sync_playwright() as pw:
            b=pw.chromium.launch(headless=True,args=["--enable-gpu","--enable-webgl"])
            w,h=(390,844) if args.mobile else (1000,600)
            p=b.new_page(viewport=dict(width=w,height=h),has_touch=args.mobile,is_mobile=args.mobile)
            try:
                result=run(p,target,"en" if args.english else "zh",args.mobile)
                print(json.dumps(result))
            finally:
                b.close()
    finally:
        server.shutdown()
        server.server_close()

if __name__=="__main__":
    main()
