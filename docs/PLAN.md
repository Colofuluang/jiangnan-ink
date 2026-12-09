# 开发路线图：一隅江南（PLAN.md）

> 遵循《个人 Vibe Coding 焚决》：拆分为高确定性短步骤（v1.0 共 6 步，v2.0 Step 7~9，v3.0 Step 10~17，v4.0 Step 18~24，v4.1 Step 25~29［原 Step 30 并入 Step 40］，v5.0 Step 31~40），彻底贯彻**“先过静态图，再做动态”**与**“Day-1 自检基座”**。
> 新项目根目录为 `/Volumes/LaCie/Little City/jiangnan-ink/`（独立于旧参考目录 `littlecity.io-main/`）。
> 开发窗口每次**只执行当前未勾选的第 1 步**，完成后由规划审核窗口实拍验收并勾选 `[x]`。

## Phase 1：纯正水墨江南 3D 场景（先过静态图，再做动态）

- [x] **Step 1：独立项目脚手架、自检基座与水乡河道拱桥舞台（静态图基座）**
  - **目标**：在 `/Volumes/LaCie/Little City/jiangnan-ink/` 初始化原生 **Vite + TypeScript + Three.js + ESLint** 工程（不引入 React/Tailwind），配置 `.gitignore`（忽略 `._*`、`.DS_Store`、`.env*`、`node_modules/`、`dist/`、`.context/`）并初始化独立 Git 仓库；预埋轻量 Playwright 截图命令 `npm run shots` 与 URL 调试机位参数（`?cam=bridge|overview|pagoda&time=day|dusk|night`）；搭建水墨基础舞台：宣纸米白天空、远景淡墨远山剪影、`FogExp2` 烟雨雾效、穿城青碧河道、青石驳岸与**程序化青石板拼缝步道**、以及跨河**青石单孔拱桥**（含桥洞、踏步与望柱栏杆）。
  - **验收标准**：`npm run typecheck`、`npm run lint`（0 warning）与 `npm run build` 全绿；`npm run shots` 输出 `.context/step1-shots/`（`bridge-day.png`、`overview-day.png`），目视确认宣纸雾气、青碧河道、青石板拼缝与单孔石拱桥比例优雅、零破面。（✅ 已验收通过：2026-12-07，目视通过 `bridge-day.png` 与 `overview-day.png`，青石拱桥、莲瓣望柱、青石板拼缝、三层淡墨远山与水洲预留台面质感极佳；待开发窗口补做 Step 1 `git commit`）

- [x] **Step 2：核心中式建筑群（临水粉墙青瓦长屋 + 远岸多层飞檐八角古塔）**
  - **目标**：完全按中式横向舒展比例与多层飞檐比例，打造两大建筑主角（纯静态，不加复杂动画）：
    1. **临水粉墙黛瓦民居模块**：程序化生成清晰可数的**小青瓦瓦垄 Canvas 贴图** + 浅灰勾边正脊与垂脊、干净三叠马头墙、底层深木门与一排红灯笼、二层连片深木格栅长窗，沿河道两岸错落成排布置；
    2. **远岸水洲八角重檐古塔**：青石须弥座基台 + 5~7 层逐层微收分八角塔身 + **每层宽大出挑翘角黛瓦飞檐** + 顶部高耸纤细的金色相轮宝葫芦塔刹；
    3. **粉墙黛瓦院墙与漏窗**：点缀河岸转角与庭院衔接处，形成“后高前低、错落遮挡”的江南层次感。
  - **验收标准**：输出 `.context/step2-shots/`（`bridge-day.png`、`overview-day.png`、`pagoda-day.png`、`house-close-day.png`），目视确认**小青瓦垄肉眼清晰、马头墙无任何怪异突出、八角古塔层层飞檐舒展挺拔**，且 `typecheck / lint / build` 全绿。（✅ 已验收通过：2026-12-07，实拍通过全部 4 张静态图，二次微调 `bridge` 与 `overview` 机位后拱桥 C 位与远岸七层八角古塔及金色塔刹完整同框，小青瓦垄、三叠马头墙、深木格窗与红灯笼质感纯正，`typecheck / lint / build` 全绿）

- [x] **Step 3：江南生态与活体动态（垂柳桃花、荷塘、乌篷画舫、昼夜细雨与放河灯）**
  - **目标**：给静态水墨画注入生命力——① 河岸植入自然下垂的**江南垂柳**、点缀**淡粉桃花**与河面**荷叶粉荷**；② 河道加入缓缓巡游的**乌篷船**与**扬州画舫游船**（翘头深木舟 + 飞檐小亭 + 花窗船舱 + 卷棚尾楼）；③ 打通**昼 / 暮 / 夜**三态光影（夜间建筑木格窗透暖黄光 + 屋檐红灯笼点亮 + 水面倒影感）、**江南细雨**粒子与**点击放河灯**漂流动效；④ 底部挂载极简水墨控制条（`昼|暮|夜`、`晴|雨`、`放河灯`、`俯瞰|桥畔漫游`）。
  - **验收标准**：输出 `.context/step3-shots/`（含白日、烟雨暮色、放河灯夜景与画舫近景 4 组截图），实机确认动态流畅、无穿模卡顿，且 `typecheck / lint / build` 全绿。（✅ 已验收通过：2026-12-07，实拍通过 5 张截图：画舫卷棚飞檐与花格船舱精致且限定桥南航道零刮顶，乌篷船平稳穿洞，垂柳柳丝与淡粉桃花/荷塘自然不挡视线，暮色细雨涟漪通透、青黛墨蓝夜景窗灯/塔灯/莲花河灯氛围极佳，底部宣纸/夜墨控制条自适应切态，`typecheck / lint / build` 全绿）

## Phase 2：一炷香专注伴侣闭环

- [x] **Step 4：平滑漫游、「一炷香」专注计时、Web Audio 白噪音与专注驱动生长**
  - **目标**：在顶部挂载极简宣纸风**一炷香专注浮层**（25 分钟 / 15 分钟 / 自定义、开始/暂停/重置）与 **Web Audio API 程序化合成**江南雨声/摇橹水声白噪音；实现**专注进度驱动小镇渐进生长**（从清寂河道拱桥 → 逐步亮灯添屋、抽柳开花、启航画舫、放飞河灯）；预埋 `?focusFast=1`（15 秒速测完整专注周期）；严格落实全局 `keydown` 四件套与 macOS IME 兼容防护。
  - **验收标准**：实机通过 `?focusFast=1` 完整走通“开启专注 → 听到细雨/流水声 → 看到江南水乡随进度生长点亮 → 专注完成弹出雅致结语”，切换与暂停无音频/定时器泄漏。（✅ 已验收通过：2026-12-07，实拍通过 5 张截图：清寂初期仅留河道拱桥与空台面，中段俯瞰核验民居与古塔均从地面/台基原点平滑升起零悬空，顶部宣纸燃香进度条、细雨声/摇橹声与暮雨双框结语弹层「一炷香尽 · 满城灯明」质感极佳；`?focusFast=1` 走通全周期、防爆音淡入淡出、自定义时长夹紧与 IME/键盘四件套防护，`typecheck / lint / build` 全绿）

## Phase 3：AI 诗画、水墨明信片与公网部署

- [x] **Step 5：宣纸竖排题诗印章 + 服务端 AI 中转（以诗造景 & 江南风物志）**
  - **目标**：在画布右上角加入国画风**竖排题诗 + 朱砂红印章**（可折叠）；搭建轻量服务端 API 路由（支持 Vercel/Netlify/本地 Node 代理，严禁前端暴露 Key），实现**以诗造景**（用户输入诗句/心情 → AI 返回意境 JSON + 前端确定性哈希种子驱动场景切换并题诗落印）与**《江南风物志》专注题跋**；内置 IP 限流/BYOK 入口、XML 尖括号转义防注入、Prompt 显式含 `"JSON"`、服务端白名单校验与 10s 超时本地兜底降级。
  - **验收标准**：实机验证正常诗词、空输入、超长输入、模拟 Prompt Injection 与断网降级 5 种场景均稳定；打包产物零 API Key 残留。（✅ 已验收通过：2026-12-07，实拍通过 4 张截图：右上角竖排宣纸/夜墨题诗与朱砂印章可折叠且完美避让古塔金色塔刹，「以诗造景」双框弹层与暮雨/夜雨动态联动质感极佳；代码审计通过 `api/ai/_shared.ts` 的 4KB 上限、IP 限流、10s 超时降级、无日志脱敏、防 XSS `textContent` 与 `dist/` 零 Key 扫描，5 类边界场景全绿，`typecheck / lint / build` 全绿）

- [x] **Step 6：水墨明信片一键导出与公网部署上线**
  - **目标**：实现带 3D 水墨画面、竖排题诗与朱砂印章的**水墨明信片导出**（独立导出容器、禁 `backdrop-filter`、显式宣纸底色 `#f4efe6` 防发白裁切）；配置公网部署（Vercel / Netlify / Zeabur）并逐项核验《焚决》上线前 5 项安全护栏（密钥隔离、防刷账单、Prompt 防护、数据埋点、合规声明）。
  - **验收标准**：导出的明信片清晰无裁切发白；公网 URL 桌面与移动端可流畅访问；安全清单与 `typecheck / lint / build` 全部通过。（✅ 已验收通过：2026-12-07，实拍通过 4 张图：纯 Canvas 2D 导出的白日/夜景 1600×1000 熟宣水墨明信片画芯无黑屏无拉伸、竖排宋体题诗/朱砂印章/落款排版达到文创印刷水准，`390×844` 移动端零重叠零横向溢出且题诗默认收起；代码审计通过 `vercel.json` 安全响应头与 `/api/*` 放行路由、`dist/` 零 Key 扫描与零 `._*` 残留，`typecheck / lint / build` 全绿——全项目 6 步开发闭环收官）

## Phase 4：v2.0 自由营造属于自己的江南水乡（核心玩法升级）

> 吸收 `littlecity.io`“极简落子 + 语境自动变形 + 虚影预览 + 撤销存档”的方法论，100% 原创构建**江南水陆模数网格营造系统**，与现有「一炷香专注」「以诗造景」「明信片导出」无缝打通。

- [x] **Step 7：营造数据地基（不可变江南水陆网格 `JiangnanWorld` + 撤销栈 + 本地存档 + 默认水乡蓝图）**
  - **目标**：建立纯数据层的 2D 江南水陆模数网格（如 16×16 或 18×18 舒展格，区分水面/青石岸/民居/院墙/单孔拱桥/八角古塔/垂柳桃花/荷塘）与不可变 `History` 撤销重做栈；将现有经典江南水乡无损转写为默认预设蓝图（保证视觉品质不降级，建筑比例、小青瓦、三叠马头墙、七层古塔与桥畔机位完整保留），并支持 `localStorage` 自动存档、校验兜底与“恢复默认水乡”。
  - **验收标准**：默认开局画面与 Step 6 同等精致无穿模；通过 URL 参数（如 `?town=default|empty`）可验证数据驱动渲染与本地存档读写；`typecheck / lint / build` 全绿，`.context/step7-shots/` 实拍通过。（✅ 已验收通过：2026-12-07，实拍通过 `.context/step7-shots/` 全部 4 张图：`default-bridge-day.png`、`default-overview-day.png`、`default-bridge-night.png` 与 Step 6 视觉零降级，小青瓦垄、三叠马头墙、七层八角古塔、画舫乌篷与夜景暖窗/河灯质感完整保留；`empty-overview-day.png` 验证 18×18 `6m×6m` 正方形网格纯数据驱动生效；代码审计通过 `grid.ts` 不可变状态与合法性校验、`storage.ts` `version: 1` 白名单防污染及坏档自动回退、`townBuilder.ts` 共享材质复用与重建 `dispose()` 回收，`typecheck / lint / build` 全绿）

