# PLAN · 特许经营改造开发路线图

> 源码工作目录：`/Volumes/LaCie/Little City模拟经营/littlecity-yaoderek-bloom-s-monkey-city-builder`
> 严格按单步推进，每完成一步跑通 `dot_clean -m . && npm run check` 并实机核验后勾选 `[x]`。

- [x] **Step 0：外置盘防呆清理与基线健康检查**
  - **目标**：确认当前 `node -v` 满足 `>= 22.12`，执行 `dot_clean -m .` 彻底清理源码仓库下的 macOS `._*` AppleDouble 隐藏文件；在非冻结的 `package.json`（如 `pretest` / `check` 前置流程或清理指引）中串联 `dot_clean -m .` 避免 `._*` 污染 `import.meta.glob`，并在 `.gitignore` 补充忽略 `._*`；完整跑通 `npm test` 与 `npm run typecheck && npm run lint`，确认原版基线 100% 绿灯。
  - **验收标准**：`node -v >= 22.12`，终端无 `._*` 导致的 glob 发现异常，`typecheck`、`lint`、单测全部通过。

- [x] **Step 1：经营数值表与纯函数账本/差额计价引擎（`style` + `world` 层）**
  - **目标**：新建 `src/style/economy.ts`（通过 `defineStyle('economy', ...)` 定义初始资源、季节粮耗倍率、跑腿产出、地块阶梯造价、地形改造造价与铁匠铺折扣）；新建 `src/world/ledger.ts` 实现纯数据 `LedgerState`（含 `effectiveCap` 与 `raidedOnce`）、仓储上限计算、蓝图净差额计价 `diffBlueprintCost(committed, draft, smithyCount)`（纳入 `terrainEdits` 每列每层变化 `2` 建材且不退费、以及开荒伐木/拆除 50% 退费）与四幕章节里程碑纯函数判定；**严禁 `src/world/ledger.ts` 引入 `@/resolve/plan`**，仅依赖 `@/core/*` 与 `@/style/economy`，仓储与角色/标签数量通过纯摘要参数传入；配套 `src/world/ledger.test.ts`。
  - **验收标准**：`ledger.test.ts` 覆盖草稿增删 100% 抵扣、开荒伐木与旧房拆除 50% 退费防套利、`terrainEdits` 升降计价且不退费、铁匠铺 `-15%/-30%` 折扣、冬季 `1.5x` 粮耗与胜负阈值断言，`npm run check` 全绿。

- [x] **Step 2：双轨无损兼容存档扩展（`src/world/charter-save.ts`）**
  - **目标**：不改动 `src/core/world.ts` 与 `codec5` 二进制分享流，新建 `src/world/charter-save.ts` 实现 `.town` JSON 信封扩展（读写可选 `charter: CharterSaveV1` 字段，完整包含 `effectiveCap`、`raidedOnce` 与 `worldHash` 一致性校验）及 `localStorage` 按小镇 ID 绑定的 Sidecar 存取器（`saveCharterState` / `loadCharterState`）；确保原版分享码无 `charter` 字段时平滑降级、损坏或缺失字段安全兜底不抛异常；配套 `charter-save.test.ts`。
  - **验收标准**：带账本的 `.town` 文本可被原版 `readTownFile` 正常解码出 `World`，也能被 `readCharterTownFile` 完整还原资源、年份、人口上限、海盗标记与章节进度，损坏字段安全兜底不抛异常。

- [x] **Step 3：零侵入跑腿完成信号桥接与人口/移速控制接口（`board.ts` + `crowd.ts` + `people.system.ts`）**
  - **目标**：新建 `src/life/economy/events.ts`，通过 `declare module '@/life/api'` 扩充 `SignalEvents.errandStepDone`；在 `src/life/town/board.ts` 的 `BoardOptions` 增加可选 `onStepDone` 钩子，仅在 `host.arrived` 中 `step.done?.(p)` 返回非 `false` 后触发（针对 `trade:unload`，在调用 `step.done(p)` **前后对比 `p.load`**，如从 `'cart-3'` 变为 `'cart'` 计实际卸货 `3` 件，前后不变则计 `0` 件不触发记账，零侵入 `trade.ts`）；在 `board.ts` / `crowd.ts` 预留 `effectiveCap` 动态人口上限（使低民心离岛后不被 `crowd.sync` 诈尸刷回）与全镇 `brisk` 快步开关接口；在 `people.system.ts` 创建 `LivingTown` 时将 `onStepDone` 转发至 `signals.emit('errandStepDone', payload)`；配套单测验证满仓返回 `false` 或卸货 0 件时绝不误记账。
  - **验收标准**：原版 `src/life/town/*.test.ts` 全部保持通过，新增拦截单测精准捕获 `bread:deliver`（区分有无 `bread:lift`）、`fish:deliver`、`pick:basket`、`trade:unload`（载荷差值计件防空刷）、`bread:buy`、`market:buy`、`vend:browse`，且 `effectiveCap` 下调后 `crowd.sync` 不刷回超出人数。

