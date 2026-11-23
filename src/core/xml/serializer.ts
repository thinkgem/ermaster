/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/**
 * XML 序列化器，输出风格与 ERMaster 的 PersistentXmlImpl 完全一致：
 * - 每个元素独占一行，缩进为深度个制表符
 * - 叶子写作 <tag>text</tag>，空叶子写作 <tag></tag>
 * - 全文使用 \n 换行，末尾保留换行
 */
import { escapeXml } from './escape'
import type { XmlDocument, XmlElement } from './types'

/** 序列化整个文档 */
export function serializeXml(document: XmlDocument): string {
  return `${document.declaration}\n${serializeElement(document.root, 0)}`
}

/** 序列化单个元素及其子树 */
export function serializeElement(element: XmlElement, depth: number): string {
  const indent = element.indent ?? '\t'.repeat(depth)
  const attributes = Object.entries(element.attributes)
    .map(([key, value]) => ` ${key}="${escapeXml(value)}"`)
    .join('')

  // text 为 null 表示容器形态：即使没有子节点，也要输出成两行，
  // 与 ERMaster 对空集合（如 <categories>）的写法保持一致
  if (element.text !== null) {
    return `${indent}<${element.name}${attributes}>${escapeXml(element.text ?? '')}</${element.name}>\n`
  }

  let result = `${indent}<${element.name}${attributes}>\n`
  // 混合内容兜底：先输出文本，再输出子元素
  if (element.text) result += `${indent}\t${escapeXml(element.text)}\n`
  for (const child of element.children) result += serializeElement(child, depth + 1)
  result += `${indent}</${element.name}>\n`
  return result
}
