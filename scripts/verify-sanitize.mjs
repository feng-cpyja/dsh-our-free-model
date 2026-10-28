// 校验 pack.js 里的 buddy/workbuddy 11128 补丁行为正确。
//
// 与 2.5.4 的区别：那版只验 `Web GUI` 文本替换；本版验的是真正的修法——
// 长 system 提示词是否被折叠成 role=user，且图片/短 stub/异常输入都不受破坏。
//
// 用法：node scripts/verify-sanitize.mjs [pack.js]
// 退出码 0 表示全部断言通过。
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const PACK = process.argv[2] ?? 'vendor/channel-pack/pack.js'
const src = readFileSync(PACK, 'utf8')

const s = src.indexOf('function __ofmSanitizeBuddyText')
const e = src.indexOf('var BuddyAdapter = class _BuddyAdapter')
if (s < 0 || e < 0) {
  console.error('EXTRACT_FAIL')
  process.exit(1)
}

const ctx = {}
vm.createContext(ctx)
vm.runInContext(src.slice(s, e) + '\nthis.__san = __ofmSanitizeBuddyBody;', ctx)
const san = ctx.__san

let failed = 0
function check(name, actual, expected) {
  const ok = actual === expected
  if (!ok) failed++
  console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  (got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected) + ')'))
}

function fold(sysText, userText) {
  const body = JSON.stringify({
    model: 'deepseek-v4.1-flash',
    messages: [{ role: 'system', content: sysText }, { role: 'user', content: userText }],
    stream: true,
    max_tokens: 8,
  })
  return JSON.parse(san(body))
}

// 1) 长 system 必须折叠：原文进入第一条 user，首条只留 stub system
const longSys = 'You are a coding agent. '.repeat(500)
const folded = fold(longSys, 'hi')
check('long system -> first role is system', folded.messages[0].role, 'system')
check('long system -> stub system kept short', folded.messages[0].content.length < 64, true)
check('long system -> text moved into user', folded.messages[1].content.includes(longSys), true)
check('long system -> user message is role user', folded.messages[1].role, 'user')

// 2) 短 stub 必须原样透传
const shortBody = JSON.stringify({
  messages: [{ role: 'system', content: 'You are a helpful assistant.' }, { role: 'user', content: 'hi' }],
})
check('short stub -> body untouched', san(shortBody) === shortBody, true)

// 3) 112 字符的短触发句也必须折叠（实测单独作 system 仍会 400）
const trigger = 'Tokens prefixed with @ are paths the user explicitly referenced. Relative paths resolve from the workspace root;'
check('112-char trigger gets folded', fold(trigger, 'hi').messages[1].content.includes(trigger), true)

// 4) 图片按 content-parts 保留
const imgBody = JSON.stringify({
  messages: [
    { role: 'system', content: longSys },
    { role: 'user', content: [{ type: 'image', attachment: { attachmentId: 'a1' } }, { type: 'text', text: 'look' }] },
  ],
})
const imgOut = JSON.parse(san(imgBody))
check('image part preserved', imgOut.messages[1].content.some(p => p && p.type === 'image'), true)
check('image message gains fold prefix', imgOut.messages[1].content[0].type, 'text')

// 5) developer 过滤 + 首条补 system
const devOut = JSON.parse(san(JSON.stringify({ messages: [{ role: 'developer', content: 'x' }, { role: 'user', content: 'hi' }] })))
check('developer dropped', devOut.messages.filter(m => m.role === 'developer').length, 0)
check('first is system', devOut.messages[0].role, 'system')

// 6) 异常输入原样放行
const raw = 'not json at all'
check('non-JSON passthrough', san(raw) === raw, true)

// 7) 幂等：净化两次结果相同
const once = san(JSON.stringify({ messages: [{ role: 'system', content: longSys }, { role: 'user', content: 'hi' }] }))
check('idempotent', san(once) === once, true)

// 8) 历史防线仍在：Web GUI 文本替换
const webgui = JSON.parse(san(JSON.stringify({ messages: [{ role: 'system', content: 'through the DeepSeek Harness Web GUI whose URL' }, { role: 'user', content: 'hi' }] })))
check('Web GUI still rewritten', webgui.messages[1].content.includes('Web GUI'), false)

console.log(failed === 0 ? '\nALL_CHECKS_PASSED' : '\n' + failed + '_CHECK(S)_FAILED')
process.exit(failed === 0 ? 0 : 1)
