# 项目进度存档：一隅江南（PROGRESS.md）

> 最后更新：2026-12-09
> 当前阶段：**Phase 8 v5.0 进行中（Step 31 已提交 `60cdded`；Step 32 已提交 `ed814e1`；Step 33 已提交 `d8f8a63`；Step 34 全部 6 张规定实拍图与 4 张补验图已由用户逐张验收通过并勾选 `PLAN.md`，本轮完成独立提交收尾；下一步：Step 35 自治江南 A｜半岛窄水巷水脉生成、城池性格基因与纯函数涌现决策引擎，须先重读文档并审 3 句话方案）**

## 一、架构转向说明与当前状态

- **关键转向（2026-12-07）**：
  - 经过在 `littlecity.io-main` 上 4 轮实机静态图验证后确认：其底层为欧式童话积木叠叠乐骨架（高脚柱托房、风车、钟楼、窄格约束），强行套东方建筑部件会产生难以根治的“四不像”拼贴感。
  - 按《个人 Vibe Coding 焚决》果断止损转向：**在 `/Volumes/LaCie/Little City/jiangnan-ink/` 从零新建极简原生 TypeScript + Three.js + Vite 项目**，完全按中式舒展比例打造纯正水墨江南水乡（旧目录 `littlecity.io-main/` 仅作只读归档保留，不再修改）。
- **已完成**：
  - 确定四大视觉标杆：3D 江南小桥流水人家、《江南百景图》青石板路、清代扬州游船画舫、实拍多层八角飞檐古塔。
  - 完成全新 `docs/PRD.md`、`docs/PLAN.md`、`docs/PROGRESS.md`、`docs/RULES.md` 四文件 Memory Bank 建档。
  - **Step 1 验收通过并提交（2026-12-07）**：已在 `/Volumes/LaCie/Little City/jiangnan-ink/` 完成原生 Vite + TS + Three.js + ESLint 脚手架、`tools/shots.mjs`（含沙盒 Chromium 兜底）与 `?cam=bridge|overview|pagoda&time=day|dusk|night` 调试基座；已目视验收 `.context/step1-shots/bridge-day.png` 与 `overview-day.png`（青石单孔拱桥、莲瓣柱头望柱、抱鼓石、青石板拼缝步道、临水石阶、三层淡墨远山与烟波河道质感极佳，已预留 `STAGE_LAYOUT.westHousePlot`、`eastHousePlot` 与远岸 `pagodaIslet` 八角台面）；`typecheck`、`lint`（0 warning）与 `build` 全绿。
  - **Step 2 验收通过并提交（2026-12-07）**：完成临水粉墙黛瓦民居模块（清晰小青瓦瓦垄 Canvas 贴图、三叠马头墙、深木格栅长窗、底层深木门与红灯笼）、粉墙黛瓦漏窗院墙、以及远岸水洲七层八角重檐古塔（青石须弥座基台、逐层收分八角塔身、宽大出挑翘角飞檐与金色相轮宝葫芦塔刹）；同步微调 `CAMERA_PRESETS.bridge` 与 `overview` 机位使拱桥 C 位与全塔及金色塔刹完整同框；已目视验收 `.context/step2-shots/` 全部 4 张静态图（`bridge-day.png`、`overview-day.png`、`pagoda-day.png`、`house-close-day.png`），`typecheck`、`lint`（0 warning）与 `build` 全绿，已完成干净 `git commit`。
  - **Step 3 验收通过并提交（2026-12-07）**：完成 Phase 1 收官——① 河岸与远岸 `pagodaIslet` 边缘植入微倾曲干青绿垂柳（程序化垂落柳丝帘）、克制淡粉桃花与近岸荷叶粉荷；② 河道加入穿洞巡游的低矮乌篷船与桥南开阔河道缓行折返的清代扬州画舫游船（翘头深木船身 + 前部四角飞檐小亭 + 中段花格船舱 + 尾部卷棚阁楼 + 暖灯，零刮顶穿模）；③ 打通昼 / 暮 / 夜三态光影（青黛墨蓝夜雾、二层木格窗与古塔花窗温润暖黄窗光、屋檐红灯笼与水面柔和倒影）、清雅江南细雨与水面涟漪、以及点击及 `?lanterns=6` 莲花河灯漂流；④ 底部挂载极简原生 DOM/CSS 宣纸/夜墨控制条（`昼|暮|夜`、`晴|雨`、`放河灯`、`桥畔|俯瞰`，含 IME 与表单聚焦键盘防护及完整资源清理）；已高分实拍验收 `.context/step3-shots/` 全部 5 张截图（`bridge-day.png`、`overview-day.png`、`dusk-rain.png`、`night-lanterns.png`、`boat-close-day.png`），`typecheck`、`lint`（0 warning）与 `build` 全绿，已完成干净 `git commit`。
  - **Step 4 验收通过并提交（2026-12-07）**：完成 Phase 2 收官——① 完善 `桥畔|俯瞰` 三次缓动镜头插值与阻尼漫游安全边界（拖拽/滚轮即时取消插值不抢视角，相机最低高度锁在水面安全高度以上防穿水/穿地）；② 顶部居中挂载宣纸/夜墨自适应「一炷香」专注条（支持 `25分/15分/自定义` 且严格夹紧 `1~180` 分钟整数、直观燃香进度与阶段标签、完成弹出「一炷香尽 · 满城灯明」水墨结语浮层，落实 macOS IME 与全局 `keydown` 四件套防护）；③ 在 `src/audio/ambientAudio.ts` 以纯 Web Audio API 程序化合成江南细雨声与摇橹水声（独立开关、交互后 `AudioContext.resume()`、220ms `GainNode` 平滑淡入淡出防爆音与卸载彻底清理）；④ 在 `src/life/focusGrowth.ts` 实现以地面/台基为原点的零悬空渐进生长（未专注默认完整水乡，开启专注后按 `0%→100%` 从清寂河道拱桥依次浮现粉墙黛瓦民居院墙→远岸八角古塔→垂柳桃花荷塘→乌篷画舫→满城亮灯并自动放飞 6 盏庆贺河灯）；预埋 `?focusFast=1`（15 秒全周期速测）与 `?focusProgress=0.15|0.55|1`，高分实拍验收 `.context/step4-shots/` 全部 5 张截图与 `?focusFast=1` 端到端闭环，`typecheck / lint / build` 全绿，已完成干净 `git commit`（`a9f4191`）。
  - **Step 5 验收通过并提交（2026-12-07）**：完成宣纸竖排题诗印章与服务端 AI 中转闭环——① 在画布右上角挂载可一键折叠、昼/暮/夜自适应的国画竖排题诗与朱砂红印章（`src/ui/poemInscription.ts`），克制留白完全避让右侧远岸七层古塔金色塔刹；② 底部控制条接入「以诗造景」双框宣纸浮层（`src/ui/poemModal.ts`），支持 120 字诗词输入、4 组经典诗句预设与仅存内存态的可选 BYOK 密码透传（`type="password"` + `autocomplete="off"`，零落盘、零日志回显），输入/IME 组词期间严格屏蔽全局热键并支持 `Escape` 关闭，结合 FNV-1a / Mulberry32 确定性种子平滑驱动 `timeOfDay`、`weather`、`lanterns`、`peachBlossom`、`mistDensity` 及右上角题跋；③ 专注完成自动调用 `/api/ai/chronicle` 将《江南风物志》结语与短诗注入结语浮层与右上角题跋（全链路 `textContent` 防 DOM XSS）；④ 在 `api/ai/_shared.ts`、`api/ai/poem-to-scene.ts`、`api/ai/chronicle.ts` 与 `vite.config.ts` 落实网安五道防线（环境变量密钥隔离、按 IP 限流、POST-only 与 `<= 4KB` 请求体拦截、输入截断 `<= 120` 字与 `< >` 转义加 `<user_poem>` XML 隔离且 System Prompt 显式含 `"JSON"`、字段/范围白名单校验及 10s 超时本地确定性引擎无缝降级）；满分通过 `.context/step5-shots/` 全部 4 张静态图、5 类边界实测、`dist/` 零 Key 扫描与 `typecheck / lint / build` 全绿，已完成干净 `git commit`（`cf2ba55`）。
  - **Step 6 验收通过并提交（2026-12-07）**：完成 Phase 1~3 全阶段收官——① 底部控制条接入「明信片」按钮，导出瞬间于主循环外同步执行一次 `renderer.render(scene, camera)` 瞬时抓帧（移除高开销 `preserveDrawingBuffer`），在 `src/ui/postcardModal.ts` 以纯 Canvas 2D + 显式熟宣底色 `#f4efe6`（禁 `backdrop-filter`）合成 `1600×1000` 高清 PNG（左侧按原画布宽高比等比居中 `cover` 裁切画芯 + 双层细墨框，右侧从右至左宋体竖排题诗、题名、朱砂红印章与「一隅江南 · 氛围 · 日期」落款），落实 `URL.revokeObjectURL` 清理、`Escape` 关闭、全局热键屏蔽与 `textContent` 防 XSS；② 完成 `390×844` 移动端窄屏响应式适配（右上题诗默认收起为轻量按钮，顶/底浮层两行居中零重叠、零横向溢出）；③ 补齐 `vercel.json`（三大安全响应头与不拦截 `/api/*` 路由）及 `README.md`（本地运行、Vercel/Netlify 环境变量说明与原创代码资产合规声明）；满分通过 `.context/step6-shots/` 全部 4 项实拍与导出成品验收（明信片预览弹层、白日与夜景真实下载 PNG 成品、移动端窄屏截图），`typecheck / lint / build` 与 `dist/` 零 Key 核查全绿，已完成干净 `git commit`（`f58aee4`）。
  - **Step 7 验收通过并提交（2026-12-07）**：完成 Phase 4 营造数据地基——① 在 `src/world/grid.ts` 建立 18×18（6m×6m 正方形模数，`originX = -54`、`originZ = -63`，中轴 2 格 = 12m 河宽，精准覆盖 `z = -54` 古塔水洲至 `z = +45` 南岸）不可变 `JiangnanWorld` 数据模型与 `canApply`/`applyEdit` 校验；② 在 `src/world/history.ts` 实现 150 步不可变撤销重做栈，在 `src/world/blueprints.ts` 完成 `createDefaultTown()` 与 `createEmptyTown()` 蓝图；③ 在 `src/world/townBuilder.ts` 实现共享程序化贴图/材质复用与干净 `rebuild(world)`/`dispose()` 资源回收，配合 `focusGrowth.rebind(...)` 无损保持 Step 6 构图、小青瓦垄、三叠马头墙、七层古塔、昼夜窗灯与专注生长效果；④ 在 `src/world/storage.ts` 实现带 `version: 1`、严格白名单 Schema 校验与 `try/catch` 坏档回退的 `localStorage` 存档，预埋 `?town=default|empty` 仅覆写当次调试会话不篡改本地存档；实拍通过 `.context/step7-shots/` 全部 4 张截图及坏档兜底验证，`typecheck / lint / build` 与零 `._*` 核查全绿，已完成干净 `git commit`（`3233de0`）。
  - **Step 8 验收通过并提交（2026-12-07）**：完成 Phase 4 核心营造交互——① 底部控制条接入「营造」开关与 `?build=1` 直达入口，开启后平滑切至微俯视规划机位（`CAMERA_PRESETS.build`）并展现 18×18 轻雅水墨网格，关闭即恢复漫游且不干扰专注/诗画/明信片；② 在 `src/ui/buildToolbar.ts` 实现置于底栏上方的昼/暮/夜自适应宣纸五笔工具栏（`造屋`/`水岸`[青石岸/水面/水洲]/`架桥`/`植景`[垂柳/桃花/荷塘]/`拆除`、`旋转(R)`、`撤销/重做` 禁用态及完整 `e.code`/IME/输入框/弹窗热键防护）；③ 在 `src/world/builderInput.ts` 实现 `Raycaster` 拾取、左右键 `<= 5px` 防误触与画布 `contextmenu` 拦截、全复用几何体/材质青墨/淡朱砂虚影池与纯 `textContent` 原因提示（弹窗打开自动暂停拾取与隐藏虚影）；④ 在 `src/world/townBuilder.ts` 接入落子轻弹升动效，在 `src/audio/buildAudio.ts` 实现惰性初始化短包络防爆音 Web Audio 木石落子/拆除音效与卸载彻底清理；实拍通过 `.context/step8-shots/` 全部 5 张截图及撤销重做、弹窗防穿透与 `localStorage` 重载持久化校验，`typecheck / lint / build` 与零 `._*` 核查全绿，已完成干净 `git commit`（`4a5b0e8`）。
  - **Step 9 验收通过并提交（2026-12-08）**：完成 Phase 4 v2.0 收官——① 在 `src/world/resolver.ts` 实现纯函数江南语境解析器 `resolveJiangnanTown(world)`，支持相邻同向民居自动合脊为单脊贯通舒展长屋（仅两端起三叠马头墙、青瓦等比无拉伸）、转角自动补漏窗粉墙；② 孤立水洲高台落屋自动升格为七层八角重檐古塔（含单洲一塔拦截与 `localStorage` 重载零误判）；③ 水陆交界自动生成青石驳岸与避让桥台的临水河埠头石阶，跨河架桥自动识别两岸方位与 1~2 格净跨居中；④ 在 `src/life/watercraft.ts` 按玩家实际连通河道动态生成乌篷船支流折弯与画舫桥南折返巡游航线；实拍通过 `.context/step9-shots/` 全部 4 张截图，`typecheck / lint / build` 与零 `._*` 核查全绿，已完成干净 `git commit`（`2544455`）。
