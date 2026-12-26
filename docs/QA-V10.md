# V10 直接接手验收记录

## 范围
- 保留 V9 的固定种子无限关卡、七类场地、中文默认/英文切换、两种控制及原有车辆玩法。
- 修复桥面中心线下承重：低圈圆柱支撑、上圈从核心筒悬臂承重以避免穿入下层车道；连续管护栏、低位标识、不增加突出的石柱。
- 混凝土、预制混凝土与镀锌钢使用可校验的 CC0 贴图，路面磨损沿道路坐标；窗口玻璃渐变、圆润远景车、分层树冠和车轮细节均程序生成并批处理。
- 存档使用版本化 JSON，保留旧档、按关号保存已游玩记录，并将 best / cleared 压缩为单条稀疏记录。不会在宿主写入失败时偷偷回落浏览器本地缓存。
- 宿主 API 只实现数据读写适配层。微信/抖音小游戏的 DOM/WebGL/录音运行时迁移、抖音小站实际宿主接口、小红书创服规范打包及平台真机权限仍须各平台独立验证，不宣称已上线或跨账号设备互通。

## 量化验证
- Node.js 12 项回归全通过，详见 QA-direct-v10.json。
- 50,005 个关号（含超大整数）保持确定性、独立布局与出生空位；3,588 次完整模拟停车成功，0 失败。
- 1,200 关结构测试：15,048 地块、18,426 建筑地段、3,124 坡道结构节点、1,598 中心柱，左右旋与五种坡长均覆盖。
- 20,001 条已通关记录的版本化 JSON 仅 266,915 字节；读取异常、损坏格式、未知版本、宿主拒绝及写入失败阻止旧档覆盖测试通过。涵盖浏览器存储、wx/tt/xhs 本地模拟接口，非真机云端验证。
- 数值语音持续转向测试：低/高输入维持约 620/960 ms，转向 16°/31°、速度约 3.10/7.35 km/h（测试车与指定配置）；新命令马上清理上次转向，接近墙时取消自动延续。真实手机麦克风准确性仍需实测。
- Chromium WebGL 2 实际页面：804×360 CSS、DPR 3（2412×1080 对应）切换七种场地均成功渲染；模拟小红书宿主写入后重载语言正常，旧网页缓存不双写。
- 实际键盘驾驶成功入库：820 分、128 金币；撞车不增加金币，重载恢复 128 金币；结算页横屏和竖屏观察通过。非真实玩家测试。
- 单文件离线断网 Chromium 成功载入与驾驶，无 HTTP 请求；仅 WebGL GPU readback 性能警告，无页面错误。
- 运行目录 2,961,844 字节；单 HTML 3,414,152 字节；ZIP 1,831,368 字节，均低于 10,000,000 字节。

## 存档规范
ddd-stop:v1:<现有业务 key> 单 key 封装 format:"ddd-stop"、version:1、key、value。进度记录 value.stages 为 [十进制关卡索引字符串, 分数] 数组（0 表示已通关但无历史分数）；积分、拥有车辆、选中车辆、成绩、连胜、勋章、每日任务保留。设置、语言、声控参数、个人口令特征分别存储，避免每调一项就重写大进度。额度上限 900,000 字节/记录，超额提示并保留旧档，不做静默截断。音频原始录音不进入存档。

H5 通过 Web Storage；检测到 wx/tt 则使用其原生同步存储；检测到小红书宿主，在客户端版本满足要求且 Storage 方法存在时才使用 xhs.miniTool.getStorage/setStorage。无版本或失败时显示未保存，不转向浏览器缓存。只对历史旧 key 做单次迁移，先写回并读取校验，保留旧副本。无后台服务，不自动跨设备或跨平台同步。

平台参考（官方）：[小红书 Storage](https://miniapp-sandbox.xiaohongshu.com/minitool/guide/docs/platform-api-storage)、[小红书客户端版本判断](https://miniapp-sandbox.xiaohongshu.com/minitool/guide/docs/platform-api-version)、[抖音小游戏 tt.setStorageSync](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/api/javascript-api/data-caching/tt-set-storage-sync)、[微信小游戏 wx.setStorageSync](https://developers.weixin.qq.com/minigame/dev/api/storage/wx.setStorageSync.html)（官方地址，当前未能在线读取；本次为模拟契约测试）。
