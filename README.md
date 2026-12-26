# 倒倒倒！停！

[在线试玩](https://reverse-stop-mic-parking.dapperglass16.chatgpt.site) · 中文声控倒车小游戏

六个停车关卡，四款乘用车和半挂车。按声音大小控制油门，也可使用触控和方向键。关卡、积分、个人口令特征都保存在当前浏览器。

## 运行

用 Python 3 在项目根目录运行以下命令，访问 [http://localhost:8765/](http://localhost:8765/)。Windows 也可以双击「启动游戏.cmd」。

```sh
python -m http.server 8765 --bind 127.0.0.1 --directory dist
```

直接托管 `dist/` 即可部署。远程声控需要 HTTPS 和用户授权，浏览器应支持 WebGL 2。方向键 ↓ 倒车、↑ 前进、← → 转向，C 切换视角，R 重试。松开油门刹车，在目标位置挂 R 挡停稳 1.3 秒。

## 打包和验证

执行 `python -X utf8 build_release.py` 生成单文件 HTML、ZIP 和体积清单。游戏运行目录、单文件、压缩包与解压总量分别检查十进制 10 MB 上限。压缩包直接解压后即可体验。

根目录的 `QA*.mjs` 可逐个用 Node.js 运行，例如 `node QA-body.mjs` 和 `node QA-realtime.mjs`。运行游戏无需 npm 安装或后端服务。

## 工程

- `dist/main.mjs` 处理大厅、输入、关卡与结算，`dist/physics.mjs` 实现车辆和挂车运动。
- `dist/vehicle.mjs` 通过三维曲面生成车身、内饰、车轮和灯组。
- `dist/voice.mjs` 和 `dist/voice-worklet.mjs` 在浏览器本地处理麦克风特征。
- [素材说明](dist/assets/SOURCES.txt)、[Three.js 许可](dist/vendor/THREE-LICENSE.txt)、[场景制作](docs/海岸背景制作.md)。