- [x] **Step 8：核心营造交互（射线选格 + 水墨虚影预览 + 极简五笔工具栏 + 落子动效音效）**
  - **目标**：在底部控制条新增「营造」模式开关（进入营造模式自动切至适合规划的微俯视视角，不干扰正常漫游与专注）；挂载极简宣纸五笔工具栏（`造屋` / `水岸` / `架桥` / `植景` / `拆除`，配 `撤销/重做` 与 `R` 旋转方向）；实现 Three.js Raycaster 网格拾取、半透明水墨虚影预览（合法位置青墨虚影、不可建处淡朱砂提示）、左键落子/右键拆除、落子轻弹升动画与 Web Audio 轻脆木石落子音；严格遵守全局键盘/IME 防护。
  - **验收标准**：`.context/step8-shots/` 实拍验证营造模式工具栏、合法/非法虚影预览与手动新增建筑/桥梁/植被效果，撤销重做与 `localStorage` 持久化正常，`typecheck / lint / build` 全绿。（✅ 已验收通过：2026-12-07，实拍通过 `.context/step8-shots/` 全部 5 张图：`build-mode-day.png` 与 `build-mode-night.png` 昼夜自适应五笔工具栏、微俯视 18×18 轻墨网格与顶/底/右上浮层零重叠；`build-ghost-valid.png` 与 `build-ghost-invalid.png` 青墨虚影与淡朱砂警示提示清晰雅致；`build-placed-result.png` 实测新增民居/拱桥/桃花/荷塘、次级浮条、撤销重做与重载持久化均生效；代码审计通过 `builderInput.ts` 虚影池零泄漏/左右键 `<= 5px` 防误触/弹窗防穿透与 `buildAudio.ts` 惰性短包络防爆音，`typecheck / lint / build` 全绿）

- [x] **Step 9：江南语境智能连片与动态河道航线（`resolveJiangnanTown`）**
  - **目标**：实现纯函数语境解析器——① 相邻同向民居自动拼合舒展长屋并只在两端起三叠马头墙，零碎转角自动补漏窗粉墙；② 孤立水洲高台落屋自动起七层八角重檐古塔；③ 水陆交界自动生成青石驳岸与临水石阶；④ 跨河架桥自动识别两岸方位与净跨；⑤ 根据玩家实际挖出的连通河道动态生成乌篷船与画舫巡游航线（你挖的河，船会顺着开过去）。
  - **验收标准**：`.context/step9-shots/` 实拍验证连片长屋自动合脊、孤洲自动起塔、自挖河道驳岸与行舟航线零穿模，`typecheck / lint / build` 全绿。（✅ 已验收通过：2026-12-08，实拍通过 `.context/step9-shots/` 全部 4 张图：`default-regression-day.png` 与 Step 6~8 视觉零降级；`longhouse-merge-closeup.png` 验证 3 格同向民居自动合脊为单脊贯通、仅两端起三叠马头墙、青瓦等比无拉伸与连片门窗红灯笼；`islet-auto-pagoda.png` 验证水面塑洲落屋自动起七层八角重檐古塔、单洲一塔拦截与 `localStorage` 重载零误判；`branch-canal-bridge-boats.png` 验证主河道 2 格居中拱桥、支流 1 格自动旋转居中拱桥、转角漏窗短墙、避让桥台河埠头及乌篷船圆滑折弯入支流/画舫桥南折返；代码审计通过 `resolver.ts` 纯函数与 `watercraft.ts` 动态航线刷新，`typecheck / lint / build` 全绿）

- [x] **v2.0 收口（非开发步）**：已完成 Step 9 干净提交（`2544455`）并同步更新 `docs/PROGRESS.md` 至 Phase 5 / Step 10。
- ~~原 Step 10（v2.0 一键造镇与专注闭环）~~：**已并入 Phase 5 Step 17**（避免先在旧 `18×18` 网格与旧样式库上编写随机造镇，扩容扩库后又要推倒重写）。

## Phase 5：v3.0 治愈系微缩沙盘画风 × `32×32` 大版图 × 江南百景样式库

> **定稿决策（2026-12-08）**：① 渲染走**风格化插画路线**（阶梯调式光照 + 冷调暗部 + 整页色彩分级），放弃 PBR + ACES 调参；② 版图 `32×32`（`192m×192m`），网格尺寸收敛为单一常量；③ 地表分层：默认陆地为草地/苔地，青石板只在屋前街巷与驳岸自动铺设；④ 屏幕空间后期描边延后到 v3.1，本版只收掉碎线。
> **合规红线**：只从 `littlecity.io-main/` 提炼方法论与参数量级（详见 `PRD.md` 二.1 根因对照表），**严禁复制其源码、着色器文本或任何美术资产**，所有着色器原创重写。
> **顺序原则**：画风先行（第 1 诉求，静态图可验收）→ 扩容与合批（为扩库打性能底座）→ 扩库 → UI 与闭环。Step 10~12 的所有世界尺寸相关参数（高度图范围、台基尺寸、相机边界、雾距）**一律从网格常量推导，严禁硬编码 108m**，保证 Step 13 扩容零返工。
> **全阶段通用验收**：`npm run typecheck`、`npm run lint`（0 warning）、`npm run build` 全绿；验收截图必须同时附 **Step 9 同机位对比图**（before/after），目视确认“看到了什么”。

- [x] **Step 10：画风 A｜阶梯调式光照、冷调暗部、整页色彩分级与色阶变体（先过静态图）**
  - **目标**：不改网格尺寸、几何与玩法，只改“上色方式”，彻底去掉灰模感：
    1. **阶梯调式光照**：用 `onBeforeCompile` 改写共享材质光照（或封装统一的原创风格化材质工厂替换 `createMatteMaterial`），以单一固定主光的法线点积量化为 4~5 档亮度（参考量级 `1 / 0.9 / 0.79 / 0.71 / 0.66`），暗部按“越暗越偏冷青紫”微调色相；`HemisphereLight` 降至约 `0.35`、主光相应提亮，保持 `NoToneMapping`；
    2. **整页色彩分级**：将 `TIME_PRESETS` 重构为昼/暮/夜三组 grade 参数（受光 tint、背光 shade、lift、对比曲线、饱和度），暮色暖光冷影，夜晚为整页青黛墨蓝色调而非整体调暗，窗灯/灯笼保持全画面最亮；
    3. **色阶变体与雾**：粉墙 8 级、黛瓦 5 级、木作 5 级微差色阶，按格子坐标 FNV-1a 确定性取色（同一存档每次加载颜色一致）；晴日 `FogExp2` 密度减到现值的约 40%~50%，仅作远景氛围。
  - **验收标准**：输出 `.context/step10-shots/`：`bridge-day.png`、`overview-day.png`、`house-close-day.png`、`dusk.png`、`night.png` 共 5 张（各附 Step 9 同机位对比），目视确认：受光面/侧面/背光面至少分出 3 档明暗、暗部偏冷而非发黑、相邻民居粉墙与瓦色可见微差、夜景整页蓝调且暖窗最亮、建筑形制零改动零穿模。（✅ 已验收通过：2026-12-08，实拍目视通过全部 5 组 Step 9 vs Step 10 并排对比图：`compare-bridge-day.png` 与 `compare-house-close-day.png` 彻底脱离灰模感，粉墙受光/侧光/背光及投影拉开 3~4 档清晰明暗且暗部呈清冷青紫、小青瓦垄与远岸七层古塔通透锐利；`compare-overview-day.png` 确认相邻民居粉墙/黛瓦/木作 FNV-1a 确定性微差自然和谐；`compare-dusk.png` 暖杏金夕照与冷蓝紫暮影分离优雅且河水保持青碧不发灰；`compare-night.png` 整页青黛墨蓝画纸感与最亮暖窗/红灯笼/莲花灯层次极佳；代码审计通过 `inkHelper.ts` 原创五档着色器、World Space 法线点积、`emissive` 后置、`customProgramCacheKey` 及 `lighting.ts`/`atmosphere.ts` 网格常量推导，零搬运、零 `._*` 残留）

- [x] **Step 11：画风 B｜俯视高度图接地暗部 + 原创插画水体着色器 + 夜灯光晕**
  - **目标**：
    1. **高度图接地**：新增 `src/scene/grounding.ts`，仅在 `townBuilder.rebuild` / 落子后（及船只等动体低频）用正交相机从正上方渲染一张整镇高度图到小尺寸 RT，再一次性派生“周边围合度”与“朝光方向地平线高度”两个通道；地面/驳岸/水面材质采样它叠加 ① 墙脚接触暗部 ② 檐下/桥下/树冠覆盖暗部 ③ 背光侧短投影（暮色更长，边缘轻微抖动）④ 墙根压暗。覆盖范围从网格常量推导。动态阴影贴图降级为仅近景建筑间投影或直接关闭（以截图效果与帧率择优，需在 3 句话方案中说明）；
    2. **插画水体**：以原创 `ShaderMaterial` 替换平移贴图水面——不透明底色 + 深水斑块 + 近岸浅色浅滩带 + 浅滩外缘描边落差线 + 细小波纹（远景换长缓涌浪）+ 岸边不低于 1px 的白色水沫线（距岸距离由高度图或网格水陆掩码提供）；河道比开阔水面略绿略深并带中线深色水纹；暮色下保留水的青蓝；
    3. **夜灯光晕**：木格窗、红灯笼、塔灯、河灯带温润暖光晕（软光 Sprite 或 additive 圆片，禁用高开销 Bloom 后处理）。
  - **验收标准**：输出 `.context/step11-shots/`：`ground-contact-close.png`（墙脚/桥台/树下接地暗部）、`shore-foam-close.png`（浅滩 + 水沫线 + 驳岸）、`overview-day.png`、`dusk-shadow-long.png`、`night-halo.png` 共 5 张；目视确认建筑“坐”在地上、水岸有浅滩到深水的层次、镜头旋转时接地暗部不闪烁不游移；落子后高度图只重绘一次（控制台计数或调试面板可证）。（✅ 已验收通过：2026-12-08，实拍目视通过全部 5 组 Step 9 vs Step 11 并排对比图：`compare-ground-contact-close.png` 墙脚/桥台/树基/桥洞下冷调接地暗部扎实自然；`compare-shore-foam-close.png` 与 `compare-overview-day.png` 浅滩青碧渐变、>=1px 连续白色水沫线（含圆洲 16 边实际水线轮廓）、远近波纹与河心深水层次通透；`compare-dusk-shadow-long.png` 暖粉墙配更长冷影且水色保持青蓝不发灰；`compare-night-halo.png` 窗灯/红灯笼/塔灯/莲花河灯暖晕克制温润；代码审计通过 `grounding.ts`/`illustratedWater.ts`/`lightHalos.ts` 100% 原创实现、网格常量推导、状态保护与完整 `dispose()`、落子/撤销/重做各仅 1 次烘焙且旋转零重绘，1440×900 夜景稳定 ~16.7ms，零 `._*` 残留）

- [x] **Step 12：画风 C｜微缩沙盘台基、正交营造镜头与描边收敛**
  - **目标**：
    1. **沙盘台基**：版图做成有厚度的青石/夯土台基（侧面带分层夯土或条石纹），四周为熟宣纸底（`#f4efe6`）并投柔和台基阴影；移除 `260m×260m` 无限水面与河床，远山改为台基外的淡墨远景剪影，雾只作远景点缀；
    2. **双态镜头**：营造/俯瞰模式切换为 `OrthographicCamera`（或 FOV≤15° 等效），默认斜角 yaw 约 45°、pitch 约 35°，pitch 夹紧 `10°~85°`，缩放按对数缓动，平移目标允许出版图边缘约 3 格以便居中台基边缘；`Raycaster` 拾取、虚影预览与明信片抓帧须同步兼容正交相机；漫游模式保留透视桥畔视野与现有缓动插值；
    3. **描边收敛**：移除地面青石板、驳岸、台基上的 `EdgesGeometry`，建筑只保留正脊/垂脊/屋檐轮廓的轻雅线（为 Step 13 合批省 draw call）。
  - **验收标准**：输出 `.context/step12-shots/`：`diorama-overview-day.png`（整块台基浮于宣纸、四边完整入画）、`build-mode-ortho.png`（正交营造 + 网格 + 虚影）、`bridge-day.png`（漫游透视无回归）、`diorama-night.png` 共 4 张；实机确认正交下左键落子/右键拆除位置精准、明信片导出画面正确；记录 Step 9 vs Step 12 的 draw call 数（`renderer.info.render.calls`）且明显下降。（✅ 已验收通过：2026-12-08，实拍目视通过全部 4 组 Step 9 vs Step 12 对比图、暮色台基图与 1600×1000 正交白日明信片成品：`diorama-overview-day.png` 与 `build-mode-ortho.png` 整块分层青石台基四边完整浮于宣纸之上且柔影通透、零雾洗白；`diorama-dusk.png` 暖纸底与 `diorama-night.png` 深青蓝纸底和谐自然；`bridge-day.png` 透视漫游与远山无缝衔接零回归；`postcard-ortho-day.png` 达到文创印刷水准；代码审计通过 `diorama.ts` 与 `cameraRig.ts` 原创实现、全常量推导、高度图剔除、`OrbitControls` 双态切换与对数缩放缓动，draw call 桥畔 `2794 → 2340`（`-16.25%`）、俯瞰 `4535 → 3851`（`-15.08%`），`typecheck / lint / build` 全绿）