- [x] **Step 4：`economy.system.ts` 运行时经营驱动、海防与修缮接管**
  - **目标**：新建 `src/life/economy/economy.system.ts`（`defineSystem({ id: 'economy', order: 25 })` 自动发现挂载）及运行时状态桥接器：消费 `errandStepDone` 实时入账；在黎明跨日节点结算人口粮耗、驻军军饷、季初王室保底补给（`+10` 建材）、集市日商税与 `shutIn`/废墟民心奖惩；接管 `director.rebuild` 实现受灾建筑首次进入脚手架 `mending` 时按 `2 建材/格` 扣费（缺料时置 `director.rebuild = false` 暂停自动修缮）；实现海防联动（在岗 `lighthouse` 海盗来袭预警并减免登岸恐慌扣民心；未欠饷 `keep/garrison` 缩短海盗在岸劫掠时长 `50%` 并降低起火率，欠饷停用）；实现 `民心 < 40` 时黎明下调 `effectiveCap` 触发离岛、秋 Day 8 未发生海盗袭击时调用 `raids.summon` 保底触发首次登陆，以及 `window.__lcCharter` 调试句柄与 `?mode=charter` URL 直达支持。
  - **验收标准**：无渲染器假 `LifeStage` 下跑通 `economy.system.test.ts` 四季模拟推演（覆盖缺料暂停修缮、海防加成与欠饷停用、低民心减容不复活、秋 Day 8 海盗保底），浏览器控制台可读 `window.__lcCharter` 实时观察小人送达面包后粮草跳动。

- [x] **Step 5：蓝图草稿暂存会话与空间配方预测器（`src/app/blueprint.ts`）**
  - **目标**：在 `src/app/blueprint.ts`（第 8 层，可合法引用 `@/resolve/*`）封装 `BlueprintSession`：特许经营模式下拦截建造/擦除/地形改造输入写入 `draftWorld`，调用 `game.preview(draftWorld)` 与 `view.setGhost(...)` 渲染半透明草稿结构（预算不足时标 `refuse` 提示）；综合对比提交前后的 `ShapePlan.roles`、`ShapePlan.tags` 与 `plazas(ShapePlan.facts)` 提取新激活或升级的六大核心空间配方（主食链兼容 `shop/inn/market-stall`，集市提示外边缘贴放 2 `stall`）；接管草稿态内部 `Undo/Redo`（免扣费），并在 `commit()` 时一次性校验扣减 `Ledger`、调用 `game.editRun` 触发落成脚手架演出，同时封锁跨过已动工节点的 `game.undo()` 回退。
  - **验收标准**：草稿态连续摆 10 格再擦除 10 格净费用为 `0`；草稿态 `Undo/Redo` 正常但确认动工后禁止跨动工白嫖撤销；凑出 `3×3` 广场+外边缘双摊位或民居贴矮塔时准确识别出“繁荣集市 / 铁匠工坊”配方增量；动工后正确扣费并保存。

