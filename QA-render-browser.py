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


def seed_completed_stages(page, count):
    """Use a real former-version save to reach later venues without a debug unlock."""
    page.evaluate("""count=>{
      const key='dao-parking-v1',stages=Array.from({length:count},(_,i)=>[String(i),711]);
      const save={format:'ddd-stop',version:1,key,value:{stages,owned:[0],selected:0,coins:0}};
      localStorage.setItem('ddd-stop:v1:'+key,JSON.stringify(save));
    }""",count)
    page.reload()
    page.wait_for_function("n=>window.__parkingStatus?.().frontier===String(n+1)&&__parkingStatus().drawCalls>0",arg=count)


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
    seed_completed_stages(page, 6)
    for stage in ([1, 2, 6] if not args.all else [1, 2, 6, 5, 4, 7, 3]):
        if stage != 1:
            tap("home")
        tap("trackPicker")
        page.locator(f'[data-level="{stage-1}"]').tap()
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
    def tap(element):
        page.locator("#" + element).tap()

    if english:
        tap("lessonLang")
    tap("lessonSkip")
    tap("touchmode")
    seed_completed_stages(page, 5)
    page.evaluate("""async()=>{
      const C=(await import('./cockpit.mjs')).Cockpit,pose=C.prototype.pose;
      C.prototype.pose=function(...args){
        window.__cab={camera:this.cabinCam,screen:this.screen,mirror:this.mirror};
        return pose.apply(this,args);
      };
    }""")

    tap("trackPicker")
    page.locator('[data-level="5"]').tap()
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
    page.wait_for_selector("#lessonSkip")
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
    audit("welcome")
    tap("tryVoice")
    audit("lesson")
    tap("lessonSkip")
    tap("micmode")
    audit("lobby","#lobbyUI,.header.lobby-only")
    tap("voiceSettings")
    audit("settings","#settingsPanel")
    tap("settingsDone")
    seed_completed_stages(page, 5)
    tap("trackPicker")
    page.locator('[data-level="5"]').tap()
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


GARAGE_SIZES = PANEL_SIZES + [
    (393, 869),
    (412, 797),
    (430, 932),
    (932, 430),
    (360, 780),
    (915, 412),
    (375, 812),
    (812, 375),
    (1024, 1024),
    (600, 800),
    (1280, 550),
    (640, 360),
]
GARAGE_FIT = """()=>{
 const issues=[], el=s=>document.querySelector(s), status=__parkingStatus();
 const rects=new Map(), W=innerWidth,H=innerHeight;
 for(const q of ['html','body','#game','#venue','#lobbyUI']){
  const e=el(q),b=e.getBoundingClientRect();
  if(Math.abs(e.scrollLeft)+Math.abs(e.scrollTop)>0 || Math.abs(b.left)+Math.abs(b.top)>1)issues.push([q,'scrolled',b.x,b.y,e.scrollLeft,e.scrollTop]);
 }
 const watch=['#carName','.collection','.garage-strip','#carSelect','#carDetail','#carPrev','#carNext','#inspectCar'];
 if(status.inspecting)watch.push('#statsToggle','#compareKey','.radar-plot','.axis-brake','.axis-speed','.axis-width','.axis-length','.axis-radius','.zoom','#zoomRange','#exitStudio');
 const slots=Array.from(document.querySelectorAll('[data-car]'));
 if(slots.length){
   const active=slots[2],b=active.getBoundingClientRect(),c=el('.garage-strip').getBoundingClientRect();
   if(slots.length!==5||Math.abs(b.x+b.width/2-c.x-c.width/2)>.6||active.getAttribute('aria-pressed')!=='true')issues.push('centre');
   if(slots.some((btn,k)=>+btn.dataset.car!==(status.previewCar+k+8)%10))issues.push('order');
 }
 for(const q of watch){
  const e=el(q),b=e.getBoundingClientRect();
  if(!b.width||!b.height||getComputedStyle(e).visibility==='hidden')continue;
  if(b.left<-.5||b.right>W+.5||b.top<-.5||b.bottom>H+.5)issues.push([q,'clip',b.x,b.y,b.width,b.height]);
  if(e.matches('button,input')&&!e.disabled){
   for(const frac of [.3,.5,.7]){
    const hit=document.elementFromPoint(b.x+b.width*frac,b.y+b.height*.5);
    if(!e.contains(hit))issues.push([q,'blocked',hit?.id||hit?.tagName]);
   }
  }
  if(q==='.radar-plot'&&(b.width<55||b.height<52))issues.push([q,'small',b.width,b.height]);
  if(e.matches('.axis-speed,.axis-length,.axis-width,.axis-brake,.axis-radius')){
   for(const child of e.children){
    const range=document.createRange();range.selectNodeContents(child);
    const v=range.getBoundingClientRect();
    if(v.left<-.5||v.right>W+.5||v.top<-.5||v.bottom>H+.5)issues.push([q,'text clipped']);
   }
  }
  for(const [other,t] of rects){
   if(e.contains(el(other))||el(other).contains(e))continue;
   const x=Math.min(b.right,t.right)-Math.max(b.left,t.left),y=Math.min(b.bottom,t.bottom)-Math.max(b.top,t.top);
   if(x>3&&y>3&&q!=='.radar-plot'&&other!=='.radar-plot')issues.push([q,other,Math.round(x),Math.round(y)]);
  }
  rects.set(q,b);
 }
 return issues;
}"""


