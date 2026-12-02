<!--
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
-->

<!--
  左侧对象树：表、视图、词典、序列、注释、关系。
  支持按物理名/逻辑名搜索，单击选中，双击在弹窗中编辑。
-->
<script setup lang="ts">
import { computed } from 'vue'
import { useDiagramStore, type ObjectSelectionKind, type Selection } from '../../stores/diagram'

const emit = defineEmits<{
  open: [selection: Selection]
}>()

const store = useDiagramStore()

/** 树条目保存稳定 id，搜索过滤和增删后仍能定位原对象 */
interface TreeEntry {
  id: string
  primary: string
  secondary: string
}

/** 树分组 */
interface TreeSection {
  kind: ObjectSelectionKind
  label: string
  entries: TreeEntry[]
  total: number
}

/** 把带物理名/逻辑名的对象转换为树条目 */
function toEntry(item: { id: string; physicalName: string; logicalName: string }): TreeEntry {
  return {
    id: item.id,
    primary: item.logicalName || item.physicalName || '(未命名)',
    secondary: item.logicalName && item.physicalName ? item.physicalName : '',
  }
}

/** 分组定义，数量为零的分组不显示 */
const groups = computed<TreeSection[]>(() => {
  const model = store.model
  if (!model) return []
  const sections: TreeSection[] = [
    {
      kind: 'table',
      label: store.zh ? '表' : 'Tables',
      entries: store.filteredTables.map(toEntry),
      total: model.tables.length,
    },
    {
      kind: 'view',
      label: store.zh ? '视图' : 'Views',
      entries: store.filteredViews.map(toEntry),
      total: model.views.length,
    },
    {
      kind: 'word',
      label: store.zh ? '词典' : 'Words',
      entries: store.filteredWords.map(toEntry),
      total: model.words.length,
    },
    {
      kind: 'columnGroup',
      label: store.zh ? '列分组' : 'Column groups',
      entries: model.columnGroups.map((item) => ({
        id: item.id,
        primary: item.groupName || '(未命名)',
        secondary: store.zh ? `${item.columns.length} 个共享列` : `${item.columns.length} shared columns`,
      })),
      total: model.columnGroups.length,
    },
    {
      kind: 'sequence',
      label: store.zh ? '序列' : 'Sequences',
      entries: model.sequences.map((item) => ({
        id: item.id,
        primary: item.name || '(未命名)',
        secondary: item.schema,
      })),
      total: model.sequences.length,
    },
    {
      kind: 'note',
      label: store.zh ? '注释' : 'Notes',
      entries: model.notes.map((item) => ({
        id: item.id,
        primary: item.text.split('\n')[0] || '(空注释)',
        secondary: '',
      })),
      total: model.notes.length,
    },
  ]
  return sections.filter((section) => section.total > 0)
})

/** 判断是否为当前选中项 */
function isActive(kind: ObjectSelectionKind, id: string): boolean {
  return store.selection.kind === kind && store.selection.id === id
}
</script>

<template>
  <div class="tree">
    <div class="tree__search">
      <input
        v-model="store.keyword"
        class="input"
        type="search"
        :placeholder="store.zh ? '搜索表 / 视图 / 词典' : 'Search objects'"
      />
    </div>

    <div class="tree__body">
      <section v-for="group in groups" :key="group.kind" class="tree__group">
        <header class="tree__group-title">
          <span>{{ group.label }}</span>
          <span class="muted">{{ group.entries.length }} / {{ group.total }}</span>
        </header>
        <ul>
          <li v-for="entry in group.entries" :key="entry.id">
            <button
              class="tree__item"
              :class="{ 'tree__item--active': isActive(group.kind, entry.id) }"
              type="button"
              @click="store.select({ kind: group.kind, id: entry.id })"
              @dblclick="emit('open', { kind: group.kind, id: entry.id })"
            >
              <span class="tree__name" :title="entry.secondary">{{ entry.primary }}</span>
              <span v-if="entry.secondary" class="tree__sub">{{ entry.secondary }}</span>
            </button>
          </li>
        </ul>
      </section>

      <section v-if="store.model && store.model.relations.length > 0" class="tree__group">
        <header class="tree__group-title">
          <span>{{ store.zh ? '关系' : 'Relations' }}</span>
          <span class="muted">{{ store.model.relations.length }}</span>
        </header>
        <ul>
          <li v-for="relation in store.model.relations" :key="relation.id">
            <button
              class="tree__item"
              :class="{ 'tree__item--active': isActive('relation', relation.id) }"
              type="button"
              @click="store.select({ kind: 'relation', id: relation.id })"
              @dblclick="emit('open', { kind: 'relation', id: relation.id })"
            >
              <span class="tree__name">{{ relation.name || `${relation.sourceTable} → ${relation.targetTable}` }}</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.tree {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: 100%;
}

.tree__search {
  padding: 8px;
  border-bottom: 1px solid var(--border);
}

.tree__body {
  flex: 1;
  overflow: auto;
  padding-bottom: 16px;
}

.tree__group-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px 4px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--muted);
  position: sticky;
  top: 0;
  background: var(--panel);
}

.tree__group ul {
  list-style: none;
  margin: 0;
  padding: 0;
}

.tree__item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  width: 100%;
  border: 0;
  border-left: 2px solid transparent;
  background: transparent;
  color: inherit;
  text-align: left;
  padding: 5px 12px;
  cursor: pointer;
  font: inherit;
}

.tree__item:hover {
  background: var(--hover);
}

.tree__item--active {
  background: var(--active);
  border-left-color: var(--accent);
}

.tree__name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree__sub {
  font-size: 11px;
  color: var(--muted);
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
