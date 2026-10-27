// 从已验证的 DATA 版 pack.js 抽取净化代码块，套用到仓库版（输出 LF）
import { readFileSync, writeFileSync } from 'node:fs'

const SRC = process.argv[2]   // 已打补丁且验证通过的 pack.js
const DST = process.argv[3]   // 仓库里待打补丁的 pack.js

const raw = readFileSync(SRC, 'utf8').replace(/\r\n/g, '\n')

const hStart = raw.indexOf('// [DSH-BUDDY-SANITIZE')
const hEnd = raw.indexOf('var BuddyAdapter = class _BuddyAdapter extends LlmAdapter2 {')
if (hStart < 0 || hEnd < 0 || hEnd <= hStart) { console.error('EXTRACT_HELPER_FAIL'); process.exit(1) }
const helperBlock = raw.slice(hStart, hEnd)

const sStart = raw.indexOf('    // [DSH-BUDDY-SANITIZE 2026-10-27]')
if (sStart < 0) { console.error('EXTRACT_SEND_FAIL'); process.exit(1) }
const sendLineEnd = raw.indexOf('\n', raw.indexOf('body = __ofmSanitizeBuddyBody(body);', sStart))
if (sendLineEnd < 0) { console.error('EXTRACT_SEND_LINE_FAIL'); process.exit(1) }
const sendBlock = raw.slice(sStart, sendLineEnd + 1)

let dst = readFileSync(DST, 'utf8').replace(/\r\n/g, '\n')
if (dst.includes('DSH-BUDDY-SANITIZE')) { console.log('ALREADY_PATCHED'); process.exit(0) }

const ANCHOR_CLASS = 'var BuddyAdapter = class _BuddyAdapter extends LlmAdapter2 {'
if (!dst.includes(ANCHOR_CLASS)) { console.error('ANCHOR_CLASS_MISSING'); process.exit(1) }
dst = dst.replace(ANCHOR_CLASS, helperBlock + ANCHOR_CLASS)

const ANCHOR_SEND = '  async send(credential, body, options) {\n    const headers = new Headers(attributionHeaders2());'
const hits = dst.split(ANCHOR_SEND).length - 1
if (hits !== 1) { console.error('ANCHOR_SEND_COUNT=' + hits); process.exit(1) }
dst = dst.replace(ANCHOR_SEND, '  async send(credential, body, options) {\n' + sendBlock + '    const headers = new Headers(attributionHeaders2());')

writeFileSync(DST, dst, 'utf8')
console.log('HELPER_BYTES=' + Buffer.byteLength(helperBlock) + ' SEND_BYTES=' + Buffer.byteLength(sendBlock) + ' OUT_BYTES=' + Buffer.byteLength(dst))