- [x] **Step 6：手绘风经营 HUD、子步倍速、沙盒屏蔽与九语种国际化（`src/ui/charter/`）**
  - **目标**：在 `src/app/` 主循环以**子步循环**接入倍速乘数（`0` 暂停跳过 `life.update` 仍渲染画面与草稿；`2x/4x` 按单帧分步循环调用 `signals.advance` + `life.update`，规避 `TIME.maxStep = 0.1s` 削顶掉速）；在 `src/ui/charter/` 实现顶部资源/季节/倍速胶囊条、光标空间配方预览气泡、底部蓝图动工确认条与港口 `12 银币换 12 建材` 快捷贸易按钮；特许经营模式下屏蔽/隐藏原版右上角时间/季节/天气滑块、原版 `statsStrip`、`maybeWelcome` 自动长城、菜单 `Grow a town` / `Raiders` / `Rebuild` 及底部 `Mischief` 抽屉；绑定快捷键 `Space`（暂停）、`[` / `]`（倍速）、`Enter`（确认动工）、`Esc`（先弹窗 → 清草稿并阻止 `startRecentre` → 回全岛）；所有文案严格使用字面量 `t('...')` 并补齐 `src/i18n/locales/*.json` 九语种翻译。
  - **验收标准**：`4x` 倍速下 1 天约 `120s` 准确不掉速；快捷键不与 `0–9` 选块及输入框冲突；沙盒逃课控件在特许经营模式全部不可见/不可用；`tools/translate/lines.test.ts` 九语种 AST 校验全绿。

- [x] **Step 7：四幕特许状卷轴、双模式切换、胜负闭环与 E2E 验收**
  - **目标**：实现右上角四幕章节目标卷轴、通关庆典结算卡（支持一键“转为自由画卷”继续留岛造景）、失败重开面板以及主菜单【特许经营 / 自由画卷】模式切换；预埋 `?mode=charter&chapter=4` 等快速验收参数，补充 Playwright 浏览器 E2E 测试（草稿动工扣费 → 倍速切换 → 存档刷新恢复）。
  - **验收标准**：`npm run check`（含 unit + lint + typecheck + e2e）全量绿灯，实机完整体验从孟春开局、蓝图凑配方动工到存档重开闭环无误。

- [x] **Step 8：实机体验纠偏——特许经营独立开局、译文修正与任务/造价引导**
  - **目标**：彻底隔离特许经营与自由画卷（创造模式）存档与开局体验——打开 `?mode=charter` 或从菜单切入特许经营时，若当前存档无匹配的 `mode === 'charter'` 账本记录，强制生成**全新空白孟春海岛**（绝不把已有沙盒/演示城镇杂糅进特许经营）；修正 `scroll.ts` 误译 `"Clear all snowed-in doorways"` → `"Unblock all house doorways ({n} blocked)"`（“清理门前受阻房屋”，同步 8 语种 JSON）；为四幕卷轴的每条目标补充简洁可执行的**建造操作指引副行**（明确告诉玩家点托盘里的哪个方块、怎么拼出淡水井/栈桥鱼摊/集市广场/磨坊链/大教堂），并在特许经营模式下为底部建造托盘各方块按钮显示建材/银币造价角标（`1`/`3`/`5`/`8+5`），默认展开当前幕目标卷轴，把草稿条“无净消耗草稿”改为更直白的“免费调整”提示。
  - **验收标准**：访问 `?mode=charter` 进入空白孟春海岛（0 建筑、第 1 年春天第 1 天），右侧卷轴默认展开且每条任务都标明“怎么做”，底部托盘每个方块都有造价角标，不再与创造模式城镇杂糅；`typecheck`、`lint`、九语种 `translate --bare`、单测及 `charter.e2e.test.ts` 全绿。

- [x] **Step 9：交互式资源获取百科与点击任务定位建造引导**
  - **目标**：补齐完整的新手可玩性闭环——① 在顶部 HUD 将 `粮草 / 建材 / 银币 / 民心` 四个资源胶囊升级为可点击按钮，点击展开手绘风**资源来源与消耗说明浮卡**（重点写清建材四大获取途径：砍伐原生树/拆除返还 50%、深水港+双层仓库商船马车运料每件 `+2`、每季初王室补给船 `+10`、及 `12 银币` 紧急购料，并在【建材】浮卡内提供一键“去砍树采料”切到擦除工具与“购料 +12”快捷按钮；余额不足动工失败时同步弹出建材获取提示）；② 将右上角四幕卷轴的每条未完成目标升级为**可点击的交互引导项**，点击任务后自动执行三联动：**自动切换底部抽屉并选中推荐方块/工具**（如人口→`house`、水井→`fountain`、栈桥鱼摊→`dock`/`stall`、受阻房屋→`erase`、集市→`plaza`、磨坊→`field`/`windmill`、大教堂/城堡→`tower`/`marble`）、**自动计算海岛上真实合法的推荐落点或问题房屋坐标并移动镜头聚焦**（如海岸浅水格、草地空地、具体 `shutIn` 房屋或废墟），以及在画布上通过 `view.worldToScreen` 渲染可自动消隐的**手绘引导定位标 + 顶部操作提示条**（动工/放置或按 `Esc` 后自动隐藏）；③ 全部新增文案严格使用静态字面量 `t('...')` 并补齐 8 个语种 JSON，配套单测与 Playwright E2E 验证。
  - **验收标准**：点击顶部“建材”等任意资源胶囊可清晰查看获取/消耗途径并一键切工具采料；点击卷轴任意未完成任务，底部自动选中对应方块、镜头移向海岛合法建造位置并出现清晰定位标与建造提示；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测、`charter.e2e.test.ts` 与 `npm run build` 全绿。

