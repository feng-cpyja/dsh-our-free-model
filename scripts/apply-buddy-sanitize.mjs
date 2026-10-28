// 对任意上游版本的 pack.js 重放 buddy/workbuddy 11128 补丁（折叠版）。
//
// 历史：2.5.4 的补丁基于错误结论（`Web GUI` → `Web interface`），已证明无效；
// 2.5.4-1028修复 改用「长 system 折叠为前置 user 消息」，见 CHANGELOG。
// 本脚本把当前仓库 pack.js 里已验证通过的补丁块原样搬运到目标文件，因此上游
// 升级后只需重跑一次即可，不必手工补代码。
//
// 三种输入都能正确处理：
//   ① 干净上游（无任何 buddy 补丁）        → 插入新块
//   ② 含 2.5.4 旧块（v1，仅有 Web GUI 替换）→ 整块替换为 v2，不留陈旧代码
//   ③ 已是 v2                              → ALREADY_PATCHED，零改动
//
// 用法：
//   node scripts/apply-buddy-sanitize.mjs <目标 pack.js>
//   node scripts/apply-buddy-sanitize.mjs <目标 pack.js> --from <参考 pack.js>
//
// 默认参考文件＝本仓库 vendor/channel-pack/pack.js（已含 v2 补丁）。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_PACK = path.join(HERE, '..', 'vendor', 'channel-pack', 'pack.js')

const args = process.argv.slice(2)
const dst = args[0]
const fromIdx = args.indexOf('--from')
const src = fromIdx >= 0 ? args[fromIdx + 1] : REPO_PACK

if (!dst) {
  console.error('usage: node scripts/apply-buddy-sanitize.mjs <target pack.js> [--from <patched pack.js>]')
  process.exit(1)
}

const V2_MARK = 'function __ofmFoldBuddySystem'
const V1_MARK = 'function __ofmSanitizeBuddyText'
const HELPER_START = '// [DSH-BUDDY-SANITIZE'
const HELPER_END = 'var BuddyAdapter = class _BuddyAdapter extends LlmAdapter2 {'
const SEND_ANCHOR = '  async send(credential, body, options) {\n    const headers = new Headers(attributionHeaders2());'
const SEND_LINE = '    body = __ofmSanitizeBuddyBody(body);'
const SEND_COMMENT = '    // [DSH-BUDDY-SANITIZE] 就地净化请求体，不依赖任何 fetch 包装器。'
// 2.5.4 旧版 send() 里那行注释（带日期），升级时要一并替换掉
const V1_SEND_COMMENT_RE = /^[ \t]*\/\/ \[DSH-BUDDY-SANITIZE 2026-10-2\d\][^\n]*\n/gm

function norm(text) {
  return text.replace(/\r\n/g, '\n')
}

// ---- 从参考文件抽取补丁块 ----------------------------------------------------
const ref = norm(readFileSync(src, 'utf8'))
const hStart = ref.indexOf(HELPER_START)
const hEnd = ref.indexOf(HELPER_END)
if (hStart < 0 || hEnd < 0 || hEnd <= hStart) {
  console.error('EXTRACT_HELPER_FAIL: 参考文件里找不到 v2 补丁块（' + src + '）')
  process.exit(1)
}
const helperBlock = ref.slice(hStart, hEnd)
if (!helperBlock.includes(V2_MARK)) {
  console.error('EXTRACT_STALE: 参考文件是旧版补丁，缺 ' + V2_MARK)
  process.exit(1)
}

const sanitizeAt = ref.indexOf(SEND_LINE)
if (sanitizeAt < 0) {
  console.error('EXTRACT_SEND_FAIL: 参考文件里找不到 ' + SEND_LINE)
  process.exit(1)
}
const lineStart = ref.lastIndexOf('\n', sanitizeAt) + 1
const lineEnd = ref.indexOf('\n', sanitizeAt) + 1
const sendBlock = ref.slice(lineStart, lineEnd)

// ---- 施加到目标文件 ----------------------------------------------------------
let target = readFileSync(dst, 'utf8')
const eol = target.includes('\r\n') ? '\r\n' : '\n'
let work = norm(target)

if (!work.includes(HELPER_END)) {
  console.error('ANCHOR_CLASS_MISSING: ' + HELPER_END)
  process.exit(1)
}

// 状态判定
const hasV2 = work.includes(V2_MARK)
const hasV1 = work.includes(V1_MARK)
if (hasV2) {
  console.log('ALREADY_PATCHED')
  process.exit(0)
}

if (hasV1) {
  // ② 升级：把旧块（注释 + 三个旧函数）整体换成新块，并规范化 send() 里的旧注释
  const oldStart = work.indexOf(HELPER_START)
  const anchorAt = work.indexOf(HELPER_END)
  if (oldStart < 0 || oldStart > anchorAt) {
    console.error('UPGRADE_RANGE_FAIL: 找到旧函数但定位不到旧注释块起点')
    process.exit(1)
  }
  let upgraded = work.slice(0, oldStart) + helperBlock + work.slice(anchorAt)
  upgraded = upgraded.replace(V1_SEND_COMMENT_RE, SEND_COMMENT + '\n')
  if (eol === '\r\n') upgraded = upgraded.replace(/\n/g, '\r\n')
  writeFileSync(dst, upgraded, 'utf8')
  console.log('UPGRADED_V1_TO_V2 out=' + Buffer.byteLength(upgraded) + ' eol=' + (eol === '\r\n' ? 'CRLF' : 'LF'))
  process.exit(0)
}

// ① 全新安装
const anchorCount = work.split(SEND_ANCHOR).length - 1
if (anchorCount !== 1) {
  console.error('ANCHOR_SEND_COUNT=' + anchorCount + '（期望 1）')
  process.exit(1)
}

work = work.replace(HELPER_END, helperBlock + HELPER_END)
work = work.replace(
  SEND_ANCHOR,
  '  async send(credential, body, options) {\n' +
    SEND_COMMENT + '\n' +
    sendBlock +
    '    const headers = new Headers(attributionHeaders2());',
)

if (eol === '\r\n') work = work.replace(/\n/g, '\r\n')

writeFileSync(dst, work, 'utf8')
console.log(
  'PATCHED helper=' + Buffer.byteLength(helperBlock) +
  ' send=' + Buffer.byteLength(sendBlock) +
  ' out=' + Buffer.byteLength(work) +
  ' eol=' + (eol === '\r\n' ? 'CRLF' : 'LF'),
)
