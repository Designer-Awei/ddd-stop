"""Reproduce the renderer audit via the same stage picker and controls as a player."""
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


SAMPLE = """async duration => {
 const gl=document.querySelector('#view canvas').getContext('webgl2');
 const status=window.__parkingStatus, t0=performance.now();
 const intervals=[],calls=[];
 let last;
 await new Promise(done=>requestAnimationFrame(function frame(){
   const now=performance.now();
   if(last!==undefined)intervals.push(now-last);
   last=now;
   calls.push(status().drawCalls);
   if(now-t0<duration||intervals.length<3)requestAnimationFrame(frame);else done();
 }));
 const a=status();
 intervals.sort((x,y)=>x-y);
 const pct=f=>+intervals[Math.floor(f*intervals.length)].toFixed(1);
 return {stage:a.stage,view:a.view,live:a.running,speed:a.v,draws:[Math.min(...calls),Math.max(...calls)],
   resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],frames:intervals.length,
   fps:+(1000*intervals.length/intervals.reduce((x,y)=>x+y)).toFixed(1),
   p50:pct(.5),p95:pct(.95),over50:intervals.filter(n=>n>50).length};
}"""


def exercise(browser, url, args):
    page = browser.new_page(viewport={"width": 844, "height": 390}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
    page.set_default_timeout(45000)
    failures = []
    page.on("pageerror", lambda e: failures.append(str(e)))
    page.on("console", lambda m: failures.append(m.text[:360]) if m.type == "error" else None)
    page.context.new_cdp_session(page).send("Emulation.setCPUThrottlingRate", {"rate": args.cpu})
    page.goto(url)
    page.wait_for_selector("#lessonSkip")

    def tap(element):
        page.locator("#" + element).tap()

    def sample(tag):
        page.wait_for_timeout(310)
        result = page.evaluate(SAMPLE, 1850)
        result.update(test=tag, cpu=args.cpu, chromium=browser.version)
        assert result["live"] and (tag != "drive" or result["speed"] > 0), result
        print(json.dumps(result), flush=True)

    assert page.evaluate("__parkingStatus().locale") == "zh"
    tap("lessonSkip")
    tap("touchmode")
    for stage in ([1, 2, 6] if not args.all else [1, 2, 6, 5, 4, 7, 3]):
        if stage != 1:
            tap("home")
        tap("trackPicker")
        page.locator("#stageJump").fill(str(stage))
        tap("jumpTo")
        tap("trackConfirm")
        tap("startGame")
        page.wait_for_function("id=>__parkingStatus().stage===id&&__parkingStatus().running", arg=str(stage))
        tap("cameraFollow")
        power = page.locator("#power")
        power.focus()
        page.keyboard.press("Home")
        page.keyboard.press("PageUp")
        power.blur()
        sample("stationary")
        page.keyboard.down("ArrowDown")
        try:
            sample("drive")
        finally:
            page.keyboard.up("ArrowDown")
        if stage == 6 or args.all:
            tap("cameraDriver")
            sample("cockpit")
            tap("cameraOutside")
            page.wait_for_timeout(420)
        assert not failures, failures
    page.close()


VIEWPORTS = [
    (320, 568), (360, 640), (375, 667), (390, 844), (412, 915), (480, 720),
    (600, 800), (768, 1024), (820, 1180), (568, 320), (640, 360), (740, 360),
    (812, 375), (844, 390), (915, 412), (960, 540), (1024, 576), (1366, 768),
    (1280, 800), (1920, 1080), (640, 480), (1024, 768), (800, 600), (667, 320),
]
# The projection uses the live game cameras, not a screenshot estimate.
# The observer only reads anchors. Gear changes go through touchscreen taps.
LAYOUT = """(checkFeed) => {
 const toBox=e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.right,b.bottom].map(Math.round)};
 const overlap=(a,b)=>[Math.min(a[2],b[2])-Math.max(a[0],b[0]),Math.min(a[3],b[3])-Math.max(a[1],b[1])];
 const W=innerWidth,H=innerHeight,issues=[],boxes=[];
 const list=document.querySelectorAll('.match-header button, #drivingHUD button, #power, .walk-controls button,#joystick');
 for(const el of list){
  const b=toBox(el),[l,t,r,d]=b,x=(l+r)/2,y=(t+d)/2;
  if(l===r||d===t)continue;
  const id=el.id||'steer'+el.dataset.dir;
  if(l<-1||t<-1||r>W+1||d>H+1)issues.push([id,'clipped',b]);
  const hit=document.elementFromPoint(x,y);
  if(!el.contains(hit))issues.push([id,'covered',b,hit?.id||hit?.className?.baseVal||hit?.tagName]);
  if((['stopShout','centerSteer'].includes(id)&&(r-l<48||d-t<35))||(id==='power'&&r-l<60)||
      (id.startsWith('steer')&&r-l<41))issues.push([id,'size',b]);
  for(const [name,box] of boxes){
   let [w,h]=overlap(b,box);
   if(w>3&&h>3)issues.push([name,id,w,h]);
  }
  boxes.push([id,b]);
 }
 const texts=['#rampCue strong','#stageName','#direction','#alignmeter','#liveGrade','#hint','#speed','.distance strong','#driveState','.caption .record'];
 for(const sel of texts){
  const el=document.querySelector(sel);
  if(!el||!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')continue;
  const b=toBox(el);
  for(const [name,box] of boxes){
   const [w,h]=overlap(b,box);if(w>5&&h>4)issues.push([name,sel,w,h]);
  }
  boxes.push([sel,b]);
 }
 if(checkFeed&&!window.__cab)issues.push(['camera','not ready']);
 if(checkFeed&&window.__cab){
  const {camera,screen,mirror}=__cab;
  const cx=innerWidth/2,cy=innerHeight/2;
  for(const [tag,obj,w,h] of [['rear feed',screen,.974,.60875],['mirror',mirror,.256,.064]]){
   if(!obj.visible)continue;
   const point=(x,y)=>obj.localToWorld(obj.position.clone().set(x,y,0)).project(camera);
   const a=point(-w*.5,h*.5+(tag==='mirror'?.31:0)),c=point(w*.5,-h*.5+(tag==='mirror'?.31:0));
   const b=[cx*(1+a.x),cy*(1-a.y),cx*(1+c.x),cy*(1-c.y)];
   for(const [name,box] of boxes){
    const [rw,rh]=overlap(b,box);
    if(rw>4&&rh>3)issues.push([name,tag,Math.round(rw),Math.round(rh)]);
   }
  }
 }
 return {issues,view:__parkingStatus().view,W,H,mode:__parkingStatus().mode};
}"""


def check_layout(browser, url, english):
    page = browser.new_page(viewport={"width": 844, "height": 390}, device_scale_factor=1,
                            is_mobile=True, has_touch=True)
    page.set_default_timeout(30000)
    errors, checks = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text[:360]) if m.type == "error" else None)
    page.goto(url)
    page.wait_for_selector("#lessonSkip")
    page.evaluate("""async()=>{
      const C=(await import('./cockpit.mjs')).Cockpit,pose=C.prototype.pose;
      C.prototype.pose=function(...args){
        window.__cab={camera:this.cabinCam,screen:this.screen,mirror:this.mirror};
        return pose.apply(this,args);
      };
    }""")

    def tap(element):
        page.locator("#" + element).tap()

    if english:
        tap("lessonLang")
    tap("lessonSkip")
    tap("touchmode")
    tap("trackPicker")
    page.locator("#stageJump").fill("6")
    tap("jumpTo")
    tap("trackConfirm")
    tap("startGame")
    page.wait_for_function("()=>__parkingStatus().stage==='6'&&__parkingStatus().running")
    for mode in ("touch", "mic"):
        if mode == "mic":
            tap("gameInput")
            page.wait_for_function("()=>__parkingStatus().audioReady")
        for button, view in [("Driver", "cockpit"), ("Outside", "outside"), ("Follow", "follow")]:
            page.set_viewport_size({"width": 844, "height": 390})
            tap("camera" + button)
            for w, h in VIEWPORTS:
                page.set_viewport_size({"width": w, "height": h})
                page.evaluate("()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(d)))")
                obs = page.evaluate(LAYOUT, view == "cockpit")
                assert (obs["W"], obs["H"], obs["mode"], obs["view"]) == (w, h, mode, view), obs
                for gear in ("D", "R"):
                    key = page.locator("#gear" + gear)
                    box = key.bounding_box()
                    page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
                    if key.get_attribute("aria-pressed") != "true":
                        obs["issues"].append(["gear", gear])
                checks.append(obs)
    failures = [r for r in checks if r["issues"]]
    print(json.dumps(dict(language="en" if english else "zh", checks=len(checks),
                          taps=len(checks) * 2, failures=failures, errors=errors)), flush=True)
    assert not failures and not errors and len(checks) == 144
    page.close()