- **Phase 5 v3.0 全阶段收官（Step 10～17，已全部验收通过并归档提交 `9bdc734`，2026-12-08）**：
  - **Step 10（风格化光照与整页色彩分级）**：在 `src/scene/inkHelper.ts`、`lighting.ts`、`atmosphere.ts` 实现原创五档阶梯调式光照、冷青紫暗部色偏、昼/暮/夜整页色彩分级与按格子 FNV-1a 确定性微差色阶（粉墙/黛瓦/木作），彻底消除灰模感。
  - **Step 11（俯视高度图接地、插画水体与夜灯光晕）**：新增 `src/scene/grounding.ts`、`illustratedWater.ts`、`lightHalos.ts`，实现仅在重建/落子后单次烘焙的整镇俯视高度图接地暗部与长短投影、带近岸浅滩/水沫线/远近波纹的原创插画水体着色器，以及附着式暖光晕。
  - **Step 12（微缩沙盘台基、双态正交镜头与描边收敛）**：新增 `src/scene/diorama.ts` 与 `cameraRig.ts`，将版图升级为有厚度的青石台基浮于宣纸底并投柔影，营造/俯瞰切为正交斜俯视（对数缩放缓动、pitch 夹紧、兼容拾取/虚影/明信片抓帧），漫游保留透视桥畔视野，移除地面与驳岸碎线。
  - **Step 13（`32×32` 大版图扩容、地表分层与 `InstancedMesh` 合批）**：将版图由 `18×18` 扩至 `32×32`（`GRID_SIZE` 单一常量），存档升级至 `version: 2` 并无损居中迁移 `v1` 旧档；地表分层为草苔默认 + 屋前/桥头/临水自动青石板；高频几何改用 `InstancedMesh + instanceColor` 与局部实体复用，默认俯瞰 draw call 降至 426（-88.9%）。
  - **Step 14（江南屋宇样式库 A）**：新增 `src/models/jiangnanBuildings.ts`，补齐民居三变体（小屋/挑楼/店宅）、2 格隐式占地茶楼酒肆、歇山翘角临水戏台、卷棚美人靠水榭长廊、四角/六角攒尖亭及隔离展廊 `?town=showcase`。
  - **Step 15（桥坊园林样式库 B）**：新增 `src/models/bridgesAndGarden.ts`，补齐江南九曲平桥、平石板桥、四柱三间青石牌坊、木石码头、实例化翠竹林、太湖石假山与昼暗夜明六角青石灯笼，样式总数达 **21 种**。
  - **Step 16（极简分组营造 UI、新样式语境联动与 `32×32` 默认大画卷）**：重构 `src/ui/buildToolbar.ts` 为一级 5 分组 + 悬浮二级细线图标胶囊，支持水岸/水榭拖拽连刷（单步撤销 + 单次高度图重烘）；`resolver.ts` 接入连廊自动贯通、曲桥/平桥跨水搭岸、牌坊跨街与码头泊位航线协同；重绘 `32×32` 默认江南大画卷。
  - **Step 17（多格局一键造镇 × 「一炷香 / 以诗造景 / 明信片」v3.0 全闭环收官）**：
    - 新增 `src/world/generator.ts`（FNV-1a/Mulberry32 确定性种子），生成「双河十字水镇」「环湖孤洲古塔」「曲水茶街园林」3 套合法格局（严过 `canApply` 约束与连通航线校验），在 `buildToolbar.ts` 接入「另起一镇」自然轮换及「默认画卷 / 清空」宣纸内联二次确认，整图替换全进不可变 `History` 撤销栈；
    - 扩展 `focusGrowth.ts`、`townBuilder.ts` 与 `watercraft.ts` 接管全 21 种样式、多条航线与 `syncVisibilityAndEffects()`，实测全 21 样式清寂态（`?focusProgress=0.05`）`haloCount = 0`、零悬空部件，暮色完成态顺滑唤醒并放飞 6 盏河灯；
    - 端到端实拍通过 `.context/step17-shots/` 全套验收图（3 套格局轮换与撤销、清寂/唤醒专注态、以诗造景暮雨 grade 联动、正交白日与桥畔夜色 `1600×1000` 真实下载明信片、`390×844` 移动端内联确认零重叠零溢出）；`npm test`（32/32）、`typecheck`、`lint`（0 warning）、`build`、`dist/` 零 Key 扫描与 `vercel.json` 安全核查全绿，已清理冗余 `jiangnan-ink/docs/` 并完成 v3.0 归档提交 `9bdc734`。
