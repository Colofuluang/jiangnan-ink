# PROGRESS · 项目存档点与职责索引

## 一、当前进度快照

- **更新时间**：2026-12-12
- **当前状态**：已完成 `PLAN.md` **Step 0 – Step 14**（V1.2 单岛内政篇全部收官，并已落地 V2.0 第一步城主管家自动托管与晨报建议系统）。九语种 i18n（`941` 行 `0 missing / 0 stale / 0 bare`）、`typecheck`、`lint`、焦点单测/门禁（`10` 个文件 `70` 条用例）、Playwright E2E（`9/9`）及 `npm run build` 全部通过。
- **最近完成**：Step 14 V2.0·城主管家（Steward）自动托管与晨报建议系统（第 2 幕或人口 `≥ 12` 解锁；支持防饥荒购粮、补料修废墟、银币 `≥ 30` 悬赏防海盗三大防重入开关与行动日志；上线【管家】浮卡、晨报一键跳转 `CharterGuide` 及 `CharterSaveV1` 向后兼容持久化）。
- **下一步待执行**：Step 15 V2.0·《Foundation》三大路线声望（商贸 / 军武 / 奇观）与远征军备养成。

## 二、底座仓库与核心文件职责地图

开源底座路径：`/Volumes/LaCie/Little City模拟经营/littlecity-yaoderek-bloom-s-monkey-city-builder`

### 2.1 原版关键模块（只读 / 最小桥接）
- `docs/swarm/CONTRACTS.md` & `eslint.config.js`：**冻结契约与 8 层架构守卫**（决定所有新增模块必须落在既有层级目录内，严禁改动 `src/core/**`）。
- `src/resolve/index.ts` & `staged.ts`：两阶段纯函数推演引擎（`resolveShape` 同步计算建筑合并与 80+ 角色用于蓝图预览；`resolveDressing` 生成装饰与 `NavGraph` 步行路网）。
- `src/life/signals.ts` & `season.ts`：全局唯一时钟、风场、四季（`1 天 = 480s`，`1 季 = 3 天`）与雨雪天气信号源。
- `src/life/town/board.ts` & `chains/*.ts`：25 条现成居民跑腿与活动链（`bread.ts`, `fish.ts`, `trade.ts`, `harvest.ts`, `market-day.ts`, `places.ts`, `wedding.ts` 等），`host.arrived` 为物理交割唯一收口点。
- `src/life/people/people.system.ts`：驱动 `LivingTown`（`crowd + board`）与 60 名实体小人绘制，挂载 `window.__lcTown`。
- `src/world/save.ts` & `src/app/towns.ts`：`LC` v1–v5 分享码编解码、`.town` JSON 信封导出与 `Keeper` 多存档自动备份管理。
- `src/app/game.ts` & `main.ts`：编辑历史栈、`preview(world)` 无副作用形状预测与帧循环入口。

