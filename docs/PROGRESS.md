# PROGRESS · 项目存档点与职责索引

## 一、当前进度快照

- **更新时间**：2026-12-13
- **当前状态**：已完成 `PLAN.md` **Step 0 – Step 26**（含 V2.0 划区自生长、四阶需求与旧城改造、3D 箭雨重炮防线、肉鸽三选一领主赐福、无限迷雾海图与多分岛殖民，以及增量轮次日内实时划区脉冲、任务智能圈区一键筑城、左上角独立货币看板与极简 HUD 收口）。九语种 i18n（`1186` 行 `0 missing / 0 stale / 0 bare`）、`typecheck`、`eslint --max-warnings 0`、全量单测与 Playwright E2E（`226/226` 文件、`2677 passed | 12 skipped`，其中 `charter.e2e.test.ts` `18/18`、`interface.e2e.test.ts` `16 passed | 2 skipped`）及 `npm run build`（`1141 modules`）全部通过。
- **最近完成**：Step 26 九语种静态 i18n 对齐、Playwright 实机 E2E 回归与记忆库同步（核验 `src/i18n/locales/{zh,es,fr,pt,ja,ko,de,tr}.json` 全量 `1186` 词条与占位词零错漏；补充 `src/ui/charter/hud.test.ts` 与 `tests/e2e/charter.e2e.test.ts` 覆盖“划区日内脉冲自动长建筑”、“点击右侧任务自动圈区并确认一键筑城”及“左上角独立货币面板 `charter-left-dock` / `charter-currency` 在 `1280×800` 下与角标/顶栏/浮卡/抽屉零重叠”三大验收链路；同步修复 `canRingBell` 可达岸线校核、`charter.e2e.test.ts` 滨海造房优先级及 `tests/e2e/interface.e2e.test.ts` / `start.e2e.test.ts` 回归稳定性）。
- **下一步待执行**：全部已规划步骤（Step 0 – Step 26）均已完成并验绿。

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

