# 雾汀镇 · Brumère

雾汀镇是一座可以停下来慢慢看的三维河谷小镇。列车在山腰的车站停八秒。桥洞下的修车铺、河湾的水文室和坡顶的版画艺廊，共用同一片天光。前台运行约十八分钟，镇里便过了一天。

**[下载《初来者》离线试玩版](https://github.com/accomplish07zrh-eng/brumere-river-town/releases/download/v1.1.0-rc.1/Brumere.html)** · [初来者实录与验收包](https://github.com/accomplish07zrh-eng/brumere-river-town/releases/tag/v1.1.0-rc.1) · [原版 v1.0.0](https://github.com/accomplish07zrh-eng/brumere-river-town/releases/tag/v1.0.0) · [璃境美术馆藏](https://github.com/accomplish07zrh-eng/LYTHOMERE/blob/main/CATALOG.md)

![雾汀河湾傍晚，市集在左岸，车站在后坡](docs/images/river-town.jpg)

## 进镇

用支持 WebGL 2 和图形加速的浏览器打开下载的 HTML，断网也能运行。拖动平移，滚轮缩放，双击推近。触屏可以单指平移、双指缩放。靠近装订书铺、面包房、修船铺、版画艺廊或水文室，能看到屋顶下的房间。推远即可回到街上。

三节客车的灯随天色和隧道渐亮。雨天，玻璃边沿会蒙上水汽，擦过的地方仍看得见椅背和窗帘。[同机位的四种车窗](docs/images/carriage-windows.jpg) · [五处室内](docs/images/five-rooms.jpg) · [昼夜与雨雪](docs/images/all-weather.jpg)

## 初来者

打开新版后先看到原有的无人镇景。按 **R**，她出现在环带泉雕旁。WASD 或方向键控制方向，按住 Shift 跑步，单击或轻点可通行的地面也能前进。静止时按 H 挥手。拖动或缩放可以自由看街景，按 F 恢复或解除镜头跟随。按 Esc 或再次按 R 回到观赏。在触屏上，双指按住原地约四分之三秒可以进出人物模式，双指缩放仍可使用。

沿石桥能走到另一侧河岸，从台阶可以下到水边。水文观测亭的入口与室内首层连通，进入后镜头会逐渐揭开屋顶。书铺、面包房等原有剖面仍可用观赏镜头欣赏。

[初来者的实景与验收记录](docs/first-resident.md) · [璃境人物画稿和动作](https://github.com/accomplish07zrh-eng/LYTHOMERE/tree/a53d70782bec13069910234fed9cc8ecadab9995/collection/characters/whale-maid)

## 从源码运行

需要 Git、Node.js 和 npm。下面的命令一起取回游戏和它使用的那一版美术资产。

```sh
git clone --recurse-submodules https://github.com/accomplish07zrh-eng/brumere-river-town.git
cd brumere-river-town
npm ci
npm start
```

在浏览器打开 `http://127.0.0.1:4173/`。已有普通 Git 克隆时，在根目录执行 `git submodule update --init --recursive` 即可补齐馆藏。想直接游览，可以下载发行页的单文件版本。

```sh
npm run build
```

构建会将三维场景、所用美术资产和预计算数据写入 `dist/index.html`。该文件可以单独复制到其他电脑打开。源码与离线版共用同一套场景。

## 验证外部角色动作

在本地游戏服务可读取的目录中解压人物运行包。`delivery/` 中每段的 `clip.json`、引用的图集和同目录的 `locomotion.json` 应一起保留。在游戏仓库根目录运行以下命令。

```sh
node tools/resident-clip-manifest.mjs ./delivery
npm start
```

打开 `http://127.0.0.1:4173/?character=whale-maid&characters=/delivery/characters.json`，按 R 进入人物模式。角色 ID 从清单选择，路径按实际解压位置调整。`walk` 和 `run` 使用累计地面距离驱动步态，角色速度、画布尺寸与落脚位置从素材中读取。每段图集按需加载，同一张图集由场景中的实例共享。默认的独立 HTML 自带鲸鱼娘和完整镇景，外部人物可通过同源本地服务接入。

```sh
node --test src/resident-sequence.test.js
node tools/resident-cast-study.mjs http://127.0.0.1:4173/ /delivery/characters.json ./captures/cast
```

## 游戏与馆藏

- 本仓库维护地形地块、街道的空间布局、列车时刻与运动、镜头、昼夜、天气、实时照明和构建工具。`src/main.js` 是场景入口。
- [LYTHOMERE · 璃境](https://github.com/accomplish07zrh-eng/LYTHOMERE/blob/main/docs/BRUMERE.md)保存住宅和公共建筑、车厢、街边器物、河岸植物、环带泉雕及表面材质的可编辑源码。游戏通过 `assets/lythomere` 子模块锁定馆藏提交。更新美术时，先在璃境提交作品，再在游戏仓库提交新的子模块版本。
- 馆藏采用米制、`+Y` 向上。建筑的局部 `+Z` 朝街，车厢沿局部 `+X` 行驶。各件作品的入口、实拍预览和场景依赖收录在对应的 `asset.json`。
