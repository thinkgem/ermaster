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

/** 关系线连接点分配：同一节点同一条边上的 source / target 线头必须一起散开 */
import { describe, expect, it } from 'vitest'
import { computeRelationOffsets, type NodeGeom } from '../src/core/model/relation-layout'
import type { RelationModel } from '../src/core/model/types'

/** 只包含布局计算需要的字段 */
function relation(id: string, sourceTableId: string, targetTableId: string): RelationModel {
  return { id, sourceTableId, targetTableId } as RelationModel
}

/** 节点几何：x/y 为左上角 */
function node(id: string, x: number, y: number, width = 100, height = 100): NodeGeom {
  return { id, x, y, width, height }
}

describe('computeRelationOffsets', () => {
  it('同一节点同一条边：source 与 target 线头合并居中散开', () => {
    const nodes = new Map([
      ['A', node('A', 0, 0)],
      ['B', node('B', 300, 0)],
      ['C', node('C', 300, 300)],
    ])
    // A→B、A→C 的 source 端，B→A 的 target 端，都落在 A 的右边
    const offsets = computeRelationOffsets(
      [relation('r1', 'A', 'B'), relation('r2', 'A', 'C'), relation('r3', 'B', 'A')],
      nodes,
    )

    const aRight = [
      offsets.get('r1')!.sourceSide === 'right' ? offsets.get('r1')!.sourceOffsetPct : null,
      offsets.get('r2')!.sourceOffsetPct,
      offsets.get('r3')!.targetOffsetPct,
    ]
    expect(offsets.get('r1')!.sourceSide).toBe('right')
    expect(offsets.get('r2')!.sourceSide).toBe('right')
    expect(offsets.get('r3')!.targetSide).toBe('right')
    // N=3 居中散开：25 / 50 / 75，互不重叠
    expect(aRight.toSorted((a, b) => a! - b!)).toEqual([25, 50, 75])
  })

  it('同一条边按对端节点位置排序，避免交叉', () => {
    const nodes = new Map([
      ['A', node('A', 0, 0)],
      ['UPPER', node('UPPER', 300, -200)],
      ['LOWER', node('LOWER', 300, 300)],
    ])
    const offsets = computeRelationOffsets([relation('upper', 'A', 'UPPER'), relation('lower', 'A', 'LOWER')], nodes)

    // 上方的对端应落在更小的百分比（左边越靠上）
    expect(offsets.get('upper')!.sourceOffsetPct).toBeLessThan(offsets.get('lower')!.sourceOffsetPct)
    expect(offsets.get('upper')!.targetSide).toBe('left')
  })

  it('不同节点互不影响，各自始终居中', () => {
    const nodes = new Map([
      ['A', node('A', 0, 0)],
      ['B', node('B', 300, 0)],
      ['C', node('C', -300, 300)],
    ])
    const offsets = computeRelationOffsets([relation('r1', 'A', 'B'), relation('r2', 'C', 'B')], nodes)

    // B 作为 target 收到两条线：33 / 67
    expect(offsets.get('r1')!.targetOffsetPct).toBeCloseTo(100 / 3, 6)
    expect(offsets.get('r2')!.targetOffsetPct).toBeCloseTo(200 / 3, 6)
  })
})
