/** 画布组件之间传递的强类型数据，不包含可变的编辑器状态 */
import type { NoteModel, RelationModel, TableModel, ViewModel } from '../core/model/types'

/** 可显示在画布上的节点 */
export type CanvasItem = TableModel | ViewModel | NoteModel

/** 自定义节点数据 */
export interface CanvasNodeData extends Record<string, unknown> {
  item: CanvasItem
  kind: 'table' | 'view' | 'note'
  /** 在对应模型集合中的下标，用于同步属性面板选择集 */
  index: number
}

/** 自定义关系边数据 */
export interface RelationEdgeData extends Record<string, unknown> {
  relation: RelationModel
}
