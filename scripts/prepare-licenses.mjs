#!/usr/bin/env node
/**
 * SPDX-License-Identifier: GPL-3.0-only
 * SPDX-FileCopyrightText: 2026-Now https://jeesite.com | ThinkGem
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, version 3 of the License only.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program. If not, see https://www.gnu.org/licenses/
 *
 * IMPORTANT: Under Section 4 and 5 of the GPL-3.0 License,
 * this copyright and license notice must be preserved in all copies
 * or substantial portions of the Software.
 */

// 从已安装的生产依赖生成 NOTICE 与 LIC3RD.txt，并把许可证材料复制到构建产物根目录。
// 包内同时提供 LICENSE（GPL-3.0 全文）、NOTICE（第三方组件清单与声明）和
// LIC3RD.txt（NOTICE 所列组件的许可证全文）。
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const distDir = path.join(root, 'dist')
const noticePath = path.join(root, 'NOTICE')
const lic3rdPath = path.join(root, 'LIC3RD.txt')

const listOutput = execFileSync('pnpm', ['list', '--prod', '--depth', 'Infinity', '--json'], {
  cwd: root,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
})
const trees = JSON.parse(listOutput)

const wanted = new Map()
function collect(name, node) {
  if (!node || typeof node !== 'object') return
  if (typeof node.version === 'string') {
    wanted.set(`${name}@${node.version}`, { name, version: node.version, dir: node.path })
  }
  for (const [depName, depNode] of Object.entries(node.dependencies || {})) collect(depName, depNode)
}
for (const tree of trees) {
  for (const [name, node] of Object.entries(tree.dependencies || {})) collect(name, node)
}

function licenseFilesOf(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^(licen[cs]e|notice|copying)([.\-_]|$)/i.test(entry.name))
    .map((entry) => entry.name)
    .sort()
}

function authorOf(meta) {
  if (!meta.author) return ''
  if (typeof meta.author === 'string') return meta.author
  return [meta.author.name, meta.author.email, meta.author.url].filter(Boolean).join(' ')
}

function normalizeText(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n+$/, '\n')
}

function isIncluded(name) {
  return (
    name === 'elkjs' ||
    name === 'vue' ||
    name === 'pinia' ||
    name.startsWith('@vue-flow/') ||
    name.startsWith('@vueuse/') ||
    name.startsWith('d3-')
  )
}

const packages = [...wanted.values()]
  .filter((item) => isIncluded(item.name))
  .sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
const summary = []
const sections = []

for (const item of packages) {
  const dir = item.dir
  if (!dir || !existsSync(path.join(dir, 'package.json'))) {
    summary.push(`- ${item.name} ${item.version} — license text unavailable in node_modules`)
    sections.push(
      `${'-'.repeat(80)}\nPackage: ${item.name}\nVersion: ${item.version}\n${'-'.repeat(80)}\n` +
        'The package metadata was found in the dependency tree, but its installed files were not found.',
    )
    continue
  }

  const meta = JSON.parse(readFileSync(path.join(dir, 'package.json'), 'utf8'))
  const license = meta.license || 'UNKNOWN'
  const files = licenseFilesOf(dir)
  summary.push(`- ${meta.name} ${meta.version} — ${license}`)

  const lines = ['-'.repeat(80), `Package: ${meta.name}`, `Version: ${meta.version}`, `License: ${license}`]
  if (meta.homepage) lines.push(`Homepage: ${meta.homepage}`)
  const author = authorOf(meta)
  if (author) lines.push(`Author: ${author}`)
  if (files.length) lines.push(`License file(s): ${files.join(', ')}`)
  else lines.push('License file: not present in installed package; SPDX identifier above applies.')
  lines.push('-'.repeat(80))

  if (files.length) {
    for (const file of files) lines.push(normalizeText(readFileSync(path.join(dir, file), 'utf8')))
  } else {
    lines.push(`SPDX-License-Identifier: ${license}`)
  }
  sections.push(lines.join('\n'))
}

const notice = [
  'NOTICE',
  '======',
  '',
  'ERMaster is distributed under GPL-3.0-only; the full license text is in LICENSE.',
  'This notice lists the licensed third-party components required by this distribution:',
  'elkjs (EPL-2.0 / GPL-3.0), Vue, Pinia, Vue Flow and VueUse (MIT), and d3-* (ISC / BSD-3-Clause).',
  '',
  'elkjs is dual-licensed as "EPL-2.0 OR GPL-3.0-or-later". This distribution uses it',
  'under the GPL-3.0 option; the applicable GPL-3.0 text is in LICENSE. The EPL-2.0 text',
  'from the elkjs package is reproduced in LIC3RD.txt for completeness.',
  '',
  'The full license texts for the components listed below are provided in',
  'LIC3RD.txt in the same directory.',
  '',
  'SUMMARY',
  '-------',
  ...summary,
  '',
].join('\n')

// LIC3RD.txt：NOTICE 中“全文”部分的独立文件，便于单独分发与引用。
const lic3rd = [
  'THIRD-PARTY LICENSE TEXTS',
  '=========================',
  '',
  'This file reproduces the full license texts of the third-party components',
  'listed in NOTICE. See NOTICE for the component summary and attribution.',
  '',
  sections.join('\n\n'),
  '',
].join('\n')

writeFileSync(noticePath, notice)
writeFileSync(lic3rdPath, lic3rd)
mkdirSync(distDir, { recursive: true })
copyFileSync(path.join(root, 'LICENSE'), path.join(distDir, 'LICENSE'))
copyFileSync(noticePath, path.join(distDir, 'NOTICE'))
copyFileSync(lic3rdPath, path.join(distDir, 'LIC3RD.txt'))
console.log(`Notice: ${path.relative(root, noticePath)} (${packages.length} packages)`)
console.log(`Third-party licenses: ${path.relative(root, lic3rdPath)}`)
console.log(`License files copied to ${path.relative(root, distDir)}/`)