def check_garage(browser, url, english):
    page = browser.new_page(
        viewport={"width": 393, "height": 869}, has_touch=True, is_mobile=True, reduced_motion="reduce"
    )
    errors, failures = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" else None)
    page.set_default_timeout(30000)
    page.goto(url, wait_until="load", timeout=60000)
    page.wait_for_selector("#lessonSkip")

    def tap(key):
        page.locator("#" + key).tap()

    client = page.context.new_cdp_session(page)

    def swipe(offset, selector="#carSlots", cancel=False):
        bounds = page.locator(selector).bounding_box()
        x = bounds["x"] + bounds["width"] / 2
        y = bounds["y"] + bounds["height"] / 2
        for i in range(9):
            client.send(
                "Input.dispatchTouchEvent",
                dict(
                    type="touchMove" if i else "touchStart", touchPoints=[dict(x=x + offset * i / 8, y=y, id=1)]
                ),
            )
        client.send(
            "Input.dispatchTouchEvent", dict(type="touchCancel" if cancel else "touchEnd", touchPoints=[])
        )
        page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")

    def stats():
        return page.evaluate("()=>__parkingStatus()")

    if english:
        tap("lessonLang")
    tap("lessonSkip")
    tap("touchmode")
    page.wait_for_function("()=>__parkingStatus().drawCalls>0")
    checked = 0

    def audit(name):
        nonlocal checked
        for w, h in GARAGE_SIZES:
            page.set_viewport_size(dict(width=w, height=h))
            page.evaluate("()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
            issues = page.evaluate(PANEL_FIT, "#lobbyUI") + page.evaluate(GARAGE_FIT)
            if issues:
                failures.append([name, w, h, issues])
            checked += 1
        page.set_viewport_size(dict(width=393, height=869))
        page.wait_for_timeout(90)

    tap("carPrev")
    assert stats()["previewCar"] == 9
    tap("carNext")
    assert stats()["previewCar"] == 0
    assert page.evaluate(
        """async()=>{
      const sheet=new Image();
      sheet.src="./assets/fleet.webp";
      await sheet.decode();
      return sheet.naturalHeight===1080&&sheet.naturalWidth===224;
    }"""
    )
    swipe(65)
    assert stats()["previewCar"] == 9
    swipe(-65, "#carDetail")
    assert stats()["previewCar"] == 0 and not stats()["inspecting"]
    swipe(-65, cancel=True)
    assert stats()["previewCar"] == 0
    swipe(125)
    assert stats()["previewCar"] == 8
    swipe(-125)
    assert stats()["previewCar"] == 0
    page.locator('[data-car="2"]').tap()
    assert stats()["previewCar"] == 2
    audit("locked")
    tap("inspectCar")
    tap("studioLight")
    page.locator('[data-angle="139"]').tap()
    assert not page.locator("#statSpeed").is_visible()
    audit("compare")
    tap("statsToggle")
    assert page.locator("#statSpeed").is_visible()
    audit("details")
    page.locator("#zoomRange").press("End")
    assert stats()["zoom"] == 1.75
    audit("zoom")
    tap("resetOrbit")
    assert stats()["zoom"] == 1
    reference = page.locator("#radarReference").get_attribute("points")
    assert len(reference.split()) == 5
    charts = set()
    swipe(125)
    assert stats()["previewCar"] == 0 and stats()["inspecting"]
    for i in range(10):
        page.locator(f'[data-car="{i}"]').tap()
        assert stats()["previewCar"] == i
        assert page.locator("#radarReference").get_attribute("points") == ("" if not i else reference)
        points = page.locator("#radarFill").get_attribute("points")
        assert len(points.split()) == 5 and "NaN" not in points
        assert bool(i) or points == reference
        charts.add(points)
        assert page.evaluate(
            """async i=>{
         const {cars,garageStats}=await import('./physics.mjs'),s=garageStats(cars[i]);
         const text=id=>document.getElementById(id).textContent;
         return text('statSpeed')===s.reverseKph.toFixed(1)+' km/h'
          &&text('statRadius')===s.radiusM.toFixed(2)+' m'
          &&text('statBrake')==='≈'+s.stoppingCm.toFixed(1)+' cm'
          &&text('statWidth')===s.widthM.toFixed(2)+' m'
          &&text('statLength')===s.lengthM.toFixed(2)+' m';
        }""",
            i,
        )
    assert len(charts) == 10
    swipe(-65)
    assert stats()["previewCar"] == 0
    assert stats()["selected"] == 0 and stats()["owned"] == [0]
    page.locator("#vehicleChart").tap()
    assert not page.locator("#statSpeed").is_visible()
    tap("exitStudio")
    seed_completed_stages(page, 2)
    tap("trackPicker")
    page.locator('[data-level="2"]').tap()
    tap("trackConfirm")
    tap("inspectCar")
    assert page.locator("#carNext").is_disabled() and not page.locator("[data-car]:visible").count()
    assert not page.locator("#radarReference").get_attribute("points")
    audit("truck")
    tap("statsToggle")
    audit("tractor")
    # V14-compatible non-default records. This context is isolated from any player.
    page.evaluate(
        """()=>{
       for(const [key,value] of Object.entries({
        'dao-parking-v1':{coins:8200,selected:2,owned:[0,2,3],wins:9,
          stages:[['0',731],['4',672],['50001',940],['736525999999',812]]},
        'dao-ui-v6':{mode:'touch',level:4,view:2,viewManual:true},
        'dao-drive-v1':{gain:.85,steer:.73,speed:.66,duration:2.1,profile:'zh'}
       }))localStorage.setItem('ddd-stop:v1:'+key,JSON.stringify({format:'ddd-stop',version:1,key,value}));
    }"""
    )

    def reload_garage():
        page.reload()
        page.wait_for_function("()=>window.__parkingStatus?.().drawCalls>0")
        st = stats()
        assert st["stage"] == st["frontier"] == "2" and st["cleared"] == 1
        assert st["cfg"]["duration"] == 2.1 and st["locale"] == ("en" if english else "zh")
        return st

    assert reload_garage()["selected"] == 2
    page.locator('[data-car="4"]').tap()
    tap("startGame")
    page.wait_for_function("()=>__parkingStatus().running")
    assert stats()["trial"] and stats()["carIndex"] == 4
    tap("home")
    old = reload_garage()
    assert old["selected"] == 2 and old["coins"] == 8200 and old["owned"] == [0, 2, 3]
    page.locator('[data-car="4"]').tap()
    tap("carSelect")
    new = reload_garage()
    assert new["selected"] == 4 and new["coins"] == 7940 and sorted(new["owned"]) == [0, 2, 3, 4]
    assert page.locator("#carSelect").is_disabled()
    assert page.evaluate("""()=>JSON.parse(localStorage.getItem('ddd-stop:v1:dao-parking-v1')).value.stages""")[
        -1
    ] == ["736525999999", 812]
    page.close()
    print(
        json.dumps(
            dict(
                english=english,
                charts=len(charts),
                layouts=checked,
                issues=len(failures),
                sample=failures[:4],
                errors=errors,
            )
        ),
        flush=True,
    )
    return failures, errors


def check_career(browser, url, english):
    """Drive from a clean profile, with no access to the game's mutable state."""
    page = browser.new_page(viewport={"width": 393, "height": 869}, device_scale_factor=2,
                            is_mobile=True, has_touch=True)
    page.set_default_timeout(30000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text[:180]) if m.type == "error" else None)

    def stats():
        return page.evaluate("__parkingStatus()")

    def tap(element):
        page.locator("#"+element).tap()

    def result():
        page.wait_for_function("()=>__parkingStatus().modalType==='result'")

    def inspect_map(n):
        assert stats()["stage"] == stats()["frontier"] == str(n)
        tap("trackPicker")
        assert page.locator('[data-level]:enabled').count() == n
        assert page.locator(f'[data-level="{n}"]').is_disabled()
        assert page.locator("#nextStages").is_disabled()
        page.keyboard.press("ArrowDown")
        assert stats()["stage"] == str(n)
        tap("trackConfirm")

    page.goto(url+"?stage=12345678901234567890123")
    page.wait_for_selector("#lessonTouch")
    if english:
        tap("lessonLang")
    assert stats()["stage"] == "1"
    tap("lessonTouch")
    page.wait_for_function("()=>__parkingStatus().running")
    assert not stats()["micActive"] and stats()["mode"] == "touch"
    cdp = page.context.new_cdp_session(page)
    box = page.locator("#gas").bounding_box()
    pt = dict(x=box["x"]+box["width"]/2, y=box["y"]+box["height"]/2)
    cdp.send("Input.dispatchTouchEvent", dict(type="touchStart", touchPoints=[pt]))
    page.wait_for_function("()=>document.querySelector('.goalTrack.landing[data-zone=gold]')!==null")
    cdp.send("Input.dispatchTouchEvent", dict(type="touchEnd", touchPoints=[]))
    result()
    win = stats()
    assert win["stars"] == 3 and win["frontier"] == "2" and win["coins"] > 0, win
    tap("review")
    tap("skipReplay")
    result()
    assert stats()["coins"] == win["coins"]
    page.reload()
    page.wait_for_function("()=>window.__parkingStatus?.().drawCalls>0")
    assert stats()["stars"] == 3 and stats()["coins"] == win["coins"]
    inspect_map(2)
    tap("dailyLobby")
    assert int(stats()["stage"]) <= 2
    tap("challenges")
    tap("dailyGo")
    assert int(stats()["stage"]) <= 2
    tap("trackPicker")
    page.locator('[data-level="0"]').tap()
    tap("trackConfirm")
    tap("startGame")
    page.keyboard.down("ArrowDown")
    result()
    page.keyboard.up("ArrowDown")
    assert stats()["status"] == "crashed" and stats()["frontier"] == "2"
    assert page.locator("#next").count() == 0
    tap("again")
    page.keyboard.down("ArrowDown")
    page.wait_for_function("()=>__parkingStatus().dist<.39")
    page.keyboard.up("ArrowDown")
    result()
    assert stats()["stars"] == 3 and stats()["frontier"] == "2" and stats()["bonus"] == 0
    assert ("New stars" if english else "新星") not in page.locator(".report").inner_text()
    tap("next")
    page.wait_for_function("()=>__parkingStatus().running&&__parkingStatus().stage==='2'")
    page.wait_for_selector('.steer[data-dir="-1"].suggested')
    tap("home")
    page.goto(url+"?stage=600")
    page.wait_for_function("()=>window.__parkingStatus?.().drawCalls>0")
    inspect_map(2)
    # A trial may finish successfully but cannot earn stars, coins, or a route unlock.
    tap("trackPicker")
    page.locator('[data-level="0"]').tap()
    tap("trackConfirm")
    page.locator('[data-car="1"]').tap()
    before = stats()["coins"]
    tap("startGame")
    assert stats()["trial"]
    page.keyboard.down("ArrowDown")
    page.wait_for_function("()=>__parkingStatus().dist<.5")
    page.keyboard.up("ArrowDown")
    result()
    assert stats()["status"] == "parked" and stats()["coins"] == before
    assert stats()["stars"] == 3 and page.locator("#next").count() == 0
    page.close()
    assert not errors, errors
    print("Career passed", "en" if english else "zh", "first stop", round(win["dist"], 3),
          "replay, gates, daily, retry, crash, trial, reload", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cpu", type=int, choices=[1, 2, 4, 6], default=1)
    parser.add_argument("--all", action="store_true", help="Visit all seven venue types")
    parser.add_argument("--layout", action="store_true", help="Check 24 sizes, three views and two input methods")
    parser.add_argument("--career", action="store_true", help="Play the career from first launch")
    parser.add_argument("--garage", action="store_true", help="Check carousel, radar, trial, purchase and reload")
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
                if args.career:
                    check_career(browser, url, args.english)
                elif args.garage:
                    failures, errors = check_garage(browser, url, args.english)
                    assert not failures and not errors
                elif args.panels:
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
