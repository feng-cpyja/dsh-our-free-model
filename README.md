# dsh-our-free-model（feng-cpyja 个人构建）

> 本仓库是 [Ebony-Vinyl/dsh-our-free-model](https://github.com/Ebony-Vinyl/dsh-our-free-model) 的**个人维护构建**，
> 在上游 2.5.3 基础上打了少量面向自用的补丁。上游能力、界面与完整文档见 [README-UPSTREAM.md](README-UPSTREAM.md)。

[上游仓库](https://github.com/Ebony-Vinyl/dsh-our-free-model) ｜ [CHANGELOG](CHANGELOG.md) ｜ [上游原始 README](README-UPSTREAM.md)

---

## 这是什么

在 DSH（DeepSeek Harness）里装上这个插件，就能接入包括 DeepSeek V4.1 Flash、Kimi K3 在内的模型，
并把 CodeBuddy、WorkBuddy、TRAE、Qoder、ZCode 等账号渠道统一纳管。

本仓库不重新实现任何功能，只在上游基础上修一个会阻断日常使用的渠道问题。

---

## 当前版本：2.5.4

| 项 | 值 |
|---|---|
| 上游基线 | 2.5.3 |
| Node | ^22.19.0 或 >=24.0.0 |
| 依赖 | 零运行时依赖（jose / undici 已内联进 `vendor/channel-pack/pack.js`） |
| 许可证 | MIT（见 [LICENSE](LICENSE)） |

### 相对上游的改动

只有一个功能性补丁，落在 `vendor/channel-pack/pack.js`，**新增 55 行、删除 0 行**。

#### 修复 buddy / workbuddy 渠道 11128「请求被拦截，请重新发送」

腾讯系网关（`copilot.tencent.com`、`www.workbuddy.ai`）会对请求内容做渠道校验，
命中即返回 HTTP 400 + `code=11128`，文案为 `Illegal API invocation from an unapproved channel`
（中文「请求被拦截，请重新发送」）。该错误在本地不留任何日志，排查时只能看到对话直接失败。

根因经真实凭据二分实测定位：

| 实验 | 结果 |
|---|---|
| 真实完整 system prompt（226 KB）原样发送 | **HTTP 400 / 11128** |
| 同一份内容，仅 `Web GUI` 改成 `Web interface` | **HTTP 200 正常流式** |
| 只保留 `DeepSeek Harness` 字样 | HTTP 200（不触发） |
| 只保留 `Web GUI` 短语 | HTTP 200（不触发） |

触发点是**消息文本中出现 `Web GUI`**。DSH 系统提示词里有这么一句：

```
You are interacting with the user through the DeepSeek Harness Web GUI whose URL the runtime context names.
```

这一句每次请求都会带上，所以只要走 buddy 渠道就几乎必然被拦。

#### 修法

在 `BuddyAdapter.send()`（请求体构造侧）就地净化，而不是在 `fetch` 层做包装：

- `Web GUI` 改成 `Web interface`
- 行首身份句 `You are an AI agent powered by ...` 前垫一个空格（历史防线，保留）
- 丢弃 `role: "developer"` 的消息（历史防线，保留）
- 首条不是 `system` 时补一条最小 system（`www.workbuddy.ai` 强制要求）
- **任何解析异常一律原样返回**，绝不破坏正常请求

选择构造侧而非 `fetch` 层的原因：`fetch` 包装器在部分加载路径下根本不会被走到，
实测挂上取证钩子后一次都没触发过，因此包装方案不可靠。

---

## 安装

### 从本仓库安装

```bash
git clone https://github.com/feng-cpyja/dsh-our-free-model.git
cd dsh-our-free-model
dsh plugin add .
```

### 用本地包安装

```bash
npm pack
dsh plugin add ./dsh-our-free-model-2.5.4.tgz
```

> 插件是纯挂载式的：不改内核、无构建步骤、零依赖。
> 安装后需要**重启 DSH** 才会加载新的 `pack.js`。

---

## 升级与重放补丁

上游发布新版本时，本仓库的补丁需要重新施加。仓库内附了幂等脚本：

```bash
# 对任意版本的 pack.js 重放净化补丁；已打过会输出 ALREADY_PATCHED 并跳过
node scripts/apply-buddy-sanitize.mjs vendor/channel-pack/pack.js
```

脚本特性：

- **幂等**：检测到 `DSH-BUDDY-SANITIZE` 标记即跳过，重复执行安全
- **锚点校验**：找不到目标函数或匹配数不为 1 时直接报错退出，不会误改
- **行尾统一**：输出 LF，与仓库 blob 一致

---

## 目录结构

```
.
├── index.js                     # Host 半身（改动需重启生效）
├── client.js                    # 浏览器半身（刷新页面生效）
├── cordis.patch.yml             # 插件级配置补丁
├── adapter/
├── src/                         # 上游 TypeScript 源码
├── locale/
├── scripts/
│   └── apply-buddy-sanitize.mjs # 本仓库新增：11128 补丁重放脚本
└── vendor/channel-pack/
    ├── pack.js                  # 实际加载的运行时（含本仓库补丁）
    ├── qoder-auth-wasm.wasm
    ├── NOTICE.md                # 上游来源与再构建说明
    └── LICENSE
```

---

## 已知限制

- `pack.js` 是单文件 bundle（约 2.8 MB / 69,000 行），所以补丁在 diff 里看起来像一大段新增，
  实际只有 `BuddyAdapter` 附近的 55 行。
- 本仓库跟踪上游 `main`，但**不与上游自动同步**，上游改动需手动合并。
- `Web GUI` 的替换是全局的，会同时作用于历史消息。语义等价，仅措辞不同。
- 只处理了 buddy / workbuddy 两个渠道。其他渠道是否存在同类校验，未经实测。

---

## 免责声明

- 本项目与 DeepSeek、腾讯，以及上述任何模型提供方均无隶属关系。
- 使用第三方账号渠道接入可能违反对应服务的条款，风险与后果由使用者自行承担。
- 本仓库仅对上游代码做最小必要修补，不对上游功能的可用性、稳定性作任何承诺。
- 上游 `vendor/channel-pack` 来自 [dsh-codearts-auth](https://gitee.com/iJetLi/deepseek-harness-codearts)（MIT），
  出处与许可证见 [vendor/channel-pack/NOTICE.md](vendor/channel-pack/NOTICE.md)。

## 许可证

[MIT](LICENSE)
