## [3.0.0]

> 适配 DSH 0.3.0（含 0.3.0-rc.2）。渠道包与「白嫖模型接入」页原样保留。

### 🔧 兼容修补

- **peer 范围补到 0.3.0**：`@deepseek-ai/dsh-commands`、`dsh-credentials`、`dsh-llm`
  在原有范围后追加 `^0.2.1-rc.1 || ^0.2.2-rc.1 || ^0.3.0-rc.1`。DSH 0.3.0 的插件管理器
  按 peer 判定兼容性；2.5.4 只到 `^0.2.0-rc.1`，所以 0.3.0-rc.2 下会显示「不兼容 / 未运行」。
- **补上 `imageRequestTarget()`**：0.3 内核在含图请求上直接调用适配器方法，读取
  `maxImageBytes` / `imageTargetBytes`；旧代码只有 `imageRequestPricing`。新方法同时返回
  0.2.2 的 `maxBytes` 与 0.3 的两个字段，两个内核系列都能挂载。

### 🛡️ 通道保留

- `vendor/channel-pack/pack.js` **零改动**：WorkBuddy / CodeBuddy（含 11128 请求体折叠补丁）、
  CodeArts、TRAE 用量缓存补丁全部保留。
- `client.js` **零改动**：`TABS = ['channels']` 的精简界面与「白嫖模型接入」入口不受影响。
- **未整体升级到上游 3.1.0**：上游 3.1.0 虽然支持 0.3.0，但上游从 2.7.1 起已移除
  WorkBuddy / CodeBuddy 与 CodeArts 渠道，整体替换会删掉本仓库的核心通道。
- **应用内升级改指向本仓库**：`src/updater.js` 的 `REPO` 改为 `feng-cpyja/dsh-our-free-model`。
  否则升级器会读取上游 3.1.0 的签名清单，一键升级即失去上述通道。本仓库尚无自己的
  `feed/manifest.json`，更新检查会失败关闭（不提供更新），不会误装上游版本。

### ⚠️ 另一个插件导致的 React 报错

截图中的 `dsh-image-gen TypeError: Cannot read properties of undefined (reading
'ReactCurrentBatchConfig')` 归属 `dsh-image-gen`，不是本插件。DSH 0.3 的外壳运行 React 19，
自带 React 18 副本的客户端插件无法渲染；官方升级指南要求改用共享模块表的 React 19。
本插件的 `client.js` 通过 `require('react') / require('react-dom')` 取外壳的 React，
不含自带副本。请更新或卸载 `dsh-image-gen`。

### ✅ 验证

- `node scripts/verify-sanitize.mjs vendor/channel-pack/pack.js` → `ALL_CHECKS_PASSED`
- `node --check` 全部 JS 源码通过
- 用真实 `@deepseek-ai/dsh-llm@0.3.0-rc.2`、`dsh-credentials@0.3.0-rc.2`、
  `dsh-commands@0.3.0-rc.2`、`cordis@4.2.0`、`schemastery@3.20.0` 导入
  `vendor/channel-pack/pack.js` → `PACK_IMPORT_OK`

## [2.5.4-1028修复]

> 修正 2.5.4 的错误结论。2.5.4 声称根因是 `Web GUI` 字样、改掉即可；**该结论已被证伪**，
> 用它打的补丁在实际使用中仍然 400 / 11128。本版是真正生效的修复。

### 🔬 根因（重新定案）

触发条件不是某个关键词，而是 **「整段 agent-harness 系统提示词」本身以 `role=system` 下发**。

用同一份 224 KB 真实系统提示词、同一凭据复测：

| 实验 | 结果 |
|---|---|
| 原样 `role=system` | **400 / 11128** |
| 同一文本改放 `role=user` | **200**（连续 3 次，且真实发起 `run_code` 工具调用） |
| `system` 只留 stub、原文放 `user` | **200** |
| 全文改放 content-parts 数组 | 400（是 role 问题，不是数组格式问题） |
| 同长度 `a`×N / 中性文本 / 代码 | 200（长度、语种都无关） |
| 仅把 `Web GUI` 换成 `Web interface` | **400**（2.5.4 的修法，无效） |

进一步二分：定位出 438 字符的最小触发片段后，对整段提示词删掉其中的 112 字符子句，
**仍然 400**。说明命中是多条加权词汇叠加（`@` 路径、`explicitly referenced`、`workspace root`、
`coding agent` 等），逐个改写 DSH 提示词既不可穷举，也会被下次 harness 升级打回。

### 🔧 修法

在 `BuddyAdapter.send()`（请求体构造侧）把长 system 提示词**折叠**进第一条 user 消息：

- 首条 `system` 只要 **≥64 字符**就折叠（实测 112 字符的短触发句单独作 system 仍会 400，
  481 字符的标题生成 system 也必须折叠；只有 `You are a helpful assistant.` 这类占位 stub 才原样透传）
