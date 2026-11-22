/**
 * 调试工具：对比 .erm 原文与解析后写回结果的差异。
 * 用法：node --import tsx scripts/diff-erm.mjs fixtures/ai.erm
 */
import { readFileSync } from 'node:fs'
import { parseXml } from '../src/core/xml/parser.ts'
import { serializeXml } from '../src/core/xml/serializer.ts'

const file = process.argv[2] ?? 'fixtures/ai.erm'
const original = readFileSync(file, 'utf-8')
const output = serializeXml(parseXml(original))

console.log(`长度 原:${original.length} 新:${output.length}`)
const before = original.split('\n')
const after = output.split('\n')
let shown = 0
for (let i = 0; i < Math.max(before.length, after.length) && shown < 10; i++) {
  if (before[i] !== after[i]) {
    console.log(`行 ${i + 1}\n  原: ${JSON.stringify(before[i])}\n  新: ${JSON.stringify(after[i])}`)
    shown++
  }
}
if (shown === 0) console.log('完全一致')