- [x] **Step 13：`32×32` 大版图扩容、地表分层、存档迁移与实例化合批**
  - **目标**：
    1. **网格扩容与迁移**：`JiangnanWorld` 由 `18×18` 扩至 **`32×32`**（网格尺寸收敛为单一常量），`WORLD_SCHEMA_VERSION = 2`；`storage.ts` 将 `version: 1` 旧档自动居中无损迁移，白名单校验与坏档回退保持严密；
    2. **地表分层**：陆地新增“草地/苔地”底色作为默认；`resolver.ts` 在屋宇正面街巷、桥头与水陆交界自动铺设青石板与驳岸，其余陆地为草地（带轻微色斑噪声），旧档迁移后观感需目视合理；
    3. **合批与增量刷新**：地块、驳岸段、草地/石板、荷叶、柳丝/枝叶、灯笼等高频几何改用 `InstancedMesh`（色阶变体走 `instanceColor`），`townBuilder` 改为按格局部重建 + 完整 `dispose()`；台基、高度图、相机边界、雾距随常量自动适配。
  - **验收标准**：输出 `.context/step13-shots/`：`world32-overview-day.png`（`32×32` 全图台基鸟瞰）、`ground-layers-close.png`（草地/石板/驳岸分层）、`v1-migration.png`（旧档居中迁移）、`edge-close.png`（版图边缘近景无阴影裁切/断层）；实测铺满约 60% 版图时 draw call 与 Step 12 默认镇同量级、连续落子与撤销无卡顿，坏档注入仍正确回退。（✅ 已验收通过：2026-12-08，实拍目视通过 `world32-overview-day.png`、`ground-layers-close.png`、`v1-migration.png`、`edge-close.png`、`dense60-overview.png` 与 `world32-night.png`：32×32 台基与湖面舒展通透、庭院淡艾青苔草地与屋前/临水青石板分层克制雅致、v1 旧档居中无损迁移且外围 7 格环自然成湖、东南边缘新建筑接地暗部与台基衔接零断层；性能与工程核验：默认镇俯瞰 draw call 由 Step 12 的 `3851` 骤降至 `426`（**-88.9%**），60% 密集镇（26,328 实例 / 38 批次）仅 `1369` draw call 且稳定 ~54fps，两遍欧氏距离变换将岸距更新压缩至中位数 `10.3ms`，高度图已兼容 `InstancedMesh` 且修复删除 GPU 残影，13 项回归测试 + `typecheck / lint（0 warning）/ build` 全绿，零 `._*` 残留）

- [x] **Step 14：样式库 A｜江南屋宇（民居 3 变体、茶楼酒肆、临水戏台、水榭长廊、四角/六角亭）**
  - **目标**：严守《RULES.md》中式审美红线，扩充 `StructureType` 与原创程序化模型（统一接入 Step 10 风格化材质、色阶变体与 Step 13 合批）：
    1. **临水民居 3 变体**：单层临水小屋 / 两层挑楼 / 前店后宅（同向相邻仍自动合脊、两端起马头墙）；
    2. **茶楼酒肆**：双层临水挑出木阳台 + 招幌酒旗 + 暖红灯笼；**临水戏台**：歇山翘角飞檐 + 临水石台基 + 朱红廊柱木栏；**水榭长廊**：临水架空美人靠 + 卷棚顶（本步只做单元模型，连廊语境放 Step 16）；**四角/六角亭**：翘角攒尖黛瓦顶 + 石墩坐凳；
    3. 预埋 `?town=showcase` 江南百景展廊调试蓝图（只覆写当次会话，不写入本地存档）。
  - **验收标准**：输出 `.context/step14-shots/`：`showcase-houses-overview.png`、`house-variants-close.png`、`teahouse-stage-close.png`、`pavilion-waterside-close.png`、`showcase-night.png` 共 5 张；逐一目视比例舒展、瓦垄清晰、翘角飞檐零怪异突出、零欧式违和、夜间灯笼暖光正常。（✅ 已验收通过：2026-12-08，实拍目视通过全部 5 张展廊验收图：`house-variants-close.png` 民居三变体（单层小屋/出挑木廊两层挑楼/前低后高双坡前店后宅）区分清晰、青瓦垄与三叠马头墙纯正；`teahouse-stage-close.png` 茶楼木阳台与竖排「茶酒」招幌、戏台正宗歇山翘角飞檐与朱红廊柱青石台基达到园林建筑水准；`pavilion-waterside-close.png` 四角/六角翘角攒尖亭与 6m 齐平端面卷棚美人靠水榭比例优雅、零穿模；`showcase-night.png` 暖窗与红灯笼光晕温润无悬空；工程自检通过 21 项回归、GPU 高度图回读、10 轮拆建零泄漏、`?town=showcase` 存档零读写隔离及 `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 15：样式库 B｜桥坊园林（曲桥、平桥、牌坊、码头、竹林、太湖石假山、石灯笼）**
  - **目标**：
    1. **桥坊码头**：江南九曲平桥、平石板桥、青石牌坊（四柱三间）、木石码头/河埠头（木栈 + 系船桩），本步只做单元模型（跨水搭接与泊船语境放 Step 16）；
    2. **园林置景**：翠竹林（挺拔竹竿 + 竹叶簇，实例化）、太湖石假山（瘦皱漏透叠石 + 青苔石座，程序化扰动几何）、青石灯笼（昼间石雕、夜间透暖光 + 光晕）；
    3. 并入 `?town=showcase` 展廊，样式总数达 **21 种**。
  - **验收标准**：输出 `.context/step15-shots/`：`showcase-full-overview.png`（21 种全景）、`bridges-close.png`（拱桥/曲桥/平桥同框）、`paifang-dock-close.png`、`garden-close.png`（竹林/太湖石/石灯笼）、`garden-night.png` 共 5 张；零穿模，昼夜发光正常，铺满展廊时帧率无明显下降。（✅ 已验收通过：2026-12-08，实拍目视通过全部 5 张 21 样式展廊图：`bridges-close.png` 拱桥/九曲桥/平石板桥同框舒展且石墩全部入水直抵河床；`paifang-dock-close.png` 四柱三间「清风坊」青石牌坊中宽侧窄、抱鼓石与三段翘角明楼比例极佳，木石码头木栈与缠缆系船桩扎实入水；`garden-close.png` 与 `garden-night.png` 清雅墨竹、透孔叠石太湖假山与昼暗夜明六角青石灯笼暖晕层次动人，专注清寂态 0 悬空光晕；性能与门禁：21 种全展廊仅 `481` draw call、稳定 `59.9 fps`（中位数 `16.7ms`），24/24 测试 + `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 16：极简分组营造 UI、新样式语境联动与 `32×32` 默认江南大画卷**
  - **目标**：
    1. **分组营造工具栏**：重构 `buildToolbar.ts` 为宣纸/夜墨自适应的**一级 5 分组（`水岸` / `屋宇` / `桥坊` / `园林` / `拆除`）+ 悬浮二级样式胶囊**（图标 + 2~4 字名称，零长文案），保持全屏留白；水岸/水榭长廊支持拖拽连刷，数字键切分组、`R` 旋转、`Ctrl/Cmd+Z/Y` 撤销重做，严守 IME/输入框/弹窗防穿透；
    2. **新样式语境（`resolver.ts`）**：相邻同向水榭长廊自动贯通连廊；曲桥/平桥跨水自动识别两岸方向并搭接驳岸；牌坊自动跨街对齐；码头临水自动生成泊位并与航线协同避让（乌篷船可停靠）；
    3. **默认大画卷**：重绘 `createDefaultTown()`——中心主河单孔拱桥、两岸连片民居与茶楼酒肆、支流曲桥水榭戏台、竹林太湖石园林、远岸孤洲七层古塔，开局即成画卷且四周留足扩建空间。
  - **验收标准**：输出 `.context/step16-shots/`：`default-scroll-day.png`、`default-scroll-night.png`、`toolbar-expanded.png`、`context-corridor-bridge-dock.png`（连廊/曲桥/码头实建验证）、`mobile-390x844.png`（窄屏零重叠零横向溢出）共 5 张。（✅ 已验收通过：2026-12-08，实拍目视通过全部 6 张验收图：`default-scroll-day.png` / `default-scroll-bridge-day.png` / `default-scroll-night.png` 验证 32×32 大画卷兼顾正交鸟瞰与桥畔黄金轴线且东西两翼戏台/水榭/曲桥/园林层次丰盈、夜景 201 处暖晕温润；`toolbar-expanded.png` 与 `mobile-390x844.png` 验证宣纸一级 5 分组 + 二级细线图标胶囊全屏留白与窄屏零重叠零溢出；`context-corridor-bridge-dock.png` 验证 3 格水榭连刷贯通（单步撤销 + 单次高度图重烘）、2 格曲桥/平桥跨水搭岸、牌坊跨街与码头泊位协同；29/29 单元测试 + `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 17：多格局一键造镇 × 「一炷香 / 以诗造景 / 明信片」v3.0 全闭环收官**（吸收原 Step 10）
  - **目标**：
    1. **另起一镇**：确定性种子生成多种经典格局（“双河十字水镇”“环湖孤洲古塔”“曲水茶街园林”），配「恢复默认画卷」「清空画布」（二次确认防误触，全部进撤销栈）；
    2. **专注生长接管全样式**：`focusGrowth` 接管 `32×32` 下全部 21 种样式与多条航线，专注时自建水乡从清寂水陆渐次苏醒亮灯、放飞河灯；
    3. **全链路复验与安全核查**：新画风下「以诗造景」grade 联动、`1600×1000` 明信片（正交/透视两种机位）无裁切发白；复核 `dist/` 零 Key、零 `._*`、`vercel.json` 安全头与全套网安护栏，重新部署公网。
  - **验收标准**：输出 `.context/step17-shots/` 实拍完整闭环“一键造镇 → 手动微调新样式 → `?focusFast=1` 专注唤醒自建大水乡 → 导出 v3.0 新画风明信片”，公网 URL 桌面与移动端复验通过。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step17-shots/` 全部 9 张闭环验收图：`gen-cross-canal-day.png`、`gen-ring-lake-pagoda-day.png`、`gen-winding-tea-garden-day.png` 三套格局自然轮换且合法连通、单次高度图重烘并全进撤销栈；`focus-tranquil-005.png` 夜色清寂态 0 悬空光晕、`focus-awakened-dusk.png` 专注完成唤醒全城 170 处暖晕与《江南风物志》题跋；`poem-to-scene-dusk-rain.png` 联动暮雨整页 grade 与竖排题诗；`postcard-ortho-day.png` 与 `postcard-bridge-night.png` 双机位 1600×1000 熟宣明信片清晰无裁切发白；`mobile-390x844-confirm.png` 窄屏宣纸内联二次确认零重叠零横向溢出；安全与工程门禁：32/32 测试 + `typecheck / lint（0 warning）/ build` + `dist/` 零 Key 扫描 + `vercel.json` 安全头 + `api/ai/` 防注入降级全绿——Phase 5 v3.0 圆满收官）

> v3.1 储备池条目已并入下方 v4.1 储备池。

## Phase 6：v4.0 景谱 × 人间烟火（借鉴《江南百景图》机制，零经济数值）

> **定稿决策（2026-12-08）**：v4.0 只做 ①「景谱」收集与 ②「人间烟火」居民两大主题，③ 四季节庆放 v4.1。开工前先修完 v3.0 回溯验收里发现的问题（Step 18~19）。
> **合规红线**：只借鉴《江南百景图》的机制方法（景的题名收集、居民生活感），**严禁搬运其美术资产、角色形象、UI 布局、景名与文案**；景名、题诗、人物造型 100% 原创（可化用公版古典诗词意象）。
> **流程纪律（v3.0 教训）**：v3.0 的 Step 10~17 被合并成单个提交 `9bdc734`（53 文件 / +9229 行），失去逐步回滚能力，规划窗口也没能逐步审图。v4.0 起**每步必须单独提交**，并且要由规划窗口实拍审图通过后才勾选 `[x]`；**禁止跨步批量开发、合并提交**。
> **全阶段通用验收**：`npm run typecheck`、`npm run lint`（0 warning）、`npm run build`、现有测试全绿；截图附上一步同机位对比，并逐张说明“看到了什么”。

