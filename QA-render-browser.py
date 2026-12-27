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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cpu", type=int, choices=[1, 2, 4, 6], default=1)
    parser.add_argument("--all", action="store_true", help="Visit all seven venue types")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=str(ROOT / "dist")))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True, args=[
                "--enable-webgl", "--enable-gpu", "--ignore-gpu-blocklist", "--disable-background-timer-throttling"])
            try:
                exercise(browser, f"http://127.0.0.1:{server.server_port}/", args)
            finally:
                browser.close()
    finally:
        server.shutdown()
        server.server_close()


if __name__ == "__main__":
    main()
