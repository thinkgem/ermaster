<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 表编辑对话框：按 Java 版顺序提供属性、描述、组合唯一键、约束、索引和高级页签 -->
<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import {
  createColumnDraft,
  toTableDraft,
  type ColumnDraft,
  type TableDraft,
} from '../core/model/editor'
import type { TableModel } from '../core/model/types'
import { useDiagramStore } from '../stores/diagram'
import AppDialog from './AppDialog.vue'
import ColumnDialog from './ColumnDialog.vue'

const props = defineProps<{
  table: TableModel
  database: string
}>()

const emit = defineEmits<{
  close: []
  save: [draft: TableDraft]
}>()

const store = useDiagramStore()
const draft = reactive<TableDraft>(toTableDraft(props.table))
const tab = shallowRef<'properties' | 'description' | 'unique' | 'constraint' | 'indexes' | 'advanced'>('properties')
const selectedColumnId = shallowRef('')
const editingColumnId = shallowRef('')
const validationError = shallowRef('')
let newColumnSequence = 0

const tabs = computed(() => [
  { id: 'properties' as const, label: store.zh ? '属性' : 'Properties' },
  { id: 'description' as const, label: store.zh ? '描述' : 'Description' },
  { id: 'unique' as const, label: store.zh ? '组合唯一键' : 'Complex unique keys' },
  { id: 'constraint' as const, label: store.zh ? '约束' : 'Constraints' },
  { id: 'indexes' as const, label: store.zh ? '索引' : 'Indexes' },
  { id: 'advanced' as const, label: store.zh ? '高级' : 'Advanced' },
])

const selectedColumn = computed(() => draft.columns.find((column) => column.id === selectedColumnId.value))
const editingColumn = computed(() => draft.columns.find((column) => column.id === editingColumnId.value))

/** 新增字段只进入本地草稿，使用临时 key 保证列表稳定 */
function addColumn(): void {
  const column = createColumnDraft()
  column.id = `__new__${++newColumnSequence}`
  const suffix = draft.columns.length + 1
  column.physicalName = `new_column_${suffix}`
  column.logicalName = store.zh ? `新字段 ${suffix}` : `New column ${suffix}`
  draft.columns.push(column)
  selectedColumnId.value = column.id
  editingColumnId.value = column.id
}

/** 删除普通字段并同步移除索引/唯一键成员；共享分组字段禁止从单表删除 */
function removeSelectedColumn(): void {
  const column = selectedColumn.value
  if (!column || column.columnGroupId) return
  draft.columns.splice(draft.columns.indexOf(column), 1)
  for (const index of draft.indexes) {
    index.columns = index.columns.filter((item) => item.columnId !== column.id)
  }
  for (const key of draft.complexUniqueKeys) {
    key.columnIds = key.columnIds.filter((id) => id !== column.id)
  }
  selectedColumnId.value = ''
  if (editingColumnId.value === column.id) editingColumnId.value = ''
}

/** 字段子对话框只返回草稿，由表对话框合并后统一提交 */
function applyColumn(column: ColumnDraft): void {
  const index = draft.columns.findIndex((item) => item.id === column.id)
  if (index >= 0) draft.columns[index] = column
  editingColumnId.value = ''
}

/** 切换索引成员列 */
function toggleIndexColumn(indexPosition: number, columnId: string, checked: boolean): void {
  const index = draft.indexes[indexPosition]
  if (!index) return
  const existing = index.columns.some((column) => column.columnId === columnId)
  if (checked && !existing) {
    const column = draft.columns.find((item) => item.id === columnId)
    index.columns.push({ columnId, columnName: column?.physicalName ?? columnId, desc: false })
  } else if (!checked) {
    index.columns = index.columns.filter((column) => column.columnId !== columnId)
  }
}

/** 修改索引成员的 DESC 标记，避免在模板中进行可空查找 */
function updateIndexColumnDesc(indexPosition: number, columnId: string, desc: boolean): void {
  const column = draft.indexes[indexPosition]?.columns.find((item) => item.columnId === columnId)
  if (column) column.desc = desc
}

