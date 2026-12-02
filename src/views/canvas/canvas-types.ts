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

/** 画布组件之间传递的强类型数据，不包含可变的编辑器状态 */
import type { NoteModel, RelationModel, TableModel, ViewModel } from '../../core/model/types'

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
  sourceSide: 'top' | 'right' | 'bottom' | 'left'
  targetSide: 'top' | 'right' | 'bottom' | 'left'
  sourceOffsetPct: number // 0~100，沿 source 节点该方向的分布百分比（中心对称扩散）
  targetOffsetPct: number // 0~100，沿 target 节点该方向的分布百分比
}