- [x] **Step 10：经营速率仪表盘与海防主动反制闭环**
  - **目标**：在 `src/life/economy/{bridge.ts,economy.system.ts}` 扩展实时经营速率快照 `getMetrics()`（当日/近 1 日粮草产出 vs 明日预计粮耗含冬 `1.5x`、银币净收支、建材产出与季初补给倒计时、人口/上限/受阻户）与海防状态 `getDefenseStatus()`（将独立哨塔 `tower`/`watchtower` 纳入基础海防提供预警与 `25%` 劫掠缩时，保留 `keep` `50%` 驻军加成），新增海盗来袭主动反制方法 `repelRaid()`（消耗 `15 银币` 动员民兵悬赏驱离、压低纵火并提前召回撤退，同时暴露登陆点坐标）；在 `src/ui/charter/{hud.ts,hud.css}` 升级顶部栏新增【人口】可点击胶囊、为粮草/建材/银币增加日净速率角标（缺口红字预警）与今日收支明细、新增【海防状态徽章】，并在海盗来袭时弹出含【悬赏驱离（15 银币）】与【定位登陆点】按钮的警戒浮条；同步补齐 8 语种静态字面量译文，配套单测与 E2E。
  - **验收标准**：顶部直观展示人口、产粮/产币/建材日净速率与海防状态；建哨塔即时更新海防等级；海盗来袭弹出警戒浮条并可一键悬赏驱离扣银币压制劫掠；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测与 `charter.e2e.test.ts` 全绿。

- [x] **Step 11：智能平地/浅岸选址算法重构与一键试摆草稿**
  - **目标**：重构 `src/ui/charter/guide.ts` 选址引擎——栈桥/码头仅推荐紧邻 `h === 1` 浅岸且垂直向海连续 `3` 格可建水面的海岸位；房屋/水井/摊位/广场优先推荐与已有城镇同高连通的平坦地块（广场强制校验完整 `3×3` 平地，鱼摊优先贴近已建栈桥同层空地）；在顶部引导提示条新增【在此预摆草稿】按钮，点击直接将推荐方块或复合蓝图（如 3 格栈桥、`3×3` 广场）写入 `BlueprintSession` 呈半透明预览，玩家确认后按 `Enter` 动工（零强制扣费），并补充“1 层高差两头铺【小路】自动凿石阶”实用提示；同步 8 语种译文，配套单测与 E2E。
  - **验收标准**：点击任务不再推荐悬崖水面或孤立山头；点击【在此预摆草稿】可直接落下半透明合法蓝图并按 `Enter` 动工；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测、`charter.e2e.test.ts` 与 `npm run build` 全绿。