### 2.2 规划新增经营模块（Step 1–14 已落地）
- `src/style/economy.ts` [已完成]：通过 `defineStyle('economy', ...)` 注册全扁平经营数值键（四资源初始值、仓储、跑腿产消、`8→20` 购木与四大政令数值、林木再生与花园/潮汐馈赠、地块/地形造价、铁匠铺折扣、管家解锁/托管阈值及章节胜负阈值），并提供 `blockCost`/`floorCost`/`edgeCost` 查表函数。
- `src/world/ledger.ts` [已完成]：纯函数 `LedgerState`（含 `steward: StewardConfig`）、`isStewardUnlocked`、仓储上限计算（禁引 `@/resolve/*`）、蓝图净差额 `diffBlueprintCost`（支持铁匠铺折扣与皇家工匠 `-25%` **乘法折上折** `0.70×0.75=0.525>0.50` 防套利）及四幕胜负判定。
- `src/world/ledger.test.ts` [已完成]：13 条单测覆盖数值注册、仓储折扣、乘法折上折防套利、草稿抵扣、拆除退料、地形改造、冬季粮耗及胜负判定。
- `src/world/charter-save.ts` [已完成]：`.town` JSON 信封 `charter` 扩展读写（含 `worldHash` 校验、向后兼容可选 `steward` 解析与损坏字段清洗）及 `TownStorage` 注入式 Sidecar 持久化（零修改 `src/world/save.ts`）。
- `src/world/charter-save.test.ts` [已完成]：7 条单测覆盖 `.town` 双向兼容、原版降级、旧版无 `steward` `v: 1` 存档默认全关、`worldHash` 错配隔离及损坏存储兜底。
- `src/life/economy/events.ts` [已完成]：通过 `declare module '@/life/api'` 扩充 `SignalEvents.errandStepDone`；配合 `board.ts` / `town/index.ts` / `crowd.ts` / `people.system.ts` 完成零侵入跑腿完成信号桥接、`trade:unload` 前后载荷差值计件、`effectiveCap` 防刷回减员与 `townBrisk` 快步控制（配套 `src/life/economy/events.test.ts` 5 条单测）。
- `src/life/economy/bridge.ts` [已完成]：定义 `CharterBridge`（含 `getStewardStatus`/`setStewardConfig`）、`CharterMetrics`（含 `projected: ProjectedOutput`）、`ProjectedOutput`、`computeProjectedOutput`（设施预期日产能、在岗劳力满足率与容量单一真源）、`computeStewardAdvice`、`StewardStatus`、`CharterDefenseStatus`、`CharterDecreeStatus`、`CharterWorldHooks`、`REPEL_RAID_COST`、`CharterNotice`、`charterOf(stage)`、`urlCharterMode()`、`urlCharterChapter()`、`hasWatchtower` 及 `extractTownSummary`。
- `src/life/economy/economy.system.ts` [已完成]：`defineSystem({ id: 'economy', order: 25 })`，默认 `'sandbox'` 被动隔离；`'charter'` 下实现实时收支速率 `getMetrics()`（含预期日产能 `getProjectedOutput()`）、城主管家三大防重入自动托管（黎明防饥荒购粮、补料修废墟、银币 `≥ 30` 悬赏防海盗）与行动日志、林地/花园/每 2 天潮汐馈赠、非凛冬树木 `< 18` 再生回调、四大政令、哨塔/灯塔/城堡海防与防重入 `repelRaid()`。
- `src/life/economy/economy.system.test.ts` [已完成]：11 条无渲染器单测覆盖沙盒隔离、跑腿/日常上限、冬夏跨日与离岛、`director.rebuild` 扣费暂停、海防与 `repelRaid()` 防重入、实时速率、`computeProjectedOutput`、林地/花园/潮汐/四大政令及城主管家解锁/自动托管/沙盒静默。
- `src/app/blueprint.ts` [已完成]：蓝图草稿暂存会话 `BlueprintSession`（草稿态内 `Undo/Redo`、同步读取皇家工匠 `-25%` 乘法折上折、动工前置验资扣费提交与跨动工 Undo 封锁）、六大空间配方增量对比预测器及草稿 `projectedDelta` 预期日产能/容量增量预演。
- `src/app/blueprint.test.ts` [已完成]：8 条单测覆盖草稿增删零净费、动工后撤回锁定、皇家工匠乘法折扣、动工前置验资、地形改造、六大空间配方增量识别及草稿 `projectedDelta` 预演。
- `src/ui/charter/hud.ts` & `src/ui/charter/hud.css` [已完成]：手绘风顶部仪表盘（`1280px` 紧凑防重叠布局，含【人口】、基于 `projected` 的粮/材/币预计日净速率角标、【海防状态徽章】、互斥展开的【贸易/政令】/【管家】/资源百科三浮卡及 `Esc` 优先关闭、晨报跳转与近期日志、子步倍速与快捷键）、海盗警戒浮条、光标配方气泡、含 `projectedDelta` 徽章的底部蓝图确认栏、托盘造价角标及动态沙盒控件屏蔽（配套 `src/ui/charter/hud.test.ts` 4 条单测）。
- `src/ui/charter/piece-card.ts` & `src/ui/charter/piece-card.test.ts` [已完成]：特许经营模式托盘悬停/选中建筑功能百科卡（配合 `src/ui/tray.ts` 新增 `onHover` 订阅支持），展示造价、单块产能/容量与进阶配方；具备 `pointer-events: none` 防闪烁、`.lc-above-draft` 避让草稿条与沙盒模式隐藏特性，配套 2 条单测。
- `src/ui/charter/scroll.ts` & `src/ui/charter/scroll.test.ts` [已完成]：右上角默认展开的四幕特许状可点击目标卷轴（含操作指引副行）、含潮汐馈赠与管家行动的实时经营提示、胜利/失败弹窗闭环（配套 2 条单测）。
- `src/ui/charter/guide.ts` & `src/ui/charter/guide.test.ts` [已完成]：智能平地/浅岸选址引擎（`h === 1` 浅岸连续 `3` 格栈桥、城镇同高连通平地 BFS、完整 `3×3` 平地广场与贴栈桥鱼摊）及任务点击三联动引导器（自动选块、镜头聚焦、画布定位标、石阶提示与【在此预摆草稿】复合蓝图试摆），配套 4 条单测。
- `src/ui/files.ts` & `src/app/main.ts` [已完成]：`.town`/`.littlecity` 双向兼容、空白孟春独立开局、`connectCharterWorldHooks`（`@/core/rand` 确定性林木再生严格避让未提交草稿并通过 `game.amend` 落树/修废墟）、`CharterGuide` 一键试摆与管家晨报跳转联动、托盘 `CharterPieceCard` 悬停/选中联动及管家配置即时持久化。
- `tests/e2e/charter.e2e.test.ts` [已完成]：9 条 Playwright 浏览器 E2E 实测，覆盖草稿动工与刷新恢复、`chapter=4` 与模式切换、空白孟春独立开局、资源百科与任务定位引导、`1280×800` 顶部仪表盘防重叠、哨塔升级海防与悬赏驱离、一键试摆草稿 `Enter` 动工、【贸易/政令】购木/庆典/`Esc` 关闭、悬停托盘功能百科卡与草稿预演，以及城主管家解锁/切换持久化/晨报定位联动/沙盒隐藏。

