"""Rebuild the single-file game and ZIP from the local dist directory only."""
from pathlib import Path
from base64 import b64encode
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
from hashlib import sha256
import json
import posixpath
import re

ROOT = Path(__file__).resolve().parent
DIST = ROOT / 'dist'
NAME = '倒倒倒停-V16'
LIMIT = 10_000_000

def source(path):
    return (DIST / path).read_text(encoding='utf-8-sig')

def packed(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<',r'\u003c')

def encoded(path):
    data=path.read_bytes()
    if path.suffix=='.svg':
        # Match text modules across Git LF and Windows CRLF checkouts.
        data=data.replace(b'\r\n',b'\n')
    return b64encode(data).decode('ascii')

def build():
    runtime = {p.relative_to(DIST).as_posix():p for p in sorted(DIST.rglob('*')) if p.is_file()}
    assets = {k.split('/')[-1]:encoded(p) for k,p in runtime.items() if p.suffix in ('.webp','.rgbe')}
    modules = {}
    for name,p in runtime.items():
        if p.suffix not in ('.mjs','.js'):
            continue
        def local(m):
            rel=posixpath.normpath(posixpath.join(posixpath.dirname(name),m[2]))
            if rel not in runtime:
                raise ValueError(f'Unknown module {rel} imported by {name}')
            return m[1]+' "parking/'+rel+'"'
        js=re.sub(r"""\b(from|import)\s*['"](\./[^'"]+)['"]""",local,source(name))
        js=re.sub(r"""'\./assets/'\+(\['coast','night','port'\]\[\w+\])\+'\.webp'""", r"globalThis.__parkAssets[\1+'.webp']",js)
        js=re.sub(r"""'\./assets/([^']+)'""",r"globalThis.__parkAssets['\1']",js)
        js=js.replace("'./voice-worklet.mjs'",'globalThis.__parkAssets.worklet')
        if './assets/' in js:
            raise ValueError('Unexpected asset URL in '+name)
        modules['parking/'+name]=js

    html=source('index.html')
    css='\n'.join(source(n) for n in re.findall(r'<link rel="stylesheet" href="([^"]+)">',html))
    html=re.sub(r'<link rel="(?:preload|stylesheet)"[^>]+>', '', html)
    for icon in ('wordmark.svg','wordmark-en.svg','icon.svg'):
        html=html.replace('assets/'+icon,'data:image/svg+xml;base64,'+encoded(DIST/'assets'/icon))
    if '<script type="module" src="main.mjs"></script>' not in html:
        raise ValueError('Missing entry module')
    boot=r"""<script>
(()=>{
 const assets=globalThis.__parkAssets=Object.create(null);
 const blob=(bytes,type='text/javascript')=>URL.createObjectURL(new Blob([bytes],{type}));
 for(const [name,b64] of Object.entries(__ASSETS__)){
  const raw=atob(b64),bytes=new Uint8Array(raw.length);
  for(let i=0;i<bytes.length;i++)bytes[i]=raw.charCodeAt(i);
  assets[name]=blob(bytes,name.endsWith('.webp')?'image/webp':'application/octet-stream');
 }
 const style=document.createElement('style');
 style.textContent=__CSS__.replace(/url\(assets\/([^)]+)\)/g,(_,name)=>'url("'+assets[name]+'")');
 document.head.append(style);
 const modules=__MODULES__,imports={};
 for(const [name,src] of Object.entries(modules)){
  if(name!=='parking/voice-worklet.mjs')imports[name]=blob(src);
 }
 // Worklets have their own module loader, independent of the document map.
 const processor=['voice','voice-weights','command-pack','voice-worklet']
  .map(name=>modules['parking/'+name+'.mjs'].replace(/^import[^;]+;/gm,'')).join('\n');
 // A file opened directly has an opaque origin. Chromium rejects blob:null
 // in the worklet loader, even though the page can import the same blob.
 assets.worklet=location.protocol==='file:'?'data:text/javascript;charset=utf-8,'+encodeURIComponent(processor):blob(processor);
 const map=document.createElement('script');
 map.type='importmap';map.textContent=JSON.stringify({imports});document.head.append(map);
})();
</script>"""
    boot=boot.replace('__ASSETS__',packed(assets)).replace('__CSS__',packed(css)).replace('__MODULES__',packed(modules))
    html=html.replace('</head>',boot+'</head>')
    html=html.replace('<script type="module" src="main.mjs"></script>',"""<script type="module">
import('parking/main.mjs').catch(err=>{
 console.error(err);
 document.querySelector('#boot small').textContent='请用新版 Chrome 或 Edge 打开游戏，确保已开启图形加速。';
});
</script>""")
    credits=source('vendor/THREE-LICENSE.txt')+'\n'+source('assets/SOURCES.txt')
    html=html.replace('</body>', '<!--\n'+credits.replace('--','—')+'\n-->\n</body>')
    data=html.encode('utf-8')
    size=sum(p.stat().st_size for p in runtime.values())
    if max(size,len(data))>=LIMIT:
        raise ValueError('Game must be smaller than 10,000,000 bytes')
    target=ROOT/(NAME+'.html')
    target.write_bytes(data)
    note="""《倒倒倒！停！》 V16
请先解压，再双击同目录的 HTML，用新版 Chrome 或 Edge 打开。游戏资源均已内置。
首次进入点「开始倒车」直接用触控，或选「试试声控」。默认中文，点 English 可切换界面和内置口令。
中文口令为「左、右、倒、前进、停」，「挺」也能刹车。英文为 left、right、back、forward、stop。无需先录制声音。
动作默认持续 1 秒，设置可调 0.4 至 3 秒。新口令立即接替，重复口令会重新计时。左右转使用当前挡位，倒车或前进会回正方向。音量决定速度和转角。
说「停」或点「刹车」立即开始减速。留出刹车距离。可以在设置中调整音量增益、转向和速度。
正式停车过关后解锁下一关。白针进金区时松手，停稳可拿金区星。每关额外两颗星可以分次收集。
七关为一程，累计 7、14、21 星分别奖励 60、120、240 R。收集星星自动换上新车牌。
第 2 关为地库，第 4 关为窄径，第 5 关为高层，第 6 关为螺旋坡道。
坡道先按提示方向转入弯，再保持倒车下坡，到平层对准目标。反向转或刹车可以解除循弯辅助。
横滑车名或缩略图循环选车，点车名进入赏车。左右拖动车身旋转，上下改变高度，滚轮、双指或滑杆缩放。
点「参数」看详细数值。黄线表示预览车，青色虚线表示已装备车。制动距离按 7.2 km/h 直线倒车估算。
点顶部五个角度切换视角，点太阳或月亮切换光线。也可以按数字键 1 到 5 和字母 L。退出赏车会恢复关卡环境。
回到大厅，选「触控」和「免费试驾」就能上路。试驾可以评分，不扣积分，也不写入正式纪录。
选择「触控」即可直接玩。方向键 ↓ 倒车，↑ 前进，← → 转向，松开刹车。C 切换视角，R 重新开始。
使用声控时请允许麦克风访问，先保持安静 1 秒。校准结束后再说口令，切换到触控、暂停或断开麦克风都会取消动作。
车尾在目标范围内停稳 1.3 秒即结算。车外视角可用 WASD 移动指挥员，空格跳跃。
选「跟车」可以看到倒车轨迹，选「座舱」可以看后方影像。积分、关卡和设置通过版本化存档在当前宿主本地保存。没有跨平台账号同步。
如果浏览器禁止本地文件访问麦克风，请尝试触控或从本机 HTTP 服务打开文件。

Open the HTML in a modern browser and select English. No recording or account is required.
Say left, right, back, forward or stop. Each action lasts 1 second by default (adjustable from 0.4 to 3 seconds). Repeat to restart the timer or give a new command to switch.
Speak louder for sharper turns and higher speed. Say stop or tap Brake to start slowing down.
When driving with touch or arrow keys, release to brake.
Swipe the name or thumbnails to change cars. Tap the name to inspect a car, then Specs for values. The dashed line shows your equipped car.
Park to unlock the next stage. Release on gold. Earn the three stars across multiple runs.
Every seven stages form a route. Collect 7, 14 and 21 stars for extra credits. Stars also unlock plate colours.
On a spiral ramp, steer as marked, then keep reversing until the landing.
Stop close to the wall in reverse for 1.3 seconds.
"""
    files={target.name:data,'试玩说明.txt':note.replace('\n','\r\n').encode('utf-8-sig')}
    archive=ROOT/(NAME+'.zip')
    with ZipFile(archive,'w',compression=ZIP_DEFLATED,compresslevel=9) as z:
        for path,content in files.items():
            z.writestr(ZipInfo(path,(2026,12,27,0,0,0)),content,compress_type=ZIP_DEFLATED,compresslevel=9)
    with ZipFile(archive) as z:
        if z.testzip() or set(z.namelist())!=set(files) or any(z.read(k)!=v for k,v in files.items()):
            raise RuntimeError('ZIP does not contain the verified build.')
        extracted=sum(f.file_size for f in z.infolist())
    if max(extracted,archive.stat().st_size)>=LIMIT:
        raise ValueError('Download exceeds the size limit')
    info={'dist':size,'files':len(runtime),'standalone':len(data),'archive':archive.stat().st_size,'unpacked':extracted,'limitExclusive':LIMIT,
          'sha256':{p.name:sha256(p.read_bytes()).hexdigest() for p in (target,archive)}}
    (ROOT/'docs'/'release-v16.json').write_text(json.dumps(info,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(json.dumps(info,ensure_ascii=False,indent=2))

if __name__=='__main__':
    build()