- **Phase 6 v4.0（景谱 × 人间烟火 + v3.0 回溯返修）**：
  - **Step 18（v3.0 返修 A｜镜头自适应构图、画卷加密与多段曲桥，已验收通过，2026-12-08）**：
    - **镜头自适应构图**：新增 `src/scene/cameraFraming.ts`，升级 `src/scene/cameraRig.ts` 与 `src/main.ts`，按已建有效内容 3D 包围盒（含远岸孤洲古塔）+ 约 1 格留白动态计算正交目标点与缩放（空镇回退全台基，保留 `minZoom=0.55` 手动缩放到完整 32×32 台基）；将 `logZoom` 纳入 `transition` 缓动且滚轮/拖拽即时打断对齐 `shownZoom`，普通落子/撤销重做不自动重框，横屏与 `390×844` 竖屏小镇占短边约 **70.4%~71.2%**，桥畔透视视线零遮挡；
    - **画卷加密**：重绘 `src/world/blueprints.ts` 默认大画卷并提升 `src/world/generator.ts` 三套一键造镇格局密度（沿河紧凑连片民居 + 荷塘湾留白，全量过 `canApply` 与连通航线校验，整图替换进撤销栈）；
    - **多段曲桥**：升级 `src/world/resolver.ts`、`src/models/bridgesAndGarden.ts` 与 `src/world/townBuilder.ts`，同轴连续 ≥2 格 `zigzagBridge` 自动拼合为 ≥3 折（2 格 3 折、3 格 5 折、最高 9 折）交替折向连续曲桥，桥墩入水对齐、两端齐平搭岸，L/T 型相邻确定性拆段零叠桥，单格曲桥无回归，同步接入 `focusGrowth` 与完整 `dispose()`；
    - **实拍与性能门禁**：通过 `.context/step18-shots/` 全部 7 张验收图 + 7 张 v3.0 对比图与桥畔视线回归图；draw call 与高度图单次烘焙保持在合批预算内（默认画卷 `850` / 1 bake、双河十字 `989` / 1 bake、环湖孤洲 `955` / 1 bake、曲水茶街 `947` / 1 bake）；`typecheck`、`lint`（0 warning）、`npm test`（35/35，含 `tools/step18-data-check.mjs`）与 `build` 全绿。
  - **Step 19（v3.0 返修 B｜中式石灯、太湖石重塑、地表去“停车场”与矿物色点睛，已验收通过，2026-12-08）**：
    - **中式石灯重做（修 R2）**：在 `src/models/bridgesAndGarden.ts` 彻底去除日式六角伞形大盖与圆灯室，重塑为「方形须弥座/方墩 + 束腰方柱 + 海棠角方窗灯室 + 收敛四角攒尖石顶加宝珠」，比例瘦高收敛，沿用夜间暖光晕且专注清寂态实测 `0` 悬空光晕；
    - **太湖石重塑（修 R3）**：改以程序化多肋折面冷青灰石灰岩构型打造竖向瘦高太湖峰石，保留青苔八角石座，正面肉眼可见 3~4 个真贯穿孔洞（“漏透”）与硬朗褶皱面（“皱”），彻底消除圆胖惨白“雪人”感；
    - **地表去“停车场”与合批生活小物（修 R4）**：取消全格 6×6 大石板方台，升级 `src/style/textures.ts` 为无缝低频色斑 + 零星野花/苔点草地基底与软色碎石小径；`src/world/resolver.ts` 与 `src/world/townBuilder.ts` 输出屋前窄青石板带（~2.3m）、临水 1.35m 驳岸压顶带、2.8m 桥头/码头零缝隙搭板及连通碎石小径（微抬高 + `polygonOffset` 零 Z-fighting），并按确定性哈希避让门道/桥口/河埠头/水面散布 41 处水缸、竹篱、晾衣竿、石凳，全量接入 `InstancedMesh` 合批、`focusGrowth` 清寂隐藏与完整 `dispose()`；
    - **四矿物色点睛**：在 `src/style/palette.ts`、`jiangnanBuildings.ts`、`bridgesAndGarden.ts` 与 `boats.ts` 克制引入低饱和石青、石绿、赭石、朱砂，点缀戏台廊柱/额枋、牌坊「清风坊」额匾/花板、茶楼「茶酒」招幌与画舫栏杆，不改熟宣 + 青瓦灰主调；
    - **实拍与性能门禁**：实拍通过 `.context/step19-shots/` 全部 7 张验收图与 7 组同机位 before/after 对比图；默认画卷俯瞰 draw call 由 `850 → 843`（`-7`），单次高度图烘焙（`staticBakes = 1`）；`typecheck`、`lint`（0 warning）、`npm test`（含挂入 `package.json` 的 `tools/step19-data-check.mjs`）与 `build` 全绿。
  - **Step 20（人间烟火 A｜原创 Q 版江南居民模型库，已验收通过并独立提交 `6340d2c`，2026-12-08）**：
    - **原创 6+1 江南居民造型**：在 `src/models/people.ts` 100% 原创程序化建模 6 种岸上居民（撑油纸伞行人、挑担货郎、浣衣女、垂钓翁、茶客、伶人）与 1 种船夫/船娘，身高约 `1.6m`、头身比约 `1:3`，严守明清江南服饰红线（交领长衫/袄裙/短打/发髻/低缓江南斗笠/传统戏曲头冠、细布带与布鞋，零欧式与日式元素），衣色取低饱和熟宣系配石青/石绿/赭石/朱砂小面积点睛；
    - **部件拆分、合批与 Step 21 姿态接口**：按头、衣裙/短打、领襟腰带、左右臂、左右腿、接触软影及专属道具拆分为 20 个 `InstancedMesh` 批次，凡走 `instanceColor` 部件基础色统一为 `#ffffff` 防乘色发暗，完整接入阶梯调式光照与昼/暮/夜整页 grade 及 `dispose()`；预留单人位置、朝向、躯干起伏、左右臂/腿摆动、显隐缩放与道具独立开关（油纸伞/提灯等）的 `updatePose` 接口；
    - **静态展廊与性能门禁**：在 `src/main.ts` 仅当带 `?people=static`（含 `?town=showcase&people=static`）时启用静态站位并同步船夫至乌篷船尾甲板，不带参数时默认开局零变化，且 URL 参数严禁写入 `localStorage`（实测 `localStorage.length === 0`）；实拍通过 `.context/step20-shots/` 全部 3 张验收图（`people-lineup-close.png`、`people-in-town-day.png`、`people-night.png`）；默认俯瞰 **无人物 vs 120 人同屏** draw call 仅由 `843 → 862`（**`+19`**，活跃批次 `19/20`），`staticBakes` 始终为 `1`（增量 **`0`**）；`typecheck`、`lint`（0 warning）、全量 `npm test`（含挂入 `package.json` 的 `tools/step20-data-check.mjs`）与 `build` 全绿。
  - **Step 21（人间烟火 B｜街巷路网、居民行为与时辰天气联动，已验收通过并独立提交 `0e7e1dd`，2026-12-08）**：
    - **纯函数步行路网（`buildWalkGraph`）**：在 `src/world/resolver.ts` 输出纯函数步行图（默认画卷 `walkNodes = 222`、`walkEdges = 233`），覆盖屋前窄青石板带、碎石小径、单孔拱桥（含真实拱面高程采样）、多段曲桥（沿真实交替折线布点，零斜穿水面）、平桥、码头、亭台、茶楼与戏台入口节点及河埠头浣衣/临水垂钓点，预留 Step 24 外部热点 `externalHotspots` 轻量挂载口，世界变更时增量刷新；
    - **10Hz 节流行为状态机与轻避让**：在 `src/life/residents.ts` 实现同屏硬上限 `≤ 120`（默认画卷常驻 57 人）的按连通分量寻路漫步与定点行为（茶楼茶客执扇品茶、戏台伶人甩水袖演出、河埠头浣衣女、驳岸垂钓翁、船夫每帧独立同步乌篷船尾甲板）；核心寻路/避让按 10Hz 节流，渲染帧平滑插值上下起伏、摆臂迈腿与转向；拆建或改地形后受影响居民平滑改道或淡出，零穿墙、零落水、零悬空；
    - **时辰天气、专注进度与原创闲话气泡**：复用 Step 20 的 20 批 `InstancedMesh` 并在 `src/models/people.ts` 新增单批 `lanternHaloMesh` 合批提灯暖光晕；雨天行人齐撑油纸伞（`5 → 38` 伞），夜晚减员至 30 人并提灯发光（27 处暖晕），接入 `focusGrowth`（正常常驻，专注清寂态 `?focusProgress=0.05` 夜色仅 3 位行人且 `lanternHaloCount = 0`、`totalHalos = 0`）；保留 `?people=static` 互斥兼容且 URL 参数零写盘；在 `src/ui/residentBubble.ts` 实现 100% 本地原创江南闲话气泡（纯 `textContent` 防 XSS、`≤ 5px` 防拖拽误触、营造/弹窗自动暂停拾取、点空白关闭阻断穿透、视口夹紧兼容窄屏、`Escape` 与全局 `keydown` 四件套/IME 防护、完整 `dispose()`）；
    - **实拍与性能门禁**：实拍通过 `.context/step21-shots/` 全部 6 张图与 6 帧等间隔连续拼图 `walk-sequence.png`；默认画卷常驻居民 `drawCalls = 862`、中位帧时 `16.7ms`（**`59.9 fps`**）、`staticBakes = 1`；`typecheck`、`lint`（0 warning）、全量 `npm test`（含挂入 `package.json` 的 `tools/step21-data-check.mjs`）与 `build` 全绿。
  - **Step 22（景谱 A｜景的识别引擎与首批 12 景，已验收通过并独立提交 `ab58716`，2026-12-08）**：
    - **纯数据识别引擎与 12 景声明式规则表（`src/scenery/`）**：新增 `types.ts`、`catalog.ts`、`detect.ts`、`storage.ts`、`index.ts`（静态扫描与纯 Node SSR 验证零 DOM、零 Three.js 依赖）；声明式定义 12 个 100% 原创江南景致（小桥柳影、孤洲夕塔、烟雨戏楼、曲水荷风、竹石清亭、灯影夜泊、长廊听雨、牌坊茶肆、桃岸临波、枕河夜灯、水台清音、青溪平渡）及原创两句题诗与一句线索诗；默认画卷白日晴天自然命中 4 景（7 处），切换暮色/细雨/夜色额外触发 5 景，其余 3 景留待手动加建；多格连通结构（拱桥、多段曲桥、≥3 格水榭长廊、临水民居群、桃岸、孤洲）按连通分量确定性归并单锚点，`SceneHit[]` 顺序稳定；单遍 `O(N)` 稀疏预索引使 `32×32` 满铺单次 `detectScenes` 中位耗时仅 **`0.561ms`**（均值 `0.601ms`，最大 `1.082ms`，远低于 `< 5ms` 指标）；
    - **独立存档校验与调试会话隔离**：严格按 `PRD.md` 二.4 实现独立键 `jiangnan-ink:scenery`（`version: 1`、`sceneId` 白名单、网格整数坐标边界、有效 ISO 时间戳、`hints` 白名单去重与 `StorageLike` 注入），9 类坏档自动回退为空谱且与营造存档完全隔离；`?scenery=reset|all` 与 `?sceneryDebug=1` 严格仅作用于当次内存会话、零 `localStorage` 写入；
    - **调试叠层与全量门禁**：新增 `src/ui/sceneryDebugOverlay.ts`（仅 `?sceneryDebug=1` 启用、`pointer-events: none`、全 `textContent`、完整 `dispose()`，不带参数画面零变化）；实拍通过 `.context/step22-shots/scenery-debug-overlay.png`；`tools/step22-data-check.mjs`（含 30 条 12 景正反例单测）已挂入 `package.json` 的 `test` 脚本，全量 `npm test`、`typecheck`、`lint`（0 warning）与 `build` 全绿。
  - **Step 23（景谱 B｜题名仪式与《景谱》册页，已验收通过并独立提交 `a7dc466`，2026-12-08）**：
    - **纯函数状态推进、程序化古磬泛音与题名仪式队列**：新增零 DOM/Three 依赖的 `src/scenery/progression.ts`（`diffSceneryTransitions`、`isSceneryPersistAllowed`、`buildPostcardSceneOptions`、`formatSceneryFoundTime`）、Web Audio 程序化古磬泛音 `src/audio/sceneryAudio.ts`（惰性 `AudioContext`、6ms 防爆音短包络与卸载彻底关闭）及世界坐标投影竖排题签 `src/ui/sceneryCeremony.ts`（`pointer-events: none`、避让顶底栏视口夹紧、同帧多景 FIFO 排队不重叠、新景竖排题签 + 朱砂「入谱」印落下 + 古磬音、已收录景重现仅轻量淡题签、切镇/清空/卸载彻底清理定时器与 DOM）；首次打开默认画卷静默入谱不刷屏，仅普通会话允许写 `jiangnan-ink:scenery`（`?scenery=reset|all`、`?town=*`、`?people=*` 严禁写盘）；
    - **《景谱》册页与「前往」正交聚焦缓动**：底栏 `src/ui/controlBar.ts` 新增「景谱」入口与收录计数（桌面与 `390×844` 窄屏零重叠零横向溢出）；新增宣纸/夜墨自适应 `src/ui/sceneryAlbumModal.ts`（桌面双页对开 / 移动端单页滚动，已得景展示景名、两句题诗、初得时间与「前往」，未得景展示淡墨剪影与线索诗；纯 `textContent` 防 XSS，开窗暂停画布/营造/居民拾取并收起闲话气泡，支持 `Escape`/遮罩关闭及 IME 与全局热键四件套防护）；`src/scene/cameraRig.ts` 新增 `flyToWorldPoint`，点击「前往」自动合册并三次缓动 `position` / `target` / `logZoom` 至无遮挡正交斜俯视聚焦锚点周边约 6 格（拖拽/滚轮即时打断）；
    - **明信片景名联动与全量门禁**：`src/ui/postcardModal.ts` 在纯 Canvas 2D 预览区外增加当前/已得景名选择器（切选同步重绘 WebGL 抓帧防空画芯，保持显式 `#f4efe6` 熟宣底色与零 `backdrop-filter`）；实拍通过 `.context/step23-shots/` 全部 5 张验收图并端到端实测刷新持久化且零污染营造存档 `jiangnan-ink:world`；新增 `tools/step23-data-check.mjs` 挂入 `package.json` 的 `test` 脚本，全量 `npm test`、`typecheck`、`lint`（0 warning）与 `build` 全绿。
  - **Step 24（v4.0 闭环收官｜景谱 × 专注 × 居民联动与全链路复验，已验收通过并独立提交 `b896dcb`，2026-12-08）**：
    - **专注喂养景谱（线索揭示 + 结语/册页三态联动）**：在 `src/scenery/progression.ts` 新增纯函数 `revealNextSceneryHint`、`formatFocusHintBanner` 与 `getSceneHintVisibility`，每完成一炷香从未收录且未揭示景致中择一写入 `jiangnan-ink:scenery` 的 `hints`（仅 `persistAllowed` 时写盘，调试会话零写盘，12 景全收或线索全揭示优雅兜底）；`src/ui/focusBar.ts` 结语浮层以纯 `textContent` 呈现「新得景谱线索」宣纸线索卡，`src/ui/sceneryAlbumModal.ts` 清晰区分「已录景」「已得线索」（高亮诗句）与「待寻」（淡墨剪影 + 专注引导语不剧透）；
    - **专注防打断延后 FIFO 题名仪式**：在 `src/main.ts` 与 `src/scenery/progression.ts` 实现专注启动清残留题签、专注运行/暂歇及结语浮层开启期间新景题名入纯数据延后队列（`shouldDeferSceneryCeremony` / `appendDeferredCeremonies`），待用户关闭结语浮层或主动重置退出专注后再按 FIFO 统一展示题签与磬音；切镇/清空同步清空暂存队列；
    - **同连通分量 35s 居民聚景热点**：复用 Step 21 预留的 `externalHotspots`，在 `src/life/residents.ts` 与 `src/main.ts` 将新景锚点注册为 35 秒自动衰减热点，严格仅从与热点相邻有效路网节点同一连通分量的附近漫步居民中挑选 ≤6 人前往驻足观赏（防孤洲跨水穿模与全城扎堆），过期、拆建、切镇、清空与卸载同步彻底清理，实测 0 新增 draw call 批次、0 新增几何体、0 新增高度图烘焙；
    - **本地生产预览全链路实拍、单测与网安护栏核查**：新增 `tools/step24-data-check.mjs` 挂入 `package.json` 的 `test` 脚本，通过 `tools/step24-shots.mjs` 在生产构建 `vite preview` 跑通「一键造镇 → 手动成景 → 居民聚景与 35s 过期 → `?focusFast=1` 专注不打断 + 结语揭示线索 + 关结语播放延后题签 → 册页三态展示 → 导出带景名 `1600×1000` 熟宣明信片 → `390×844` 移动端闭环」，高分通过 `.context/step24-shots/` 全部 6 张验收图；复核双存档（`jiangnan-ink:world:v2` / `jiangnan-ink:scenery`）零污染、调试参数零写盘、`dist/` 零 Key 残留、零 `._*` 混入、`vercel.json` 安全头与 `api/ai/` 限流/XML 隔离/10s 超时降级、`typecheck / lint（0 warning）/ 全量 npm test / build` 全绿。
