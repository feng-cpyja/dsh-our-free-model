import { readFileSync } from 'node:fs'
import vm from 'node:vm'
const PACK = process.argv[2]
const src = readFileSync(PACK, 'utf8')
const s = src.indexOf('function __ofmSanitizeBuddyText')
const e = src.indexOf('var BuddyAdapter = class _BuddyAdapter')
if (s < 0 || e < 0) { console.error('EXTRACT_FAIL'); process.exit(1) }
const ctx = {}; vm.createContext(ctx)
vm.runInContext(src.slice(s, e) + '\nthis.__san = __ofmSanitizeBuddyBody;', ctx)
const body = JSON.stringify({ model: 'deepseek-v4.1-flash', messages: [{ role: 'system', content: 'You are interacting with the user through the DeepSeek Harness Web GUI whose URL.' }, { role: 'user', content: 'hi' }], stream: true, max_tokens: 8 })
const cleaned = ctx.__san(body)
console.log('BEFORE_WebGUI=' + (body.split('Web GUI').length - 1) + ' AFTER_WebGUI=' + (cleaned.split('Web GUI').length - 1) + ' AFTER_Interface=' + (cleaned.split('Web interface').length - 1))
if (cleaned === body) { console.error('NO_CHANGE'); process.exit(1) }
// developer 过滤 + 首条 system 补齐
const b2 = JSON.stringify({ messages: [{ role: 'developer', content: 'x' }, { role: 'user', content: 'hi' }] })
const c2 = JSON.parse(ctx.__san(b2))
console.log('DEV_DROPPED=' + (c2.messages.filter(m => m.role === 'developer').length === 0) + ' FIRST_IS_SYSTEM=' + (c2.messages[0].role === 'system'))
// 非 JSON 原样放行
const raw = 'not json at all'
console.log('PASSTHROUGH=' + (ctx.__san(raw) === raw))
// 无变更时返回原串
const b3 = JSON.stringify({ messages: [{ role: 'system', content: 'clean' }, { role: 'user', content: 'hi' }] })
console.log('NOOP_RETURNS_SAME=' + (ctx.__san(b3) === b3))