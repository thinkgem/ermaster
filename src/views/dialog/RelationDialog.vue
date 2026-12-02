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

<!-- 关系新增与编辑：选择父子表、引用项、基数和参照操作，保存时统一维护外键 -->
<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import {
  createRelationDraft,
  relationForeignKeyColumns,
  relationReferenceOptions,
  toRelationDraft,
  type RelationReferenceKind,
} from '../../core/model/relation-editor'
import type { ColumnModel, DiagramModel, RelationModel } from '../../core/model/types'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'
import SearchableSelect, { type SearchableOption } from '../components/SearchableSelect.vue'

const props = defineProps<{
  relation: RelationModel | null
  /** 新增关系时优先作为父表的 id，通常取画布当前选中的表 */
  sourceTableId?: string
}>()

const emit = defineEmits<{
  close: []
  save: [draft: ReturnType<typeof createRelationDraft>]
  delete: []
}>()

const store = useDiagramStore()
if (!store.model) throw new Error('尚未打开 ERM 模型')
const model: DiagramModel = store.model
const draft = reactive(
  props.relation ? toRelationDraft(model, props.relation) : createRelationDraft(model, props.sourceTableId),
)
const validationError = shallowRef('')

const tableOptions = computed<SearchableOption[]>(() =>
  (store.model?.tables ?? []).map((table) => ({
    value: table.id,
    label: `${table.logicalName || table.physicalName || '(未命名)'} / ${table.physicalName}`,
    keywords: table.description,
  })),
)

const references = computed(() => (store.model ? relationReferenceOptions(store.model, draft.sourceTableId) : []))

const referenceOptions = computed<SearchableOption[]>(() =>
  references.value.map((reference) => ({
    value: `${reference.kind}:${reference.id}`,
    label: reference.label,
    keywords: reference.columnIds.join(' '),
  })),
)

const referenceValue = computed({
  get: () => `${draft.referenceKind}:${draft.referenceId}`,
  set: (value: string) => selectReference(value),
})

interface ForeignKeyRow {
  index: number
  referenced: ColumnModel
}

/** 当前引用项展开为逐字段映射行，组合唯一键保持其字段顺序 */
const foreignKeyRows = computed<ForeignKeyRow[]>(() => {
  const source = store.model?.tables.find((table) => table.id === draft.sourceTableId)
  const reference = references.value.find((item) => item.kind === draft.referenceKind && item.id === draft.referenceId)
  if (!source || !reference) return []
  return reference.columnIds.flatMap((columnId, index) => {
    const referenced = source.columns.find((column) => column.id === columnId)
    return referenced ? [{ index, referenced }] : []
  })
})

/** 基数候选：父表 1 / 0..1，子表 1 / 0..1 / 1..n / 0..n；文件中的其他取值追加保留 */
function cardinalityOptions(values: string[], current: string): SearchableOption[] {
  const list = current && !values.includes(current) ? [...values, current] : values
  return list.map((value) => ({ value, label: value }))
}

/** 参照动作的中文说明，值仍是 SQL 标准动作 */
function zhReferentialAction(v: string): string {
  return (
    (
      {
        RESTRICT: '限制(RESTRICT)',
        CASCADE: '级联(CASCADE)',
        'NO ACTION': '无动作(NO ACTION)',
        'SET NULL': '置空(SET NULL)',
      } as Record<string, string>
    )[v] ?? v
  )
}

/** 参照动作：带中文说明，实际值仍是 SQL 标准动作，便于直接生成 DDL */
function actionOptions(current: string): SearchableOption[] {
  const values = ['RESTRICT', 'CASCADE', 'NO ACTION', 'SET NULL']
  if (current && !values.includes(current)) values.push(current)
  return values.map((value) => ({ value, label: store.zh ? zhReferentialAction(value) : value }))
}