- **Phase 7 v4.1（四季节庆 × 移屋手感 × 免登录分享 × 主包瘦身）**：
  - **Step 25（四季 A｜春/夏/秋/冬整页 grade、地表与植被季相，已验收通过并独立提交 `1ee1e76`，2026-12-08）**：
    - **四季整页色彩分级与零回归春景**：在 `src/style/palette.ts` 定义 `Season = 'spring' | 'summer' | 'autumn' | 'winter'`、`parseSeason`、`hasSeasonDebugParam`、`SEASON_PRESETS` 与纯函数 `composeSeasonalGrade`，在 `src/scene/atmosphere.ts`、`diorama.ts`、`illustratedWater.ts`、`lighting.ts` 与 `inkHelper.ts` 叠加克制季相色偏（春景严格恒等映射保 Step 24 零回归，坚持阶梯调式光照与高度图接地）；
    - **着色器角色隔离、四季植被形态与冬雪覆瓦**：在 `src/scene/inkHelper.ts` 扩展 `seasonalRole`（`grass / roof / willow / peach / bamboo / lotusPad / lotusFlower`）并写入 `customProgramCacheKey()` 实现按角色隔离编译（未标注角色 `none` 的粉墙、木作、石桥与居民零误染）；统一为 `houses.ts`、`jiangnanBuildings.ts`、`pagoda.ts` 与 `bridgesAndGarden.ts`（含牌坊瓦顶与中式石灯顶 `stoneLanternRoofMat`，完整 `dispose()`）接入 `seasonalRole: 'roof'`，利用 `worldN.y` 与瓦垄明暗留缝呈现保留小青瓦垄层次的轻薄冬雪；桃花实现春粉花 / 夏绿叶 / 秋低饱和国画枫红赭金 / 冬疏枝轻霜四季形态，配合 `townBuilder.ts` 与 `instanceBatches.ts`（`invalidate`）原位同步垂柳与荷塘形态，复用既有合批零额外重烘；
    - **调试会话双存档隔离与门禁指标**：预埋 `?season=spring|summer|autumn|winter`（非法值回退 `spring`），在 `src/main.ts` 与 `src/scenery/progression.ts` 同时阻断 `jiangnan-ink:world:v2` 与 `jiangnan-ink:scenery` 写盘；实拍通过 `.context/step25-shots/` 全部 6 张静态图，四季俯瞰 `drawCalls` 均为 `863`（较 Step 24 仅 `+1`）、`staticBakes = 1`（同会话切季 `0` 额外重烘）、`localStorage.length = 0`；新增 `tools/step25-data-check.mjs` 挂入 `package.json` 的 `test` 脚本，全量 `typecheck / lint（0 warning）/ npm test / build` 全绿。
  - **Step 26（四季 B｜秋叶/冬雪动态飘落、轻量节庆彩蛋与 UI/明信片联动，已验收通过并独立提交 `26ff197`，2026-12-08）**：
    - **单批合批季相粒子**：新增 `src/life/seasonalParticles.ts`，以各自单批 `InstancedMesh` 实现秋枫落叶（145 枚低饱和枫红/暖赭轻旋飘落）与冬雪飘零（270 枚柔和雪粒，春夏隐藏 `0` draw call、秋冬仅 `+1` draw call），直挂 `scene` 零高度图重烘，兼容 `focusGrowth` 清寂态隐去、切季无残影与完整 `dispose()`；
    - **确定性节庆日历与三节轻量彩蛋**：新增纯数据 `src/style/festival.ts`（内置 2025–2035 年元宵/端午/中秋公历区间查表，支持 `?festival=lantern|dragonboat|midautumn|none` 零写盘调试参数并同步阻断 `jiangnan-ink:world:v2` 与 `jiangnan-ink:scenery` 双存档写盘）、100% 原创江南彩绘龙舟 `src/models/dragonBoat.ts`（低饱和朱砂/石青/石绿/赭金，含龙头/红鼓/6 对联动划桨/龙尾尾旗）与节庆调度 `src/life/festivals.ts`——元宵增放河灯并提暖檐灯光晕（`lanterns.ts` / `lightHalos.ts` / `townBuilder.ts`）、端午龙舟严格限定无桥开阔航道与画舫错位避让且无开阔水域时优雅隐藏、中秋淡墨满月与水面月影仅夜晚显现且桥畔视角避让古塔塔刹；
    - **底栏季节切换、明信片联动与门禁指标**：底栏 `src/ui/controlBar.ts` 新增紧凑 `春|夏|秋|冬` 切换并修复激活按钮 `:hover` 优先级（`390×844` 窄屏两行高 `60.5px`，零重叠、零横向溢出 `scrollWidth = innerWidth = 390`），`src/ui/postcardModal.ts` 保持显式 `#f4efe6` 熟宣底色与零 `backdrop-filter` 并在落款联动当前季节与节庆氛围；实拍通过 `.context/step26-shots/` 全部 7 张验收图，俯瞰冬雪 `drawCalls = 864`（较 Step 25 `863` 仅 `+1`）、全量 `staticBakes = 1`、调试双存档 `localStorage.length = 0`；新增 `tools/step26-data-check.mjs` 挂入 `package.json` 的 `test` 脚本，`typecheck / lint（0 warning）/ npm test / build` 全绿。
  - **Step 27（营造手感升级｜已建建筑与园林的拾起平移与旋转，已实拍验收通过并独立提交 `ed271bd`，2026-12-08）**：
    - **移屋拾取与纯数据原子变换**：新增 `src/world/move.ts`，在营造工具栏以 `M` 热键进入「移屋」，支持单格/多格建筑、桥梁与园林拾起；茶楼隐式副格及预置双格长屋副格均能反查锚点，连片长屋与多段曲桥整体移动，拱桥覆盖格中的独立荷塘保持原有归属；预览与落位统一基于原位已清空的中间态复用 `canApply` 校验，防止原地旋转、茶楼平移 1 格与同洲古塔调位自碰撞，并规范化旋转后的茶楼 `offsetX/offsetZ`、校验双格长屋完整占地与边界。
    - **临时显隐与取消零副作用**：`builderInput.ts`、`townBuilder.ts` 以临时渲染遮罩实现原位暂隐及跟手青墨/朱砂虚影，`R` 旋转，`Escape`/右键仅取消拾起并无损归位且保留营造模式；切工具、退出营造、整图操作及打开弹窗自动归位，同位同向放回视为无损取消，History/写盘/高度图重烘增量均为 `0`；`grounding.ts` 签名忽略临时拾取遮罩，保留真实场景变更的重烘检测。
    - **单步提交与既有系统同步**：合法落位一次性进入不可变 `History`，一次撤销完整恢复原位置与朝向，重做与刷新持久化通过；复用世界变更链同步居民步行路网、行舟航线与景谱，落实 IME、输入框、重复按键、弹窗与居民点击气泡隔离，`M` 不与 `Digit1-5`/`KeyR`/`KeyL` 冲突。
    - **验收与工程门禁**：规划窗口已通过 `.context/step27-shots/` 全部 4 张实拍（`move-pickup-ghost-valid.png`、`move-pickup-ghost-invalid.png`、`move-placed-and-rotated.png`、`move-undo-restored.png`）；`28` 项生产预览浏览器自检、`14` 项 Step 27 单测及既有全量测试通过，浏览器 `pageErrors = 0`；拾起/预览/取消时 `staticBakes` 保持 `1`（零额外重烘），合法落位仅 `1 → 2`（`+1`，History `+1`、世界存档写入 `+1`），单次撤销 `2 → 3`；`390×844` 实测 `scrollWidth = innerWidth = 390`，工具栏与底栏零重叠、零横向溢出；收尾复跑 `typecheck / lint（0 warning）/ npm test / build` 全绿，提交零 `._*` 混入；既有主包 `>500kB` 提示留至 Step 29，本步未执行 Step 28。
  - **Step 28（免登录只读画卷分享｜URL Hash 紧凑编码 + 安全防线，已实拍验收通过并独立提交 `b3a4887`，2026-12-09 收尾）**：
    - **纯函数紧凑编解码与硬熔断**：新增 `src/world/share.ts`，零 DOM/Three 依赖，以二进制字段字典 + RLE + 规范 Base64URL 编码 `#scroll=v1.<payload>`，仅含 `32×32` 网格与时段/天气/季节；Hash 总长 `≤4096` 字符，载荷字节数与字典/段数受限，RLE 每段展开前检查累计格数且最终严格等于 `1024`；全字段白名单、枚举/位掩码、`offset` 有限数与 `±3m` 范围、`isStructureCompatibleWithTerrain` 语义及茶楼多格占地校验，畸形输入返回明确错误码并安全降级，零未捕获异常。
    - **只读隔离与复刻闭环**：新增 `src/ui/shareScroll.ts` 并接入 `main.ts`、`controlBar.ts` 与宣纸样式；有效或畸形分享会话均禁止营造、撤销重做、整图改写与写盘，访客 `jiangnan-ink:world:v2` / `jiangnan-ink:scenery` 双存档零污染；「回到我的画卷」清 Hash 无损恢复本地画卷，宣纸内联二次确认复刻仅写 `world:v2` 一次，已有景谱逐字保留，随后清 Hash 恢复编辑，存储配额失败保留原档与只读状态。
    - **洁净链接、剪贴板兜底与交互护栏**：分享仅拼 `origin + pathname + hash`、剥离所有 query 且不带 Key/个人信息；Clipboard API → 浏览器选区复制 → 完整可选中链接手动复制三层降级，纯 `textContent` 轻提示防 XSS；组合输入、重复按键、输入框焦点与 Escape 防护、hashchange 分享切换及卸载清理均验证通过。
    - **实拍、安全指标与工程门禁**：规划窗口已通过 `.context/step28-shots/` 全部 **5 张**生产预览实拍（`share-copied-toast.png`、`share-readonly-view.png`、`share-clone-confirm.png`、`share-invalid-fallback.png`、`share-mobile-390x844.png`）；**44 项安全单测 + 19 项浏览器检查**通过（含 250 组确定性随机字节、超长/畸形/原型注入、RLE 后续段累计越界、剪贴板与配额失败），`pageErrors = 0`，默认画卷 Hash **3101 字符**；`390×844` 全新只读会话顶部只读条/专注条/题诗按钮/底栏零重叠、`scrollWidth = innerWidth = 390`，双存档零污染；收尾复跑 `typecheck / lint（0 warning）/ 全量 npm test / build` 全绿，提交仅包含 Step 28 的 8 个文件、零 `._*` 混入，未触碰 `littlecity.io-main/`；既有主包 `>500kB` 提示留至 Step 29，本步未实现 Step 29。
  - **Step 29（主包体积拆分与首屏瘦身｜清零 R6，已实拍验收通过并独立提交 `dc3f4b0`，2026-12-09 收尾）**：
    - **分包与真实体积对照**：`vite.config.ts` 通过 `manualChunks` 仅拆分 `node_modules/three`，沿库自身边界形成 `vendor-three-core`（212,396 B）、`vendor-three-renderer`（321,510 B）、`vendor-orbit-controls`（19,163 B）与 `vendor-three-addons`（3,889 B），未将业务代码塞入 vendor；`postcardModal` / `poemModal` / `sceneryAlbumModal` 改为按需动态 `import()`，独立 chunk 分别为 9,460 / 5,279 / 7,053 B；主入口 **986,689 B → 414,786 B（约 986kB → 414kB，-57.96%）**，gzip **287,200 B → 141,148 B**，全线 8 个 JS chunk 均 **<500kB**、未调高 `chunkSizeWarningLimit`、`npm run build` **0 体积警告，彻底清零 R6**；首屏全部 JS 合计 986,689 B → 971,744 B（gzip 287,200 B → 283,997 B），全量 JS 合计 993,536 B（gzip 292,834 B），如实保留分包开销，完整逐 chunk 原始/gzip 对照见 `.context/step29-shots/ACCEPTANCE.md` 与 `chunks-before.json` / `chunks-after.json`。
    - **懒加载状态、容错与清理**：新增 `src/ui/lazyModal.ts`，缓存导入 Promise 与复用单例，未加载弹层切主题/更景谱/切镇不提前下载，首次打开注入最新主题与数据；加载失败清空缓存并通过纯 `textContent` 轻提示允许重试，再次打开清除旧失败提示；进入 loading 即阻断全局热键/拾取并自动归位移屋，保留 IME/repeat 防护，Escape 取消与卸载后的异步返回不创建幽灵弹层，`dispose()` 清理全部已挂载实例。
    - **实拍与工程门禁**：规划窗口已通过 `.context/step29-shots/` 全部 **7 张**实拍（`01-first-screen.png`、`02-poem-first-open.png`、`03-postcard-first-open.png`、`04-album-first-open.png`、`05-load-failure-notice.png`、`06-load-retry-open.png`、`07-mobile-album-390x844.png`）；**21 项生产预览检查 + 11 项异步状态单测**通过，正常生产预览 `consoleErrors = 0`、所有场景 `pageErrors = 0`，真实断网故障注入的 1 条原生网络资源诊断单列记录；验证最新状态、首次打开、真实断网恢复重试、加载期移屋归位且不改画卷/History、热键与拾取隔离、取消防幽灵、卸载、既有 URL 预览入口与 `390×844` 零横向溢出；收尾复跑 **`typecheck / lint（0 warning）/ 全量 npm test / build（0 体积警告）` 全绿**。
    - **独立提交与范围核对**：提交 `dc3f4b0`（完整哈希 `dc3f4b09f94cfb800ebcbc29bec50a749cabc3bb`），仅包含 Step 29 的 **7 个文件**；已核对提交路径与 `git status`，零 `._*` AppleDouble 文件混入、工作区干净、未触碰 `littlecity.io-main/`。
  - **原 Step 30 搁置说明（2026-12-09 规划决策）**：为避免在 `40×40` 扩容、`#scroll=v2` 升级与钢笔淡彩绘本画风落地前重复执行过渡性收官复验，原 Step 30 顺延合并至 **Phase 8 Step 40（v5.0 终章全链路闭环收官与网安总复验）**。