### v3.0 回溯验收结论（规划窗口 2026-12-08 实拍审图）
| # | 问题 | 证据截图 | 归入 |
|---|---|---|---|
| R1 | **构图太空**：俯瞰/营造默认镜头框住整块 `32×32` 台基，小镇只占约 3 成，其余全是水；移动端更小；一键造镇的三套格局也偏稀疏 | `step13/world32-overview-day.png`、`step16/default-scroll-day.png`、`step16/mobile-390x844.png`、`step17/gen-winding-tea-garden-day.png` | Step 18 |
| R2 | **石灯笼像日式春日灯笼**（六角伞形大盖 + 圆灯室），触碰“零异域违和”红线 | `step15/garden-close.png`、`step16/default-scroll-bridge-day.png` | Step 19 |
| R3 | **太湖石像圆胖叠石“雪人”**，没有瘦、皱、漏、透的孔洞与竖向挺拔感，色调过白 | `step15/garden-close.png` | Step 19 |
| R4 | **大面积石板“停车场感”**：街巷过宽，每栋房坐在独立石板方台上，草地平涂无变化，缺生活小物 | `step13/ground-layers-close.png`、`step15/bridges-close.png` | Step 19 |
| R5 | **曲桥只有一折**，不成“九曲”之势 | `step15/bridges-close.png` | Step 18 |
| R6 | 主包 JS 超过 500kB（Vite 体积提示） | Step 11 验收记录 | v4.1 储备 |

- [x] **Step 18：v3.0 返修 A｜镜头自适应构图、画卷加密与多段曲桥**
  - **目标**：
    1. **镜头自动框景**：俯瞰/营造默认机位改为按“已建内容包围盒 + 约 1 格留白”自动计算正交缩放与目标点（空镇时回退为全台基），横屏、`390×844` 竖屏都要让小镇占画面短边约 60%~75%；保留手动缩放到全台基的能力；一键造镇、恢复默认画卷后自动重新框景（缓动过去，不硬切）；
    2. **画卷加密**：重绘 `createDefaultTown()`，并调高三套一键造镇格局的密度目标：民居沿河成排紧凑连片（江南水镇是密的），陆地建成率明显提高，水面主要是河道、湖面和留白，而不是大片空海；
    3. **多段曲桥**：同一水道上连续 ≥2 格曲桥自动拼成多折连续曲桥（折向交替，桥墩对齐），单格仍保持现状。
  - **验收标准**：输出 `.context/step18-shots/`：`default-overview-day.png`、`default-build-mode.png`、`mobile-390x844.png`、`gen-cross-canal.png`、`gen-ring-lake.png`、`gen-tea-garden.png`、`zigzag-bridge-close.png`，每张附 v3.0 同场景对比；目视确认小镇占画面主体、建筑可辨识、曲桥 ≥3 折。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step18-shots/` 全部 7 组 v3.0 前后对比图及 `default-bridge-day.png`：默认画卷与三套一键造镇短边占比稳定 70.4%~71.2%、构图饱满且建筑瓦垄/拱桥/远岸孤洲古塔清晰可辨；`390×844` 竖屏零重叠零横向溢出；连续 3 格曲桥自动拼合为 5 折交替九曲桥且双柱桥墩齐整入水、两端青石搭板齐平接驳岸、旁侧乌篷与画舫行舟零穿模；桥畔透视黄金轴线无遮挡零回归；四套场景高度图烘焙均为 1 次、draw call 850~989 处于合批预算内，35/35 单测与 `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 19：v3.0 返修 B｜中式石灯、太湖石重塑、地表去“停车场”与矿物色点睛**
  - **目标**：
    1. **中式石灯重做**：须弥座或方墩 + 束腰灯柱 + 方形/六角灯室（开方窗或海棠窗）+ 小歇山或攒尖顶加宝珠，整体比例瘦高收敛，**不得出现伞形大盖与圆灯室**；夜间暖光与光晕沿用现有方案；
    2. **太湖石重塑**：竖向瘦高的程序化扰动几何，带 2~4 个贯穿孔洞（“漏透”）与褶皱面（“皱”），色调改为青灰偏冷，基座保留青苔石座；
    3. **地表去“停车场”**：街巷收窄为屋前一条石板带（约 1/3~1/2 格宽）加碎石小径，房屋不再坐在独立方形石板台上；草地叠加低频色斑与零星野花或苔点；自动点缀少量生活小物（水缸、竹篱、晾衣竿、石凳，确定性哈希散布、合批渲染）；
    4. **矿物色点睛**：在整页 grade 下为戏台廊柱、牌坊额匾、茶楼招幌、画舫栏杆引入石青、石绿、赭石、朱砂四色点缀（面积克制，不改主色调）。
  - **验收标准**：输出 `.context/step19-shots/`：`stone-lantern-close-day.png`、`stone-lantern-night.png`、`taihu-rock-close.png`、`ground-street-close.png`、`props-close.png`、`accent-colors-close.png`、`default-overview-day.png`，附 v3.0 对比；目视确认零日式元素、太湖石可见孔洞、地面不再是大片石板、点缀色不刺眼。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step19-shots/` 全部 7 组前后对比图及 `default-bridge-day.png`：中式石灯已彻底替换日式伞盖灯笼，呈瘦高须弥座/束腰方柱/开窗方灯室/收敛攒尖宝珠顶且夜景暖晕温润、专注清寂态 0 悬空光晕；太湖石重塑为冷青灰硬朗折面峰石，正面肉眼可透过 3 个大贯穿孔洞见后景；地表告别大面积灰石板“停车场感”，无缝低频色斑草苔与屋前窄石板带/临水驳岸压顶/碎石小径衔接严密零 Z-fighting，水缸/竹篱/石凳等生活小物稀疏合批无穿模；戏台廊柱、牌坊额匾、茶楼招幌与画舫栏杆四矿物色点睛克制提神；默认俯瞰 draw call `850 → 843`、高度图烘焙均为 1 次，全量测试与 `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 20：人间烟火 A｜原创 Q 版江南居民模型库（先过静态图）**
  - **目标**：在 `src/models/people.ts` 原创程序化建模 6 种岸上居民（撑油纸伞行人、挑担货郎、浣衣女、垂钓翁、茶客、伶人）与船娘/船夫，约 1.6m、头身比约 1:3，部件拆分为头/身/臂/腿/道具以便 Step 21 做简单肢体摆动；统一接入风格化材质与色阶变体，按部件做 `InstancedMesh` 合批；预埋 `?town=showcase&people=static` 静态站位展廊。
  - **验收标准**：输出 `.context/step20-shots/`：`people-lineup-close.png`（6+1 种并排近景）、`people-in-town-day.png`（摆在街巷/桥头/河埠/茶楼的静态站位，比例与建筑协调）、`people-night.png`；目视确认服饰为明清江南式样、零欧式/日式元素、比例不像巨人或蚂蚁；记录 120 人同屏时的 draw call 增量。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step20-shots/` 全部 3 张图：`people-lineup-close.png` 7 类原创 Q 版居民（约 1.6m、1:3 头身比）服饰均为明清江南交领长衫/短打/袄裙/低缓江南斗笠/戏冠水袖，零欧式与日式元素，油纸伞/扁担货筐/木盆捣衣杵/弯竹钓竿/茶盏折扇/戏服水袖/船桨辨识度极佳且脚底带轻柔接地软影；`people-in-town-day.png` 拱桥、乌篷船尾、河埠头与东岸街巷站位比例与栏杆/门洞/石灯协调，零穿地零悬空；`people-night.png` 人物自然融入青黛墨蓝整页 grade 与夜景灯火；性能与门禁：120 人同屏 draw call 仅 `+19`（`843 → 862`）、`staticBakes` 增量 `0`，默认无参数零变化且 `?people=static` 零写盘，全量 `npm test` + `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 21：人间烟火 B｜街巷路网、居民行为与时辰天气联动**
  - **目标**：
    1. **路网**：由 `resolver` 输出纯函数步行图 `buildWalkGraph(world)`（屋前石板带、碎石小径、桥面、码头、亭与景的入口节点），世界变更时增量刷新；
    2. **行为**：居民选目的地漫步（茶楼、戏台、亭、码头），并有定点行为（茶楼落座、戏台演出、河埠头浣衣、驳岸垂钓）；行走带轻微上下起伏与摆臂，转向平滑，相互之间做简单避让；
    3. **联动**：雨天行人撑伞；夜晚行人减少且部分提灯；与 `focusGrowth` 打通，专注开始时只有三两行人，随进度渐次热闹；点击居民弹出一句本地原创闲话气泡（`textContent`，Escape/点空白关闭，弹窗打开时暂停拾取）；
    4. **性能与清理**：同屏 ≤120 人，行为逻辑约 10Hz 节流，渲染插值；拆除建筑后，相关居民平滑改道或淡出，不穿墙不落水；卸载与重建时完整 `dispose()`。
  - **验收标准**：输出 `.context/step21-shots/`：`street-life-day.png`、`teahouse-stage-life.png`、`riverside-washing-fishing.png`、`rain-umbrellas.png`、`night-lanterns-people.png`、`resident-bubble.png`，另交一段 10 秒录屏或连续帧，证明行走与避让自然；实测铺满默认画卷时帧率与 Step 19 相比无明显下降，连续落子/拆除无居民穿模。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step21-shots/` 全部 6 张单景图及 6 帧连续拼图 `walk-sequence.png`：`street-life-day.png` 与 `walk-sequence.png` 清晰验证行人沿拱桥真实拱面下桥、转入东岸窄青石带自然错身避让、乌篷船夫随船行舟，全程零穿模零落水零悬空；`teahouse-stage-life.png` 戏台伶人甩水袖演出与茶楼门前茶客品茶生动自然；`riverside-washing-fishing.png` 河埠头浣衣女与垂柳岸垂钓翁同框；`rain-umbrellas.png` 细雨下齐撑熟宣油纸伞；`night-lanterns-people.png` 夜景减员且单批合批提灯暖晕克制温润、专注清寂态 3 人且 `lanternHalos = 0`；`resident-bubble.png` 点击弹出纯 `textContent` 原创宣纸闲话气泡且不挡顶底浮层；默认画卷常驻居民 `drawCalls = 862`（较 Step 19 仅 `+19`）、中位帧时 `16.7ms`（`59.9 fps`）、`staticBakes = 1`，全量 `npm test` + `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 22：景谱 A｜景的识别引擎与首批 12 景（纯数据层 + 单测）**
  - **目标**：在 `src/scenery/` 实现纯函数 `detectScenes(world, ambience)`，以声明式规则表描述首批 12 景（样式类型 + 相对方位 + 邻接/连通 + 可选的时辰/天气条件，详见 `PRD.md` 二.4），输出带锚点格与覆盖格的 `SceneHit[]`；实现 `jiangnan-ink:scenery` 独立存档（`version: 1`、sceneId 白名单、坏档回退为空谱、不影响营造存档）；每景配原创两句题诗与一句线索诗；预埋 `?scenery=reset|all` 调试参数（只作用于当次会话）。
  - **验收标准**：每景至少 1 个“成立”与 1 个“近似但不成立”单测用例，总用例全绿；输出 `.context/step22-shots/scenery-debug-overlay.png`（调试叠层标出默认画卷里命中的景及锚点）；代码审计确认识别逻辑为纯函数、无 DOM/Three 依赖，单次检测在 `32×32` 满铺下 < 5ms。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step22-shots/scenery-debug-overlay.png`：左上宣纸调试卡与 7 枚朱砂锚点标牌精准投影于默认画卷 4 景 7 处（小桥柳影、曲水荷风×3、竹石清亭×2、水台清音），零重叠零出界，检测耗时 `0.10ms`；代码审计通过 `src/scenery/detect.ts` 零 DOM/Three 依赖纯函数、单遍 `O(N)` 稀疏桶与连通分量确定性去重（`32×32` 满铺中位 `0.561ms` < `5ms`），以及 `storage.ts` 独立键 `jiangnan-ink:scenery` 严格白名单校验、坏档回退空谱与营造存档隔离、`?scenery=reset|all` 与 `?sceneryDebug=1` 零写盘；12 景景名/题诗/线索诗 100% 原创且梯度合理（白日 4 景 / 时辰天气 5 景 / 营造 3 景），30 条正反例单测与 `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 23：景谱 B｜题名仪式与《景谱》册页**
  - **目标**：
    1. **题名仪式**：落子、拆除或时辰天气切换后，如有新景成立，就在锚点上方浮现竖排水墨题签（世界坐标投影的 DOM 浮层，随镜头跟随），同时朱砂印落下，配一声 Web Audio 程序化磬音（惰性初始化、短包络、防爆音）；已收录的景再次成立时只显示淡题签；同一帧多景成立时依次排队展示；
    2. **《景谱》册页**：底栏新增「景谱」入口，打开宣纸册页浮层（桌面双页 / 移动端单页滚动）：已得之景显示景名、题诗、初得时间与“前往”（镜头缓动飞至锚点）；未得之景显示淡墨剪影与线索诗；严守 Escape、IME、热键屏蔽与弹窗防穿透；
    3. **明信片联动**：导出时可选当前景名作为题名与题诗。
  - **验收标准**：输出 `.context/step23-shots/`：`scene-unlock-ceremony.png`（题签与印章落下瞬间）、`scenery-album-desktop.png`、`scenery-album-mobile-390x844.png`、`scenery-goto-camera.png`、`postcard-with-scene-title.png`；实机走通“摆出拱桥 + 垂柳 + 乌篷 → 看到「小桥流水」题签 → 册页收录 → 刷新后仍在”。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step23-shots/` 全部 5 张图：`scene-unlock-ceremony.png` 暮色古塔正上方浮现宣纸竖排题签「新景入谱 · 孤洲夕塔」与朱砂「入谱」印且底栏更新「景谱 5/12」；`scenery-album-desktop.png` 桌面双页对开宣纸册页清晰区分 5 处已录景（景名/两句题诗/初得时间/「前往」）与 7 处未得景（淡墨剪影 + 线索诗）；`scenery-album-mobile-390x844.png` 单页滚动与底栏零重叠零横向溢出；`scenery-goto-camera.png` 点击「前往」后关册并平滑正交聚焦孤洲古塔与暮影无穿墙；`postcard-with-scene-title.png` 选中「孤洲夕塔 · 现景」生成 1600×1000 熟宣明信片画芯清晰无发白、竖排题诗与朱砂印排版端正；实机闭环验证刷新持久化且零污染营造存档、调试参数零写盘，全量 `npm test` + `typecheck / lint（0 warning）/ build` 全绿）

- [x] **Step 24：v4.0 闭环收官｜景谱 × 专注 × 居民联动与全链路复验**
  - **目标**：
    1. **专注喂养景谱**：每完成一炷香，揭示一条未得之景的线索诗（写入 `hints`，结语浮层与册页同步显示）；专注期间新成立的景，题名仪式延后到专注结束时统一展示，不打断专注；
    2. **居民聚景**：新景成立后，附近居民会在一段时间内优先以该景为目的地驻足；
    3. **全链路复验与上线**：一键造镇 → 手动成景 → `?focusFast=1` 专注揭示线索 → 居民聚景 → 导出带景名的明信片；复核 `localStorage` 两套存档互不污染、URL 调试参数不写盘、`dist/` 零 Key、零 `._*`、`vercel.json` 安全头与 `api/ai/` 防护，重新部署公网。
  - **验收标准**：输出 `.context/step24-shots/` 完整闭环实拍（至少 6 张），公网 URL 桌面与移动端复验通过。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step24-shots/` 全部 6 张生产构建 `vite preview` 闭环实拍图：`01-generate-and-build-scene.png` 一键另起「曲水茶街园林」并手动栽桃成景「桃岸临波」弹竖排题签与朱砂印；`02-residents-gathering.png` 细雨成景后同连通分量撑伞居民沿窄青石带自然聚景戏台/水榭且 0 新增 draw call / 高度图烘焙、35s 自动衰减零穿墙落水；`03-focus-complete-hint.png` 专注期间暂存新景不打断、完成弹出结语浮层含朱砂虚框纯 `textContent` 新得线索卡，关结语后 FIFO 释放暂存仪式；`04-album-revealed-hints.png` 与 `06-mobile-390x844-loop.png` 桌面双页与 390×844 单页册页清晰区分已录/已得线索/待寻三态，零重叠零横向溢出；`05-postcard-with-scene-1600x1000.png` 导出暮色「孤洲夕塔」1600×1000 熟宣明信片画芯清晰无发白；安全与工程门禁：双存档 `jiangnan-ink:world:v2` 与 `jiangnan-ink:scenery` 零污染、URL 调试参数零写盘、`dist/` 零 Key 扫描、零 `._*`、`vercel.json` 安全头、`api/ai/` 防护与 `step13`–`step24` 全量测试 + `typecheck / lint（0 warning）/ build` 全绿——Phase 6 v4.0 圆满收官，待公网环境推送部署）