### 2.2 规划新增经营模块（Step 1–26 已全量落地）
- `src/style/economy.ts` [已完成]：通过 `defineStyle('economy', ...)` 注册全扁平经营数值键（四资源初始值、仓储、跑腿产消、`10→16` 购木与四大政令数值、林木再生与花园收益、划区日内脉冲参数 `zoneGrowthInitialDelaySec = 2.5` / `zoneGrowthIntervalSec = 14`、四阶需求与旧城改造开销、海图探索与分岛成本、及章节胜负阈值），并提供 `blockCost`/`floorCost`/`edgeCost` 查表函数。
- `src/world/ledger.ts` & `src/world/ledger.test.ts` [已完成，17 tests]：纯函数 `LedgerState`（含 `steward`、`upgrades`、`blessings`、`zones`）、四阶市民需求 `evaluateCitizenTier`（`1–12 / 13–25 / 26–42 / 43–60`）、递增开销旧城升阶改造、模块化丰碑倍率、仓储上限、蓝图净差额 `diffBlueprintCost`（乘法折上折防套利）及四幕胜负判定。
- `src/world/charter-save.ts` & `src/world/charter-save.test.ts` [已完成，10 tests]：`.town` JSON 信封 `charter` 扩展读写（含 `worldHash` 校验、向后兼容 `steward`/`upgrades`/`blessings`/`zones` 与损坏字段清洗）及 `TownStorage` 注入式 Sidecar 持久化。
- `src/world/zones.ts` & `src/world/zones.test.ts` [已完成，6 tests]：第 3 层纯函数居住区 `residential` / 农林区 `agro` 掩码、`extractZoneBoundaryEdges` 边界线提取、`draftBlockedColumns` 草稿避让与 `rankResidentialCandidates` / `rankAgroCandidates` 确定性生长候选规划。
- `src/world/blessings.ts` & `src/world/blessings.test.ts` [已完成，4 tests]：12 张三流派（箭雨军阀 / 黄金重炮 / 神圣巨构）领主赐福圣物定义、`@/core/rand` 确定性三选一抽卡与累积乘区汇总。
- `src/world/empire.ts` & `src/world/empire.test.ts` [已完成，5 tests]：第 3 层纯函数无限环带迷雾海图生成器（`ring = 1, 2, 3...` 稳定产出海盗巢穴、异国城邦与无主丰饶新岛）及舰队战力/外交远征判定。
- `src/world/empire-save.ts` & `src/world/empire-save.test.ts` [已完成，3 tests]：依赖注入 `TownStorage` 的多岛与海图 `EmpireSaveV1` Sidecar 持久化，支持母岛与 `48×48` 殖民分岛往返切换不丢档。
- `src/life/economy/events.ts` & `src/life/economy/events.test.ts` [已完成，5 tests]：通过 `declare module '@/life/api'` 扩充 `SignalEvents.errandStepDone` 与 `raidLootDropped`；配合 `board.ts` / `town/index.ts` / `crowd.ts` / `people.system.ts` 完成零侵入跑腿完成信号桥接、`trade:unload` 载荷差值计件、`effectiveCap` 防刷回减员与 `townBrisk` 快步控制。
- `src/life/economy/bridge.ts` [已完成]：定义 `CharterBridge`（含 `getMetrics`/`getProjectedOutput`/`getStewardStatus`/`getTierStatus`/`getMonuments`/`getUpgradesStatus`/`getBlessingsStatus`/`getZones`/`getZoneGrowthStatus`/`getSeaChart`/`getEmpireState`/`getEmpirePower`/`getEmpireSummary`/`ringRaidBell`/`repelRaid` 等）、`ZoneGrowthStatus`、`ZoneGrowthBlockReason`、`CharterDefenseStatus`、`CharterWorldHooks`、`charterOf(stage)`、`urlCharterMode()`、`urlCharterChapter()` 及 `extractTownSummary`。
- `src/life/economy/economy.system.ts` & `src/life/economy/economy.system.test.ts` [已完成，21 tests]：`defineSystem({ id: 'economy', order: 25 })`，默认 `'sandbox'` 被动隔离；`'charter'` 下实现实时收支速率、城主管家三大托管、林木再生与生态收益、四大政令、哨塔/灯塔/城堡海防与 `repelRaid()`、Wave 1–5+ 无尽波次与提前摇铃、划区日内施工脉冲调度器（`~2.5s` 首轮响应 + `~14s` 周期触发 + 阻塞原因暴露）及跨岛海图收益汇总。
- `src/life/economy/defense.system.ts` & `src/life/economy/defense.system.test.ts` [已完成，5 tests]：驱动哨塔、重炮塔、灯塔与城堡 3D 抛物线箭雨/火炮实体弹道索敌击杀海盗与贼船，触发战利品爆金入账与 `dispose()` 句柄彻底释放。
- `src/app/blueprint.ts` & `src/app/blueprint.test.ts` [已完成，10 tests]：蓝图草稿暂存会话 `BlueprintSession`（草稿态 `Undo/Redo`、皇家工匠 `-25%` 乘法折上折、动工前置验资扣费与跨动工 Undo 封锁）、六大空间配方增量对比与 `projectedDelta` 预期产能增量预演。
- `src/ui/charter/hud.ts` & `src/ui/charter/hud.css` & `src/ui/charter/hud.test.ts` [已完成，4 tests]：极简居中顶栏（岛屿·季节天数 + 暂停/1×/2×/4× + 波次摇铃）、左上角独立货币与资源面板（`charter-left-dock` / `charter-currency`，含 5 枚手绘 SVG 图标、阶层/海防徽章及右侧互斥展开资源浮卡）、四合一【领主内政】抽屉（贸易政令 / 管家 / 旧城改造 / 领主圣物 + 海图入口）、底部建造坞整合划区开关栏、海盗警戒浮条及草稿确认条。
- `src/ui/charter/piece-card.ts` & `src/ui/charter/piece-card.test.ts` [已完成，2 tests]：托盘悬停/选中建筑经营功能百科卡（`pointer-events: none`，避让草稿条与确认条，沙盒自动隐藏）。
- `src/ui/charter/scroll.ts` & `src/ui/charter/scroll.test.ts` [已完成，2 tests]：右上角默认展开的四幕特许状可点击目标卷轴（含 `Auto-Plan` 徽标与实时经营通知、胜利/失败结算弹窗）。
- `src/ui/charter/guide.ts` & `src/ui/charter/guide.test.ts` [已完成，7 tests]：任务驱动智能选区与复合建筑群规划器（连通居住区+多栋民居路网、浅岸 3 格栈桥+鱼摊、`3×3` 广场+外缘双摊、麦田+风车+面包坊等，内置 `R-H05` 岸线船屋规避与 `buildNav`/`usableDoors` 零堵门核验），画布高亮叠加层、`worldToScreen` 定位标及【确认自动营建（Enter）】一键筑城联动。
- `src/ui/charter/zones-overlay.ts`、`raid-fx.ts`（`raid-fx.test.ts` 1 test）、`blessings.ts`（`blessings.test.ts` 1 test）、`sea-chart.ts`（`sea-chart.test.ts` 2 tests）[已完成]：非阻断划区边界 SVG 高亮层、海盗来袭方向预警与金色战利品飘字、暂停态三选一领主赐福弹窗及手绘羊皮卷无限迷雾世界海图弹窗（`KeyM` / `Esc`）。
- `src/ui/files.ts`、`src/ui/menu.ts` & `src/app/main.ts` [已完成]：`.town`/`.littlecity` 双向兼容、空白孟春独立开局、`connectCharterWorldHooks`（树木再生、废墟修复、划区日内生长、`autoBuildQueue` 分步筑城、多分岛切换）与全套 HUD/海图/赐福生命周期挂载。
- `src/i18n/locales/*.json` & `tools/translate/lines.test.ts` [已完成，18 tests]：九语种（`en/zh/es/fr/pt/ja/ko/de/tr`）全量 `1186` 条词条静态字面量对齐，`0 missing / 0 stale / 0 bare`。
- `tests/e2e/charter.e2e.test.ts` [已完成，18 tests]：Playwright 实机 E2E 完整覆盖草稿动工持久化、`chapter=4` 与模式切换、空白孟春隔离、资源百科与任务定位、`1280×800` 左上角独立货币面板/浮卡/抽屉/顶栏/划区栏零重叠、哨塔海防与悬赏驱离、点击任务自动圈区与一键筑城、划区黎明与日内脉冲自动生长、四阶需求与旧城改造、3D 防线弹道与摇铃爆金、三选一领主赐福、无限迷雾海图及多分岛殖民联动。