- **Phase 8 v5.0（`40×40` 宏阔版图 × 钢笔淡彩绘本画风 × 自治江南涌现演化 × Document PiP 省电陪伴，Step 31～40 已升级建档）**：
  - 已在 `docs/PRD.md` 与 `docs/PLAN.md` 正式升级为 Step 31～40 共 10 步（将绘本画风深造拆清为 Step 32 管线基座、Step 33 双层钢笔笔墨/纸纹/沉静冷底暖窗设色、Step 34 破盲墙错落造型/云朵团块树篱/江南炊烟/半岛窄水巷构图，并将半岛窄水巷与防长白盒形态法则同步注入 Step 35 自治江南内核）。
  - **Step 31（版图进阶｜40×40 大版图、三代存档迁移与 #scroll=v2 分享升级，已实拍验收通过，2026-12-09 收尾）**：
    - **版图与渲染常量**：`GRID_SIZE = 40`（1600 格、240m×240m），保持历史中心 `(0,-9)` 与经典拱桥/民居/孤洲古塔世界位置，居中扩展默认画卷及三套造镇格局的外围留白；沙盘台基、镜头框景、雾距、欧氏岸距场随世界范围适配，`minZoom = 0.55` 已实测可缩回完整台基；`grounding.ts` 以单一 `GROUND_RT_SIZE = 960` 统一高度图、派生场及回读缓冲，含留白覆盖 264m（0.275m/texel，旧版 0.28125m/texel），维持接地锐度。
    - **三代世界档与景谱幂等迁移**：读取优先级 `world:v3 → world:v2 → world:v1`，源数据严格校验后 v1/v2 分别居中偏移 `+11/+4`，旧两代键逐字保留作只读备份，显式清空同步删除三代世界键；`loadSavedWorld(persistAllowed)` 阻断调试及分享会话写盘，景谱使用 `gridSize` 幂等坐标标记，覆盖仅有旧景谱、确认复刻、独立坏档回退及配额失败重试，禁止写盘时仅在内存校正锚点，刷新零重复偏移。
    - **新旧分享协议与安全门禁**：`#scroll=v2` 使用 int16 / 0.001m 定点 offset（最大舍入误差 0.0005m），量化前后校验 `±3m` 与茶楼多格占地；保留 `#scroll=v1` Float64 原值及源 1024 格校验后 `+4` 居中，新协议逐段 RLE 上限 1600 格，Hash 长度硬上限仍为 4096；有效/畸形分享均只读零写盘，三套存档不被静默污染；固定种子 `jiangnan-v3`、day/clear/spring 下新 Hash 字符数为 **默认 2301、双河十字 1558、环湖孤洲 1545、曲水茶街 1533**。
    - **实拍与工程验收**：规划窗口已通过 `.context/step31-shots/` 全部 **5 张**实拍：`world40-overview-day.png`、`world40-edge-grounding-close.png`、`v2-to-v3-migration.png`、`share-v1-compat-in-40.png`、`mobile-390x844-world40.png`，并已在 `PLAN.md` 勾选；新增 **32 项**数据/安全检查与 **29 项**生产预览检查通过（`consoleErrors = pageErrors = 0`），`390×844` 顶底浮层零重叠零横向溢出，`typecheck / lint（0 warning）/ 全量 npm test / build（0 体积警告）` 全绿。
    - **逐 chunk 原始体积（B）**：`index` **416,591**（gzip 141,959）、`vendor-three-renderer` 321,510、`vendor-three-core` 212,396、`vendor-orbit-controls` 19,163、`postcardModal` 9,460、`sceneryAlbumModal` 7,053、`poemModal` 5,279、`vendor-three-addons` 3,889；全线 8 个 JS chunk 均 **<500,000 B**，未抬高 Vite 警告阈值，持续 0 体积警告。
    - **60% 密集度性能基线与限制**：Apple M2 / ANGLE Metal、生产预览 Chromium 无头、1440×900 DPR1，各采样 240 帧，960/1600 格存在结构；民居/柳/桃/院墙常规混合 **2083 drawCalls / 35.04fps / staticBakes=1 / detectScenes=0.400ms**，额外亭/竹/石灯重混合 **3100 drawCalls / 15.06fps / staticBakes=1 / detectScenes=0.800ms**；不能表述为高密度场景始终流畅，尚未达到 60fps，后续自治留白软上限可参考此基线；满铺 1600 结构另测 100 个暖机后样本，识别中位 **0.253ms**、P95 **0.360ms**、最大 **0.548ms**（均 <5ms），详见 `.context/step31-shots/ACCEPTANCE.md`、`metrics.json`、`detect-performance.json`。
    - **独立提交与范围核对**：已独立提交 **`60cdded`**（完整哈希 `60cdded7a9bcb3eaf762901761da514a07a32743`），提交仅包含 **24 个 Step 31 文件**，提交后 `git status --porcelain` 为空；只纳入 Step 31 的业务、兼容回归测试及旧版固定样本，零 `._*` 混入、未触碰 `littlecity.io-main/`，未提前实现 Step 32。
  - **Step 32（画风进阶 A｜屏幕空间自适应手绘水墨描边管线基座，已实拍验收通过并独立提交 `ed814e1`，2026-12-09 收尾）**：
    - **统一渲染与原创轻量描边**：新增 `src/scene/inkOutline.ts`，将 `main.ts` 六处主场景直出收口为 `renderFrame()`，日常主循环、初始就绪、相机/居民调试与 `1600×1000` 明信片瞬时抓帧共用同一管线；主画面直接保留原画布，仅用一张离屏法线/深度 RT 与透明全屏叠线，不引入 EffectComposer 或其他依赖；原创法线与线性化深度二阶差分兼容正交/透视、实例变换及 alphaTest/alphaMap 镂空，近景细雅、40×40 全台基远景平滑退火，线色随昼暮夜和四季 shade 融色并带固定克制纸纹扰动。
    - **豁免、旧线去重与资源生命周期**：水材质只作深度遮挡不出边缘，显式豁免建筑/河灯 Sprite、居民合批提灯晕、雨/秋叶/冬雪粒子、营造网格与虚影；`attachInkEdges` 及合并后旧线保留来源标记，开启描边时暂隐、关闭时恢复；`setEnabled(false)` 直接渲染且零离屏 Pass/捕获 drawCalls，支持 resize 与 DPR 单独变化，异常后恢复 RT、viewport/scissor、清屏状态、材质和显隐，dispose 完整回收纹理、材质缓存/监听器与全屏几何；共享材质遮挡标记串扰已通过先失败后修复的 GPU 回归验证。
    - **色彩与写盘隔离证据**：真实 GPU 夹具确认熟宣底为 `[244,239,230,255]`，开关前后及平面内部色值逐字节一致；镂空叶片透明矩形边距变化像素为 `0`；分别仅使用 `?outline=0` / `?outline=1` 加载真实旧世界与景谱时只在内存居中迁移，旧档逐字保留、world:v3 不新建，Storage.setItem/removeItem/clear 调用均为 `0`，分享链接亦可关闭描边且保持零写盘。
    - **实拍与工程验收**：规划窗口已通过并在 `PLAN.md` 勾选 `.context/step32-shots/` 全部 **7 张**图：`compare-world40-overview.png`、`compare-bridge-close.png`、`compare-stage-pagoda-close.png`、`compare-dusk.png`、`compare-night-halos.png`、`compare-winter-snow.png`、`postcard-outlined-1600x1000.png`；确认全景不糊黑、桥栏/飞檐清晰、暮雨夜灯冬雪自然融色、水波/光晕/粒子无误描框、明信片含描边且纸底不发灰；**53 项浏览器检查 + 新增 7 项数据检查**通过，`consoleErrors = pageErrors = 0`，包含 DPR2、横竖屏 resize、同尺寸 DPR2→DPR1、异常恢复和资源释放；独立复核因工具额度限制未完成，已作单独代码自查，不表述为通过独立复核。
    - **性能与分包实测**：Apple M2 / ANGLE Metal、1440×900 DPR1、默认画卷，各态暖机 600ms 后采样 180 个真实 rAF 间隔；最终轮桥畔关→开 **16.666→16.666ms / 60.00→60.00fps / 526→954 drawCalls**，内容框景正交俯瞰 **16.666→16.666ms / 60.00→60.00fps / 863→1536 drawCalls**，`staticBakes = 1`；前轮开启曾测得桥畔 **22.962ms / 43.55fps**、俯瞰 **28.054ms / 35.64fps**，两轮均保留，不能将刷新率上限下的 60fps 解读为零成本或跨设备稳定 60fps；全线 8 个 JS chunk 均 **<500,000 B**，主入口最大 **424,687 B**，未调高警告阈值、0 体积警告，详见 `ACCEPTANCE.md`、`metrics.json` 与 `performance-observations.json`。
    - **收尾验证与独立提交**：本轮已串行复跑 **`typecheck / lint（0 warning）/ 全量 npm test / build（0 体积警告）` 全绿**，日志位于 `.context/step32-closeout/`；已独立提交 **`ed814e1`**（完整哈希 `ed814e17d33d92c85099a98f0cfbd4f04245938b`），仅包含 **17 个 Step 32 业务/验证文件**（494 行新增、8 行删除），父提交为 Step 31 的 `60cdded`；已核对暂存区及实际提交路径，**零 `._*` 混入，提交后 `git status --porcelain` 为空、工作区干净**；父目录 `docs/PROGRESS.md` 位于该 Git checkout 外，已单独完成归档与哈希回填，未改 `PLAN.md`、未触碰 `littlecity.io-main/`、未实现 Step 33。
  - **Step 33（画风进阶 B｜钢笔淡彩笔墨、全屏纸纹、深碧苍苔设色与温润暖窗，已实拍验收通过，2026-12-09 收尾）**：
    - **用户视觉验收**：用户已逐张通过 `.context/step33-shots/` 全部 **6 张 Step 32 vs 33 同机位对比图、9 张补验图与 1600×1000 暮色明信片**，并已在父目录 `docs/PLAN.md` 勾选 Step 33 与写入验收备注；完整图像、逐图记录、原始指标与检查列表见 `ACCEPTANCE.md`、`before-metrics.json`、`after-metrics.json`、`performance-observations.json`。
    - **双层钢笔线与全屏纸纹**：复用唯一法线/深度 RT 和一次透明合成，中近景一阶深度强外线 `1.3 CSS px / 0.74`、二阶法线柔内线 `0.38`，仅全台基极远景平滑退火；扣除连续平面坡度防掠视角填黑，修正高 DPR 的 CSS/物理像素换算，alphaTest 薄柳竹叶减权、石岸侧单边拥有水际线，水波/光晕/雨雪仍不误描；固定 CSS 像素纸纤维覆盖水面/草苔/墙面/纸底，普通面最大微纹理差 `2/255`、均值 `−0.016085/255`，纸底最大 `1/255`、均值 `−0.007552/255`，明信片独立宣纸边仍精确 `[244,239,230,255]`，`outline=0` 与运行时关闭均零离屏 Pass/零捕获且直接图像逐字恢复。
    - **江南固有色与奶油暖窗**：压深水面为深碧螺青/灰靛、草地为浓苍苔橄榄绿，FNV-1a 确定性拉开暖粉墙/旧米灰/冷青砖/少量栗木主体与青黛/古褐瓦；马头墙、山墙、院墙仅用砌体，木主体复用已有木门材质，24 个真实民居/院墙样本零木墙误用；民居/茶楼/古塔窗纸统一奶油色温，以世界空间法线控制白日阳面克制、暗面内光，叠加天气/时辰/专注预算并对窗材质最终输出限幅，真实暮色窗纸最高通道 `241/255`、满专注零爆白，清寂态 `haloCount=0`，冬雪瓦垄与夜间层次保留。
    - **单调试参数零写盘补强**：新增检查暴露既有 `cam/time/weather/focusProgress` 单参数会话仍可迁移写盘，已在 `src/world/storage.ts` 最小补齐视觉会话门禁；分别仅使用 `?outline=0`、`?outline=1`、`?cam=overview`、`?time=dusk`、`?weather=rain`、`?focusProgress=1`，以及旧 `#scroll=v1` 只读分享，真实世界档/景谱/自治哨兵三套存档逐字保留，Storage.setItem/removeItem/clear 均 `0`；无参数正常会话仍允许持久化。
    - **性能实测与限制**：Apple M2 / ANGLE Metal、生产 Chrome 无头、1440×900 DPR1，基线先在 `ed814e1` 抓取，截图固定模拟时刻、性能另开未冻结时钟，每态暖机 700ms 后采样 180 帧；固定时刻默认正交 **`1536 → 1538 drawCalls`（仅 `+2`，约 `+0.13%`，主画面/捕获各 `+1`）**，仍为 1 离屏 Pass、`staticBakes=1`；桥畔开启时平均帧间隔 **`16.666 → 20.647ms`**（约 **`60.00 → 48.43fps`**，最终 P95 `33.40ms`），正交 **`16.758 → 16.666ms`**（约 `60fps`，P95 `16.80ms`）；全屏纸纹与强轮廓存在真实成本，不能表述为跨机位稳定 60fps，前轮桥畔 `21.296ms` 亦保留记录。
    - **分包门禁**：主入口 **`424,687 → 427,302 B`（`+2,615 B`）**；全线 8 个 JS chunk 均 **`<500,000 B`**、未抬高警告阈值、构建 0 体积警告、未新增依赖，逐 chunk 原始字节如下：

      | JS chunk | 原始字节（B） |
      |---|---:|
      | `index-Do1inOX7.js` | 427,302 |
      | `vendor-three-renderer-Cfm3dgzW.js` | 321,510 |
      | `vendor-three-core-Ccn8fQbw.js` | 214,531 |
      | `vendor-orbit-controls-BEQIyHmL.js` | 19,163 |
      | `postcardModal-DScoJJ5V.js` | 9,460 |
      | `sceneryAlbumModal-CCOnlZ0X.js` | 7,053 |
      | `poemModal-B44XgNxF.js` | 5,279 |
      | `vendor-three-addons-LRHcE0KI.js` | 3,889 |

    - **验证、范围与独立提交归档**：**57 项浏览器/GPU 检查 + 6 项 Step 33 数据检查**通过（`consoleErrors=pageErrors=0`），含真实窗纸、掠视角、纸底 8 位可见性、DPR1/2、异常恢复与完整释放；独立只读复核提出的掠视角与真实窗纸覆盖问题经先失败后修复的 GPU 回归验证；收尾串行复跑 **`typecheck / lint（0 warning）/ 全量 npm test / build（0 体积警告）`**，日志位于 `.context/step33-closeout/`；已独立提交 **`d8f8a63`**，零 `._*` 混入、未触碰 `littlecity.io-main/`。
  - **Step 34（画风进阶 C｜建筑破盲墙与分段错落、云朵团块树篱、江南袅袅炊烟与半岛窄水巷画卷，已实拍验收通过，2026-12-09 收尾）**：
    - **用户视觉验收**：用户已逐张通过 `.context/step34-shots/` 全部 **6 张规定实拍图**（`compare-town-peninsula-day.png`、`storybook-dusk-chimney-smoke.png`、`architecture-gable-no-blindwall-close.png`、`cloud-foliage-hedges-close.png`、`generators-three-layouts.png`、`mobile-390x844-storybook.png`）与 **4 张补验图**（`after/bridge-axis-day.png`、`mobile-bridge-axis.png`、`after/winter-foliage.png`、`after/full-platform.png`），并已在 `docs/PLAN.md` 勾选 Step 34 与写入验收备注；完整记录见 `.context/step34-shots/ACCEPTANCE.md`。
    - **建筑破盲墙、云朵树篱、江南炊烟与半岛窄水巷**：民居三变体、茶楼与长屋山墙/背立面补齐青砖/青石勒脚、深木廊柱与厚门楣窗框，长屋保留整体移动语义、内部按格错落封火山墙与高低退台且山墙棱柱纳入 `InstancedMesh` 合批；垂柳/桃树升级饱满多球云朵团块，新增合批圆冠乔木、岸边圆灌木与院落修剪矮绿篱并完整接入四季季相与冬雪；新增 `src/life/chimneySmoke.ts` 单批 `InstancedMesh` 淡白水墨炊烟（仅自矮巧青瓦瓦烟口升起，显式豁免描边与高度图接地，兼容移屋跟随、专注清寂态隐去与完整 `dispose()`）；重绘 `blueprints.ts` 默认画卷与 `generator.ts` 三套格局为连贯曲岸半岛 + 蜿蜒 1 格窄水巷 + 小桥埠头 + 外阔深水长码头 + 沿河石灯暖点，默认正交框景由 `zoom 2.423` 拉近至 `2.840`（保留手动缩至 `zoom 1.000` 40×40 全台基能力，桌面与 `390×844` 移动端桥畔古塔塔刹黄金轴线无遮挡）。
    - **性能与渲染对比（基线 `d8f8a63` vs Step 34，`?outline=1` 生产预览 1440×900）**：
      - 默认正交 `overview`：**`drawCalls 1538 → 1423`（-7.5%）**，`captureCalls 751 → 693`，实时帧率 **`36.61 → 34.07 fps`**（均帧 `27.31 → 29.35 ms`，P95 `33.40 ms`），`staticBakes = 1`；
      - 桥畔透视 `bridge`：**`drawCalls 986 → 943`（-4.4%）**，`captureCalls 477 → 455`，实时帧率 **`54.82 → 36.49 fps`**（均帧 `18.24 → 27.41 ms`，P95 `33.40 ms`），`staticBakes = 1`。
    - **四幅画卷景谱命中与 `#scroll=v2` 长度（门禁 `< 4096`）**：默认画卷 **`2,471` 字符 / 9 景**（`bridge-willow-stream`、`zigzag-lotus-breeze`、`bamboo-rock-pavilion`、`waterside-opera-echo`、`rainy-waterside-stage`、`corridor-listening-rain`、`islet-pagoda-dusk`、`night-dock-lantern`、`moonlit-canal-houses`）；双河十字水镇 **`1,697` 字符 / 5 景**；环湖孤洲古塔 **`1,641` 字符 / 8 景**；曲水茶街园林 **`1,634` 字符 / 5 景**。
    - **全线 JS Chunk 字节表（门禁 `< 500,000 B`，0 体积警告）**：

      | JS chunk | 基线 (`d8f8a63`) | Step 34（B） | 增量 |
      |---|---:|---:|---:|
      | `index-D6PFy4zn.js`（主入口） | 427,302 | **436,131** | +8,829 |
      | `vendor-three-renderer-Cfm3dgzW.js` | 321,510 | **321,510** | 0 |
      | `vendor-three-core-Ccn8fQbw.js` | 214,531 | **214,531** | 0 |
      | `vendor-orbit-controls-BEQIyHmL.js` | 19,163 | **19,163** | 0 |
      | `postcardModal-LXhiqzL5.js` | 9,460 | **9,460** | 0 |
      | `sceneryAlbumModal-DzD2yxok.js` | 7,053 | **7,053** | 0 |
      | `poemModal-DwbFsYp3.js` | 5,279 | **5,279** | 0 |
      | `vendor-three-addons-LRHcE0KI.js` | 3,889 | **3,889** | 0 |

    - **验证、隔离与独立提交归档**：**16 项 GPU 专项检查**（合批实例验证、长屋分段、矮瓦烟口、炊烟单批/排除描边与接地/移屋跟随/清寂隐去/拆建与 `dispose()` 清理、四季冬雪、`staticBakes=1`、390×844 桥塔塔刹安全框）+**27 项实拍与 12 组调试/分享参数零写盘隔离检查**（覆盖 `?outline=0/1`、`?cam=overview`、`?time=dusk`、`?weather=rain`、`?season=winter`、`?focusProgress=0.05`、`?town=default/crossCanal`、新版 `#scroll=v2`、旧版 `#scroll=v1`、畸形 `#scroll=v2.bad`，0 次 `localStorage` 写盘，三套存档 `world:v3` / `scenery` / `autonomy:v1` 完整保留）+**16 项 Step 34 数据检查**全部通过，`consoleErrors = pageErrors = 0`；四项门禁 **`typecheck / lint（0 warning）/ 全量 npm test / build（0 体积警告）`**全绿；本次独立提交仅包含 Step 34 相关文件及已验收的 `docs/PLAN.md`、`docs/PROGRESS.md` 同内容快照，零 `._*` 混入、未触碰 `littlecity.io-main/`。