/** 重新计算外键默认映射：当前关系中引用相同父字段的列优先复用，其余新建 */
function resetForeignKeys(): void {
  const target = store.model?.tables.find((table) => table.id === draft.targetTableId)
  const existing =
    props.relation && target?.id === props.relation.targetTableId
      ? target.columns.filter((column) => !column.columnGroupId && column.relationIds.includes(props.relation!.id))
      : []
  const reused = new Set<string>()
  draft.foreignKeyColumnIds = foreignKeyRows.value.map(({ referenced }) => {
    const match = existing.find(
      (column) => !reused.has(column.id) && column.referencedColumnIds.includes(referenced.id),
    )
    if (match) reused.add(match.id)
    return match?.id ?? ''
  })
}

/** 切换父表后必须重置引用项和外键映射，避免沿用另一张表的字段 id */
function sourceChanged(): void {
  const first = references.value[0]
  draft.referenceKind = first?.kind ?? 'primaryKey'
  draft.referenceId = first?.id ?? ''
  resetForeignKeys()
}

/** 将下拉框的组合值拆回引用类型和稳定 id */
function selectReference(value: string): void {
  const separator = value.indexOf(':')
  if (separator < 0) return
  const kind = value.slice(0, separator) as RelationReferenceKind
  const reference = references.value.find((item) => item.kind === kind && item.id === value.slice(separator + 1))
  if (!reference) return
  draft.referenceKind = reference.kind
  draft.referenceId = reference.id
  resetForeignKeys()
}

/** 普通字段和根引用兼容的已有外键均可选；同一字段不能映射到两个引用字段 */
function foreignKeyOptions(referencedColumnId: string, rowIndex: number): SearchableOption[] {
  const selectedElsewhere = new Set(draft.foreignKeyColumnIds.filter((_, index) => index !== rowIndex))
  return [
    { value: '', label: store.zh ? '新建外键字段（继承引用字段）' : 'Create a new foreign key column' },
    ...relationForeignKeyColumns(model, draft.targetTableId, referencedColumnId)
      .filter((column) => !selectedElsewhere.has(column.id))
      .map((column) => ({
        value: column.id,
        label: `${column.logicalName || column.physicalName || '(未命名)'} / ${column.physicalName}`,
        keywords: `${column.type} ${column.description}`,
      })),
  ]
}

/** 保存前校验基本引用，具体外键重绑由核心命令原子执行 */
function save(): void {
  if (!draft.sourceTableId || !draft.targetTableId) {
    validationError.value = store.zh ? '请选择父表和子表' : 'Select both parent and child tables'
    return
  }
  if (references.value.length === 0) {
    validationError.value = store.zh
      ? '父表没有可用于关系的主键、组合唯一键或唯一字段'
      : 'The parent table has no primary key, complex unique key, or unique column'
    return
  }
  const selected = draft.foreignKeyColumnIds.filter(Boolean)
  if (new Set(selected).size !== selected.length) {
    validationError.value = store.zh
      ? '每个引用字段必须选择不同的外键字段'
      : 'Each referenced column must use a different foreign key column'
    return
  }
  validationError.value = ''
  emit('save', { ...draft, foreignKeyColumnIds: [...draft.foreignKeyColumnIds] })
}
</script>