/** 切换组合唯一键成员列 */
function toggleUniqueColumn(keyPosition: number, columnId: string, checked: boolean): void {
  const key = draft.complexUniqueKeys[keyPosition]
  if (!key) return
  if (checked && !key.columnIds.includes(columnId)) key.columnIds.push(columnId)
  if (!checked) key.columnIds = key.columnIds.filter((id) => id !== columnId)
}

/** 提交整张表草稿，关系依赖冲突由核心命令校验并保持弹窗打开 */
function save(): void {
  if (!draft.physicalName.trim()) {
    validationError.value = store.zh ? '表物理名不能为空' : 'Physical table name is required'
    tab.value = 'properties'
    return
  }
  if (draft.columns.some((column) => !column.physicalName.trim())) {
    validationError.value = store.zh ? '字段物理名不能为空' : 'Column physical names are required'
    tab.value = 'properties'
    return
  }
  validationError.value = ''
  emit('save', draft)
}
</script>

<template>
  <AppDialog
    :title="`${store.zh ? '表编辑' : 'Edit table'}：${table.logicalName || table.physicalName}`"
    width="1080px"
    @close="emit('close')"
  >
    <div class="table-dialog__tabs" role="tablist">
      <button
        v-for="item in tabs"
        :key="item.id"
        class="button"
        :class="{ 'button--primary': tab === item.id }"
        type="button"
        @click="tab = item.id"
      >{{ item.label }}</button>
    </div>

    <section v-if="tab === 'properties'">
      <div class="table-dialog__names">
        <label class="table-dialog__field"><span>{{ store.zh ? '物理名' : 'Physical name' }}</span><input v-model="draft.physicalName" class="input" /></label>
        <label class="table-dialog__field"><span>{{ store.zh ? '逻辑名' : 'Logical name' }}</span><input v-model="draft.logicalName" class="input" /></label>
      </div>
      <div class="table-dialog__columns-toolbar">
        <strong>{{ store.zh ? '字段' : 'Columns' }}（{{ draft.columns.length }}）</strong>
        <span class="table-dialog__spacer"></span>
        <button class="button" type="button" @click="addColumn">{{ store.zh ? '新增字段' : 'Add column' }}</button>
        <button class="button" type="button" :disabled="!selectedColumn" @click="editingColumnId = selectedColumnId">{{ store.zh ? '编辑' : 'Edit' }}</button>
        <button class="button" type="button" :disabled="!selectedColumn || Boolean(selectedColumn.columnGroupId)" @click="removeSelectedColumn">{{ store.zh ? '删除字段' : 'Delete column' }}</button>
      </div>
      <div class="table-dialog__table-wrap">
        <table class="table-dialog__grid">
          <thead><tr><th>#</th><th>{{ store.zh ? '逻辑名' : 'Logical' }}</th><th>{{ store.zh ? '物理名' : 'Physical' }}</th><th>{{ store.zh ? '类型' : 'Type' }}</th><th>PK</th><th>NN</th><th>UQ</th><th>FK</th><th>{{ store.zh ? '词典' : 'Word' }}</th></tr></thead>
          <tbody>
            <tr
              v-for="(column, index) in draft.columns"
              :key="`${column.columnGroupId}:${column.id}`"
              :class="{ 'table-dialog__row--selected': selectedColumnId === column.id }"
              @click="selectedColumnId = column.id"
              @dblclick="editingColumnId = column.id"
            >
              <td>{{ index + 1 }}</td>
              <td>{{ column.logicalName }} <span v-if="column.columnGroupId" class="table-dialog__badge">{{ store.zh ? '共享' : 'Shared' }}</span></td>
              <td class="mono">{{ column.physicalName }}</td>
              <td class="mono">{{ column.typeId }}</td>
              <td>{{ column.primaryKey ? '✓' : '' }}</td><td>{{ column.notNull ? '✓' : '' }}</td>
              <td>{{ column.uniqueKey ? '✓' : '' }}</td><td>{{ column.foreignKey ? '✓' : '' }}</td>
              <td>{{ column.wordId || (column.foreignKey ? '—' : (store.zh ? '新建' : 'New')) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="muted">{{ store.zh ? '单击选中字段，双击编辑。共享字段只能编辑全局定义，不能从当前表删除。' : 'Click to select and double-click to edit. Shared columns cannot be removed from one table.' }}</p>
    </section>

    <section v-else-if="tab === 'description'">
      <label class="table-dialog__field"><span>{{ store.zh ? '表描述' : 'Table description' }}</span><textarea v-model="draft.description" class="input table-dialog__textarea" rows="12"></textarea></label>
    </section>

    <section v-else-if="tab === 'unique'">
      <div v-if="draft.complexUniqueKeys.length === 0" class="table-dialog__empty">{{ store.zh ? '当前表没有组合唯一键。' : 'No complex unique keys.' }}</div>
      <fieldset v-for="(key, keyPosition) in draft.complexUniqueKeys" :key="`${key.uniqueKeyName}-${keyPosition}`" class="table-dialog__card">
        <label class="table-dialog__field"><span>{{ store.zh ? '唯一键名' : 'Unique key name' }}</span><input v-model="key.uniqueKeyName" class="input" /></label>
        <div class="table-dialog__members">
          <label v-for="column in draft.columns" :key="`${column.columnGroupId}:${column.id}`">
            <input type="checkbox" :checked="key.columnIds.includes(column.id)" @change="toggleUniqueColumn(keyPosition, column.id, ($event.target as HTMLInputElement).checked)" />
            {{ column.logicalName || column.physicalName }} <span class="mono">{{ column.physicalName }}</span>
          </label>
        </div>
      </fieldset>
    </section>

    <section v-else-if="tab === 'constraint'" class="table-dialog__form">
      <label class="table-dialog__field"><span>{{ store.zh ? '主键约束名' : 'Primary key constraint name' }}</span><input v-model="draft.primaryKeyName" class="input" /></label>
      <label class="table-dialog__field table-dialog__field--wide"><span>{{ store.zh ? '表约束' : 'Table constraint' }}</span><textarea v-model="draft.constraint" class="input" rows="10"></textarea></label>
    </section>

    <section v-else-if="tab === 'indexes'">
      <div v-if="draft.indexes.length === 0" class="table-dialog__empty">{{ store.zh ? '当前表没有索引。' : 'No indexes.' }}</div>
      <fieldset v-for="(index, indexPosition) in draft.indexes" :key="`${index.name}-${indexPosition}`" class="table-dialog__card">
        <div class="table-dialog__form">
          <label class="table-dialog__field"><span>{{ store.zh ? '索引名' : 'Index name' }}</span><input v-model="index.name" class="input" /></label>
          <label class="table-dialog__field"><span>{{ store.zh ? '类型' : 'Type' }}</span><input v-model="index.type" class="input" /></label>
          <label class="table-dialog__field table-dialog__field--wide"><span>{{ store.zh ? '描述' : 'Description' }}</span><input v-model="index.description" class="input" /></label>
          <div class="table-dialog__checks table-dialog__field--wide">
            <label><input v-model="index.nonUnique" type="checkbox" /> NON UNIQUE</label>
            <label><input v-model="index.fullText" type="checkbox" /> FULL TEXT</label>
          </div>
        </div>
        <div class="table-dialog__members">
          <div v-for="column in draft.columns" :key="`${column.columnGroupId}:${column.id}`" class="table-dialog__member-row">
            <label>
              <input type="checkbox" :checked="index.columns.some((item) => item.columnId === column.id)" @change="toggleIndexColumn(indexPosition, column.id, ($event.target as HTMLInputElement).checked)" />
              {{ column.logicalName || column.physicalName }} <span class="mono">{{ column.physicalName }}</span>
            </label>
            <label v-if="index.columns.some((item) => item.columnId === column.id)">
              <input type="checkbox" :checked="index.columns.find((item) => item.columnId === column.id)?.desc" @change="updateIndexColumnDesc(indexPosition, column.id, ($event.target as HTMLInputElement).checked)" /> DESC
            </label>
          </div>
        </div>
      </fieldset>
    </section>

    <section v-else class="table-dialog__form">
      <label class="table-dialog__field"><span>Schema</span><input v-model="draft.tableProperties.schema" class="input" /></label>
      <label class="table-dialog__field"><span>Tablespace ID</span><input v-model="draft.tableProperties.tablespaceId" class="input" /></label>
      <label class="table-dialog__field"><span>{{ store.zh ? '存储引擎' : 'Storage engine' }}</span><input v-model="draft.tableProperties.storageEngine" class="input" /></label>
      <label class="table-dialog__field"><span>{{ store.zh ? '字符集' : 'Character set' }}</span><input v-model="draft.tableProperties.characterSet" class="input" /></label>
      <label class="table-dialog__field"><span>{{ store.zh ? '排序规则' : 'Collation' }}</span><input v-model="draft.tableProperties.collation" class="input" /></label>
      <label class="table-dialog__field"><span>{{ store.zh ? '文本主键长度' : 'Text primary key length' }}</span><input v-model="draft.tableProperties.primaryKeyLengthOfText" class="input" type="number" min="0" /></label>
      <label class="table-dialog__field table-dialog__field--wide"><span>{{ store.zh ? '表 option' : 'Table option' }}</span><textarea v-model="draft.option" class="input" rows="4"></textarea></label>
      <label class="table-dialog__check"><input v-model="draft.tableProperties.withoutOids" type="checkbox" /> WITHOUT OIDS</label>
    </section>

    <p v-if="validationError || store.error" class="table-dialog__error">{{ validationError || store.error }}</p>

    <ColumnDialog
      v-if="editingColumn"
      :key="`${editingColumn.columnGroupId}:${editingColumn.id}`"
      :draft="editingColumn"
      :database="database"
      :shared="Boolean(editingColumn.columnGroupId)"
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
.table-dialog__tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 16px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--border);
}

