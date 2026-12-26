# 倒倒倒！停！ · V10

[在线试玩](https://reverse-stop-mic-parking.dapperglass16.chatgpt.site)（版本以实际部署为准）。固定种子程序化无限关卡的中英双语声控倒车小游戏。七类场地（滨海、地库、物流港、单向窄径、高层停车场、螺旋停车楼、午夜场），四款乘用车及半挂车。同一关号生成同一主要路线、障碍和场景。默认中文，可切换英文；声控支持转向角度、倒车速度、执行持续时间和灵敏度调节。

## 运行
本地项目双击 启动游戏.cmd，或运行 Python HTTP 服务：python -m http.server 8765 --bind 127.0.0.1 --directory dist
打开 http://localhost:8765/。直接托管 dist/ 可部署 H5；手机录音需 HTTPS / 宿主许可，浏览器支持 WebGL 2。触控或键盘方向键 ↓ 倒车、↑ 前进、← → 转向，C 切换视角，R 重试。声控默认内置普通话，英文可选；放轻声音、回正或安静以刹停车辆。

## V10 优化
- 城市按固定种子生成街区与建筑，桥墩位于桥面中线下；上层遇到下层可行驶位置时使用核心筒悬臂。圆柱、柱帽、支座及连贯护栏；CC0 建筑表面扫描贴图。
- 圆润低面数背景车辆、分层树冠、玻璃反射渐变；程序化批处理，无新增外部资源请求。
- 版本化本地存档、旧档迁移、宿主失败提示与旧数据保护；保留超大关号的十进制字符串。各平台的存储适配层已做本地模拟验证，仍需要实际宿主与真机开发工具测试；不宣称已适配发布完整微信/抖音小游戏客户端、不自动云同步。

## 打包与测试
执行 python -X utf8 build_release.py 生成 V10 HTML/ZIP，检查运行资源、单 HTML、压缩包及解压总量低于十进制 10 MB。可在本地断网浏览器运行。逐个运行根目录 QA*.mjs，详见 [V10 验收记录](docs/QA-V10.md) 与 [自动回归记录](docs/QA-direct-v10.json)。

## 工程
- dist/courses.mjs、dist/road.mjs：确定性关卡、道路坡度及螺旋高度。
- dist/city.mjs、dist/buildings.mjs、dist/materials.mjs、dist/traffic.mjs：场景及材质。
- dist/physics.mjs、dist/voice-drive.mjs：物理、语音转向及动作持续。
- dist/save-store.mjs：版本化存档与宿主适配。
- [素材来源](dist/assets/SOURCES.txt)、[Three.js 许可](dist/vendor/THREE-LICENSE.txt)。