## 三、已知风险与待排查项（Pitfalls Watchlist）

1. **外置硬盘 `._*` 隐藏文件风险**：`/Volumes/LaCie/` 下目前已存在 `._*.ts` 文件，必须在 Step 0 执行 `dot_clean -m .` 并串联至非冻结测试前置流程，确保 Vitest / Vite `import.meta.glob` 不误读二进制 AppleDouble 文件（`tests/discovery.test.ts`）。
2. **`world` 禁引 `resolve` 层级门禁**：`eslint.config.js` 严格校验 8 层单向依赖，`src/world/ledger.ts`（第 3 层）严禁 `import` `@/resolve/plan`（第 4 层 `ShapePlan`），只能接收纯数据计数摘要。
3. **`TIME.maxStep = 0.1s` 吞 `4x` 倍速**：`signals.advance(dt)` 内部截断最大步长为 `0.1s`，直接放大 `dt` 会在低帧率时掉速，Step 6 主循环必须采用子步循环（分步调用 `signals.advance` + `life.update`）。
4. **`crowd.sync` 导致离岛居民诈尸刷回**：原版每次建筑改动触发 `crowd.sync` 会按固定 `cap` 补满人数并取消 `leaving`，必须通过动态人口上限 `effectiveCap` 锁定低民心减员。
5. **原版 `director.rebuild` 免费自动修缮**：`mischiefOf(stage).rebuild` 默认为 `true`，Step 4 必须接管修缮扣费逻辑，缺料时置 `false` 暂停自动修缮以防零成本白嫖修复。
6. **`L56` 集市 8 邻域排空与 `shop:bakery` 随机性**：`L56` 规则会排除已有 `stall` 8 邻域的广场格子，`stall` 必须贴放于 `≥ 3×3` 广场**外边缘**；`R-H07` 的 `shop:bakery` 为 1/7 种子随机，配方判定需按 `L51` 真实降级链兼容 `shop/inn/market-stall`。
7. **满仓空跑与 `trade:unload` 载荷差值计件**：`deliverStep` 满仓返回 `false` 时绝不记账；`trade:unload` 卸货 0 件时不会返回 `false`，必须在 `board.ts` 的 `host.arrived` 调用 `step.done(p)` 前后对比 `p.load`（如 `'cart-3' → 'cart'`）来精确提取 `unloadedCount`。
8. **九语种 AST 静态扫描门禁**：`tools/translate/lines.test.ts` 对 `src/ui/**` 与 `src/app/**` 做 AST 扫描，要求 `t('...')` 必须传入英文字符串字面量，且 `el / iconButton / toast / banner / refuse` 中不得出现裸英文词。

## 临时交接区（熔断现场留存）

- 暂无异常或未决 Bug（已完成 step-16）。
