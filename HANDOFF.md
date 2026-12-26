# Brumère 居民动作接入交接

更新时间：2026-12-26
当前分支：`codex/resident-animation`
当前提交：`ead3ba6`（Match resident locomotion to ground travel and load portable cast clips）

## 任务目标与验收标准

延续当前分支的居民动作接入工作，确认步态按实际地面距离推进、外部人物清单可加载、图集共享与淘汰正常，且独立构建可运行。验收包含定向单元测试、构建、人物清单、浏览器动作回放、桥面移动回放和批量资源性能检查。

## 已完成事项

- 已读取并核对仓库状态。项目根目录原先没有 `HANDOFF.md`，本文件为本次补建。
- 已运行 `node --test src/resident-sequence.test.js`。当前共 4 个测试全部通过。
- 已运行 `npm run build`。成功生成 `dist/index.html`，当前构建 SHA-256 为 `3305708cb6165fe01c3dc6e6f2ab6c235635d7c3319ab48692cb00b20d74ccdf`。
- 已运行 `node tools/resident-clip-manifest.mjs dist/resident-production/delivery`。12 位居民均注册成功。
- 已启动本地服务并运行 `node tools/resident-cast-study.mjs ...`。当前构建对 12 位居民各展示了 24 段动作和 2 张场景照片，退出码 0。输出在 `captures/cast-all-current/`。另保留单角色样本 `captures/cast-current/`。
- 已运行 `node tools/resident-sequence-cost.mjs --run`。town、single、same12、mixed12 两轮均完成，GPU 资源释放检查通过。当前结果写入 `dist/resident-production/evidence/cost/`。
- 已运行 `node tools/resident-gait-proof.mjs dist/index.html captures/gait-current-20261226`。3045 帧，覆盖 `idle`、`walk`、`run`，页面错误和远程请求均为 0，动作结束状态为 `idle`，P50/P95 帧间隔约 3.3/4.4 ms。
- 续接后再次运行定向测试，4 个测试全部通过。
- 续接后重新构建成功，当前 `dist/index.html` SHA-256 为 `52b5c441bfa93599ab8269e28b4fb9e4284b45806070880bf7f678dbd05cce4b`。
- 续接后重新运行人物清单检查，12 位居民均注册成功。
- 续接后运行 `node tools/resident-gait-proof.mjs dist/index.html captures/gait-current-20261226-followup`。3026 帧，覆盖 `idle`、`walk`、`run`，页面错误和远程请求均为 0，动作结束状态为 `idle`，P50/P95 帧间隔约 3.3/4.4 ms。输出在 `captures/gait-current-20261226-followup/`。
- 已对 59 个 JS/MJS 文件做语法检查，全部通过。
- 已验证现有 `dist/Brumere-Art-Kit/`。安装临时 `gltf-validator@2.0.0-dev.3.10` 后，模型 330 个、场景件 318 个、人物 8 个方向、画稿像素差 0，验证退出码 0。`dist/Brumere-Art-Kit.zip` 回读校验通过，共 702 个条目。

## 当前状态

- 本次会话没有修改源代码或提交新 commit。
- 工作区里已有两个未跟踪项，`seat-crop.png` 与 `tools/art-kit/`。核对后确认它们没有被当前源码引用，属于独立素材工具和图片产物。本次保留在工作区，不纳入居民动作功能交付，也未删除。
- 本次生成的构建和回放证据位于被忽略的 `dist/`、`captures/` 子目录。

## 未完成事项与风险

- 当前构建的 12 位居民完整 `resident-cast-study` 已复拍并通过。批量性能检查也覆盖 12 位清单和 mixed12 资源路径。
- `node --test` 不适合作为本仓库的全局测试命令。它会递归发现 `local-releases/` 下许多历史项目测试，并因缺少各自依赖或外部路径而失败。项目自身的定向命令是 `node --test src/resident-sequence.test.js`。
- 浏览器回放使用本机 Windows Chrome 159、NVIDIA RTX 5070。其他浏览器、移动设备和跨平台性能仍未验证。
- `tools/art-kit/` 与 `seat-crop.png` 已决定暂不纳入本次交付。它们仍保持未跟踪状态，若后续要发布素材打包工具，再单独处理。

## 下一步第一条指令

```powershell
Get-Content -Raw HANDOFF.md
```

然后核对 `git status --short`。`tools/art-kit/` 与 `seat-crop.png` 已确认保留在工作区但不纳入本次交付。若继续验证居民动作，先运行：

```powershell
node --test src/resident-sequence.test.js
```

本次续接已完成上述测试、构建、人物清单和桥面回放验证。当前源代码改动仍在工作区，尚未创建新 commit。

## 关键约束

- 不重复已完成的源代码改动和验证。
- 不把真实密钥、密码或本机私有路径写入仓库。
- 生成证据可继续放在 `dist/` 或 `captures/`，正式交付前应确认是否需要清理或提交。