- [x] **Step 12：生态林木再生、潮汐自然馈赠与银币购买力/王室政令升级**
  - **目标**：打破前期建材死锁并确立银币高杠杆核心地位——① **生态再生与自然馈赠**：特许经营模式下每逢非凛冬黎明且全岛树木 `< 18` 棵时，使用 `@/core/rand` 确定性种子在未开发草地（优先老树邻近合法格）通过受控 `game.amend` 自动萌发 `2` 棵新树（避开未提交蓝图草稿格），且保留林地（每 `3` 棵树 `+1` 建材/黎明，上限 `+4`）与菜圃花园 `garden`（每 `2` 格 `+1` 粮草/黎明上限 `+6`、`+1` 民心上限 `+3`）贡献稳定生态收益；每 `2` 天黎明轮换触发良性海岛馈赠（潮汐漂流木 `+8 建材` / 近海鱼汛 `+8 粮草` / 商船停靠打赏 `+8 银币`）并推送卷轴通知；② **银币汇率翻 2.5 倍与四大王室政令**：将港口购料升级为 **`8 银币 → +20 建材`**，并在 `CharterBridge` 与顶部 HUD【贸易/政令】面板提供 4 项银币专属行动——大宗购木船（`8 银币 → +20 建材`）、应急购粮船（`6 银币 → +24 粮草`）、集市庆典令（`12 银币 → 民心 +15` 并恢复 `effectiveCap` 吸引移民，每日限 1 次）、皇家工匠令（`18 银币 → 立即免建材修复全岛废墟` 且当日建造成本额外 `-25%`）；同步 8 语种静态字面量译文、单测与 E2E。
  - **验收标准**：跨日黎明可见林木自然生长与林场/花园/潮汐补给入账；银币面板可执行 `8→20` 购木、购粮、庆典与皇家工匠修废墟；沙盒模式 100% 被动隔离；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测与 `charter.e2e.test.ts` 全绿。

- [x] **Step 13：确定性【设施预期日产能】系统、草稿收益预演与托盘建筑功能百科卡**
  - **目标**：让经营预期与建筑功能一目了然——① **确定性预期日产能计算器**：按 `ShapePlan` 已落成设施与在岗劳力满足率（缺人手时按比例折算并提示劳力充足度）计算稳定的理论日产能 `ProjectedOutput`（预计日产粮 vs 明日预计日粮耗含冬 `1.5x`、预计日赚银币 vs 驻军军饷、预计日获建材），顶部资源胶囊主角标展示稳定的**【预计日净值 `预计 +X/天`】**（不再因清晨尚未跑完腿而剧烈跳负），浮卡内主屏展示“设施预计日产能 vs 预计日消耗拆解”，副屏保留“今日小人实际已送达流水”；② **蓝图草稿收益实时预演**：对比提交前后 `ShapePlan` 的预期产能差，在底部蓝图动工确认条实时显示动工后的产能增量（如 `预计产粮 +9/天 ↑ · 银币 +5/天 ↑`）；③ **托盘建筑经营功能百科卡**：特许经营模式下悬停或选中底部托盘任意方块/地面/地形工具时，在托盘上方展示手绘功能卡片（含**造价、单块经营功能/产能/容量、进阶空间配方组合**，覆盖全部方块与地面，沙盒模式自动隐藏）；全程 `el` + `textContent` 防 XSS 与静态字面量 `t('...')` 同步 8 语种 JSON，配套单测、Playwright E2E 与 `npm run build` 终验。
  - **验收标准**：顶部稳定展示基于设施与劳力的“预计日产粮/日赚银币/日获建材”净值；摆草稿未动工时底部即时显示动工后预计日产能增量；悬停/选中托盘任意方块均显示完整经营功能与配方说明；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测、`charter.e2e.test.ts` 与 `npm run build` 全绿。

- [x] **Step 14：V2.0·城主管家（Steward）自动托管与晨报建议系统**
  - **目标**：在 `src/world/ledger.ts` / `economy.ts` 与 `src/life/economy/{bridge.ts,economy.system.ts}` 落地“城主管家”系统——达到第 2 幕或人口 `≥ 12` 解锁，支持独立开关三大托管开关（自动购粮防饥荒、自动补料修废墟、银币 `≥ 30` 时自动悬赏驱离海盗），并在跨日黎明按优先级安全执行（严守不触发重复扣费与沙盒模式 100% 静默）；生成确定性【管家晨报一句话建议】（缺粮/受阻/海防薄弱等）并通过 `src/ui/charter/` 纯 `el` + `textContent` 浮卡呈现在顶部 HUD（支持点击建议一键触发 `CharterGuide` 定位建造），同步 8 语种静态字面量译文与单测/E2E。
  - **验收标准**：解锁后可独立开关三项自动托管，饥荒/废墟/海盗来袭时按规则自动出手救助并记录管家日志；沙盒模式零干扰；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测与 E2E 全绿。

