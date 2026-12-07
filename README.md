# 一隅江南（Jiangnan Ink）

纯原生 **TypeScript + Three.js + Vite** 打造的水墨江南 3D 微缩水乡与「一炷香」专注伴侣。无重型前端框架、零外部版权贴图与音频依赖，全部中式建筑几何体、青瓦/青石板纹理与江南雨声/摇橹白噪音均由代码程序化生成。

## 核心体验

- **水墨江南 3D 舞台**：青石单孔拱桥、临水粉墙黛瓦民居（三叠马头墙、小青瓦瓦垄、深木格栅长窗、红灯笼）、远岸七层八角重檐古塔、垂柳桃花荷塘、乌篷船与清代扬州画舫巡游。
- **昼 / 暮 / 夜 & 细雨河灯**：三态水墨光影流转、江南细雨涟漪与点击放飞暖光莲花河灯。
- **「一炷香」专注伴侣**：专注进度驱动江南水乡从清寂河道渐次生长至满城灯明，配套纯 Web Audio API 程序化细雨声与摇橹水声。
- **以诗造景 & 水墨明信片**：右上角国画风竖排题诗与朱砂印章；支持以诗词驱动场景意境与《江南风物志》专注题跋，并可一键合成导出 `1600×1000` 熟宣高清 PNG 水墨明信片。

## 本地运行与自检

```bash
npm install
npm run dev        # 启动本地开发服务（含 /api/ai/* 本地代理）
npm run typecheck  # TypeScript 类型检查
npm run lint       # ESLint 检查（--max-warnings 0）
npm run build      # 生产构建至 dist/
npm run shots      # 运行 Playwright 验收截图
```

## 公网部署与环境变量（Vercel / Netlify）

项目内置 `vercel.json`，可直接将 `jiangnan-ink/` 作为根目录导入 Vercel 部署（静态产物输出至 `dist/`，`api/ai/*` 自动作为 Serverless Functions 运行，静态重写规则不会拦截 `/api/*`）。

### 服务端环境变量（仅配置在部署平台，严禁写入前端）

| 变量名 | 必填 | 说明 |
| --- | --- | --- |
| `DEEPSEEK_API_KEY` | 可选 | DeepSeek 服务端密钥（未配置时自动平滑降级为本地确定性意境引擎） |
| `AI_API_KEY` | 可选 | 通用 OpenAI 兼容服务端密钥（`DEEPSEEK_API_KEY` 的备用变量名） |
| `AI_API_BASE_URL` | 可选 | 自定义上游接口地址，默认 `https://api.deepseek.com/chat/completions` |
| `AI_MODEL` | 可选 | 自定义模型名称，默认 `deepseek-chat` |

> **BYOK（自带密钥）说明**：若部署环境未配置服务端密钥，用户仍可免费使用离线本地意境引擎，或在「以诗造景」弹层中临时填写个人密钥（仅通过请求头 `x-ai-api-key` 透传至服务端，不落盘、不写入 `localStorage`、不打印日志）。

## 安全护栏清单

1. **密钥严格隔离**：前端代码与 `dist/` 打包产物零 API Key 残留；`.gitignore` 显式忽略 `.env*`、`.DS_Store`、`._*` 与 `.context/`。
2. **防刷账单与请求上限**：`/api/ai/*` 内置单 IP 滑动窗口限流与 4KB 请求体硬上限。
3. **Prompt 防注入与超时兜底**：用户输入截断至 120 字、转义 `< >` 并以 XML 标签隔离；JSON 模式 System Prompt 显式声明 JSON 契约；服务端白名单校验字段并设 10 秒超时自动本地降级。
4. **安全响应头与防 XSS**：`vercel.json` 配置 `X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: DENY`；前端动态文案一律使用 `textContent` 渲染。

## 原创代码与资产合规声明

本项目全部源代码、程序化 3D 中式建筑与植被模型、Canvas 2D 青瓦/青石板/宣纸明信片合成纹理以及 Web Audio API 环境音合成逻辑均为独立原创编写，未搬运任何受版权保护的第三方美术资产、音频文件或传染性开源协议代码。
