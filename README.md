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

## 当前版本：2.5.4-1028修复

| 项 | 值 |
|---|---|
| 上游基线 | 2.5.4 |
| Node | ^22.19.0 或 >=24.0.0 |
| 依赖 | 零运行时依赖（jose / undici 已内联进 `vendor/channel-pack/pack.js`） |
| 许可证 | MIT（见 [LICENSE](LICENSE)） |

### 相对上游的改动

只有一个功能性补丁，落在 `vendor/channel-pack/pack.js`，**新增 65 行、删除 8 行**。

#### 修复 buddy / workbuddy 渠道 11128「请求被拦截，请重新发送」

腾讯系网关（`copilot.tencent.com`、`www.workbuddy.ai`）会对请求内容做渠道校验，
命中即返回 HTTP 400 + `code=11128`，文案为 `Illegal API invocation from an unapproved channel`
（中文「请求被拦截，请重新发送」）。该错误在本地不留任何日志，排查时只能看到对话直接失败。

> ⚠️ **2.5.4 的结论是错的。** 那版认为触发点是文中出现 `Web GUI` 字样，把它替换成
> `Web interface` 即可。2026-10-28 用同一份真实提示词复测：**改完仍然 400 / 11128**。
> 下面才是真正生效的定案。

##### 真正的触发条件

不是某个关键词，而是 **「整段 agent-harness 系统提示词」本身以 `role=system` 下发**。
同一份 224 KB 真实提示词、同一凭据：

| 实验 | 结果 |
|---|---|
| 原样 `role=system` | **400 / 11128** |
| 同一文本改放 `role=user` | **200**（连续 3 次，且真实发起 `run_code` 工具调用） |
| `system` 只留 stub、原文放 `user` | **200** |
| 全文改放 content-parts 数组 | 400（是 role 问题，不是数组格式） |
| 同长度 `a`×N / 中性文本 / 代码 | 200（长度与语种都无关） |
| 仅把 `Web GUI` 换成 `Web interface` | **400**（2.5.4 的修法，无效） |

再往下二分：定位出 438 字符的最小触发片段后，对整段提示词删掉其中的 112 字符子句，
**仍然 400**。说明命中是多条加权词汇叠加（`@` 路径、`explicitly referenced`、`workspace root`、
`coding agent` 等）。逐个改写 DSH 提示词既不可穷举，也会被下次 harness 升级打回——
所以修法必须落在请求构造侧。

##### 修法

在 `BuddyAdapter.send()` 把长 system 提示词**折叠**进第一条 user 消息：

- 首条 `system` 只要 **≥64 字符**就折叠（112 字符的短触发句单独作 system 仍会 400，
  481 字符的标题生成 system 也必须折叠；只有 `You are a helpful assistant.` 这类占位 stub 原样透传）
- 折叠时前置一句中文说明 + `---` 分隔，再补一条 stub `system` 作首条，兼容「首条必须是 system」的校验
- 图片走 content-parts：只在数组头部插一个 text 块，图片块原样保留
- 保留历史防线：`Web GUI` 替换、行首身份句垫空格、丢弃 `role: "developer"`
- **任何解析异常一律原样返回**，绝不破坏正常请求

选择构造侧而非 `fetch` 层的原因：`fetch` 包装器在部分加载路径下根本不会被走到，
实测挂上取证钩子后一次都没触发过，因此包装方案不可靠。

##### 验证

```bash
node scripts/verify-sanitize.mjs vendor/channel-pack/pack.js
# 13 项断言全过 → ALL_CHECKS_PASSED
```

重放**真实失败请求**（session-98275351 第 11 轮，364 条消息 / 352 KB）：
原样 → 400 / 11128；折叠后 → **200，66 KB SSE 正常流式**。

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
dsh plugin add ./dsh-our-free-model-2.5.4-1028修复.tgz
```

> 插件是纯挂载式的：不改内核、无构建步骤、零依赖。
> 安装后需要**重启 DSH** 才会加载新的 `pack.js`。

---

## 升级与重放补丁

上游发布新版本时，本仓库的补丁需要重新施加。仓库内附了幂等脚本：

```bash
# 对任意版本的 pack.js 重放补丁（默认以本仓库 pack.js 为参考）
node scripts/apply-buddy-sanitize.mjs vendor/channel-pack/pack.js

# 也可显式指定参考文件
node scripts/apply-buddy-sanitize.mjs <目标 pack.js> --from <已打补丁的 pack.js>
```

三种输入都能正确处理，且产物逐字节一致：

| 输入状态 | 行为 |
|---|---|
| 干净上游（无补丁） | 插入补丁块 |
| 含 2.5.4 旧块（v1） | 整块替换为新版，清掉陈旧注释 |
| 已是最新补丁 | 输出 `ALREADY_PATCHED`，零改动 |

脚本特性：

- **幂等**：重复执行安全
- **锚点校验**：找不到目标函数或匹配数不为 1 时直接报错退出，不会误改
- **行尾保持**：跟随目标文件原有的 CRLF / LF
- **自检**：配套 `scripts/verify-sanitize.mjs` 断言补丁行为

> 2.5.4 的旧脚本只检测 `DSH-BUDDY-SANITIZE` 标记，遇到 v1 旧块会误判为已打过补丁而跳过，
> 也就是**永远升不到新版**。此缺陷已修正。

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
│   ├── apply-buddy-sanitize.mjs # 本仓库新增：11128 补丁重放脚本
│   └── verify-sanitize.mjs      # 本仓库新增：补丁行为自检
└── vendor/channel-pack/
    ├── pack.js                  # 实际加载的运行时（含本仓库补丁）
    ├── qoder-auth-wasm.wasm
    ├── NOTICE.md                # 上游来源与再构建说明
    └── LICENSE
```

---

## 已知限制

- `pack.js` 是单文件 bundle（约 2.8 MB / 69,000 行），所以补丁在 diff 里看起来像一大段新增，
  实际只有 `BuddyAdapter` 附近的 65 行。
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