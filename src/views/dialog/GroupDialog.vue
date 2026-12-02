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

<!-- 列分组管理：维护组名、字段增删改和组内字段的原生拖拽排序 -->
<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import { createColumnDraft, type ColumnDraft, type ColumnGroupDraft } from '../../core/model/editor'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'
import ColumnDialog from './ColumnDialog.vue'

const props = defineProps<{
  draft: ColumnGroupDraft
  database: string
}>()

const emit = defineEmits<{
  close: []
  save: [draft: ColumnGroupDraft]
}>()

const store = useDiagramStore()
const draft = reactive<ColumnGroupDraft>({
  ...props.draft,
  columns: props.draft.columns.map((column) =>
    Object.assign({}, column, { autoIncrementSetting: { ...column.autoIncrementSetting } }),
  ),
})
const selectedColumnId = shallowRef('')
const editingColumnId = shallowRef('')
const validationError = shallowRef('')
const draggingIndex = shallowRef(-1)
const dragOverIndex = shallowRef(-1)
let newColumnSequence = 0

const editingColumn = computed(() => draft.columns.find((column) => column.id === editingColumnId.value))

/** 新增组字段只修改当前组草稿，真实 XML id 在最外层保存时分配 */
function addColumn(): void {
  const column = createColumnDraft()
  column.id = `__new_group__${++newColumnSequence}`
  column.columnGroupId = draft.id
  const suffix = draft.columns.length + 1
  column.physicalName = `new_column_${suffix}`
  column.logicalName = store.zh ? `新字段 ${suffix}` : `New column ${suffix}`
  draft.columns.push(column)
  selectedColumnId.value = column.id
  editingColumnId.value = column.id
}

/** 删除行内指定的组字段；关系依赖校验由最外层保存命令统一执行 */
function removeColumn(columnId: string): void {
  const index = draft.columns.findIndex((column) => column.id === columnId)
  if (index < 0) return
  draft.columns.splice(index, 1)
  if (selectedColumnId.value === columnId) selectedColumnId.value = ''
  if (editingColumnId.value === columnId) editingColumnId.value = ''
}

/** 字段子对话框返回后只替换本地草稿中的一项 */
function applyColumn(column: ColumnDraft): void {
  const index = draft.columns.findIndex((item) => item.id === column.id)
  if (index >= 0) draft.columns[index] = column
  editingColumnId.value = ''
}

