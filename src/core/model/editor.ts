/**
 * 领域模型编辑操作。
 *
 * 所有修改都直接回写模型对象的 source XML 节点，调用方随后重新投影，
 * 从而保留未建模字段，并让 XML 树继续作为文档的唯一数据源。
 */
import { childText, setChildText, type XmlElement } from '../xml/types'
import type { DiagramModel } from './types'

/** ERMaster 用 null 文本表示空的可选数值或引用 */
const NULLABLE_FIELDS = new Set(['length', 'decimal', 'array_dimension', 'referenced_column', 'referenced_complex_unique_key'])

/** 新增叶子字段时的 canonical 顺序；已有节点不会因编辑而移动 */
const FIELD_ORDERS: Record<string, string[]> = {
  normal_column: [
    'word_id', 'id', 'referenced_column', 'relation', 'description', 'unique_key_name',
    'logical_name', 'physical_name', 'type', 'length', 'decimal', 'constraint', 'default_value',
    'auto_increment', 'foreign_key', 'not_null', 'primary_key', 'unique_key', 'character_set',
    'collation', 'sequence', 'auto_increment_setting',
  ],
  word: [
    'id', 'length', 'decimal', 'array', 'array_dimension', 'unsigned', 'zerofill', 'binary',
    'args', 'char_semantics', 'description', 'logical_name', 'physical_name', 'type',
  ],
  column_group: ['id', 'group_name', 'columns'],
  inidex: ['full_text', 'non_unique', 'name', 'type', 'description', 'columns'],
  index: ['full_text', 'non_unique', 'name', 'type', 'description', 'columns'],
  column: ['id', 'desc'],
  sequence: [
    'name', 'schema', 'increment', 'min_value', 'max_value', 'start', 'cache', 'nocache',
    'cycle', 'order', 'description', 'data_type', 'decimal_size',
  ],
  relation: [
    'id', 'source', 'target', 'source_xp', 'source_yp', 'target_xp', 'target_yp', 'color',
    'child_cardinality', 'parent_cardinality', 'reference_for_pk', 'name', 'on_delete_action',
    'on_update_action', 'referenced_column', 'referenced_complex_unique_key', 'bendpoint',
  ],
  table_properties: ['schema', 'without_oids'],
  color: ['r', 'g', 'b'],
}

/** 单个 XML 属性修改选项 */
export interface ElementFieldOptions {
  /** 空字符串是否写成 ERMaster 的 null 文本 */
  emptyAsNull?: boolean
}

/**
 * 回写任意已建模对象的 source 叶子字段。
 * 该通用入口使面板可以覆盖全部持久化属性，同时保留未知容器和字段。
 * 返回是否实际修改；重复提交相同值不会污染撤销历史。
 */
export function writeElementField(
  element: XmlElement,
  name: string,
  value: string | boolean | number,
  options: ElementFieldOptions = {},
): boolean {
  const emptyAsNull = options.emptyAsNull ?? NULLABLE_FIELDS.has(name)
  const normalized = String(value)
  const next = normalized === '' && emptyAsNull ? 'null' : normalized
  if (childText(element, name) === next) return false
  setChildText(element, name, next, FIELD_ORDERS[element.name])
  return true
}

/** 一次节点坐标修改 */
export interface NodePosition {
  id: string
  x: number
  y: number
}

/**
 * 批量回写表、视图或备注的画布坐标。
 * 坐标按 ERMaster 的整数格式保存；返回实际发生变化的节点数量。
 */
export function writeNodePositions(model: DiagramModel, positions: NodePosition[]): number {
  const nodes = new Map(
    [...model.tables, ...model.views, ...model.notes].map((node) => [node.id, node]),
  )
  let changed = 0

  for (const position of positions) {
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
      throw new Error(`节点 ${position.id} 的坐标无效`)
    }
    const node = nodes.get(position.id)
    if (!node) continue
    const x = Math.round(position.x)
    const y = Math.round(position.y)
    if (node.x === x && node.y === y) continue
    setChildText(node.source, 'x', String(x))
    setChildText(node.source, 'y', String(y))
    changed += 1
  }

  return changed
}