## 三、已知风险与待排查项（Pitfalls Watchlist）

1. **外置硬盘 `._*` 隐藏文件风险**：`/Volumes/LaCie/` 下易产生 `._*.ts` AppleDouble 文件，已在 `package.json` 门禁前置流程串联 `dot_clean -m .` 并加入 `.gitignore`，避免 Vitest / Vite `import.meta.glob` 误读（`tests/discovery.test.ts`）。
2. **`world` 禁引 `resolve` 层级门禁**：`eslint.config.js` 严格校验 8 层单向依赖，`src/world/ledger.ts`、`zones.ts`、`blessings.ts`、`empire.ts`（第 3 层）严禁 `import` `@/resolve/*`（第 4 层），仅接收纯数据计数摘要。
3. **`TIME.maxStep = 0.1s` 吞 `4x` 倍速**：`signals.advance(dt)` 内部截断最大步长为 `0.1s`，主循环通过 `advanceCharterFrame` 子步循环（分步调用 `signals.advance` + `life.update`）保证 `2x/4x` 不掉速。
4. **`crowd.sync` 导致离岛居民诈尸刷回**：原版每次建筑改动触发 `crowd.sync` 会按固定 `cap` 补满人数并取消 `leaving`，通过动态人口上限 `effectiveCap` 锁定低民心减员。
5. **原版 `director.rebuild` 免费自动修缮**：`mischiefOf(stage).rebuild` 默认为 `true`，接管修缮扣费并在缺料时置 `false` 暂停自动修缮以防零成本白嫖修复。
6. **`L56` 集市 8 邻域排空与 `shop:bakery` 随机性**：`L56` 规则排除已有 `stall` 8 邻域的广场格子，`stall` 需贴放于 `≥ 3×3` 广场外边缘；`R-H07` 的 `shop:bakery` 为 1/7 种子随机，配方判定按 `L51` 兼容 `shop/inn/market-stall`。
7. **满仓空跑与 `trade:unload` 载荷差值计件**：`deliverStep` 满仓返回 `false` 时不记账；`trade:unload` 在 `host.arrived` 调用 `step.done(p)` 前后对比 `p.load` 精确提取 `unloadedCount`。
8. **九语种 AST 静态扫描门禁**：`tools/translate/lines.test.ts` 对 `src/ui/**` 与 `src/app/**` 做 AST 扫描，要求 `t('...')` 必须传入英文字符串字面量，且 `el / iconButton / toast / banner / refuse` 中不得出现裸英文词。

## 临时交接区（熔断现场留存）

- 暂无异常或未决 Bug（已完成 step-26）。