- **下一步**：重读四份最新文档，针对 **Phase 8 Step 35（自治江南 A｜半岛窄水巷水脉生成、城池性格基因与纯函数涌现决策引擎）** 先提交 **3 句话方案**，待用户回复“开始”后实施；本轮仅完成 Step 34 收尾。

---

## 二、新项目规划目录结构（`jiangnan-ink/`）

```text
jiangnan-ink/
├── index.html
├── package.json              # 英文包名 jiangnan-ink，Vite + TS + Three.js + ESLint
├── tsconfig.json
├── .gitignore                # 必须忽略 ._*、.DS_Store、.env*、.context/、dist/
├── api/                      # Phase 3 服务端 AI 中转路由（Vercel/Netlify 函数或独立代理）
├── tools/
│   └── shots.mjs             # Playwright 固定机位静态验收截图脚本（npm run shots）
└── src/
    ├── main.ts               # 应用入口与 URL 调试参数（?town=、?cam=、?time=、?weather=、?focusFast=）
    ├── world/                # 不可变 32×32（v5.0 升级 40×40）水陆网格、撤销重做栈、蓝图、多格局生成器、本地存档、URL Hash 分享与合批 townBuilder
    ├── autonomy/             # （v5.0 新增）独立自治江南画卷：自然水脉生成、四类分工匠人性格基因、局部营城法则 + Softmax 涌现推演与独立存档
    ├── style/                # 宣纸水墨调色盘、昼夜光影锚点、程序化 Canvas 纹理（青瓦/青石板/宣纸）
    ├── scene/                # Three.js 场景、相机、雾效、远山、河道、青石驳岸与光照
    ├── models/               # 6 大原生中式程序化模型（拱桥、临水民居、八角古塔、垂柳桃花、乌篷画舫、河灯）
    ├── life/                 # 船只巡游、细雨粒子、河灯漂流、专注生长调度
    ├── audio/                # Web Audio API 程序化江南白噪音（细雨、摇橹水声）
    └── ui/                   # 极简宣纸浮层（一炷香专注、底部控制条、右上角竖排题诗印章、明信片导出）
```

---

## 三、环境注意事项

1. **外置盘防呆**：项目位于 `/Volumes/LaCie/Little City/jiangnan-ink/`，初始化 Git 与 ESLint 时务必从 Day-1 排除 `._*` AppleDouble 文件。
2. **沙盒浏览器兜底**：若 Agent 沙盒内 Playwright 遇 macOS Seatbelt `MachPortRendezvousServer` 限制，`tools/shots.mjs` 自动降级 `--single-process` + SwiftShader WebGL 启动以保证静态截图验收畅通。
3. **零框架负担**：严格使用原生 TypeScript + Three.js + 原生 CSS，不引入 React/Next.js/Tailwind，避免依赖膨胀与版本冲突。
