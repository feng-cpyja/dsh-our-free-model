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