<template>
  <AppDialog
    :title="relation ? (store.zh ? '编辑关系' : 'Edit relation') : store.zh ? '新增关系' : 'New relation'"
    width="760px"
    :deletable="Boolean(relation)"
    :delete-title="store.zh ? '删除关系' : 'Delete relation'"
    @close="emit('close')"
    @delete="emit('delete')"
  >
    <div class="relation-dialog__form">
      <label class="relation-dialog__field relation-dialog__field--wide">
        <span>{{ store.zh ? '关系名' : 'Relation name' }}</span>
        <input v-model="draft.name" class="input" type="text" />
      </label>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '父表（被引用侧）' : 'Parent table (referenced)' }}</span>
        <SearchableSelect v-model="draft.sourceTableId" :options="tableOptions" @change="sourceChanged" />
      </label>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '子表（外键侧）' : 'Child table (foreign key)' }}</span>
        <SearchableSelect v-model="draft.targetTableId" :options="tableOptions" @change="resetForeignKeys" />
      </label>
      <label class="relation-dialog__field relation-dialog__field--wide">
        <span>{{ store.zh ? '引用项' : 'Reference' }}</span>
        <SearchableSelect v-model="referenceValue" :options="referenceOptions" />
        <small v-if="referenceOptions.length === 0" class="relation-dialog__warning">
          {{ store.zh ? '当前父表没有可用的引用项。' : 'No reference is available in the parent table.' }}
        </small>
      </label>
      <div v-if="foreignKeyRows.length > 0" class="relation-dialog__field relation-dialog__field--wide">
        <span>{{ store.zh ? '外键字段映射' : 'Foreign key columns' }}</span>
        <div v-for="row in foreignKeyRows" :key="row.referenced.id" class="relation-dialog__foreign-key">
          <span :title="row.referenced.physicalName">
            {{ row.referenced.logicalName || row.referenced.physicalName }} / {{ row.referenced.physicalName }}
          </span>
          <SearchableSelect
            v-model="draft.foreignKeyColumnIds[row.index]"
            :options="foreignKeyOptions(row.referenced.id, row.index)"
          />
        </div>
        <small class="muted">
          {{
            store.zh
              ? '每个引用字段可选择一个子表已有字段，或新建外键字段；同一子表字段不能重复选择。'
              : 'Map each referenced column to an existing child column or create a new one. Duplicate selections are not allowed.'
          }}
        </small>
      </div>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '父表基数' : 'Parent cardinality' }}</span>
        <SearchableSelect
          v-model="draft.parentCardinality"
          :options="cardinalityOptions(['1', '0..1'], draft.parentCardinality)"
        />
      </label>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '子表基数' : 'Child cardinality' }}</span>
        <SearchableSelect
          v-model="draft.childCardinality"
          :options="cardinalityOptions(['1', '0..1', '1..n', '0..n'], draft.childCardinality)"
        />
      </label>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '级联更新（ON UPDATE）' : 'On update' }}</span>
        <SearchableSelect v-model="draft.onUpdateAction" :options="actionOptions(draft.onUpdateAction)" />
      </label>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '级联删除（ON DELETE）' : 'On delete' }}</span>
        <SearchableSelect v-model="draft.onDeleteAction" :options="actionOptions(draft.onDeleteAction)" />
      </label>
    </div>
    <p class="muted">
      {{
        store.zh
          ? '更改父表、子表、引用项或外键映射会同步重绑外键；仅修改名称、基数或参照动作不会重建字段。'
          : 'Changing tables, references, or foreign key mappings rebinds foreign keys. Name, cardinality, and action changes keep existing columns.'
      }}
    </p>
    <p v-if="validationError || store.error" class="relation-dialog__error">{{ validationError || store.error }}</p>

    <template #footer>
      <button class="button" type="button" @click="emit('close')">{{ store.zh ? '取消' : 'Cancel' }}</button>
      <button class="button button--primary" type="button" @click="save">{{ store.zh ? '确定' : 'OK' }}</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.relation-dialog__form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px 16px;
  margin-bottom: 14px;
}

.relation-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.relation-dialog__field > span {
  color: var(--muted);
  font-size: 11px;
}

.relation-dialog__field--wide {
  grid-column: 1 / -1;
}

.relation-dialog__warning {
  color: var(--danger);
}

.relation-dialog__foreign-key {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  /* 与表单两列间距保持一致，避免上下两处竖向缝隙宽度不同 */
  gap: 14px 16px;
}

/* 左侧父表字段用只读框呈现，与右侧下拉框等宽同高，保证逐行对齐 */
.relation-dialog__foreign-key > span {
  display: flex;
  align-items: center;
  min-height: 33px;
  padding: 6px 8px;
  overflow: hidden;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--bg);
  color: var(--text);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.relation-dialog__error {
  margin: 12px 0 0;
  color: var(--danger);
  font-size: 12px;
}

@media (max-width: 640px) {
  .relation-dialog__form {
    grid-template-columns: 1fr;
  }

  .relation-dialog__field--wide {
    grid-column: auto;
  }

  .relation-dialog__foreign-key {
    grid-template-columns: 1fr;
    gap: 5px;
  }
}
</style>
