# Gemini Carbon 需求预处理记录 · little-city

- **项目目录**：`/Volumes/LaCie/Little City模拟经营`
- **记录时间**：2026-12-13T05:56:36.670Z
- **预处理引擎**：`gemini-desktop-app`（模型：`Gemini.app (Carbon)`）
- **关联会话 ID**：`2a5d1af614592ab0`

## 用户原始需求
我现在发现目前划定分区之后并没有自动开始进行建筑，而是只是一个贴图，如果可以的话，比如说我点击右边的任务列表，然后系统会自动给出合适的建设区域，然后用户点击确认，即可自动构建城市，而不是需要人一个一个点按，然后目前UI

## Carbon 整理后的《焚决》立项三问
- **一句话定位**：基于 littlecity 手绘水墨海岛底座，支持“点选任务智能圈地一键筑城 + 划区日内实时自生长”与左上角独立货币看板的微缩景观模拟经营游戏（V2.1 自动化筑城与清爽 HUD 迭代版）
- **MVP 核心动作**：点击右侧特许状任务卷轴 → 系统自动勘测地形并在海岛高亮推荐建设区域与复合建筑群预览 → 玩家点击【确认自动营建】即自动落地街区并触发日内实时分区生长，同时通过左上角独立图标化货币面板与去臃肿内政抽屉清爽掌控全局收支
- **Non-Goals**：
  - 坚决不修改 Stage 0 冻结契约文件（src/core/**、src/resolve/plan.ts、eslint.config.js 等），不新增违规顶层目录，不破坏 8 层单向依赖门禁
  - 坚决不污染自由画卷（Sandbox）模式的纯净零造价体验，也不取消玩家使用底部托盘手动精修奇观与微调街景的自由度
  - 坚决不引入 React/Tailwind 等外部前端框架、innerHTML 动态字符串拼接或任何后端服务，保持 100% 纯前端确定性模拟与 CharterSaveV1 旧存档向后兼容

## 建议路线图步骤
- [ ] Step 22：日内实时划区自动施工脉冲与脚手架落成引擎（src/style/economy.ts + src/world/zones.ts + src/life/economy/{bridge.ts,economy.system.ts} + src/app/main.ts：将原本仅跨日黎明 480s 触发一次的 growZones 升级为划区后 ~2.5s 首轮响应 + 日内每 ~14s 定时自动施工脉冲，补齐居住区铺路长房、农林区林木/菜圃/麦田轮作与落成动效通知，并在 CharterBridge 暴露下次施工倒计时与缺粮/低民心/阶层锁死等阻塞原因，严守 buildNav 零堵门与草稿格避让）
- [ ] Step 23：任务驱动智能选区规划与一键确认自动筑城闭环（src/ui/charter/{guide.ts,scroll.ts} + src/app/main.ts：重构右侧任务列表点击联动——点击任一未完成目标时不再只选单个方块让玩家逐格点按，而是自动计算完整推荐建设区域与复合建筑群方案［如人口目标圈定连通居住区+多栋民居路网、渔港目标组合浅岸 3 格栈桥+岸边鱼摊、通商目标组合 3×3 广场+外缘双摊位、备荒目标组合麦田+风车+面包坊］，在画布高亮区域与 3D 预览、展示净造价与预计日收益增量，点击【确认自动营建（Enter）】即扣费分步自动建城并同步写入对应分区持续生长）
- [ ] Step 24：左上角独立货币与资源标识看板重构（src/ui/charter/{hud.ts,hud.css}：将原本挤在顶栏的 9px 资源胶囊抽离至左上角专属锚点［避开左上菜单/指南按钮的 top: 58px, left: 10px］，为银币、建材、粮草、民心、人口/市民阶层单独打造带手绘 SVG 图标标识、清晰名称、当前库存/容量上限与预计日净速率［+X/天］的 12–13px 高可读货币面板；点击任一货币条目在面板右侧就近展开单一收支明细与快捷采买浮卡，彻底消除屏幕中央遮挡）
- [ ] Step 25：全局 UI 去臃肿收口——极简顶栏、四合一【领主内政抽屉】与底部建造坞整合（src/ui/charter/{hud.ts,hud.css,piece-card.ts}：拆解原 20+ 项堆叠顶栏，顶部居中仅保留单行［岛屿·季节天数 + ⏸/1×/2×/4× 倍速 + 波次摇铃］；将散落的［贸易政令］［城主管家］［旧城改造］［领主圣物］4 个按钮与 4 套重叠弹窗整合为单入口多标签【领主内政】抽屉并附待办角标与海图入口；将左上孤立划区小条并入底部建造托盘上方切换栏，收敛建筑百科浮卡高度并与自动营建确认条错位避让）
- [ ] Step 26：九语种静态 i18n 对齐、Playwright 实机 E2E 回归与记忆库同步（补齐 src/i18n/locales/*.json 九语种静态字面量译文确保 0 missing / 0 stale / 0 bare，更新单测与 tests/e2e/charter.e2e.test.ts 覆盖“划区日内自动长建筑”、“点击右侧任务自动圈区并确认一键筑城”及“左上角独立货币面板 1280×800 零重叠”三大验收链路，跑通 dot_clean -m . && npm run check && npm run build 后同步更新 docs/{PLAN,PROGRESS}.md）

## 风险与防坑提示
- 一键自动筑城与日内施工的经济公平与零堵门红线：任务一键自动营建必须复用 diffBlueprintCost / applyBlueprintDiff 按真实净造价验资扣费（缺料时清晰提示并支持一键采买或仅先划区待长），所有自动落成民居必须经 buildNav + usableDoors 校验确保 100% 零堵门（shutIn = 0）且严格避开未提交手动草稿格
- 8 层架构依赖与确定性随机铁律：src/world/zones.ts 属第 3 层，严禁 import 第 4 层 @/resolve/*（ShapePlan 空间配方与路网校验一律放在 guide.ts / main.ts / bridge.ts），所有选址打分扰动一律使用 @/core/rand 确定性种子，严禁 Math.random
- 左上角布局避让与 DOM 安全/测试兼容：左上角货币看板需避让原版 .lc-corner-left（top: 10px, left: 10px 的 38px 菜单与指南按钮）及展开态 .lc-menu（z-index 层级协调）；全程严守 el() + textContent（零 innerHTML）与静态英文字符串字面量 t('...')，迁移 HUD 时保留核心 data-charter-res / data-ui 属性以防既有 E2E 选择器断裂
- 外置盘 AppleDouble 隐藏文件防呆：/Volumes/LaCie 目录下已存在 ._* 文件（含 .git/objects/pack/._pack-*.idx 告警），每次运行测试或构建前必须先执行 dot_clean -m .，防止 Vitest / Vite glob 误扫二进制隐藏文件报错