/** 记录拖动的组字段 */
function startDrag(index: number, event: DragEvent): void {
  draggingIndex.value = index
  dragOverIndex.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

/** 拖到目标字段前插入，保持一次拖放对应一个确定顺序 */
function dropColumn(targetIndex: number, event: DragEvent): void {
  event.preventDefault()
  const sourceIndex = draggingIndex.value
  if (sourceIndex < 0 || sourceIndex === targetIndex) {
    endDrag()
    return
  }
  const [column] = draft.columns.splice(sourceIndex, 1)
  draft.columns.splice(sourceIndex < targetIndex ? targetIndex - 1 : targetIndex, 0, column)
  endDrag()
}

/** 清理拖放状态 */
function endDrag(): void {
  draggingIndex.value = -1
  dragOverIndex.value = -1
}

/** 返回独立组草稿，取消嵌套字段编辑不会污染外层草稿 */
function save(): void {
  if (draft.columns.some((column) => !column.physicalName.trim())) {
    validationError.value = store.zh ? '字段物理名不能为空' : 'Column physical names are required'
    return
  }
  validationError.value = ''
  emit('save', {
    ...draft,
    columns: draft.columns.map((column) =>
      Object.assign({}, column, { autoIncrementSetting: { ...column.autoIncrementSetting } }),
    ),
  })
}
</script>

<template>
  <AppDialog
    :title="`${store.zh ? '组管理' : 'Column group'}：${draft.groupName || draft.id}`"
    width="980px"
    @close="emit('close')"
  >
    <div class="group-dialog__name">
      <label class="group-dialog__field">
        <span>{{ store.zh ? '组名' : 'Group name' }}</span>
        <input v-model="draft.groupName" class="input" type="text" />
      </label>
      <span class="muted">
        {{ store.zh ? '修改会影响所有引用此组的表。' : 'Changes affect every table referencing this group.' }}
      </span>
    </div>

    <div class="group-dialog__toolbar">
      <strong>{{ store.zh ? '组字段' : 'Group columns' }}（{{ draft.columns.length }}）</strong>
      <span class="group-dialog__spacer"></span>
      <button class="button" type="button" @click="addColumn">{{ store.zh ? '添加字段' : 'Add column' }}</button>
    </div>

    <div class="group-dialog__table-wrap">
      <table class="group-dialog__grid">
        <thead>
          <tr>
            <th></th>
            <th>#</th>
            <th>{{ store.zh ? '逻辑名 / 物理名' : 'Logical / physical' }}</th>
            <th>{{ store.zh ? '类型' : 'Type' }}</th>
            <th>PK</th>
            <th>NN</th>
            <th>UQ</th>
            <th>FK</th>
            <th class="group-dialog__actions">{{ store.zh ? '操作' : 'Actions' }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(column, index) in draft.columns"
            :key="column.id"
            draggable="true"
            :class="{
              'group-dialog__row--selected': selectedColumnId === column.id,
              'group-dialog__row--over': dragOverIndex === index && draggingIndex !== index,
            }"
            @click="selectedColumnId = column.id"
            @dblclick="editingColumnId = column.id"
            @dragstart="startDrag(index, $event)"
            @dragenter.prevent="dragOverIndex = index"
            @dragover.prevent
            @drop="dropColumn(index, $event)"
            @dragend="endDrag"
          >
            <td class="group-dialog__drag" :title="store.zh ? '拖拽排序' : 'Drag to reorder'">⋮⋮</td>
            <td>{{ index + 1 }}</td>
            <td>
              <span>{{ column.logicalName || column.physicalName }}</span>
              <span v-if="column.logicalName && column.physicalName" class="muted">/ {{ column.physicalName }}</span>
            </td>
            <td class="mono">{{ column.typeId }}</td>
            <td>{{ column.primaryKey ? '✓' : '' }}</td>
            <td>{{ column.notNull ? '✓' : '' }}</td>
            <td>{{ column.uniqueKey ? '✓' : '' }}</td>
            <td>{{ column.foreignKey ? '✓' : '' }}</td>
            <td class="group-dialog__actions">
              <button
                class="group-dialog__link"
                type="button"
                @pointerdown.stop
                @click.stop="editingColumnId = column.id"
              >
                {{ store.zh ? '编辑' : 'Edit' }}
              </button>
              <button
                class="group-dialog__link group-dialog__link--danger"
                type="button"
                @pointerdown.stop
                @click.stop="removeColumn(column.id)"
              >
                {{ store.zh ? '删除' : 'Delete' }}
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="draft.columns.length === 0" class="group-dialog__empty">
        {{ store.zh ? '暂无字段，点击“添加字段”创建。' : 'No columns. Use Add column to create one.' }}
      </div>
    </div>
    <p class="muted">
      {{
        store.zh
          ? '双击字段编辑；拖动行可调整组内字段顺序。'
          : 'Double-click to edit. Drag rows to reorder group columns.'
      }}
    </p>
    <p v-if="validationError || store.error" class="group-dialog__error">{{ validationError || store.error }}</p>

    <ColumnDialog
      v-if="editingColumn"
      :key="editingColumn.id"
      :draft="editingColumn"
      :database="database"
      shared
      @close="editingColumnId = ''"
      @save="applyColumn"
    />

    <template #footer>
      <button class="button" type="button" @click="emit('close')">{{ store.zh ? '取消' : 'Cancel' }}</button>
      <button class="button button--primary" type="button" @click="save">{{ store.zh ? '确定' : 'OK' }}</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.group-dialog__name {
  display: flex;
  align-items: flex-end;
  gap: 16px;
  margin-bottom: 16px;
}

.group-dialog__field {
  display: flex;
  flex: 0 1 360px;
  flex-direction: column;
  gap: 5px;
}

.group-dialog__field > span {
  color: var(--muted);
  font-size: 11px;
}

.group-dialog__toolbar {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;
}

.group-dialog__spacer {
  flex: 1;
}

.group-dialog__table-wrap {
  max-height: 440px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 6px;
}

.group-dialog__grid {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.group-dialog__grid th,
.group-dialog__grid td {
  padding: 6px 9px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  white-space: nowrap;
}

.group-dialog__grid th {
  position: sticky;
  z-index: 1;
  top: 0;
  background: var(--panel);
}

/* 行内操作列：文字按钮，不影响拖拽排序 */
.group-dialog__actions {
  text-align: left;
}

/* 表头与行内按钮文字左对齐：单元格内边距 9px + 按钮内边距 6px */
.group-dialog__grid th.group-dialog__actions {
  padding-left: 15px;
  text-align: left;
}

.group-dialog__link {
  padding: 2px 6px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
}

.group-dialog__link:hover {
  background: var(--active);
}

.group-dialog__link--danger {
  color: var(--danger, #d14343);
}

.group-dialog__grid tbody tr {
  cursor: grab;
}

.group-dialog__grid tbody tr:hover {
  background: var(--hover);
}

.group-dialog__row--selected td {
  background: var(--active);
}

.group-dialog__row--over td {
  border-top: 2px solid var(--accent);
}

.group-dialog__drag {
  width: 24px;
  color: var(--muted);
  cursor: grab;
  user-select: none;
}

.group-dialog__empty {
  padding: 32px;
  color: var(--muted);
  text-align: center;
}

.group-dialog__error {
  margin: 12px 0 0;
  color: var(--danger);
  font-size: 12px;
}

.mono {
  font-family: var(--mono);
}

@media (max-width: 680px) {
  .group-dialog__name {
    align-items: stretch;
    flex-direction: column;
  }
}
</style>
