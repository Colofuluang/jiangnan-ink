# Gemini Carbon 需求预处理记录 · little-city

- **项目目录**：`/Volumes/LaCie/Little City模拟经营`
- **记录时间**：2026-12-12T13:52:01.093Z
- **预处理引擎**：`gemini-desktop-app`（模型：`Gemini.app (Carbon)`）
- **关联会话 ID**：`b28b978cb4626f44`

## 用户原始需求
请你根据当前项目真实进度继续开发

## Carbon 整理后的《焚决》立项三问
- **一句话定位**：基于 yaoderek/littlecity 手绘水墨海岛底座的非侵入式外挂模拟经营游戏（《微缩海岛志 / Little Harbor Charter》），当前源码真实进度已完成 Step 0–14（V1.2 单岛内政闭环 + V2.0 城主管家托管），即将进入 V2.0 Step 15 的《基石》划区涂画与有机自生长迭代。
- **MVP 核心动作**：在特许经营模式下回调开局资源张力（关闭每 2 日免费潮汐馈赠、港口购木调整为 10 银币换 16 建材），并用领主划区画笔涂画【居住区】与【农林区】，跨周期自动铺设连通小路并有机长出零堵门（shutIn=0）民居与农林作物，刷新存档完整保留且沙盒模式 100% 隔离。
- **Non-Goals**：
  - 本轮坚决不做 Step 16 的居民四阶需求膨胀、旧城升阶改造与模块化丰碑倍率
  - 本轮坚决不做 Step 17–18 的海盗军团波次、3D 实体箭雨重炮弹道、杀敌爆金及三选一肉鸽领主赐福
  - 本轮坚决不做 Step 19–20 的无限迷雾世界海图与多分岛实景殖民扩地
  - 绝不修改 src/core/** 等 Stage 0 冻结契约文件，不引入后端服务或 React/Tailwind 等外部框架

## 建议路线图步骤
- [ ] Step 1：外置盘清理与基线校准——在源码目录执行 dot_clean -m . 清理 macOS AppleDouble（._*）文件，核验 node >= 22.12 与现有 npm run check 基线全绿；明确 Step 15–20 近期提交仅为空壳文档勾选，代码真实基线为 Step 14。
- [ ] Step 2：前期难度回调与第 3 层纯函数划区数据模型——在 src/style/economy.ts 与 src/life/economy/economy.system.ts 关闭无条件每 2 日潮汐免费馈赠、将港口购木调整为 10 银币→16 建材；新建 src/world/zones.ts（严禁引用 @/resolve/* 与 Math.random）定义居住区/农林区格子掩码及增删查询纯函数，并在 src/world/charter-save.ts 扩展向后兼容的 CharterSaveV1 持久化与单测。
- [ ] Step 3：有机自生长引擎与草稿避让接入——在 src/life/economy/ 与 src/app/main.ts 接入受控 game.amend 自生长逻辑，在粮草与民心达标时按 @/core/rand 确定性寻平地铺设连通 path（1 层高差自动凿石阶）并长出不堵门（shutIn=0）民居及农林区林木/麦田，严格避让未提交 draftWorld 草稿格，确保沙盒模式 100% 静默。
- [ ] Step 4：划区画笔交互、画布边缘高亮与九语种 i18n——在 src/ui/charter/ 新增仅限特许经营模式可见的【居住区 / 农林区】划区涂画工具与画布区域边缘高亮渲染（纯 el + textContent 防 XSS，遵循 Esc 优先关闭与按键防冲突），所有新增文案使用静态字面量 t('...') 并同步补齐 8 语种 JSON。
- [ ] Step 5：全量门禁验证与文档存档同步——补充 zones / economy.system / charter-save 单测与 Playwright E2E（覆盖涂画→跨周期自生长零堵门→刷新持久化→沙盒隔离），跑通 dot_clean -m . && npm run check、i18n 零漏译扫描与 npm run build 后，同步更新 docs/PLAN.md 与 docs/PROGRESS.md。

## 风险与防坑提示
- Git 历史失真提醒：20589dd–9c217e1 六次提交仅为 docs 勾选变更，未包含 Step 15–20 任何业务代码；工作区 docs/PLAN.md 已恢复未勾选状态，切勿误判 Step 15–20 已实现。
- 外置硬盘 AppleDouble 污染：/Volumes/LaCie 下持续产生 ._* 文件（已触发 .git/objects/pack/._pack-*.idx 警告），每次测试、构建或 git 操作前务必先执行 dot_clean -m . 防止 import.meta.glob 误读二进制文件。
- 8 层单向依赖与冻结契约红线：src/world/zones.ts 属第 3 层，严禁 import 第 4 层 @/resolve/* 或使用 Math.random/DOM；严禁修改 src/core/** 及 docs/swarm/CONTRACTS.md 冻结文件。
- 自生长防冲突与九语种 AST 门禁：受控 game.amend 落房/铺路必须严格避让 draftWorld 未提交草稿格并校验门前通路防 shutIn；所有 UI 文案必须使用静态英文字符串字面量 t('...') 并补齐九语种译文，否则 tools/translate/lines.test.ts 门禁会失败。