PANEL_SIZES = [(568,320),(667,375),(740,360),(844,390),(800,450),(960,540),
               (1024,600),(1120,630),(1280,640),(1280,720),(1366,768),(1536,864),
               (1920,1080),(1920,540),(1024,768),(780,640),(1600,900),(2560,1080),
               (320,568),(360,640),(375,667),(390,844),(414,896),(768,1024)]
PANEL_FIT = """sel=>{
 const result=[],parents=[...document.querySelectorAll(sel)];
 const W=innerWidth,H=innerHeight;
 const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 if(document.documentElement.scrollHeight>H+1||document.documentElement.scrollWidth>W+1)result.push(['body']);
 const controls=[];
 for(const el of parents){
  if(!visible(el))continue;
  const dy=el.scrollHeight-el.clientHeight,dx=el.scrollWidth-el.clientWidth;
  if((dy>1||dx>1)&&el.matches('#modal,.drawer'))result.push([el.id,dx,dy]);
  for(const b of el.querySelectorAll('button,input,select')){
   if(!visible(b))continue;
   const r=b.getBoundingClientRect();if(!r.width||!r.height)continue;
   const x=r.left+r.width/2,y=r.top+r.height/2;
   const id=b.id||b.dataset.level||b.dataset.sample||b.dataset.car||b.textContent.trim();
   if(r.top<-.7||r.left<-.7||r.bottom>H+.7||r.right>W+.7)result.push([id,'clip',Math.round(r.top),Math.round(r.bottom)]);
   else if(!b.contains(document.elementFromPoint(x,y))&&!b.disabled)result.push([id,'covered']);
   for(const [prev,t] of controls)if(Math.min(t.right,r.right)-Math.max(t.left,r.left)>3&&
     Math.min(t.bottom,r.bottom)-Math.max(t.top,r.top)>4)result.push([prev,id,'overlap']);
   controls.push([id,r]);
  }
 }
 if(!controls.length)result.push(['missing',sel]);
 return result;
}"""