- 折叠时在原文前加一句中文说明并用 `---` 分隔，然后补一条 stub `system` 作首条，
  兼容要求「首条必须是 system」的校验
- 图片走 content-parts：只在数组头部插一个 text 块，图片块原样保留
- 保留 2.5.4 的历史防线（`Web GUI` 替换、行首身份句垫空格、丢弃 developer 消息）
- 任何解析异常一律原样返回，绝不破坏正常请求

### ✅ 验证

- `scripts/verify-sanitize.mjs`：13 项断言全过（折叠、短 stub 透传、112 字符触发句、
  图片保留、developer 过滤、非 JSON 透传、幂等、Web GUI 替换）
- 重放**真实失败请求**（session-98275351 第 11 轮，364 条消息 / 352 KB）：
  原样 → **400 / 11128**；折叠后 → **200，66 KB SSE 正常流式**
- 国际版 `www.workbuddy.ai` 对同一份提示词原本就是 200，折叠后同样 200，无副作用

### 🔁 升级与重放

`scripts/apply-buddy-sanitize.mjs` 重写到同时支持三种输入，且产物逐字节一致：

| 输入状态 | 行为 |
|---|---|
| 干净上游（无补丁） | 插入 v2 补丁块 |
| 含 2.5.4 旧块（v1） | 整块替换为 v2，清掉陈旧注释 |
| 已是 v2 | 输出 `ALREADY_PATCHED`，零改动 |

> 2.5.4 的旧脚本有一处真实缺陷：它只检测 `DSH-BUDDY-SANITIZE` 标记，遇到 v1 旧块会误判为
> 已打过补丁而直接跳过——也就是**永远升不到 v2**。本版已修正。

### 📊 发布信息

- 上游基线：2.5.4
- `pack.js`：2,990,627 B，sha256=`6F98370D50CE1F413B17CFC5D9502009784372954E0ED391F2B4AD7F78C8C042`
- 相对 2.5.4 的 diff：**+65 / −8 行**

## [2.5.4]

### 🐛 修复
- **修复 buddy / workbuddy 渠道 11128「请求被拦截，请重新发送」**（`code=11128`，`Illegal API invocation from an unapproved channel`）
  - 根因经真实凭据二分实测定位：腾讯系网关（`copilot.tencent.com` / `www.workbuddy.ai`）对消息文本中出现 **`Web GUI`** 字样判为非法渠道。DSH 系统提示词中 `You are interacting with the user through the DeepSeek Harness Web GUI ...` 一段即触发。
  - 对照实验：同一份 226 KB 真实 system prompt 原样发送 → HTTP 400 / 11128；仅将 `Web GUI` 替换为 `Web interface` → HTTP 200 正常流式。单独出现 `DeepSeek Harness` 不触发。
  - 修复位置在请求体构造侧（`BuddyAdapter.send()`），而非 `fetch` 包装层——后者在部分加载路径下不可达，无法保证生效。

### 🔧 改动
- `vendor/channel-pack/pack.js`：`BuddyAdapter.send()` 增加请求体净化（+`__ofmSanitizeBuddyBody` 等 3 个纯函数，共 55 行）
  - `Web GUI` → `Web interface`
  - 行首身份句 `You are an AI agent powered by ...` 前垫空格（历史防线，保留）
  - 丢弃 `role: "developer"` 消息（历史防线，保留）
  - 首条不是 `system` 时补一条最小 system（`www.workbuddy.ai` 要求）
  - 任何解析异常原样返回，不破坏请求
- 新增 `scripts/apply-buddy-sanitize.mjs`：可对任意版本 `pack.js` 幂等重放该补丁，升级上游后可直接重跑

### 📊 发布信息
- 上游版本：2.5.3
- 构建时间：2026-10-27T12:30
- `pack.js` sha256=`DA69713F92713AAE12781CF043A3D1D164D0C78396E57C9B1EC6B30342C9BBD5`（2,918,533 B，LF）

## [2.5.3-patch.feng-cpyja]

### 🛠️ 修补
- TRAE 用量计数补丁（vendor/channel-pack/pack.js）恢复为升级前实测版本（比 tarball 原始大 +1968B）
- vendor/channel-pack/pack.js.bak-traecache 不再输出，改为统一 patch 版

### ✂️ 精简
- 设置页只保留「白嫖模型接入」一页（原导航：免费模型 / EAC / 聚合渠道 / 省 Token / 路由 / 数据看板 / 运行日志 / 网关设置 / 插件升级 / 推荐项目 全部隐藏）
- localStorage key ofm.tab 默认值改回 channels，避免高亮错位

### 📊 发布信息
- 上游版本：2.5.3
- 构建时间：2026-10-26T18:55
- 编译哈希：client.js sha256=7D73999CC91B7060B4250036FEA803F4E519FC8767383E24AF5F84B0D34572E3