# DMH's Blog

> 数学、机器学习与编程学习笔记。

线上地址：[wangsenjie.github.io](https://wangsenjie.github.io)

这是一个基于 [Hexo](https://hexo.io/) 和 [NexT](https://theme-next.js.org/) 的静态博客。除文章展示外，项目还包含一个部署在 Vercel 的站内 RAG 问答 API，支持按文章正文、标签和小节标题检索内容。

## 功能

- Markdown 写作、分类、标签、归档、站内搜索与 RSS。
- [随记](https://wangsenjie.github.io/journal/) 可按日常和想法筛选，作者可以在网页里直接发布、编辑和删除。
- MathJax 数学公式渲染。
- PDF 文章内嵌预览。
- Vercel RAG API 服务端优先检索；浏览器 BM25 仅在 API 不可用时降级。
- 可选 OpenAI 兼容模型回答；每条事实性结论均附带经服务端验证的站内引用。
- 校准后的证据门槛与安全拒答；可选、默认最小化数据的“有帮助/需要改进”反馈 webhook。
- 静态资源内容哈希，降低 GitHub Pages 缓存导致的样式或脚本更新延迟。

## 技术栈

- Node.js、Hexo 7、NexT。
- GitHub Pages：静态博客部署。
- Vercel Serverless Functions：`blog-ai-api/api/ask.js`。
- JSON 语料、共享中文二元词切分和 BM25 排序核心：站内检索。

## 本地运行

```bash
npm install
npm run server
```

浏览器访问终端输出的本地地址，通常为 `http://localhost:4000`。

常用命令：

| 命令 | 用途 |
| --- | --- |
| `npm run server` | 启动本地预览服务器。 |
| `npm run build` | 导出 AI 语料并生成静态站点到 `public/`。 |
| `npm run clean` | 清理 Hexo 生成文件。 |
| `npm run export:ai` | 从文章导出 `posts.json` 与 `chunks.json`。 |
| `npm run test:ai` | 运行 RAG API、检索指标和 trace 测试。 |
| `npm run eval:ai` | 使用固定问题集运行当前 BM25 基线评测。 |
| `npm run eval:hybrid` | 运行 Hybrid RAG 召回回归评测。 |
| `npm run eval:agent` | 运行阶段 3 受控 Agent 工作流评测。 |
| `npm run eval:phase4` | 运行阶段 4 引用、拒答与质量验收评测。 |
| `npm run eval:phase5` | 运行阶段 5 专用工具与代码块验收评测。 |
| `npm run eval:phase6` | 运行阶段 6 Markdown 摄取回归评测。 |
| `npm run eval:phase7` | 运行阶段 7 Chunk v2、Hybrid 与降级验收评测。 |
| `npm run build:embeddings` | 显式构建托管 Embedding 并在完整成功后同步 API 语料。 |
| `npm run deploy` | 部署 `public/` 到 GitHub Pages。 |

## 在线写随记

打开 `/journal/`，点筛选栏右侧的笔形图标，输入写作密钥。点「写随记」，选择日常或想法，输入最多 3000 个字符。编辑器左下角可以切换「仅自己可见」和「公开」。新随记默认仅自己可见，旧随记保留原来的公开状态。保存后立即生效，无需重新部署。随记独立于 Hexo 文章，不进入文章搜索、AI 语料、归档或 RSS。

- 登录后可在「私密」中集中浏览仅自己可见的随记，也可在时间线中通过小锁识别。点「编辑」可以修改可见范围。改回私密后他人先前已经下载、截屏或缓存的副本无法收回。

- 图片可以选择、粘贴或拖入编辑区。每条最多 6 张，每张原图最多 20 MB，支持 JPG、PNG 和 WebP。浏览器将图片压缩为长边不超过 1920 像素、每张不超过 480 KiB 的 JPEG，透明部分使用白色背景。可移动正文中的「【图片1】」等标记来调整位置，点击缩略图上的 × 移除图片。只有点击发布或保存才上传。
- 公式支持 `$x^2$` 和 `$$\frac{a}{b}$$`。选中文字后点击公式按钮可加上定界符。KaTeX 随网站构建，按需加载，公式无法解析时显示原文。旧版纯文本随记保持原样，重新保存后启用公式。
- 将密钥放进密码管理器。仅在自己的设备上勾选「保持登录」，服务端会发放最长 8 小时的 HttpOnly Cookie。浏览器如果拦截跨站 Cookie，刷新后需要重新登录。点「退出」撤销当前会话。列表不再写入本地存储，登录后由服务器按权限返回内容。

### 服务配置与维护

- `blog-ai-api/api/journal.js` 提供公开的 GET 列表及带鉴权的 POST 写入。沿用站点的 `ALLOWED_ORIGIN` 或 `ALLOWED_ORIGINS`。在 Vercel Production 配置敏感变量 `JOURNAL_KEY_SHA256`，只填写写作密钥的 SHA-256 小写十六进制摘要。
- 数据存入 `JOURNAL_REDIS_URL` 指定的专用 Redis。公开和私密记录分别使用 `journal:{v1}:` 和 `journal:{v1}:private:` 前缀，正文和时间索引不设置过期时间。默认 GET 只读公开列表，`view=timeline` 按登录状态返回时间线，`view=author` 和 `view=private` 需要有效作者会话。新版写入使用 `create` 和 `update` 并显式指定 `visibility`。应先部署 API，再发布静态站点。
- 新图片统一存入私有 Vercel Blob，生产项目通过 `JOURNAL_MEDIA_READ_WRITE_TOKEN` 访问。图片接口验证当前版本和可见范围。保留旧版 `BLOB_READ_WRITE_TOKEN` 用于迁移及清理旧公开图片。使用 Node.js 22 或更新版运行 API。
- 登录后点「导出」可下载包含私密随记的 JSON 备份。新图片以数据 URL 存入备份，未迁移的旧公开图片仍为原链接。请妥善保存备份及原图，Git 和静态站点不包含随记。删除操作没有回收站。
- 如需轮换密钥，在本地运行下方命令。将新生成的文件内容保存到密码管理器，将终端输出的摘要更新到生产变量并重新部署 API。旧会话随新配置失效。不要把密钥、数据库地址或含凭据的文件提交到 Git。

```bash
node -e "const c=require('node:crypto'),fs=require('node:fs'),k=c.randomBytes(32).toString('base64url'); fs.mkdirSync('.journal',{recursive:true,mode:0o700}); fs.writeFileSync('.journal/author-key-'+Date.now()+'.txt', k,{flag:'wx',mode:0o600}); console.log(c.createHash('sha256').update(k).digest('hex'))"
```

本地测试使用临时密钥和专用的 `JOURNAL_REDIS_URL`。在 Vercel Preview 或 Development 还需要显式设置匹配的 `JOURNAL_ENVIRONMENT_SCOPE`。运行 `node --test blog-ai-api/test/journal.test.js` 可检查鉴权，另设 `JOURNAL_TEST_SOCKET` 指向一次性空 Redis 的 Unix 套接字可覆盖完整读写测试。

## 写文章

文章位于 `source/_posts/`，支持按主题建立子目录。每篇文章使用 Markdown 和 Hexo Front Matter，例如：

```markdown
---
title: 文章标题
date: 2026-07-14
categories:
  - 机器学习与深度学习
tags:
  - LSTM
---

正文内容。
```

### 内嵌 PDF

项目已开启 `post_asset_folder` 和 NexT PDF 标签。将 PDF 放入文章同名资源目录后，在正文中引用：

```markdown
{% pdf paper.pdf %}
```

例如 `source/_posts/示例.md` 对应资源目录为 `source/_posts/示例/`。

## RAG 问答

后续 Hybrid RAG、Agent 工具、多轮会话、引用验证与评测建设见 [Agentic RAG 升级实施方案](docs/agentic-rag-upgrade-plan.zh-CN.md)。

### 架构

```text
source/_posts/*.md
        |
        v
scripts/export-ai-documents.js
        |
        +--> data/*.json                 (服务端完整语料与向量索引)
        +--> source/ai-data/*.json       (浏览器 BM25 语料，不发布向量)
        +--> source/js/blog-ai-retrieval.js
        |
        v
blog-ai-api/scripts/sync-corpus.js
        |
        v
blog-ai-api/data/*.json                 (Vercel API 权威检索)
```

正常请求只向 Vercel API 发送问题、模式和当前页面上下文，由服务端完成检索并返回引用。浏览器不再发送自行召回的候选内容；只有网络错误、请求超时、非 2xx 响应或无效响应时，才按需加载静态 `chunks.json` 并执行本地 BM25。服务端与浏览器降级路径共用 `blog-ai-api/lib/retrieval-core.js`；导出语料时，该核心会同步为浏览器脚本 `source/js/blog-ai-retrieval.js`。

当前 Chunk v2 索引由 108 篇源文章生成：71 篇已发布文章进入公开语料，形成 451 个 Section Parent、1904 个 Child 和 395 个精确代码块记录；32 篇未发布文章和 5 篇缺少公开 URL 的文章被跳过。Child 按 Profile Token 预算切分，保留表格表头、公式上下文、代码边界、源码行号和显式溢出原因；PDF-only 页面会生成包含标题、描述和资源链接的元数据 Child。

每条服务端引用遵循 `chunkId`、`title`、`url`、`section`、`snippet` 契约。响应中的 `meta.indexVersion` 对应 manifest 的语料版本；稳定 chunk ID 由文章 URL、标题路径与结构位置生成，`contentHash` 用于识别内容、Profile、来源和检索增强字段的变化。`content` 是唯一引用原文，`retrievalText` 只用于 BM25 和向量召回，不能作为最终引用。

`manifest.json` 记录 posts、chunks、vectors、代码块和学习图的 SHA-256、记录数、语料版本与结构化摄取统计。语料导出、同步和服务端加载会校验文件哈希及结构，包括 URL、chunk ID 唯一性、`contentHash`、Profile、源码位置、`retrievalText`、vector 维度、孤立 chunk 和计数一致性；Hexo 构建还会确认每篇语料文章都有实际生成页面，防止格式合法但点击 404 的引用进入索引。

正常 API 路径中的检索工具执行 BM25 Top 20 与 Dense Top 20、RRF `k=60`、标题感知重排及 Parent/相邻 Child 扩展。Embedding Provider 由 manifest 指纹锁定；超时、限流、空向量、索引不完整或指纹不一致时自动回退服务端 BM25，API 不可达时再回退浏览器 BM25。浏览器不下载向量，也不持有 Embedding 密钥。

仓库当前保留 384 维本地语义哈希索引作为无凭据开发与安全回滚索引；托管 Provider 已接入 Model Studio `qwen3.7-text-embedding` 1024 维，但真实索引需要配置凭据后显式构建。阶段 7 本地代理回归中，语义题 Recall@5 保持 `0.8000`，MRR@20 从 `0.5450` 提升至 `0.6333`；精确题 Recall@5 与 MRR@20 均为 `1.0000`，综合 Recall@5 为 `0.9000`、MRR@20 为 `0.8167`。`npm run eval:phase7` 会把真实托管索引是否已激活单独报告，不会把本地代理结果冒充真实 Embedding 验收。

### 阶段 4：可验证回答与质量闭环

服务端把可回答内容组织为 `claims`：每项包含结论文本、唯一的 `citationIds` 和一段逐字可在所选 chunk 中找到的 `quote`。验证器只接受已选中的服务端 chunk，重新生成引用标题、URL、小节和展示摘要；事实性结论采用抽取式规则：空白规范化后，模型的 `text` 必须与 `quote` 相同，确定性路径最多只能在原 quote 前添加服务端从 cited chunk 得到的 `《文章标题》：` 前缀。模型草稿未通过验证时会退回到可验证的确定性回答；两者都不能通过时返回不带引用的保守拒答，而不是使用模型常识补齐。

拒答门槛不是“置信度”概率。阶段 4 数据集将校准样本与保留验收样本分开：仅用校准集选择结构性证据覆盖阈值，再在 holdout 上检查引用完整率、引用支持率、来源一致性、无依据结论率、拒答精确率/召回率和回答通过率。运行 `npm run eval:phase4` 可在当前服务语料上复验；CI 会同时运行 API 测试、Hybrid、Agent 和阶段 4 回归。

### 更新语料

每次新增或修改文章后，依次执行：

```bash
npm run export:ai
cd blog-ai-api
npm run sync:corpus
cd ..
```

然后提交并推送 `data/` 与 `blog-ai-api/data/` 的完整语料，以及 `source/ai-data/` 中不含向量的浏览器降级语料。Vercel 项目应以 `blog-ai-api` 为 Root Directory，并通过 Git 集成自动部署。

如需生成托管向量，先完成普通导出，再在服务端环境中运行：

```bash
export EMBEDDING_PROVIDER=dashscope
export DASHSCOPE_API_KEY='<server-secret>'
export DASHSCOPE_WORKSPACE_ID='<workspace-id>'
npm run build:embeddings
```

该命令仅在 1904 个 Chunk 全部成功、维度与 fingerprint 校验通过后替换 `data/vectors.json` 和 manifest，并自动同步到 `blog-ai-api/data/`。失败只写入被 Git 忽略的 `data/embedding-build-report.json`，保留当前可用索引。普通 Hexo 构建不会发起远程 Embedding 请求；若现有索引与语料完全匹配，也会原样保留它。`source/ai-data/` 只提交浏览器 BM25 所需文件，不再包含 `vectors.json`。

### API 环境变量

在 Vercel 中配置以下变量：

| 变量 | 说明 |
| --- | --- |
| `ALLOWED_ORIGIN` 或 `ALLOWED_ORIGINS` | 允许访问 API 的博客域名；后者支持逗号分隔的多个域名。 |
| `LLM_API_BASE_URL` | 可选，OpenAI 兼容 API 地址。 |
| `LLM_API_KEY` | 可选，模型服务密钥。 |
| `LLM_MODEL` | 可选，模型名称。 |
| `LLM_API_PATH` | 可选，默认 `/chat/completions`。 |
| `LLM_THINKING_ENABLED` | 可选，阶段 10 结构化生成思考模式开关；DeepSeek 默认关闭，避免推理内容耗尽 JSON 输出预算。 |
| `NATURAL_ANSWER_V2_ENABLED` | 阶段 11 自然回答开关；需与语义验证开关同时启用。旧变量 `GROUNDED_SYNTHESIS_ENABLED` 仅作为兼容别名。 |
| `SEMANTIC_VERIFIER_ENABLED` | 阶段 11 独立语义验证开关；不可用时回退确定性回答。旧变量 `SEMANTIC_VERIFICATION_ENABLED` 仅作为兼容别名。 |
| `NATURAL_ANSWER_V2_ROLLOUT_PERCENT` | 可选，0–100 的稳定灰度比例，默认 100。旧变量 `GROUNDED_SYNTHESIS_ROLLOUT_PERCENT` 只用于仍采用旧别名开关的部署。 |
| `VERIFIER_API_BASE_URL` / `VERIFIER_API_KEY` / `VERIFIER_MODEL` | 可选的独立验证器配置；未设置时逐项沿用 `LLM_*`，但仍发起独立验证调用。 |
| `VERIFIER_TIMEOUT_MS` / `VERIFIER_MAX_OUTPUT_TOKENS` | 可选，语义验证默认最多 5 秒、700 输出 token；超时限制在 1–6 秒。 |
| `VERIFIER_THINKING_ENABLED` | 可选，验证器思考模式开关；同供应商时继承生成设置。 |
| `RETRIEVAL_ROUND_TIMEOUT_MS` | 可选，单轮检索默认 1500ms，限制在 500–5000ms。 |
| `EMBEDDING_PROVIDER` | 托管建库时设为 `dashscope`；普通静态构建不会读取它调用远程 API。 |
| `DASHSCOPE_API_KEY` | 仅服务端使用的 Model Studio API Key。 |
| `DASHSCOPE_WORKSPACE_ID` | Model Studio Workspace ID；也可用 `DASHSCOPE_BASE_URL` 显式指定兼容端点。 |
| `EMBEDDING_MODEL` / `EMBEDDING_DIMENSIONS` | 可选；阶段 7 默认 `qwen3.7-text-embedding` / `1024`。 |
| `EMBEDDING_TIMEOUT_MS` / `EMBEDDING_MAX_RETRIES` | 可选的请求超时与重试次数。 |
| `RAG_RETRIEVAL_MODE` | 可选；设为 `bm25` 可关闭 Dense 路径并强制回退。 |
| `FEEDBACK_RECEIPT_SECRET` | 可选；至少 32 字符。与 webhook 配置齐全时签发短期反馈凭据。 |
| `FEEDBACK_WEBHOOK_URL` | 可选；反馈接收端 HTTPS 地址，不能带用户名或密码。 |
| `FEEDBACK_WEBHOOK_SECRET` | 可选；至少 32 字符，用于 API 到接收端的 HMAC 签名。 |
| `FEEDBACK_WEBHOOK_TIMEOUT_MS` | 可选；反馈转发超时，默认 3000ms，限定在 500–5000ms。 |
| `FEEDBACK_INCLUDE_REVIEW_CONTEXT` | 可选；仅设为 `true`/`1`/`yes` 且同时配置下项时，才允许负反馈带上受限的当前问题。默认关闭。 |
| `FEEDBACK_REVIEW_CONTEXT_SECRET` | 可选；至少 32 字符，用于加密 receipt 内的可选复盘问题；应使用独立高熵密钥。 |

未配置 `LLM_*` 时，API 仍会返回基于站内语料的检索结果。`http://localhost:4000` 和 `http://127.0.0.1:4000` 已允许用于本地预览。

反馈是显式 opt-in：只有 `FEEDBACK_RECEIPT_SECRET`、`FEEDBACK_WEBHOOK_URL` 和 `FEEDBACK_WEBHOOK_SECRET` 都有效时，问答响应才会附带短期 signed receipt，界面才显示“有帮助/需要改进”。浏览器只提交 receipt、评分和预定义原因。默认 receipt 与 webhook event 不包含原始问题、回答、会话 ID 或 IP，只含索引版本、路由、引用 chunk ID、验证状态和回答摘要哈希，因此适合按检索/验证维度聚合质量信号。

如确实需要定位负反馈，可额外显式启用 `FEEDBACK_INCLUDE_REVIEW_CONTEXT=true` 和独立的 `FEEDBACK_REVIEW_CONTEXT_SECRET`。服务端只将当前问题规范化并限制为最多 320 个字符，以 AES-256-GCM 加密后放入 signed receipt；浏览器不能读取明文，`/api/feedback` 只会在 `not_helpful` 时解密并向接收端传送 `reviewQuestion`。它不包含回答、会话 ID、历史消息、IP 或浏览器标识，且默认关闭。启用前应向用户说明这一额外数据用途；接收端必须限制访问、设置最短保留期和删除机制。即使开启，它也只能复原一条受限的问题，不能复原完整对话或答案。

接收端必须验证 `X-Blog-AI-Feedback-Timestamp` 的新鲜度以及 `X-Blog-AI-Feedback-Signature`：其值是对 `v1.<timestamp>.<原始 JSON 请求体>` 的 HMAC-SHA256。还必须用 `Idempotency-Key`（也等于 event 中的 `receiptId`）进行持久化去重。API 不保存 receipt 已使用状态，网络重试或恶意重放都可能重复送达；因此只依赖签名不能代替接收端的时效检查与去重。

## 部署

### 静态博客

`_config.yml` 已配置 GitHub Pages 仓库。发布前先构建，再部署：

```bash
npm run build
npm run deploy
```

`npm run deploy` 会将生成后的 `public/` 推送到 `WangSenJie/WangSenJie.github.io` 的 `main` 分支。

### RAG API

推送包含 `blog-ai-api/` 的更新到当前仓库 `main` 分支即可触发 Vercel Git 自动部署。若需手动部署，请先完成 Vercel CLI 登录：

```bash
cd blog-ai-api
npx vercel login
npx vercel --prod
```

## 项目结构

```text
.
├── source/
│   ├── _posts/             # Markdown 文章
│   ├── _data/              # NexT 覆盖配置与页面注入
│   ├── ai-data/            # 发布到静态站点的 RAG 降级语料与 manifest
│   └── js/                 # 浏览器问答组件与共享检索核心副本
├── scripts/                # Hexo、语料和缓存处理脚本
├── blog-ai-api/            # Vercel RAG API
├── data/                   # 本地导出的完整语料
├── themes/next/            # NexT 主题
├── _config.yml             # Hexo 配置和 GitHub Pages 部署配置
└── package.json
```

## 维护提示

- 修改前端脚本、样式或主题配置后，需要执行 `npm run build && npm run deploy` 才会在博客上线。
- 修改 API、API 语料或 API 环境变量后，需要推送到 GitHub 并等待 Vercel 自动部署完成。
- 如已打开的页面仍使用旧样式或脚本，刷新页面以重新加载版本化静态资源。
