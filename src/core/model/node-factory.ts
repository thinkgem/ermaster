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

/**
 * 画布对象创建。
 *
 * 新节点沿用同类现有对象的颜色与字体作为主题模板，并按照 ERMaster 的
 * XML 字段顺序生成完整节点；调用方负责通过 store.commit 保证一次撤销。
 */
import { child, childText, createElement, createLeaf, type XmlElement } from '../xml/types'
import { ensureChild, nextObjectId } from './editor'
import type { DiagramModel } from './types'

/** 可在画布上新建的节点类型 */
export type CanvasNodeKind = 'table' | 'view' | 'note'

/** 新建节点参数；templateId 为空时取同类型的最后一个对象作为主题模板 */
export interface CreateNodeOptions {
  kind: CanvasNodeKind
  x: number
  y: number
  templateId?: string
  physicalName?: string
  logicalName?: string
  text?: string
}

/** 新建结果，便于调用方选中并继续编辑 */
export interface CreatedNode {
  id: string
  kind: CanvasNodeKind
}

/** 节点主题：颜色与字体，来自模板对象或图级默认值 */
interface NodeTheme {
  color: { r: number; g: number; b: number }
  fontName: string
  fontSize: string
}

/** 读取颜色分量，缺失时回退到默认值 */
function readColor(element: XmlElement | undefined, fallback: NodeTheme['color']): NodeTheme['color'] {
  if (!element) return fallback
  const value = (name: string, defaultValue: number) => {
    const number = Number(childText(element, name))
    return Number.isFinite(number) ? number : defaultValue
  }
  return { r: value('r', fallback.r), g: value('g', fallback.g), b: value('b', fallback.b) }
}

/** 从模板节点复制主题；没有同类对象时使用图级 default_color 与字体 */
function resolveTheme(model: DiagramModel, kind: CanvasNodeKind, templateId?: string): NodeTheme {
  const candidates = kind === 'table' ? model.tables : kind === 'view' ? model.views : model.notes
  const template = candidates.find((item) => item.id === templateId) ?? candidates[candidates.length - 1]
  const fallbackColor = readColor(child(model.source, 'default_color'), { r: 128, g: 128, b: 192 })
  if (!template) {
    return {
      color: fallbackColor,
      fontName: childText(model.source, 'font_name') || 'Arial',
      fontSize: childText(model.source, 'font_size') || '14',
    }
  }
  return {
    color: readColor(child(template.source, 'color'), fallbackColor),
    fontName: childText(template.source, 'font_name') || 'Arial',
    fontSize: childText(template.source, 'font_size') || '14',
  }
}

/** 生成不冲突的物理名或文本名 */
export function uniqueName(existing: string[], base: string): string {
  if (!existing.includes(base)) return base
  let suffix = 2
  while (existing.includes(`${base}_${suffix}`)) suffix += 1
  return `${base}_${suffix}`
}

/** 组装节点公共部分：id、尺寸、字体、坐标、颜色与空连接容器 */
function nodeHeader(id: string, width: number, height: number, x: number, y: number, theme: NodeTheme): XmlElement[] {
  const color = createElement('color', [
    createLeaf('r', String(theme.color.r)),
    createLeaf('g', String(theme.color.g)),
    createLeaf('b', String(theme.color.b)),
  ])
  return [
    createLeaf('id', id),
    createLeaf('height', String(height)),
    createLeaf('width', String(width)),
    createLeaf('font_name', theme.fontName),
    createLeaf('font_size', theme.fontSize),
    createLeaf('x', String(Math.round(x))),
    createLeaf('y', String(Math.round(y))),
    color,
    createElement('connections'),
  ]
}

/** 构建表节点，字段与索引容器保持空结构 */
function buildTable(id: string, options: CreateNodeOptions, theme: NodeTheme, physicalName: string): XmlElement {
  return createElement('table', [
    ...nodeHeader(id, 320, 62, options.x, options.y, theme),
    createLeaf('physical_name', physicalName),
    createLeaf('logical_name', options.logicalName || '新表'),
    createLeaf('description', ''),
    createLeaf('constraint', ''),
    createLeaf('primary_key_name', ''),
    createLeaf('option', ''),
    createElement('columns'),
    createElement('indexes'),
    createElement('complex_unique_key_list'),
    createElement('table_properties', [createLeaf('schema', '')]),
  ])
}

/** 构建视图节点，包含空 SQL 和空字段列表 */
function buildView(id: string, options: CreateNodeOptions, theme: NodeTheme, physicalName: string): XmlElement {
  return createElement('view', [
    ...nodeHeader(id, 320, 62, options.x, options.y, theme),
    createLeaf('physical_name', physicalName),
    createLeaf('logical_name', options.logicalName || '新视图'),
    createLeaf('description', ''),
    createLeaf('sql', ''),
    createElement('columns'),
    createElement('view_properties', [createLeaf('schema', '')]),
  ])
}

/** 构建备注节点 */
function buildNote(id: string, options: CreateNodeOptions, theme: NodeTheme, text: string): XmlElement {
  return createElement('note', [...nodeHeader(id, 180, 80, options.x, options.y, theme), createLeaf('text', text)])
}

/**
 * 在画布坐标处新建节点并追加到 contents。
 * 返回新节点 id；id 分配与名称去重都在写入前完成。
 */
export function createCanvasNode(model: DiagramModel, options: CreateNodeOptions): CreatedNode {
  if (!Number.isFinite(options.x) || !Number.isFinite(options.y)) {
    throw new Error('新建位置无效')
  }
  const id = nextObjectId(model)
  const theme = resolveTheme(model, options.kind, options.templateId)
  let element: XmlElement
  if (options.kind === 'table') {
    const physicalName = uniqueName(
      model.tables.map((table) => table.physicalName),
      options.physicalName || 'new_table',
    )
    element = buildTable(id, options, theme, physicalName)
  } else if (options.kind === 'view') {
    const physicalName = uniqueName(
      model.views.map((view) => view.physicalName),
      options.physicalName || 'new_view',
    )
    element = buildView(id, options, theme, physicalName)
  } else {
    element = buildNote(id, options, theme, options.text || '备注')
  }

  const contents = ensureChild(model.source, 'contents')
  element.parent = contents
  contents.children.push(element)
  return { id, kind: options.kind }
}
