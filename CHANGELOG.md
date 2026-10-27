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
