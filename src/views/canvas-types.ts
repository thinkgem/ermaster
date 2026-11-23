/**
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
 */

/** 画布组件之间传递的强类型数据，不包含可变的编辑器状态 */
import type { NoteModel, RelationModel, TableModel, ViewModel } from '../core/model/types'

/** 可显示在画布上的节点 */
export type CanvasItem = TableModel | ViewModel | NoteModel

/** 自定义节点数据 */
export interface CanvasNodeData extends Record<string, unknown> {
  item: CanvasItem
  kind: 'table' | 'view' | 'note'
}

/** 自定义关系边数据 */
export interface RelationEdgeData extends Record<string, unknown> {
  relation: RelationModel
}