## Phase 7：v4.1 四季节庆 × 移屋手感 × 免登录分享 × 主包瘦身（Step 25~30）

> **定稿决策（2026-12-08）**：聚焦 4 条高价值主线——① 四季流转与轻量节庆彩蛋、② 已建建筑拾起平移与旋转、③ 免登录只读画卷分享（URL Hash 紧凑编码）、④ 主包体积拆分（清零 R6）；屏幕空间后期描边、`40×40` 扩容与建筑图鉴风物小档继续留至 v4.2。
> **流程与合规红线**：严格沿用 **RULES.md 第 6 条**（单步开发、先审方案再动手、实拍审图通过后由规划窗口勾选 `[x]`、一步一提交、零 `._*` 混入）；所有新美术/粒子/龙舟 100% 原创且严守纯正江南审美红线，严禁触碰 `littlecity.io-main/`；URL 调试参数与分享链接均不得静默覆盖用户本地存档。
> **全阶段通用验收**：`npm run typecheck`、`npm run lint`（0 warning）、全量 `npm test`、`npm run build` 全绿，实拍截图逐张说明“看到了什么”。

- [x] **Step 25：四季 A｜春/夏/秋/冬整页 grade、地表与植被季相（先过静态图）**
  - **目标**：不加动态飘落粒子与节庆，先打通四季静态视觉基座：
    1. **四季状态与整页 grade**：在 `atmosphere.ts` / `inkHelper.ts` 引入 `Season = 'spring' | 'summer' | 'autumn' | 'winter'`，在现有昼/暮/夜 grade 上叠加克制的季相色偏（保持熟宣 + 青瓦灰主调不脏不刺眼）；
    2. **植被与地表季相**：春（嫩苔草地 + 淡粉桃花盛放 + 青绿垂柳）、夏（浓绿草苔 + 荷塘繁茂粉荷 + 翠竹）、秋（暖赭/杏黄秋草与枫红秋叶变色 + 疏荷）、冬（霜白冷青草地 + 建筑青瓦屋檐轻覆薄雪 + 素净冬柳与收拢荷叶），全部复用现有 `InstancedMesh` 合批与高度图接地（零新增 draw call 失控、零额外高度图重烘）；
    3. **调试入口（零写盘）**：预埋 `?season=spring|summer|autumn|winter`（仅作用于当次会话，不写入 `localStorage`），不带参数默认维持当前经典江南春景零回归。
  - **验收标准**：输出 `.context/step25-shots/`：`season-spring-overview.png`、`season-summer-overview.png`、`season-autumn-overview.png`、`season-winter-overview.png`、`season-autumn-bridge.png`、`season-winter-bridge-night.png` 共 6 张；目视确认四季一眼可辨、秋枫不荧光、冬雪覆瓦不发死白、夜景雪景融洽，且 draw call 与 Step 24 同量级。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step25-shots/` 全部 6 张图：春景恒等零回归、夏景浓绿繁荷且桃转绿荫、秋景暖赭秋草与国画枫红不荧光、冬景霜白冷青且民居/茶楼/戏台/水榭/亭/古塔/牌坊/石灯全屋面统一轻覆薄雪并保留清晰小青瓦垄、冬夜桥畔青黛墨蓝与暖窗提灯光晕融洽；核验 `metrics.json` 四季俯瞰 `drawCalls = 863`（较 Step 24 仅 `+1`）、同会话切季 `staticBakes = 1`、`localStorageLength = 0` 双存档零写盘，`typecheck / lint（0 warning）/ test / build` 全绿）

- [x] **Step 26：四季 B｜秋叶/冬雪动态飘落、轻量节庆彩蛋与 UI/明信片联动**
  - **目标**：
    1. **季相动态粒子**：新增合批/低开销程序化秋叶飘落与冬雪飘零（复用或对标细雨粒子体系，完整 `dispose()`，切换季节无残影泄漏，兼容 `focusGrowth`）；
    2. **轻量节庆彩蛋**：按真实日期区间自动识别并预埋 `?festival=lantern|dragonboat|midautumn|none` 零写盘调试参数——元宵灯会（河灯增色 + 檐灯更暖）、端午龙舟（河道加游 100% 原创中式彩绘龙舟，沿连通开阔航道缓行不穿模）、中秋满月（夜空淡墨圆月 + 水面柔月影）；
    3. **底栏季节切换与明信片联动**：底栏接入紧凑季节切换（兼容 `390×844` 移动端零重叠零横向溢出），明信片落款同步体现当前季节与节庆氛围。
  - **验收标准**：输出 `.context/step26-shots/`：`autumn-leaves-fall.png`、`winter-snow-fall.png`、`festival-lantern-night.png`、`festival-dragonboat-day.png`、`festival-midautumn-night.png`、`mobile-390x844-season.png`、`postcard-winter-snow.png` 共 7 张；目视确认龙舟比例纯正无穿模、飘雪/落叶自然不遮挡视线、移动端零溢出。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step26-shots/` 全部 7 张图：`autumn-leaves-fall.png` 与 `winter-snow-fall.png` 单批合批落叶/飘雪克制通透不挡视线；`festival-lantern-night.png` 河道增至 12 盏暖光河灯且檐灯提暖；`festival-dragonboat-day.png` 100% 原创中式彩绘龙舟（龙头/红鼓/6 对划桨/尾旗）在桥南无桥左航道与画舫/乌篷清晰错位零刮桥穿岸；`festival-midautumn-night.png` 淡墨桂影满月悬于夜空完美避让古塔塔刹并映水面柔月影（白日隐藏）；`mobile-390x844-season.png` 窄屏底栏紧凑两行高 `60.5px`、零重叠零横向溢出（`scrollWidth = innerWidth = 390`）；`postcard-winter-snow.png` 导出 `1600×1000` 熟宣明信片画芯清晰且右下落款同步为 `冬 · 白日飞雪`；核验 `metrics.json` 全程 `staticBakes = 1`、俯瞰冬雪 `drawCalls = 864`（仅 `+1`）、`localStorageLength = 0` 双存档零写盘，`typecheck / lint（0 warning）/ test / build` 全绿）