def check_panels(browser, url, english):
    page=browser.new_page(viewport={"width":1280,"height":720},has_touch=True,reduced_motion="reduce")
    errors,failures=[],[]
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.set_default_timeout(25000)
    page.goto(url,wait_until="load",timeout=60000)
    page.wait_for_selector("#lessonGo")
    lang="en" if english else "zh"
    def tap(key):
        page.locator("#"+key).tap()
    if english:
        tap("lessonLang")
    checked=0
    def audit(name, selector="#modal"):
        nonlocal checked
        for w,h in PANEL_SIZES:
            page.set_viewport_size(dict(width=w,height=h))
            page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
            issues=page.evaluate(PANEL_FIT,selector)
            if name=="help" and (w,h) in [(320,568),(568,320)]:
                for key in page.locator("[data-guide]:visible").all():
                    key.tap()
                    assert key.get_attribute("aria-pressed")=="true"
                    issues.extend(page.evaluate(PANEL_FIT,selector))
            if name=="settings" and (w,h)==(1280,720):
                slider=page.locator("#duration")
                slider.press("ArrowRight")
                assert slider.input_value()=="1.1"
                slider.press("ArrowLeft")
                assert slider.input_value()=="1"
            if issues:
                failures.append([name,w,h,issues])
            checked+=1
        page.set_viewport_size(dict(width=1280,height=720))
        page.wait_for_timeout(140)
    audit("lesson")
    tap("lessonSkip")
    audit("lobby","#lobbyUI,.header.lobby-only")
    tap("voiceSettings")
    audit("settings","#settingsPanel")
    tap("settingsDone")
    tap("trackPicker")
    page.locator("#stageJump").fill("6")
    tap("jumpTo")
    audit("tracks","#trackPanel")
    tap("trackConfirm")
    tap("lobbyHelp")
    audit("help")
    tap("resume")
    tap("challenges")
    audit("profile")
    tap("challengeBack")
    tap("voiceSettings")
    tap("enableSpeech")
    page.wait_for_selector("#trainVoice")
    audit("personal")
    tap("voiceBack")
    tap("settingsDone")
    tap("startGame")
    page.wait_for_function("()=>__parkingStatus().running&&!!__parkingStatus().renderer")
    tap("pause")
    audit("pause")
    tap("pauseTune")
    audit("mix")
    tap("mixGo")
    page.wait_for_function("()=>__parkingStatus().running&&!__parkingStatus().paused")
    page.close()
    print(json.dumps(dict(lang=lang,panels=checked,issues=len(failures),sample=failures[:3],errors=errors)),flush=True)
    return failures,errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cpu", type=int, choices=[1, 2, 4, 6], default=1)
    parser.add_argument("--all", action="store_true", help="Visit all seven venue types")
    parser.add_argument("--layout", action="store_true", help="Check 24 sizes, three views and two input methods")
    parser.add_argument("--panels", action="store_true", help="Check menus, dialogs and controls in 24 viewports")
    parser.add_argument("--english", action="store_true", help="Switch the layout test to English")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT / "dist")))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            flags = [
                "--enable-webgl", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling"]
            if args.layout or args.panels:
                flags.extend(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
            browser = pw.chromium.launch(headless=True, args=flags)
            try:
                url = f"http://127.0.0.1:{server.server_port}/"
                if args.panels:
                    failures, errors = check_panels(browser, url, args.english)
                    assert not failures and not errors
                elif args.layout:
                    check_layout(browser, url, args.english)
                else:
                    exercise(browser, url, args)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