- [x] **Step 15：V2.0·《基石》领主划区涂画、有机自生长引擎与前期难度回调**
  - **目标**：① **难度回调**：在 `src/style/economy.ts` 与 `src/life/economy/economy.system.ts` 关闭无条件白送的每 2 日潮汐免费馈赠，将港口购木调整为 **`10 银币 → +16 建材`**，同步刷新相关单测/文案；② **划区涂画与有机自生长**：严守第 3 层纯函数规范在 `src/world/zones.ts` 与 `src/world/charter-save.ts` 定义并持久化【居住区 `residential`】与【农林区 `agro`】格子掩码（保持 `CharterSaveV1` 向后兼容），仅在 `'charter'` 模式下于画布渲染区域边缘高亮（不与沙盒冲突），并由 `src/life/economy/` + `src/app/main.ts` 受控 `game.amend` 在粮草与民心达标时按 `@/core/rand` 自动寻平地铺设连通 `path` 并有机长出不堵门（`shutIn = 0`）民居及农田/林木，严格避让未提交 `draftWorld` 草稿格；同步 8 语种静态 `t('...')`、单测与 E2E。
  - **验收标准**：刷出居住区后跨周期自动铺小路长出民居且零堵门、农林区自动生长林木/麦田、不触碰未提交草稿；取消白送潮汐馈赠且 `10→16` 汇率生效；沙盒模式 100% 隔离；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测与 `charter.e2e.test.ts` 全绿。

- [ ] **Step 16：V2.0·居民四阶需求膨胀、递增开销旧城改造与模块化丰碑倍率**
  - **目标**：打造“规模越大越反挂机”的内政循环——① **四阶需求引擎**：在 `src/world/ledger.ts` 与 `src/life/economy/bridge.ts` 实现 `evaluateCitizenTier`（`1–12` 流民 / `13–25` 镇民 / `26–42` 自由市民 / `43–60` 王室贵族），按阶层动态抬高日粮耗系数（`1.0× / 1.2× / 1.35× / 1.5×`）并校验面包集市、绿化治安、丰碑等阶层需求（缺项则封顶民心、降税并停止居住区自生长）；② **递增开销旧城升阶改造**：新增街区翻新、工坊精工、重装火炮塔三项升阶改造（`Lv.0→3`，建材/银币开销递增且引入高阶设施日常维护银币，防止挂机躺赢）并持久化于 `CharterSaveV1`；③ **模块化丰碑倍率**：按城堡/大教堂/大集市相连方块体量实时计算火力、产粮与税收倍率，并在 HUD 展示阶层需求面板与【旧城改造】按钮；同步 8 语种译文、单测与 E2E。
  - **验收标准**：人口跨阶层后需求收紧、不满足则锁民心停长房；可执行递增开销旧城升级并实时体现日常维护费与产粮/税收/火力倍率变化；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测与 E2E 全绿。

- [ ] **Step 17：V2.0·递增海盗军团波次、3D 箭塔重炮实体弹道割草与杀敌爆金**
  - **目标**：让防御战真正“爽起来”——① **波次压迫与提前摇铃**：在 `src/life/economy/` 将海盗升级为 Wave 1–5 递增军团波次（通关后解锁 Wave 6+ 无尽割草模式），来袭前通过海面箭头预警方向，并提供顶部【🔔 提前摇铃迎敌（立即开战且赏金 `+50%`）】按钮；② **3D 实体弹道割草**：新建 `src/life/economy/defense.system.ts`（或归入 `economy` 联动 `stage.spawnMesh`），驱动全岛哨塔、重炮塔、灯塔与城堡自动索敌发射抛物线金色箭雨与火炮弹道（受 Step 16 炮塔升阶与城堡丰碑倍率加成），造成实体击溃海盗与击沉长船，并在 `dispose()` 彻底释放全部临时 Mesh 句柄；③ **满屏爆金飘字**：击杀海盗/沉船按倍率立即掉落银币与建材并经 `view.worldToScreen` 渲染 `pointer-events: none` 金色战利品飘字，同步 8 语种译文、单测与 E2E。
  - **验收标准**：支持预警方向与提前摇铃迎敌；哨塔/城堡真实发射 3D 箭雨炮弹击溃海盗并原地爆银币建材飘字入账；`dispose()` 零 WebGL/Mesh 句柄泄漏；沙盒模式 100% 静默；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测与 E2E 全绿。

