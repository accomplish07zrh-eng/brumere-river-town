# 初来者 · First Resident

![傍晚的鲸鱼娘在广场泉雕前轻轻挥手](images/first-resident-square.jpg)

清早，她可以走过起雾的石桥，沿河阶下到水边。天黑后，从苹果泉庭旁的小路进水文观测亭，还能看到灯下摊开的水位记录。打开作品仍是无人镇景。按 R 进入人物模式，按 Esc 回到自由观赏。在触屏上，双指原地按住约四分之三秒也能进出。

[下载单文件离线试玩版](https://github.com/accomplish07zrh-eng/brumere-river-town/releases/download/v1.1.0-rc.1/Brumere.html) · [广场挥手与表情实录](https://github.com/accomplish07zrh-eng/brumere-river-town/releases/download/v1.1.0-rc.1/square-wave-expressions.webm) · [连续行走实录](https://github.com/accomplish07zrh-eng/brumere-river-town/releases/download/v1.1.0-rc.1/first-resident-walk.webm) · [全尺寸截图、触屏实录与测量记录](https://github.com/accomplish07zrh-eng/brumere-river-town/releases/download/v1.1.0-rc.1/First-Resident-Proofs.zip)

## 从广场出发

WASD 或方向键沿画面方向行走，Shift 加速。单击或轻点地面可让她沿路前进。停下后按 H 挥手，动作中起步会顺势放下手。F 切换镜头跟随，拖动镜头可以在同一座镇里自由观赏。

石桥的桥面、铁路高架下的街面、河边石阶及坡顶艺廊的外阶各有自己的高度。水文观测亭首层可以从室外走进，再从原门走回街上。柜台、泉池、河面、铁轨和镇外云雾都受通行边界约束。其他四处室内保留原有剖面观赏。

![从左至右为雨桥、铁路桥洞、雪中河阶和水文观测亭雨夜](images/first-resident-places.jpg)

## 画稿与动作

她的蓝发渐变、耳鳍蓝结、尾鳍和围裙鲸纹来自项目提供的设定图。正面、左侧和背面沿用原图笔触，另外五面以原图为依据分别补绘。角色在镇中的设计身高是 1.47 米。头发、耳鳍、尾巴和裙摆会对起停和风分别作出反应。驻足时还可以侧耳、张望、行礼、伸展或打瞌睡。这些动作可由场景的 `brumeResident.play` 接口调用。

挥手样片中，她先抬起前臂，手腕轻摆两次，再落回裙侧。脸部修改保留原设定下颌的墨线，肩上的蕾丝留在衣身。一个方向切换到另一个方向时使用独立画稿，轮廓仍能看出八个离散朝向。

[八向画稿、可编辑图层、连续动作和骨骼预览](https://github.com/accomplish07zrh-eng/LYTHOMERE/tree/4afb329f5b1238f5f6204a87a32b6cd62194bd7b/collection/characters/whale-maid)

本地用最终睁眼画稿给 Wan 提供了抬手前后的两个姿势。生成片段中的眼睛保持了睁开，手指和袖口在途中变形，最后几帧的嘴形也与画稿有差异。逐帧审核后，镇内挥手继续采用可编辑骨骼和画层。RIFE 补帧和 AI 蒙版用于制作预览与选稿。[模型、许可与实际测试记录](https://github.com/accomplish07zrh-eng/LYTHOMERE/blob/4afb329f5b1238f5f6204a87a32b6cd62194bd7b/tools/character-motion/VALIDATION.md)

## 实际运行记录

2026 年 12 月 4 日，在 Windows 11、AMD Ryzen 9 7845HX、NVIDIA GeForce RTX 5070 Laptop GPU 和 Chromium 158.0.8127.91 下，通过 `file:` 离线打开单文件成品。人物实拍使用 1280 × 800、像素比 1、RGBA16F、4 倍多重采样和 3072 × 3072 阴影贴图。

以下是各自连续 12 秒采样的第 95 百分位帧间隔。每一对使用相同的天气、时刻和相机。雨桥行走的 GPU 耗时 P95 为 3.55 毫秒，广场为 3.48 毫秒。

| 机位 | 初次无人观赏 | 人物静止（首轮） | 人物行走 | 返回无人观赏 |
| --- | ---: | ---: | ---: | ---: |
| 白天广场 | 10.0 ms | 13.3 ms | 10.0 ms | 10.0 ms |
| 雨中石桥 | 10.0 ms | 10.0 ms | 10.0 ms | 6.8 ms |

第一次进入人物模式需要测量街道和家具的位置。在这台机器上，从发出进入指令到第一帧人物可见约 1.76 秒。测量通行空间时，镇景更新了 72 帧，最长帧间隔为 26.8 毫秒。加载后的八轮进出和转向中，几何、纹理和着色程序的计数保持一致。触屏操作使用 Chromium 触点事件验证，移动设备的实际帧时间仍待实测。

- 人物模式实拍了 13 组同机位的有人与无人画面。近景录像覆盖完整挥手与回落、表情和眨眼。桥面、桥洞、河阶和室内录像或照片均来自运行中的 WebGL 场景。
- 寻路检查覆盖 15 组出发地与目的地，并实际走过石桥、桥下、河阶、坡道及观测亭门槛。人物在柜台、河面、泉池、铁路及边界探测点停步或拒绝进入。
- 原版和本版无人模式各用四个相同机位拍摄了全镇、广场、装订书铺与雨桥。另跑了覆盖全天 24 小时的 145 次光照采样、九组额外环境组合、五处室内剖切及列车回归。离线测试的网络请求和浏览器错误均为零。

本次验收的 `Brumere.html` 的 SHA-256 为 `0477df1c4c82740af2fc83788aebe9ded5a44eb40a2dbc5c4da963325d3772f3`。在完成递归克隆、安装依赖和构建后，可使用以下命令复验。

```sh
node tools/resident-navigation.mjs --with-art
node tools/resident-portraits.mjs --sha=0477df1c4c82740af2fc83788aebe9ded5a44eb40a2dbc5c4da963325d3772f3
node tools/verify.mjs
```

测试需要安装 Chrome、Chromium 或 Edge，支持通过 `CHROME` 指定可执行文件。前两条在 `captures/` 下保存路径、同机位照片、连续录像及原始采样。
