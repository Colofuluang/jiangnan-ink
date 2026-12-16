# RULES · 协作与架构紧箍咒

> 本文件可直接同步至 `.cursorrules` 或 `CLAUDE.md`。所有规划审核与代码开发窗口必须严格遵守。
>
> **双目录路径防呆说明**：
> - **立项记忆库（4 文件目录，对应《焚决》中的 `Docs/`）**：`/Volumes/LaCie/Little City模拟经营/docs/`（含 `PRD.md`、`RULES.md`、`PLAN.md`、`PROGRESS.md`）。
> - **游戏源码与命令执行目录**：`/Volumes/LaCie/Little City模拟经营/littlecity-yaoderek-bloom-s-monkey-city-builder/`（其内部的 `docs/swarm/CONTRACTS.md` 为原版冻结契约，请勿与外层立项 `docs/` 混淆）。

## 一、Vibe Coding 协作五铁律

1. **单步限域执行**：每次只执行 `docs/PLAN.md` 中的**【当前 1 步】**，严禁跨步抢跑、顺手重构无关文件或过度设计。
2. **先说方案再动工**：写代码前先用 **3 句话**确认本步修改的文件清单与核心逻辑，等我回复“开始”后再动手改代码。
3. **外置盘防呆先行**：项目位于 macOS 外置移动硬盘（`/Volumes/LaCie/`），极易自动生成 `._*` AppleDouble 隐藏文件并污染 `import.meta.glob` 自动发现机制；每次运行测试或构建前，先在源码目录执行 `dot_clean -m .`，并确认当前 `node -v` 满足 `>= 22.12`。
4. **实机可见验收**：每完成一步必须先跑通 `npm run check`（`tsc --noEmit` + `eslint` + `vitest` 零报错零警告），并明确告知实机验证方式（如 URL 调试参数、`window.__lcCharter` 状态或画面表现），确认通过后再更新 `docs/PROGRESS.md`。
5. **零后端与零密钥泄露**：特许经营模式为 100% 纯前端确定性模拟，严禁引入外部付费 API Key 或服务端依赖；保留原版 `.env.production` 约定，不破坏 MIT 开源协议署名。

## 二、`littlecity` 源码冻结契约与分层红线（死守！）

1. **Stage 0 冻结文件严禁修改（`docs/swarm/CONTRACTS.md`）**：
   - **绝对禁止编辑** `src/core/**`（含 `grid.ts`, `rand.ts`, `kinds.ts`, `world.ts`, `vocab.ts`, `mat4.ts`, `style.ts`, `discover.ts`）。
   - **绝对禁止编辑** `src/resolve/plan.ts`, `src/resolve/engine/api.ts`, `src/resolve/facts/api.ts`, `src/gen/{mesh,api,frames,layout,checks}.ts`, `src/life/api.ts`, `src/render/api.ts`, `eslint.config.js`, `tests/discovery.test.ts`, `tests/lint.test.ts`。
   - 扩展事件与词汇必须使用模块扩充（`declare module '@/life/api'` 或新建 `src/vocab/*.vocab.ts`），扩展系统必须使用 `export default defineSystem(...)` 交由 glob 自动发现。
2. **严格遵守 8 层单向依赖（`eslint.config.js` 强校验）**：
   - 合法层级顺序：`core, vocab, i18n` ← `style` ← `world, terrain` ← `resolve, rules, townmaker` ← `scenario, guide` ← `gen, parts` ← `life, render, fly` ← `ui, app`。
   - **严禁新建不在 `LAYERS` 名单中的顶层目录**（例如禁止新建 `src/economy/`）；所有经营代码必须归入既有层级：
     - 数值配平参数 → `src/style/economy.ts`
     - 纯函数账本、计价与存档编解码 → `src/world/ledger.ts`, `src/world/charter-save.ts`
     - 跑腿拦截与实时经营系统 → `src/life/economy/`（含 `economy.system.ts`）
     - 蓝图草稿状态与 HUD 交互 → `src/app/blueprint.ts`, `src/ui/charter/`
   - **跨层引用禁令细则**：`src/world/ledger.ts` 处于第 3 层（`world`），**绝对禁止 `import` 第 4 层 `@/resolve/plan`（如 `ShapePlan`）**；`ledger.ts` 只能接收 `@/core/world`（`World`）与 `@/core/vocab`（`Role` / `Tag` 计数摘要对象），从 `ShapePlan` 提取摘要的胶水代码放在第 4 层或第 8 层 `src/app/blueprint.ts`。
3. **纯函数与确定性红线（Purity Ban）**：
   - 在纯逻辑层与 `src/world/` 中**严禁使用 `Math.random`、`crypto.getRandomValues`**（随机数一律走 `@/core/rand` 的 `rand(seed, ...)`）。
   - 除 `src/life/` 读取 `Signals` 外，纯逻辑层严禁读取 `Date`、`performance`、定时器或 DOM。
4. **原生安全 UI 与九语种国际化（`i18n` AST 静态扫描强校验）**：
   - 本项目为原生 TypeScript + Three.js 零框架架构（无 React、无 Tailwind），所有新增 UI 一律复用 `src/ui/` 原生 DOM 构造工具与 `textContent`，**严禁使用 `innerHTML` 拼接动态字符串（防 XSS）**。
   - 任何玩家可见的新增文案必须在展示处调用 `@/i18n` 的 `t('...')`，且 **`t('...')` 的第一个参数必须是静态英文字符串字面量（严禁传入动态变量或模板表达式）**；`src/ui/**` 与 `src/app/**` 中传给 `el / iconButton / toast / banner / refuse` 的 `text / title / aria-label / placeholder` 严禁出现未包裹 `t()` 的裸英文词。
   - 新增词条需同步补齐 `src/i18n/locales/*.json` 九语种翻译（运行 `npm run translate` 核验），确保 `tools/translate/lines.test.ts` 100% 通过。
5. **全局键盘与资源释放防坑（异火吞噬沉淀）**：
   - 新增快捷键必须避开原版 `0–9` 托盘选方块冲突：**`Space` 暂停/恢复、`[` / `]` 切换倍速、`Enter` 确认动工、`Esc` 分级拦截**（在捕获阶段先关闭弹窗，无弹窗且有未提交草稿时清空草稿并阻止冒泡触发原版 `startRecentre()` 回全岛镜头，无草稿时才放行回全岛）。
   - 键盘监听优先读取物理键位 `e.code`，在输入框聚焦（`INPUT/TEXTAREA/isContentEditable`）或输入法组词期（`isComposing`）自动屏蔽，过滤长按 `e.repeat`，对空格调用 `e.preventDefault()` 防页面滚动。
   - 所有新增系统在 `dispose()` 时必须彻底注销 `signals.on(...)` 监听句柄与 DOM 事件，零内存与 WebGL 句柄泄漏。
- [异火沉淀 2026-12-13] 坚持外置盘忽略 `._*` 与 `.env*`，Agent 子进程强制绑定 `cwd`，并在上线前执行静态密钥与实机截图验收。
