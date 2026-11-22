/**
 * 诊断脚本：列出投影后物理名为空的列，以及 contents 下的节点类型分布。
 * 用法：npx --yes tsx scripts/inspect-columns.mjs fixtures/ai.erm
 */
import { readFileSync } from 'node:fs'
import { ErmDocument } from '../src/core/parser/erm-document'
import { projectDiagram } from '../src/core/model/projector'

const file = process.argv[2] ?? 'fixtures/ai.erm'
const document = ErmDocument.parse(readFileSync(file, 'utf-8'))
const model = projectDiagram(document)

const counts = new Map()
for (const node of document.contents?.children ?? []) counts.set(node.name, (counts.get(node.name) ?? 0) + 1)
console.log('文件:', file)
console.log('contents 节点类型:', Object.fromEntries(counts))
console.log('表:', model.tables.length, '视图:', model.views.length, '词典:', model.words.length, '关系:', model.relations.length)

for (const table of model.tables) {
  for (const column of table.columns) {
    if (column.physicalName) continue
    console.log('--- 空名列:', table.physicalName, '列 id:', column.id, '节点名:', column.source.name)
    console.log(
      column.source.children
        .map((child) => `    <${child.name}>${child.text === null ? '[容器]' : child.text}</${child.name}>`)
        .join('\n'),
    )
  }
}