- [ ] **Step 18：V2.0·肉鸽【三选一领主赐福】流派构筑与终局闭环**
  - **目标**：实现每波胜利或首次晋升新阶层触发的 **三选一领主赐福系统**——在 `src/world/blessings.ts` 定义 12 张高乘区质变圣物卡（涵盖 🏹 **箭雨军阀流**：连发箭雨/淬火破船/杀敌双倍爆金；💰 **黄金重炮流**：重金爆破范围炮/集市生金/贸易杠杆；✨ **神圣巨构流**：丰碑方块共鸣倍率/圣钟感化海盗为居民/居住区疾速生长），使用 `@/core/rand` 确定性抽卡并持久化已选圣物列表于 `CharterSaveV1`；在 `src/ui/charter/blessings.ts` 以纯 `el()` + `textContent` 实现暂停态三选一领主赐福弹窗及顶部圣物徽章栏（纳入 `Esc` 安全处理与零 XSS），贯通“划区筑城 → 阶层改造 → 箭雨割草爆金 → 选卡质变 → 无尽波次”终极闭环；同步 8 语种 JSON、完整单测、Playwright E2E 与 `npm run build` 终验。
  - **验收标准**：击溃波次弹出三选一赐福卡，选卡后攻速/范围炮/爆金/感化效果在下一波实机立竿见影且刷新保留；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测、Playwright E2E 与 `npm run build` 全绿。

- [ ] **Step 19：V2.0·无限迷雾手绘世界海图（Sea Chart）与程序化海域探索**
  - **目标**：严守第 3 层纯函数规范新建 `src/world/empire.ts`（零 `@/resolve/*`、零 `Math.random`/DOM，全走 `@/core/rand`），实现以母岛为中心、按环带 `ring = 1, 2, 3...` 无限向外揭开迷雾的确定性群岛海域生成器（稳定产出海盗巢穴、异国城邦、无主丰饶新岛及难度/资源分布）；在 `src/world/empire-save.ts` 实现依赖注入 `TownStorage` 的帝国多岛与海图持久化（不破坏原版 `save.ts` 与 `CharterSaveV1`）；在 `src/ui/charter/sea-chart.ts` 以纯 `el` + `textContent` / SVG 实现手绘羊皮卷世界海图弹窗（顶部【海图】按钮 + 快捷键 `KeyM`，严格遵守输入/IME/长按屏蔽与 `Esc` 优先关闭），消耗粮草/银币不断向外探索新海域，同步 8 语种 JSON、单测与 E2E。
  - **验收标准**：海图按同一世界种子确定性无限向外环探索揭开迷雾，刷新页面后已探索节点完整保留；快捷键 `M` 与 `Esc` 无冲突；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测与 E2E 全绿。

- [ ] **Step 20：V2.0·多分岛实景开拓扩地、海图远征剿匪与攻城/结盟终局联动**
  - **目标**：打通跨岛扩地与对外战略——① **开辟并切入实景殖民分岛**：点击海图已探索的【无主丰饶新岛】即可分配独立 `48×48` 殖民分岛存档并无缝切入 3D 实景建造（支持在母岛与多座分岛间随时往返切换不丢档，跨岛共享帝国国库与领主赐福、各分岛日净产能自动汇总入帝国总收支，彻底解决后期升级地盘不足）；② **海图剿匪与攻城/结盟**：基于城堡丰碑体量与火炮升阶汇算远征舰队战力 `fleetPower`，支持在海图主动剿灭海盗老巢缴获巨额战利品并压制母岛来袭、强攻异国城邦收每日岁贡，或结合奇观外交值缔结同盟开启高利商路与遇袭护航协防；同步 8 语种 JSON、全套单测、Playwright E2E 与 `npm run build` 终验。
  - **验收标准**：可在海图剿灭海盗巢穴、攻占城邦收岁贡、与城邦结盟协防，并成功开辟第 2 座分岛切入 3D 实景建造、汇总跨岛产能且切回母岛不丢档；`typecheck`、`lint`、九语种 `0 missing / 0 stale / 0 bare`、单测、E2E 与 `npm run build` 全绿。