.table-dialog__names,
.table-dialog__form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.table-dialog__names {
  margin-bottom: 16px;
}

.table-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.table-dialog__field > span {
  color: var(--muted);
  font-size: 11px;
}

.table-dialog__field--wide {
  grid-column: 1 / -1;
}

.table-dialog__textarea {
  min-height: 260px;
  resize: vertical;
}

.table-dialog__columns-toolbar {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;
}

.table-dialog__spacer {
  flex: 1;
}

.table-dialog__table-wrap {
  max-height: 420px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 5px;
}

.table-dialog__grid {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.table-dialog__grid th,
.table-dialog__grid td {
  padding: 6px 9px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  white-space: nowrap;
}

.table-dialog__grid th {
  position: sticky;
  z-index: 1;
  top: 0;
  background: var(--panel);
}

.table-dialog__grid tbody tr {
  cursor: default;
}

.table-dialog__grid tbody tr:hover {
  background: var(--hover);
}

.table-dialog__row--selected td {
  background: var(--active);
}

.table-dialog__badge {
  margin-left: 5px;
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--active);
  color: var(--accent);
  font-size: 10px;
}

.table-dialog__card {
  margin: 0 0 12px;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 5px;
}

.table-dialog__members {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 7px 12px;
  max-height: 220px;
  overflow: auto;
  margin-top: 12px;
}

.table-dialog__members label,
.table-dialog__check,
.table-dialog__checks label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}

.table-dialog__members input,
.table-dialog__check input,
.table-dialog__checks input {
  accent-color: var(--accent);
}

.table-dialog__member-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.table-dialog__checks {
  display: flex;
  gap: 18px;
}

.table-dialog__empty {
  padding: 40px;
  color: var(--muted);
  text-align: center;
}

.table-dialog__error {
  margin: 12px 0 0;
  color: var(--danger);
  font-size: 12px;
}

.mono {
  font-family: var(--mono);
}

textarea.input {
  resize: vertical;
}

@media (max-width: 680px) {
  .table-dialog__names,
  .table-dialog__form {
    grid-template-columns: 1fr;
  }

  .table-dialog__field--wide {
    grid-column: auto;
  }
}
</style>