- [x] **Step 27：营造手感升级｜已建建筑与园林的拾起平移与旋转**
  - **目标**：
    1. **「移屋」交互模式**：在营造工具栏新增「移屋」工具（或快捷键切换），点击已建单格/多格建筑、桥梁或园林即可拾起；
    2. **虚影跟随与旋转**：拾起时原位暂隐并显示跟手青墨/朱砂虚影（自动复用 `canApply` 校验，支持 `R` 旋转朝向）；左键落新位一次性提交为单个原子操作进入 `History` 撤销栈（单次高度图重烘、路网与居民平滑改道）；右键或 `Escape` 取消并无损归位；
    3. **防冲突与边界**：严守全局 `keydown` 四件套、IME 防护、弹窗打开时自动取消拾起并归位，不与居民点击气泡冲突。
  - **验收标准**：输出 `.context/step27-shots/`：`move-pickup-ghost-valid.png`、`move-pickup-ghost-invalid.png`、`move-placed-and-rotated.png`、`move-undo-restored.png` 共 4 张；单测覆盖多格茶楼拾起移动、原位取消无损、撤销重做原子性与居民/景谱同步刷新。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step27-shots/` 全部 4 张图：`move-pickup-ghost-valid.png` 副格拾起 2 格茶楼后原位干净暂隐、「移屋 M」与「朝向·西 R」态清晰、青墨双格虚影跨原占位不自碰撞；`move-pickup-ghost-invalid.png` 悬停占用格切淡朱砂虚影并弹纯 `textContent` 冲突提示；`move-placed-and-rotated.png` 左键原子落位完成平移旋转且接地暗部自然、工具栏切回「拾起后旋转 R」禁用态；`move-undo-restored.png` 单次撤销完整恢复原位原朝向与招幌茶客；核验 `metrics.json` 28 项真实浏览器自检与 14 项 Step 27 单测全绿，拾起/取消/原位放回 `staticBakes` 保持 `1` 且零写盘，合法落位仅 `1 → 2`、单次撤销 `2 → 3`，`390×844` 工具栏与底栏零重叠零横向溢出，`typecheck / lint（0 warning）/ test / build` 全绿）

- [x] **Step 28：免登录只读画卷分享（URL Hash 紧凑编码 + 安全防线）**
  - **目标**：
    1. **纯函数编解码与网安防线（`src/world/share.ts`）**：实现 `encodeShareHash(world, ambience)` 与 `decodeShareHash(hash)`（零 DOM/Three 依赖），采用紧凑编码 + URL-safe 序列化写入 `#scroll=v1.<payload>`；强制 Hash 长度上限（`<= 4096` 字符）与解压大小上限（防解压炸弹），反序列化走全字段白名单校验，任何畸形/越界/未知样式输入均安全降级返回错误码，绝不抛未捕获异常；
    2. **分享入口与只读游览态**：底栏或营造栏提供「分享画卷」按钮（一键复制链接 + 纯 `textContent` 宣纸轻提示）；打开有效分享链接自动进入只读游览态（顶部宣纸只读条，**禁止写盘、绝不覆盖访客 `jiangnan-ink:world:v2` 与 `jiangnan-ink:scenery`**），提供「复刻到我的画卷」（二次确认）与「回到我的画卷」。
  - **验收标准**：输出 `.context/step28-shots/`：`share-copied-toast.png`、`share-readonly-view.png`、`share-clone-confirm.png`、`share-invalid-fallback.png`、`share-mobile-390x844.png` 共 5 张；单测覆盖往返无损、超长/畸形/恶意注入 Hash 拦截与访客双存档零污染。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step28-shots/` 全部 5 张生产预览图：`share-copied-toast.png` 底栏新增「分享画卷」与夜墨纯 `textContent` 复制轻提示清晰无裁切；`share-readonly-view.png` 顶部「游览他人画卷 · 只读」条与下移专注条零重叠、底栏「营造」置灰禁用、原冬夜雨雪氛围完整恢复；`share-clone-confirm.png` 宣纸内联二次确认明确提示替换本地画卷且保留景谱收录、专注条自动下移避让；`share-invalid-fallback.png` 畸形链接安全降级至默认春日画卷、复刻置灰禁用、纯文字提示零 HTML 注入；`share-mobile-390x844.png` 全新只读窄屏零重叠零横向溢出（`scrollWidth = innerWidth = 390`）；安全与门禁核验：44 项编解码安全单测（含 4097 超长、非法 Base64URL、RLE 逐段硬熔断、原型污染、地形兼容语义、250 组随机字节模糊测试，默认画卷 3101 字符）+ 19 项浏览器自检（`pageErrors = 0`、双存档只读零写盘、确认复刻仅写 `world:v2` 一次且景谱逐字保留、剪贴板三层降级）+ `typecheck / lint（0 warning）/ 全量 test / build` 全绿）

- [x] **Step 29：主包体积拆分与首屏瘦身（清零 R6）**
  - **目标**：
    1. **分包策略**：在 `vite.config.ts` 通过 `build.rollupOptions.output.manualChunks` 将 `three` 与 `OrbitControls` 拆为独立 vendor chunk，将非首屏重型交互弹层（`postcardModal`、`poemModal`、`sceneryAlbumModal`）改为按需动态 `import()`；
    2. **零回归验证**：确保 `npm run build` 消除 Vite 500kB chunk 体积警告，且所有首屏渲染、弹层懒加载首次打开、离线/预览路径与既有单测 100% 正常。
  - **验收标准**：汇报拆分前后 `dist/assets/*.js` 各 chunk 体积对照表（主入口 chunk 与业务 chunk 均 `< 500kB`、0 体积警告），输出 `.context/step29-shots/` 实拍验证首屏与三大懒加载弹层正常打开且 `consoleErrors = 0`。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step29-shots/` 全部 7 张图：`01-first-screen.png` 首屏完整正常且三大弹层未下载；`02-poem-first-open.png`、`03-postcard-first-open.png`、`04-album-first-open.png` 首次懒加载精准注入最新冬夜主题/落款/4/12 收录；`05-load-failure-notice.png` 与 `06-load-retry-open.png` 验证真实断网纯 `textContent` 提示、清缓存恢复重试与旧提示清除；`07-mobile-album-390x844.png` 窄屏单页滚动零溢出；体积与门禁核验：主入口 `986,689 B → 414,786 B`（-57.96%），`three` 拆分为 `vendor-three-core`（212kB）/`vendor-three-renderer`（321kB）/`vendor-orbit-controls`（19kB）/`vendor-three-addons`（3.9kB），三弹层独立按需 chunk（5.3kB/9.5kB/7.1kB），全线 `< 500kB`、未调高警告阈值、0 体积警告（彻底清零 R6）；21 项生产预览检查（正常路径 `consoleErrors = 0`、`pageErrors = 0`）+ 11 项异步状态单测 + `typecheck / lint（0 warning）/ test / build` 全绿）

- ~~原 Step 30（v4.1 全链路闭环收官与网安复验）~~：**已搁置并顺延合并至 Phase 8 Step 40（v5.0 终章收官步）**（2026-12-09 规划定稿：避免在 `40×40` 扩容、`#scroll=v2` 升级与绘本级钢笔淡彩画风落地前重复执行过渡性全链路实拍与部署复核，统一在 Step 40 完成 v4.1 + v5.0 双主线闭环验收）。

## Phase 8：v5.0 宏阔 `40×40` 版图 × 钢笔淡彩绘本画风 × 「自治江南」涌现演化 × 桌面省电陪伴（Step 31~40）

> **定稿决策（2026-12-09 优化版）**：对标“钢笔淡彩微缩绘本 × 纯正江南水乡”视觉标杆，将原 v4.2 前两项（`40×40` 大版图扩容、屏幕空间描边管线基座）、绘本画风两步深造（Step 33 笔墨纸纹与沉静冷底暖窗设色、Step 34 破盲墙错落造型/云朵团块树篱/江南炊烟/半岛窄水巷画卷）与原 v5.0（自治江南 · 涌现式城池演化模式 + Document Picture-in-Picture 置顶省电小窗）整编为 Phase 8（Step 31~40），原 Step 30 并入最终步 Step 40；「建筑图鉴风物小档」留至 v5.1+ 储备池。
> **排期因果**：先定格 `40×40` 物理画幅、存档 `v3` 与分享 `#scroll=v2`（Step 31）→ 搭建屏幕空间法线/深度描边管线基座（Step 32）→ 专攻「强外轮廓+柔内折线」双层笃定钢笔线、整屏纸纹与“深碧水 × 浓苍苔 × 多材质墙瓦 × 奶油暖窗”沉静绘本调色盘（Step 33）→ 再升级建筑破盲墙与分段错落、云朵团块树篱、江南矮瓦口袅袅炊烟及“半岛 + 1 格窄水巷”聚落构图（Step 34）→ 随后将同等绘本聚落肌理注入自治江南四步玩法（Step 35~38）→ 倒数第二步叠加原生 Document PiP 置顶小窗与 `15~20fps` 省电限帧/不可见休眠（Step 39）→ 最后一步统一完成全链路生产预览收官与网安总复验（Step 40）。
> **流程、审美与合规红线**：
> 1. 严守 **RULES.md 第 1~6 条**（严格单步执行、动工前先交 **3 句话方案** 待审核、先过静态图再做动态、实拍审图通过后由规划窗口勾选 `[x]`、一步一独立提交、零 `._*` 混入、绝不修改 `littlecity.io-main/`）；
> 2. **零数值 / 零挂机 / 零跑腿**：严禁引入经济/资源数值与建造体力条；**严禁离线收益**（仅页面可见或 PiP 开启期间实时舒缓演进）；不做“玩家替 NPC 跑腿”的心愿任务，不以硬凑《景谱》为推演目标；
> 3. **双画卷物理隔离与纯正江南绘本审美**：现有「自由营造画卷」100% 归玩家（绝不乱拆玩家建筑、不污染 `History`）；只借鉴绘本沙盘的“钢笔勾线 + 沉静冷底暖窗 + 错落小体量 + 团块树篱 + 炊烟呼吸”骨法，**严禁出现欧式风车、钟楼、尖顶高砖烟囱、棕榈树或彩色尖顶洋房**（炊烟一律出自江南屋顶矮巧青瓦小气楼/瓦烟口）；自治施工棚架须为 100% 原创江南杉木竹篾脚手架（严禁现代黄黑工程围挡/金属桁架），匠人严守明清江南服饰；
> 4. **首屏与分包门禁（守护 R6 清零成果）**：严禁引入重型后处理全家桶或 Tauri/Electron，自治推演与记事模块按需拆分/懒加载，**确保全线 JS chunk 持续 `< 500kB`、0 体积警告**；所有 URL 调试参数与分享链接严禁静默污染本地三套存档。
> **全阶段通用验收**：`npm run typecheck`、`npm run lint`（0 warning）、全量 `npm test`、`npm run build`（0 体积警告）全绿，实拍截图逐张说明“看到了什么”。

- [x] **Step 31：版图进阶｜`40×40` 大版图评估与扩容、三代存档迁移及 `#scroll=v2` 分享升级**
  - **目标**：
    1. **单一常量扩容与渲染校核**：在 `src/world/grid.ts` 将 `GRID_SIZE` 由 `32` 升至 `40`（`1600` 格、`240m×240m`，保持历史中心 `(0, -9)` 不变）；校核沙盘台基、镜头自适应框景与 `minZoom`、雾距、欧氏岸距场及 `grounding.ts` 高度图分辨率（如 `768 → 896/960` 维持同等接地锐度）；同步扩展默认画卷与三套一键造镇外围水陆留白；
    2. **存档三代无损居中迁移（`world:v3`）**：升级 `src/world/storage.ts` 至 `jiangnan-ink:world:v3`（`WORLD_SCHEMA_VERSION = 3`），支持 `v1`（`18×18`，偏移 `+11`）与 `v2`（`32×32`，偏移 `+4`）自动居中无损迁移，同步兼容迁移 `jiangnan-ink:scenery` 已录锚点坐标偏移，白名单校验与坏档回退保持严密；
    3. **分享契约 `#scroll=v2`（向下无损兼容 `v1`）**：升级 `src/world/share.ts`，将 `offsetX/Z` 由 8 字节 `Float64` 紧凑量化为 1~2 字节定点数以抵消 `1600` 格体积增长，强制 Hash 长度硬上限与逐段 RLE `<= 1600` 硬熔断；同时完整保留 `#scroll=v1`（`32×32`）解码并自动居中置入 `40×40`，确保既有分享链接永久可用。
  - **验收标准**：输出 `.context/step31-shots/`：`world40-overview-day.png`、`world40-edge-grounding-close.png`、`v2-to-v3-migration.png`、`share-v1-compat-in-40.png`、`mobile-390x844-world40.png` 共 5 张；汇报 `60%` 密集度下 `drawCalls / fps / staticBakes / detectScenes (< 5ms)` 实测指标，新增 `step31` 迁移与 `#scroll=v1/v2` 安全单测全绿，全线 chunk `< 500kB`。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step31-shots/` 全部 5 张图：`world40-overview-day.png` 四边 40×40 青石台基完整浮于熟宣、主镇居中且外围水面留白舒展；`world40-edge-grounding-close.png` 东南边缘民居/垂柳/中式石灯与 960 高度图接地暗部、驳岸、草苔及窄石板衔接严密零裁切；`v2-to-v3-migration.png` 旧默认画卷居中迁移坐标与景谱 4/12 无损保留；`share-v1-compat-in-40.png` 旧版 `#scroll=v1` 分享链接居中还原且顶部只读条与营造置灰清晰、三存档零污染；`mobile-390x844-world40.png` 窄屏自动框景与顶底浮层零重叠零横向溢出；工程与性能门禁：32 项数据安全单测 + 29 项生产预览检查通过（0 浏览器错误），`#scroll=v2` 实测 1533~2301 字符（远低于 4096），满铺 `detectScenes` 中位 `0.253ms` / 最大 `0.548ms`（< 5ms），60% 密集度如实记录常规混合 `2083 dc / 35.04 fps`、重装饰混合 `3100 dc / 15.06 fps`（留作 Step 34 自治留白软上限参考），全线 8 个 JS chunk 均 `< 500kB`（主入口 `416.6kB`）、0 体积警告，`typecheck / lint（0 warning）/ 全量 test / build` 全绿）

- [x] **Step 32：画风进阶 A｜屏幕空间自适应手绘水墨描边（先过静态图）**
  - **目标**：
    1. **轻量原创屏幕空间描边 Pass**：不引入重型 `EffectComposer` 全家桶，基于法线 + 线性化深度二阶差分实现轻量屏幕空间边缘检测，同时兼容**正交俯瞰**与**透视桥畔**双态相机，并评估收敛旧版冗余建筑 `EdgesGeometry` 防止双线打架；
    2. **国画淡墨审美与远近自适应退火**：线色取低饱和徽墨/青黛暗调并随昼/暮/夜与四季整页 grade 自适应融色（严禁死黑卡通粗框）；线宽随相机缩放/距离自适应退火（近景飞檐瓦脊、石桥栏杆、太湖石折面清晰提神，`40×40` 全景鸟瞰自动变细减淡绝不糊成黑团），叠加极轻微宣纸手绘扰动；**显式豁免水面内部波纹、夜灯光晕 Sprite、雨雪落叶粒子**免受误描边；
    3. **明信片抓帧与低功耗开关**：确保 `1600×1000` 明信片瞬时抓帧完整包含手绘描边且宣纸底零发灰；预埋 `?outline=0|1` 零写盘对比开关与运行时一键停用接口（供 Step 38 PiP 省电模式调用）。
  - **验收标准**：输出 `.context/step32-shots/` 同机位 `?outline=0` vs `?outline=1` 并排对比图：`compare-world40-overview.png`、`compare-bridge-close.png`、`compare-stage-pagoda-close.png`、`compare-dusk.png`、`compare-night-halos.png`、`compare-winter-snow.png` 及 `postcard-outlined-1600x1000.png` 共 7 张；目视确认勾线温润雅致、水波/光晕/雪粒无黑框、远景不发脏，汇报描边前后帧时与全线 chunk `< 500kB`。（✅ 已验收通过：2026-12-08，实拍目视通过 `.context/step32-shots/` 全部 7 张图：`compare-world40-overview.png` 40×40 远景鸟瞰线条平滑退火绝不糊黑且熟宣底 `[244,239,230,255]` 逐字节无漂移；`compare-bridge-close.png` 拱桥望柱/踏步/中式石灯/乌篷船与行人勾线清雅提神且柳丝镂空零矩形黑框；`compare-stage-pagoda-close.png` 戏台朱柱歇山檐与七层八角古塔飞檐细雅无旧线双框打架；`compare-dusk.png`、`compare-night-halos.png`、`compare-winter-snow.png` 验证暮雨/夜蓝/冬雪三态线色自然融色且细雨、水波、秋叶、夜灯光晕与飘雪均无误描黑框；`postcard-outlined-1600x1000.png` 实拍导出 1600×1000 熟宣明信片画芯含描边且纸底零发灰；工程与门禁：主画面直出 + 单离屏法线深度 RT 透明叠线零色彩往返，统一 6 处 `renderFrame()`，`setEnabled(false)` 零离屏 Pass，53 项浏览器检查 + 7 项数据检查 + 全量 `typecheck / lint（0 warning）/ test / build` 全绿，`?outline=0|1` 双存档零写盘，全线 8 个 JS chunk 均 `< 500kB`（最大 `424.7kB`）、0 体积警告，默认画卷实测关→开 `526→954` / `863→1536` drawCalls，两轮帧时观测均已如实归档）

- [x] **Step 33：画风进阶 B｜钢笔淡彩笔墨、全屏水彩宣纸肌理、深碧苍苔绘本设色与温润暖窗（先过静态图）**
  - **目标**：不改复杂 3D 建筑/树木网格，专攻描边着色器层次与整页绘本调色盘，一步将画面基调对标“钢笔淡彩微缩绘本”质感（严禁盲目提亮导致惨白过曝）：
    1. **双层笃定钢笔线升级（`src/scene/inkOutline.ts`）**：由单一二阶差分升级为**「一阶深度跃迁强外轮廓线 + 二阶法线柔内折线」双层权重**——房屋外缘、屋檐、树冠、拱桥与石驳岸水际线（紧贴白水沫上方）在正交中近景俯瞰下保持笃定清晰的深炭青/螺青钢笔轮廓（约 `1.1~1.5px`、不透明度约 `0.62~0.80`），墙角/屋脊/石阶等内部折面线保持柔和克制（约 `0.30~0.45`），仅在缩至 `40×40` 全台基极远景时平滑退火防糊黑；
    2. **全屏水彩/熟宣纸纤维微肌理**：在屏幕空间合成层（或材质基底）叠加极克制、固定锚定不随镜头旋转闪烁的冷压水彩宣纸微颗粒（覆盖水面、草苔、墙面与纸底，消除数码塑料平滑感；明信片抓帧同步生效，`?outline=0` 或 Step 39 PiP 省电态同步关闭）；
    3. **沉静冷底 × 多材质江南固有色 × 温润奶油暖窗（`palette.ts` / `illustratedWater.ts` / `houses.ts` / `jiangnanBuildings.ts`）**：压深水面为**沉静深碧螺青/灰靛蓝**（告别浅泳池粉青，衬托白水沫与墨线）、压实草地为**浓郁苍苔橄榄绿**；压柔粉墙高光刺眼度，在纯正江南体系内按确定性哈希拉开**熟宣暖白墙、旧米灰粉墙、冷青砖清水墙、深栗木排门板壁、黛青瓦与古褐青瓦**多材质色阶；让民居/茶楼/古塔木格窗在暮色、阴雨及白日暗面内室透出柔和**奶油暖黄微光**（夜景更亮），营造“沉静低明度底色 + 温暖万家灯火”的绘本戏剧反差。
  - **验收标准**：输出 `.context/step33-shots/` 同机位 Step 32 vs Step 33 并排对比图：`compare-ortho-town-day.png`（正交小镇中近景）、`compare-ortho-town-dusk.png`（绘本暮光暖窗核心标杆机位）、`compare-ortho-town-rain.png`、`compare-bridge-close.png`、`compare-night-lanterns.png`、`compare-world40-far-anneal.png` 共 6 张；目视确认俯瞰钢笔外轮廓笃定清晰、水色深碧沉静、墙瓦色阶丰富不惨白、暖窗温馨且 `40×40` 极远景不糊黑，汇报帧时与全线 chunk `< 500kB`。（✅ 已验收通过：2026-12-09，实拍目视通过 `.context/step33-shots/` 全部 6 张 Step 32 vs 33 对比图、9 张补验图与 1600×1000 暮色明信片成品：`compare-ortho-town-day.png` / `dusk.png` / `rain.png` 确立深碧螺青水面、苍苔橄榄绿草地、双层笃定钢笔线与多材质粉墙/青砖/黛瓦色阶，雨丝零黑框；`compare-bridge-close.png` 验证青砖/暖粉墙并列、石岸单边水际线、拱桥望柱清雅勾线与镂空柳帘零黑团；`compare-night-lanterns.png` 与 `supplement-dusk/rain/night-focus-glow.png` 验证民居与古塔统一奶油暖窗色温且满专注零爆白、夜景不压死黑、清寂态 0 悬空光晕；`compare-world40-far-anneal.png` 极远景平滑退火不糊黑；`supplement-winter-day/night.png` 薄雪保留瓦垄且雪粒零黑框；`postcard-dusk-1600x1000.png` 画芯含线与微纸纹且宣纸留白 `[244,239,230,255]` 零污染；`supplement-mobile-390x844.png` 窄屏零溢出。工程与门禁：57 项浏览器/GPU 检查 + 6 项数据检查与 `typecheck / lint（0 warning）/ test / build` 全绿，全线 8 个 JS chunk 均 `< 500kB`（主入口 `427,302 B`，`+2,615 B`）、0 体积警告，固定帧仅 `+2 drawCalls`（`1536 → 1538`），桥畔实测帧时 `16.67 → 20.65ms`、正交约 `16.67ms` 如实记录；同步补齐单调试参数零写盘门禁，三套存档严格隔离，零 `._*` 跟踪）

- [x] **Step 34：画风进阶 C｜建筑破盲墙与分段错落、云朵团块树篱、江南袅袅炊烟与半岛窄水巷画卷（先过静态图→微动态）**
  - **目标**：在 Step 33 钢笔淡彩底色之上，解决“合脊长白盒盲墙、树冠干瘪、孤岛漂海、缺少生活炊烟”四大造型与聚落构图痛点（100% 纯正江南语汇，严禁欧式风车/钟楼/尖顶高烟囱/棕榈树）：
    1. **破除“大白板盲墙”与毗连分段错落**：为民居三变体、茶楼与长屋山墙/背立面补齐**青砖/青石勒脚、山墙小木花窗或木披水板、外露深木廊柱与有厚度的门楣窗框**；将同向连片长屋由“一刀拉平 24 米大白盒”升级为**“毗连但分段错落”**（格间保留错落封火山墙、高低小披檐或退台层次，每面墙皆有细节可被钢笔线勾勒）；
    2. **圆润云朵团块树冠与院落修剪矮绿篱**：将垂柳（饱满多球体柳冠团块 + 成簇柳帘）、桃树（圆润团块花冠 + 点状粉白花簇）升级为饱满低多边形绘本团块剪影，新增合批**江南圆冠乔木（香樟/乌桕团块树）、岸边圆灌木丛与院落修剪矮绿篱**，使钢笔外轮廓绕树冠勾出干净圆润的绘本树形并投下扎实树底暗影；
    3. **江南矮瓦口袅袅炊烟 + 半岛窄水巷聚落画卷**：在部分民居/茶楼屋脊旁设纯正江南**矮巧青瓦小气楼/瓦烟口**（严禁欧式高砖烟囱），以单批 `InstancedMesh` 圆润淡白水墨烟团轻缓升腾消散（兼容专注清寂态隐去与完整 `dispose()`）；重绘 `blueprints.ts` 默认画卷与 `generator.ts` 三套造镇格局为**“连贯曲岸半岛 + 蜿蜒 1 格窄水巷穿镇 + 小桥埠头交织 + 外阔深水长码头 + 沿河加密石灯暖点”**，并将默认正交框景适度拉近至亲近街区尺度（保留手动缩至 `40×40` 全台基能力）。
  - **验收标准**：输出 `.context/step34-shots/` 同机位对比与特写图：`compare-town-peninsula-day.png`、`storybook-dusk-chimney-smoke.png`（正交中近景暮光暖窗+袅袅炊烟+窄水巷标杆图）、`architecture-gable-no-blindwall-close.png`、`cloud-foliage-hedges-close.png`、`generators-three-layouts.png`、`mobile-390x844-storybook.png` 共 6 张；目视确认零空白大盲墙、树冠圆润饱满、炊烟轻柔纯正、水陆呈有机半岛窄水巷肌理，汇报 `drawCalls / fps / staticBakes (=1)` 与全线 chunk `< 500kB`。（✅ 已验收通过：2026-12-09，实拍目视通过 `.context/step34-shots/` 全部 6 张规定图与 4 张补验图：`compare-town-peninsula-day.png` 与 `storybook-dusk-chimney-smoke.png` 确立连贯曲岸半岛、1 格蜿蜒窄水巷、外港长码头、默认正交框景拉近（`zoom 2.423 → 2.840`）与矮青瓦口淡白水墨炊烟（零黑框、零欧式烟囱）；`architecture-gable-no-blindwall-close.png` 彻底告别大白板盲墙，山墙青砖勒脚/木梁/花窗/圆洞窗与长屋分段错落封火山墙层次丰富；`cloud-foliage-hedges-close.png` 与 `after/winter-foliage.png` 验证多球体云朵垂柳冠+垂帘、圆冠乔木、灌木与修剪矮绿篱全走 `InstancedMesh` 合批并完整适配冬雪；`generators-three-layouts.png` 三套造镇格局辨识度鲜明且均融入半岛窄水巷与长码头；`mobile-390x844-storybook.png`、`mobile-bridge-axis.png`、`after/bridge-axis-day.png` 与 `after/full-platform.png` 验证桌面/竖屏桥畔黄金视廊与古塔塔刹无遮挡、零横向溢出且保留 40×40 全台基缩放。工程与门禁：四项门禁 + 16 项 GPU 专项 + 27 项实拍/12 组零写盘隔离全绿，全线 8 个 JS chunk 均 `< 500kB`（主入口 `436,131 B`，余量 `63.9kB`）、0 体积警告，合批后 `drawCalls` 较基线反降（`overview 1538 → 1423`，`bridge 986 → 943`，`staticBakes = 1`，帧率 `34.07 / 36.49 fps` 如实记录），四幅画卷命中 9/5/8/5 景且 `#scroll=v2` 1634~2471 字符（`< 4096`），三套存档零污染，零 `._*` 混入）

- [x] **Step 35：自治江南 A｜半岛窄水巷水脉生成、城池性格基因与纯函数涌现决策引擎（纯数据层 + 单测）**
  - **目标**：在 `src/autonomy/` 实现零 DOM、零 Three.js 依赖的纯函数涌现演化内核，并将 Step 34 的绘本聚落形态学内置为营城基因：
    1. **多样自然水脉起点（半岛窄水巷肌理，`waterways.ts`）**：基于确定性/随机种子在 `40×40` 生成 3~4 类自然水文母型（曲水穿镇、双溪汇湾、澄湖孤洲、水网港汊），优先塑造**连贯曲岸陆地半岛 + 1~2 格蜿蜒内河窄水巷 + 渡口窄津 + 外侧开阔港湾与远岸孤洲**，杜绝死板孤立矩形岛；
    2. **四类分工匠人与连续性格基因（`types.ts`）**：定义石匠（驳岸河埠/三类桥/牌坊/沿河石灯）、木匠（民居三变体/茶楼/戏台/水榭/孤洲古塔）、园丁（团块乔木垂柳/桃/荷/竹/太湖石/亭/绿篱漏窗墙）、船夫（长码头启用与行舟巡游），每局生成连续性格偏好权重向量（市井茶戏 / 隐逸园林 / 百桥水运自由组合），杜绝固定蓝图；
    3. **局部营城法则 + 错落防长盒约束 + Softmax 拆旧分叉（`planner.ts` & `storage.ts`）**：窄津优先架桥立渡 → 桥头/码头抬升周边街市可达性产生**路径依赖**（桥头成市、沿河成街）→ 温度受控 Softmax 概率采样选址；**营城形态约束：禁止连续拉出超长单调同向排屋**（每 2~3 格自然转折朝向、穿插双层挑楼/茶肆、留出街角绿篱小院与沿河石灯节奏）；支持**原地拆旧翻新与分叉**（单层小屋 → 挑楼/店宅/茶楼，或退屋还园拆让为竹石绿篱小院），设水面与草苔留白保护软上限（参考 Step 31 性能基线控制重装饰密度、不以硬凑景谱为目标）；实现独立存档 `jiangnan-ink:autonomy:v1`（白名单校验、坏档安全回退，与 `world:v3` 物理隔离）。
  - **验收标准**：纯 Node 单测覆盖多种子 300+ 步离线推演（验证 100% 符合 `canApply` 合法性、水陆呈连贯半岛窄水巷连通、无超长死板同向排屋、不同性格基因长出的桥梁/茶戏/园林结构显著分化、留白率达标、单步决策耗时 `< 3ms`、独立存档坏档隔离）；预埋 `?mode=autonomy&autonomyPreviewSteps=150`（零写盘）输出 `.context/step35-shots/` 3 套不同水脉与性格基因的静态绘本演化快照审图。（✅ 已验收通过：2026-12-09，实拍目视通过 `.context/step35-shots/` 全部 3 套 150 步静态演化快照与并排总览图：`01-windingCanal-marketOpera-150.png` 曲水窄巷穿半岛、桥头与沿河自然聚起 120 处错落市井屋宇与茶肆且暖窗炊烟温和、两侧苍苔留白充足零超长白盒；`02-clearLakeIslet-secludedGarden-150.png` 新月半岛环抱澄湖与湖心古塔孤洲，聚落疏朗（90 屋、退屋还园 11 次）且亭台桃花竹石漏窗穿插；`03-twinStreams-bridgeWaterway-150.png` 双溪汇湾架起 11 桥与多座外港长码头、屋宇顺水势自然转折。工程与门禁：纯 Node 静态断言 `src/autonomy/` 零 DOM/Three/景谱导入；1,280 步多种子推演 100% `canApply` 合法、连续同向民居 `<= 3`、单步耗时均值 `1.421ms` / 中位 `1.290ms` / P95 `2.381ms`（`< 3ms`），三性格基因在市井/园林/桥渡上显著分化；按需动态拆出 `autonomy` chunk（`29,059 B`，默认首页不加载），主入口仅 `+1,009 B` 至 `437,140 B`（全线 9 个 chunk `< 500kB`、0 体积警告）；恶意超大步数夹紧与三存档零写盘验证全绿，`typecheck / lint（0 warning）/ 全量 test / build` 全绿）

- [ ] **Step 36：自治江南 B｜分工匠人造型与江南杉木竹篾施工棚架（先过静态图）**
  - **目标**：
    1. **原创江南竹篾施工视觉（`src/models/scaffolding.ts`）**：按单格 / 双格 / 高塔尺度打造 100% 原创低多边形**传统杉木立柱 + 竹篾横斜撑 + 素布/宣纸半围挡与木构梁架雏形**（覆盖“木桩绳界选址 → 竹架施工半成 → 落成”三阶段），统一接入阶梯调式光照、双层钢笔描边、四季冬雪覆顶与 `InstancedMesh` 合批，**严禁现代黄黑工程围挡或金属桁架**；
    2. **四类分工匠人辨识与姿态扩展**：在 `src/models/people.ts` 合批体系上以克制明清江南衣色与传统工具（墨斗曲尺、石锤、花锄竹篓、船橹）区分木匠/石匠/园丁/船夫，扩展“驻足相地”与“挥臂营造”姿态接口；
    3. **静态审图展廊**：预埋 `?town=showcase&scaffold=static` 零写盘静态展廊。
  - **验收标准**：输出 `.context/step36-shots/`：`scaffold-stages-close.png`（单格/双格茶楼/古塔三阶段近景）、`artisans-lineup-close.png`（四类匠人并排特写）、`scaffold-in-town-day.png`、`scaffold-winter-night.png` 共 4 张；目视确认古风木作纯正、与钢笔淡彩画风融洽、零现代/异域违和，汇报合批 draw call 增量与完整 `dispose()` 核验。

- [ ] **Step 37：自治江南 C｜实时舒缓施工循环、双画卷无损切换与「水乡记事」**
  - **目标**：
    1. **双画卷模式隔离切换**：接入「自由营造 ⇄ 自治江南」切换入口（各自独立读写 `world:v3` 与 `autonomy:v1`，切换零串档，绝不乱拆或污染玩家自由营造画卷及 `History`；支持「另起水脉」重开新局，以及将当前自治小镇一键**「拓印至自由画卷」**二次确认保存或直接生成 `#scroll=v2` 只读分享链接）；
    2. **开窗实时舒缓演进（严禁离线收益）**：仅在可见开窗期间驱动匠人沿步行路网/渡口前往目标格，完整走完「寻路相地 → 搭竹架施工（配极轻柔可开关的 Web Audio 木石营造音）→ 落成揭架升起炊烟 / 拆旧翻新」，增量刷新高度图、路网、航线并随街市成型自然吸引普通茶客/伶人/浣衣女迁入；预埋 `?autonomyFast=1` 零写盘加速检视参数；
    3. **「水乡记事」宣纸小笺（`src/ui/autonomyChronicle.ts`）**：轻量可折叠（或按需懒加载）水墨记事浮层，以 100% 本地原创古风短句记录城池涌现节点（纯 `textContent` 防 XSS，点击条目平滑正交飞往对应位置）。
  - **验收标准**：输出 `.context/step37-shots/`：`autonomy-early-waterway.png`、`autonomy-bridge-building-scaffold.png`、`autonomy-street-renovation.png`、`autonomy-chronicle-goto.png`、`dual-scroll-switch-clean.png`、`mobile-390x844-autonomy.png` 共 6 张；单测与浏览器自检验证双画卷切换零污染、零离线推演与全线 chunk `< 500kB`。

- [ ] **Step 38：自治江南 D｜微干预陪伴交互（拎起投放 / 点地引子）与「一炷香」灵感联动**
  - **目标**：
    1. **温柔盆景式微干预**：在自治画卷下支持 ① **拎起匠人投放**至心仪水岸或孤洲（跟手虚影与水墨微澜反馈，匠人围绕新落点优先相地，落水/越界优雅归岸）；② **点地落下「营造引子」**（淡墨印记软性提升局部数格对桥梁/茶市/园林的偏好权重，匠人顺势采纳后自然消散，右键/`Escape` 可撤除）；
    2. **「一炷香」专注赋予匠人灵感**：自治模式下开启一炷香专注不隐藏已有城池，而是点亮匠人「灵感态」（演化节奏沉静从容、更高概率分叉出茶楼/戏台/水榭连廊/竹石亭园/古塔等雅筑）；燃香期间自然撞上的《景谱》沿用延后 FIFO 队列不打断专注，燃香完成结语卡同步汇总「本炷香间 · 水乡新成风物」；
    3. **输入与状态隔离**：严守全局 `keydown` 四件套、IME 防护与弹窗防穿透，切回自由营造模式时彻底卸载自治拾取/引导层且自由画卷 `History` 零改动。
  - **验收标准**：输出 `.context/step38-shots/`：`artisan-pickup-drop.png`、`ground-lure-placed.png`、`focus-inspiration-active.png`、`focus-complete-autonomy-summary.png` 共 4 张；单测覆盖微干预权重生效/消散、燃香灵感联动与双模式输入隔离。

- [ ] **Step 39：桌面陪伴终章｜Document Picture-in-Picture 置顶小窗 + `15~20fps` 省电限帧与后台休眠**
  - **目标**：
    1. **原生 Document PiP 置顶陪伴小窗（`src/ui/pipCompanion.ts`）**：用户点击触发 `documentPictureInPicture.requestWindow`，将同一 WebGL 画布（零二次 WebGLContext 重建）与极简宣纸迷你状态栏（燃香剩余时长 + 最新一行水乡记事 + 返回主窗）迁入置顶小窗，主窗展示宣纸陪伴占位；小窗关闭、`pagehide` 或点击返回时 **100% 无损归位画布与相机宽高比**；不支持 Document PiP 的环境（Safari / Firefox / 移动端）优雅降级为页内「极简陪伴视图」，零报错；预埋 `?pipCompact=1` 零写盘紧凑陪伴布局自检参数；
    2. **`15~20fps` 省电限帧与不可见休眠（`src/scene/frameLimiter.ts`）**：① PiP 小窗（或手动省电陪伴开关）下自动切换 **`15~20fps` 步进限帧**、夹紧 DPR 并自动停用屏幕空间描边/纸纹 Pass 与高频粒子开销；② 当主窗口 `visibilityState === 'hidden'` 且未开 PiP 小窗时，**彻底暂停 `rAF` 渲染与自治演化 tick**（恢复可见时夹紧 `dt` 防时间爆炸，底层根绝后台挂机收益，同时保持燃香墙钟准确与 Web Audio 雨声/橹声不断流）。
  - **验收标准**：输出 `.context/step39-shots/`：`pip-window-360x260.png`、`main-window-pip-placeholder.png`、`pip-restored-main.png`、`fallback-compact-companion.png` 共 4 张；实测汇报主窗 `~60fps` vs 小窗省电态 `15~20fps` 帧率日志，`visibilitychange` 后台零推演与无损归位清理单测全绿。

- [ ] **Step 40：v5.0（含原 Step 30）全链路闭环收官、分包门禁与网安总复验**
  - **目标**：合并原搁置 Step 30 与 Phase 8 v5.0 执行一次性生产级收官总验收：
    1. **生产构建（`vite preview`）双主线端到端闭环实拍**：
       - 链路 A（自由营造 × 绘本画风 × v4.1+v5.0）：`40×40` 钢笔淡彩绘本画风下切换四季/节庆 → 移屋微调成景 → 生成 `#scroll=v2` 分享链接（并验 `#scroll=v1` 老链接兼容）→ 新会话只读打开验证三存档零污染 → 确认复刻 → 导出 `1600×1000` 带钢笔描边/纸纹/景名/季节落款熟宣明信片；
       - 链路 B（自治江南 × 专注 × PiP 陪伴）：半岛窄水巷水脉开局 → 拎起/点地引导 + `?focusFast=1` 燃香灵感演化 → 水乡记事跳转 → 拓印至自由画卷 → PiP 置顶小窗 `15~20fps` 省电运行与不可见休眠 → `390×844` 移动端双模式零重叠零横向溢出；
    2. **分包预算与网安总复核**：核验新增全部特性后 **所有 JS chunk 依然 `< 500kB`、0 体积警告**；复核三套存档（`world:v3` / `scenery` / `autonomy:v1`）物理隔离与坏档兜底、全量 URL 调试参数零写盘、`#scroll=v1/v2` 超长畸形熔断、全链路 `textContent` 防 XSS、`dist/` 零 Key、零 `._*` 混入、`vercel.json` 安全响应头与 `api/ai/` 防护，归档更新四份文档并整理公网部署清单。
  - **验收标准**：输出 `.context/step40-shots/` 至少 8 张双主线生产预览闭环实拍图，全量 `typecheck / lint（0 warning）/ npm test / build（0 体积警告）` 全绿，通过后正式归档 v5.0。

### v5.1+ 远期储备池（本版不做）
- 建筑图鉴风物小档（21 种江南建筑与园林的营造形制小考）。
