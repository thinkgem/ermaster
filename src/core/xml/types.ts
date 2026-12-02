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
 * 通用 XML 文档树。
 *
 * 只保留元素结构，不保留属性（.erm 不使用属性），但解析器会保留属性以便
 * 兼容其他来源的文件。所有未知标签都会原样留在树中，保证写回时不丢数据。
 */

/** 元素节点：容器或叶子 */
export interface XmlElement {
  /** 标签名，如 diagram、word、normal_column */
  name: string
  /** 标签属性，.erm 通常为空 */
  attributes: Record<string, string>
  /** 叶子文本（已反转义）；容器节点为 null */
  text: string | null
  /** 子元素，保持原始顺序 */
  children: XmlElement[]
  /** 父节点引用，便于编辑时定位；序列化时不使用 */
  parent?: XmlElement
  /**
   * 原始前导空白（通常为制表符缩进）。
   * ERMaster 手工拼接 XML，个别字段的缩进与层级不一致，
   * 记录原始缩进才能保证写回后逐字节一致；新建元素不设置，按深度计算。
   */
  indent?: string
}

/** 完整文档 */
export interface XmlDocument {
  /** XML 声明，默认 <?xml version="1.0" encoding="UTF-8"?> */
  declaration: string
  /** 根元素 */
  root: XmlElement
}

/** 创建叶子元素 */
export function createLeaf(name: string, text = ''): XmlElement {
  return { name, attributes: {}, text, children: [] }
}

/** 创建容器元素 */
export function createElement(name: string, children: XmlElement[] = []): XmlElement {
  const element: XmlElement = { name, attributes: {}, text: null, children }
  for (const item of children) item.parent = element
  return element
}

/** 按标签名查找第一个子元素 */
export function child(element: XmlElement, name: string): XmlElement | undefined {
  return element.children.find((item) => item.name === name)
}

/** 按标签名查找全部子元素 */
export function childrenOf(element: XmlElement, name: string): XmlElement[] {
  return element.children.filter((item) => item.name === name)
}

/** 读取叶子文本，缺失时返回默认值 */
export function childText(element: XmlElement, name: string, fallback = ''): string {
  const target = child(element, name)
  return target?.text ?? fallback
}

/**
 * 写入叶子文本；不存在时按给定字段顺序插入，保持其它元素不变。
 * order 仅用于新增字段，已有字段的位置始终不变。
 */
export function setChildText(element: XmlElement, name: string, value: string, order?: string[]): void {
  const target = child(element, name)
  if (target) {
    target.text = value
    target.children = []
    return
  }
  const leaf = createLeaf(name, value)
  leaf.parent = element
  const fieldIndex = order?.indexOf(name) ?? -1
  const insertAt =
    fieldIndex < 0
      ? element.children.length
      : element.children.findIndex((item) => {
          const index = order?.indexOf(item.name) ?? -1
          return index > fieldIndex
        })
  element.children.splice(insertAt < 0 ? element.children.length : insertAt, 0, leaf)
  element.text = null
}
