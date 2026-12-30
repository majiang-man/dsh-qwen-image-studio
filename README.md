# Qwen-Image Studio

DeepSeek Harness（DSH）的左侧栏生图插件：在页面里选择一个 **DSH 管理的模型**（例如 Qwen-Image-2.1），输入提示词即可生成图片，并保留最近 200 条可回看的历史记录。

![Qwen-Image Studio 图标](icon.svg)

## 功能

- 文生图 / 图生图（图生图取决于所选模型的服务商是否支持 `images/edits`）
- 尺寸、推理步数、种子、负面提示词、强度等原有表单选项
- 左右两栏工作台：左侧编辑提示词和参数，右侧实时预览生成结果与历史记录；窄窗口自动上下堆叠
- 生成时显示进度遮罩和耗时；生成中可点「停止等待」结束当前页面等待；结果区展示尺寸、耗时、生成时间、服务地址和保存路径，支持查看大图、下载、复制路径和复用提示词
- 历史记录以网格缩略图展示，可展开查看全部、刷新，点击回看；鼠标悬停时右上角出现 × 按钮，删除前会弹出确认框，确认后删除该条历史记录及对应 PNG 文件（若正在预览这张图也会一并关闭）
- 图生图原图支持点击选择、拖入或直接粘贴图片（PNG / JPG / WebP，最大 12MB）
- 支持 `Ctrl + Enter`（macOS 为 `Cmd + Enter`）快速生成，种子旁提供「随机」按钮
- 模型下拉框实时反映当前 DSH 已注册的模型（打开时、窗口获得焦点时、每 5 秒以及每次生成前都会重新读取）；默认优先选择像生图模型的项，当前选择若已被删除会自动回退到可用的生图模型
- 不需要配置独立的服务地址：插件从 DSH 的 `llm-pi-ai` 配置里读取所选模型服务商的 `baseURL`、协议、请求头和凭据引用，API Key 由 DSH 凭据存储解析，只在 Host 端使用

## 环境要求

- DeepSeek Harness `0.4.0-rc.1` 及以上（`engines.dsh: ^0.4.0-rc.1`）
- 所选模型由 DSH 的 `llm-pi-ai` 适配器管理，并且满足：
  - 协议为 OpenAI 兼容的 `openai-completions`
  - 服务商显式配置了 `baseURL`
  - 通过 `apiKeyEnv` 引用一个已配置的 DSH 凭据（如果服务商本身不需要鉴权可省略）
- 模型本身能调用 `/images/generations`（图生图还需要 `/images/edits`）

一个最小配置示例（在 DSH 配置的 `llm-pi-ai` providers 中）：

```yaml
providers:
  my-gateway:
    api: openai-completions
    baseURL: https://your-gateway.example/v1/
    apiKeyEnv: MY_GATEWAY_API_KEY
    models:
      - id: Qwen-Image-2.1
        name: Qwen-Image-2.1
```

## 安装

把本目录作为本地插件安装到 DSH 的当前 profile，例如在 DSH 插件管理里添加本地插件目录，或调用 `plugin_manager` 的 `install_bundle`，目标为本目录的绝对路径。

```text
install_bundle target: <本目录的绝对路径>
```

安装后左侧栏会出现「生图」图标。

## 使用

1. 打开左侧栏的「生图」。
2. 在「模型」下拉框里选择生图模型（例如 `your-provider / Qwen-Image-2.1`）。
3. 输入提示词；需要时填写下方的负面提示词，以及尺寸、步数、种子等；图生图模式下可点击、拖入或粘贴原图。
4. 点击「生成」（或按 `Ctrl + Enter`）。生成中的图片会显示在右侧预览区，完成后进入下方历史记录；点击预览图可查看大图。

> 下拉框列出的是 DSH 管理的**全部**模型，其中纯文本模型不能生图；选择它们时页面会显示服务商返回的错误。

## 数据位置

- 默认：`<用户主目录>/work/qwen-images/`
  - Windows：`C:\Users\<用户名>\work\qwen-images\`
  - Linux / macOS：`<HOME>/work/qwen-images/`
- 可用环境变量 `QWEN_IMAGE_DIR` 覆盖目录（支持相对路径，按 Host 进程目录解析）
- 图片：`qwen-*.png` / `qwen-edit-*.png`
- 历史：`history.json`，最多保留 200 条

## 工作原理

1. 页面通过同源 API `/api/qwen-image-studio/*` 与 Host 通信。
2. 生成时，页面把所选的 `provider` 和模型 id 发给 Host。
3. Host 通过 `ctx.llm.listProviders()` / `ctx.llm.listModels(provider)` 提供下拉数据；从 DSH 实时配置中解析所选服务商的网关，从 DSH 凭据存储取得 Key，再调用 `{baseURL}/images/generations`。
4. 结果 PNG 写入插件数据目录并记录到 `history.json`。

请求由 Host 发出，浏览器不直接跨域访问模型网关。提示词会发送给所选模型的服务商。

## 文件结构

| 文件 | 说明 |
|---|---|
| `index.js` | Host 端：路由、模型解析、图片生成与存储 |
| `client.js` | Client 端：左侧栏入口与生图页面（`window.__ModuleLoader__` 模块） |
| `cordis.patch.yml` | 向 profile 插入插件行的 patch |
| `locale/*.json` | 插件管理器显示的标题/描述 |
| `docs/DETAIL.md` | 插件详情文档 |
| `icon.svg` | 插件图标 |

## 已知限制

- 只支持 `openai-completions` 协议、且配置了 `baseURL` 的 `llm-pi-ai` 服务商。
- 推理步数、种子、负面提示词、强度会原样传给服务商，是否生效取决于网关实现。
- 图生图需要服务商支持 `/images/edits`；很多只提供 `/images/generations` 的网关（包括部分 Qwen-Image 网关）会返回 404，此时页面会提示该服务商只支持文生图。部分 Qwen 兼容网关虽然接受 `image` 扩展字段但实际忽略它，本插件不会用这种“看似成功、实际按提示词重新生成”的结果冒充图生图。
- 历史只记录在当前数据目录，不支持跨机器同步。
- 「停止等待」只会中止当前页面等待，不会撤回已经发给服务商的生成请求；服务商可能仍在后台完成并保存图片，稍后刷新历史或重新聚焦窗口即可看到。
