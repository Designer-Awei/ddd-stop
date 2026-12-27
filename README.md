# 倒倒倒！停！ · V15

[在线试玩](https://reverse-stop-mic-parking.dapperglass16.chatgpt.site) · [声控驾驶](docs/声控说明.md) · [V15 验收记录](docs/QA-V15.md)

在滨海、地库、物流港、单向窄径、高层停车场、螺旋停车楼和午夜场挑战倒车。关卡按固定种子和关号生成。同一关号对应相同的路线与障碍。默认中文，可切换英文。十款乘用车可选，半挂车仅在指定关卡使用。

## 开始游戏

在项目根目录运行 `python -m http.server 8765 --bind 127.0.0.1 --directory dist`，打开 [本机试玩](http://localhost:8765/)。浏览器需支持 WebGL 2，使用麦克风需本机地址或 HTTPS 和设备授权。

- 首次进入可试听五条口令，允许麦克风后先安静约 1 秒完成环境校准。试音时车辆静止。
- 说「左」「右」「倒」或「前进」，识别即执行，默认 1.0 秒。在声控设置可调至 0.4 到 3.0 秒。重复口令重新计时，新口令立即接替，超时回正减速。音量只控制车速和转角。说「停」「挺」或点「刹车」立即开始减速，请预留滑行距离。英文口令为 back、forward、left、right 和 stop。
- 触控按住行驶，松开刹车。方向键 ↓ 倒车、↑ 前进、← → 转向，C 切换视角，R 重试。挂 R 挡在目标区停稳 1.3 秒后得分。

## 车库

在大厅或赏车页横滑车名和缩略图，点选相邻预览或按左右方向键都能循环换车。当前车始终居中。拖动大车旋转视角。未解锁的车可免费试驾，试驾不扣积分，也不更新正式纪录。

点车名进入赏车。雷达图上的黄线表示预览车，青色虚线表示已装备车。各车沿用同一标尺。倒车极速越高，低速满舵半径、制动距离、车长和车宽越小，对应顶点就越靠外。点图或「参数」可展开数值。制动距离按 7.2 km/h 在平地直线刹停估算。半挂车显示牵引车转弯半径和整车拉直长度。

## 打包与复测

运行 `python -X utf8 build_release.py` 生成单文件 HTML 和 ZIP，检查运行目录、HTML、ZIP 与解压总量均低于 10,000,000 字节。直接托管时只需发布 dist 目录。

用 Node.js 运行根目录各 QA*.mjs。全量关卡检查运行 `node QA-courses.mjs 50000 1000`。安装 Python Playwright 和 Chromium 后可运行 `python QA-voice-browser.py`，可附加 `--file`、`--english`、`--mobile`。脚本使用内置合成示范和浏览器音频流，无需物理麦克风。

运行 `python QA-render-browser.py --all` 检查七种场地和三种视角，附加 `--cpu 4` 可模拟 CPU 降速。输出为浏览器动画帧间隔和主视图绘制调用数。移动视口、触摸和降速由桌面 Chromium 模拟，实际设备结果会不同。

使用 `python QA-voice-browser.py --mobile --calibrate` 走完中文训练、单独重录左右、重载与驾驶。音频只用游戏自带的示范音。

使用 `python QA-render-browser.py --panels` 检查 24 种视口的九个主要界面是否溢出、遮挡或无法点击。支持追加 `--english`。电脑横屏随窗口缩放，手机默认使用竖屏布局，进入全屏时保留设备当前方向。

使用 `python QA-render-browser.py --layout` 检查 24 种视口的按钮命中、挡位切换、后视镜和倒车屏遮挡，附加 `--english` 切换英文。此检查使用 Chromium 的模拟音频输入。

运行 `python QA-render-browser.py --garage` 检查十车预览、首尾循环、触摸滑动、雷达参数、半挂关和横竖屏排版，可加 `--english`。

## 项目结构

- dist/courses.mjs、road.mjs 负责关卡生成和道路坡度。city.mjs、buildings.mjs、materials.mjs、traffic.mjs 负责场景和材质。
- dist/command-pack.mjs、voice-worklet.mjs、voice.mjs 负责本地识别。voice-drive.mjs 保存当前驾驶动作，physics.mjs 计算车辆运动。
- dist/save-store.mjs 负责版本化存档、旧档迁移和本机存储适配。微信、抖音和小红书只做过模拟接口测试，尚未在真实宿主验收。进度保存在当前设备。
- [V14 验收记录](docs/QA-V14.md) · [V13 验收记录](docs/QA-V13.md) · [V12 验收记录](docs/QA-V12.md) · [V11 声控验收](docs/QA-V11.md) · [V10 场景与存档记录](docs/QA-V10.md) · [素材来源](dist/assets/SOURCES.txt) · [Three.js 许可](dist/vendor/THREE-LICENSE.txt)
