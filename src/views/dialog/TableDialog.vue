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

<!-- 表编辑对话框：按 Java 版顺序提供属性、描述、组合唯一键、约束、索引和高级页签 -->
<script setup lang="ts">
import { computed, reactive, ref, shallowRef, onBeforeUnmount } from 'vue'
import {
  createColumnDraft,
  createComplexUniqueKeyDraft,
  defaultIndexName,
  tableDraftColumns,
  toColumnGroupDraft,
  toTableDraft,
  type ColumnDraft,
  type ColumnGroupDraft,
  type IndexDraft,
  type TableDraft,
  type TableEntryDraft,
} from '../../core/model/editor'
import type { TableModel } from '../../core/model/types'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'
import CollapsibleCardHeader from '../components/CollapsibleCardHeader.vue'
import ColumnDialog from './ColumnDialog.vue'
import GroupDialog from './GroupDialog.vue'
import SearchableSelect, { type SearchableOption } from '../components/SearchableSelect.vue'
import TablePropertiesFields from '../components/TablePropertiesFields.vue'
import { ILLEGAL_PHYSICAL_NAME_PATTERN, RESERVED_PHYSICAL_NAMES } from '../../core/model/constants'

const props = defineProps<{
  table: TableModel
  database: string
}>()

const emit = defineEmits<{
  close: []
  save: [draft: TableDraft]
  delete: []
}>()

const store = useDiagramStore()
const draft = reactive<TableDraft>(toTableDraft(props.table, store.model?.columnGroups ?? []))
const tab = shallowRef<'properties' | 'description' | 'unique' | 'constraint' | 'indexes' | 'advanced'>('properties')
const selectedEntryIndex = shallowRef(-1)
const editingColumnId = shallowRef('')
const editingGroupId = shallowRef('')
const selectedGroupId = shallowRef('')
const validationError = shallowRef('')
const draggingIndex = shallowRef(-1)
const dragOverIndex = shallowRef(-1)
const dragActive = shallowRef(false)
const dragStartPos = ref<{ x: number; y: number } | null>(null)
const tableWrapRef = ref<HTMLElement | null>(null)
let newColumnSequence = 0

const tabs = computed(() => [
  { id: 'properties' as const, label: store.zh ? '属性' : 'Properties' },
  { id: 'description' as const, label: store.zh ? '描述' : 'Description' },
  { id: 'unique' as const, label: store.zh ? '组合唯一键' : 'Complex unique keys' },
  { id: 'constraint' as const, label: store.zh ? '约束' : 'Constraints' },
  { id: 'indexes' as const, label: store.zh ? '索引' : 'Indexes' },
  { id: 'advanced' as const, label: store.zh ? '高级' : 'Advanced' },
])

const allColumns = computed(() => tableDraftColumns(draft))
const editingColumn = computed(
  () =>
    draft.entries.flatMap((entry) =>
      entry.kind === 'column' && entry.column.id === editingColumnId.value ? [entry.column] : [],
    )[0],
)
const editingGroup = computed(() => draft.groups.find((group) => group.id === editingGroupId.value))
const availableGroupOptions = computed(() =>
  (store.model?.columnGroups ?? []).filter(
    (group) => !draft.entries.some((entry) => entry.kind === 'group' && entry.groupId === group.id),
  ),
)

/** 添加组下拉：首项表示不添加，其余为尚未引用的全局组 */
const groupOptions = computed<SearchableOption[]>(() => [
  { value: '', label: store.zh ? '选择要添加的组' : 'Select a group' },
  ...availableGroupOptions.value.map((group) => ({ value: group.id, label: group.groupName || group.id })),
])

/** 索引类型候选：与 ERMaster 各数据库实现一致，仅提供 BTREE；文件中的其他取值追加保留 */
const INDEX_TYPE_VALUES = ['BTREE']
function indexTypeOptions(current: string): SearchableOption[] {
  const values = current && !INDEX_TYPE_VALUES.includes(current) ? [current, ...INDEX_TYPE_VALUES] : INDEX_TYPE_VALUES
  return [
    { value: '', label: store.zh ? '（默认）' : '(Default)' },
    ...values.map((value) => ({ value, label: value })),
  ]
}

/** 取得表内引用的组草稿 */
function groupOf(entry: TableEntryDraft): ColumnGroupDraft | undefined {
  return entry.kind === 'group' ? draft.groups.find((group) => group.id === entry.groupId) : undefined
}

/** 普通字段和组字段在整张字段列表中的连续序号 */
function columnNumber(column: ColumnDraft): number {
  return allColumns.value.indexOf(column) + 1
}

/** 新增普通字段只进入本地草稿，使用临时 key 保证列表稳定 */
function addColumn(): void {
  const column = createColumnDraft()
  column.id = `__new__${++newColumnSequence}`
  const suffix = allColumns.value.length + 1
  column.physicalName = `new_column_${suffix}`
  column.logicalName = store.zh ? `新字段 ${suffix}` : `New column ${suffix}`
  draft.entries.push({ kind: 'column', column })
  selectedEntryIndex.value = draft.entries.length - 1
  editingColumnId.value = column.id
}

/** 添加全局组引用；删除后重新添加时保留尚未提交的组草稿 */
/** 添加全局组引用：必须先在左侧下拉中选择一个组 */
function addGroup(): void {
  const groupId = selectedGroupId.value
  if (!groupId) return
  const globalGroup = store.model?.columnGroups.find((group) => group.id === groupId)
  if (!globalGroup) return
  if (!draft.groups.some((group) => group.id === groupId)) {
    draft.groups.push(toColumnGroupDraft(globalGroup))
  }
  draft.entries.push({ kind: 'group', groupId })
  selectedEntryIndex.value = draft.entries.length - 1
  selectedGroupId.value = ''
  validationError.value = ''
}

/** 行内编辑：普通字段进入字段编辑，组进入完整组管理 */
function editEntry(index: number): void {
  const entry = draft.entries[index]
  if (!entry) return
  if (entry.kind === 'column') editingColumnId.value = entry.column.id
  else editingGroupId.value = entry.groupId
}

/** 删除普通字段会清理索引成员；删除组只移除当前表引用，不删除全局组 */
function removeEntry(index: number): void {
  const entry = draft.entries[index]
  if (!entry) return
  if (entry.kind === 'column') {
    const columnId = entry.column.id
    for (const tableIndex of draft.indexes) {
      tableIndex.columns = tableIndex.columns.filter((item) => item.columnId !== columnId)
    }
    for (const key of draft.complexUniqueKeys) {
      key.columnIds = key.columnIds.filter((id) => id !== columnId)
    }
    if (editingColumnId.value === columnId) editingColumnId.value = ''
  } else if (editingGroupId.value === entry.groupId) {
    editingGroupId.value = ''
  }
  draft.entries.splice(index, 1)
  selectedEntryIndex.value = -1
}

/** 字段子对话框只返回草稿，由表对话框合并后统一提交 */
function applyColumn(column: ColumnDraft): void {
  const entry = draft.entries.find((item) => item.kind === 'column' && item.column.id === column.id)
  if (entry?.kind === 'column') entry.column = column
  editingColumnId.value = ''
}

/** 组管理返回完整组草稿，仍由最外层表保存一次提交 */
function applyGroup(group: ColumnGroupDraft): void {
  const index = draft.groups.findIndex((item) => item.id === group.id)
  if (index >= 0) draft.groups[index] = group
  editingGroupId.value = ''
}

/** 开始拖动一个普通字段块或完整组块 */
/** pointerdown 在 entry 行上按下：记录起始位置，注册全局监听器 */
function onEntryPointerDown(index: number, event: PointerEvent): void {
  event.preventDefault()
  draggingIndex.value = index
  dragOverIndex.value = index
  dragStartPos.value = { x: event.clientX, y: event.clientY }
  dragActive.value = false
  document.addEventListener('pointermove', onGlobalPointerMove)
  document.addEventListener('pointerup', onGlobalPointerUp)
}

/** 全局 pointermove：移动超过 5px 阈值激活拖拽，然后根据 Y 坐标计算插入位置 */
function onGlobalPointerMove(event: PointerEvent): void {
  if (draggingIndex.value < 0) return
  // 判断是否真的进入拖拽（移动超过 5px 阈值）
  if (!dragActive.value && dragStartPos.value) {
    const dx = event.clientX - dragStartPos.value.x
    const dy = event.clientY - dragStartPos.value.y
    if (Math.hypot(dx, dy) < 5) return
    dragActive.value = true
  }
  if (!dragActive.value) return
  const wrap = tableWrapRef.value
  if (!wrap) return
  const wrapRect = wrap.getBoundingClientRect()
  const y = event.clientY - wrapRect.top + wrap.scrollTop // 加上滚动偏移
  if (y < 0) {
    dragOverIndex.value = draggingIndex.value
    return
  }
  // 遍历所有 entry 行，用 offsetTop/offsetHeight 计算
  const rows = wrap.querySelectorAll('.table-dialog__entry') as NodeListOf<HTMLElement>
  for (let i = 0; i < rows.length; i += 1) {
    const top = rows[i].offsetTop - wrap.scrollTop
    const h = rows[i].offsetHeight
    const localY = event.clientY - wrapRect.top
    if (localY < top + h / 2) {
      dragOverIndex.value = i
      return
    }
  }
  dragOverIndex.value = rows.length
}

/** 全局 pointerup：无论在哪里松手都清理；激活拖拽 + 在表格内才 drop */
function onGlobalPointerUp(event: PointerEvent): void {
  const sourceIndex = draggingIndex.value
  const targetIndex = dragOverIndex.value
  const wasActive = dragActive.value
  cleanupDragListeners()
  draggingIndex.value = -1
  dragOverIndex.value = -1
  dragStartPos.value = null
  dragActive.value = false
  if (!wasActive || sourceIndex < 0 || sourceIndex === targetIndex) return
  const wrap = tableWrapRef.value
  if (wrap) {
    const rect = wrap.getBoundingClientRect()
    if (event.clientY < rect.top || event.clientY > rect.bottom) return
  }
  dropEntryWithSource(sourceIndex, targetIndex)
}

/** 重排 entries 数组并更新选中状态 */
function dropEntryWithSource(sourceIndex: number, targetIndex: number): void {
  if (sourceIndex < 0 || sourceIndex === targetIndex) return
  const [entry] = draft.entries.splice(sourceIndex, 1)
  const insertAt =
    targetIndex === draft.entries.length
      ? draft.entries.length
      : sourceIndex < targetIndex
        ? targetIndex - 1
        : targetIndex
  draft.entries.splice(insertAt, 0, entry)
  selectedEntryIndex.value = -1
}

function cleanupDragListeners(): void {
  document.removeEventListener('pointermove', onGlobalPointerMove)
  document.removeEventListener('pointerup', onGlobalPointerUp)
}

onBeforeUnmount(cleanupDragListeners)

/** 切换索引成员列 */
function toggleIndexColumn(indexPosition: number, columnId: string, checked: boolean): void {
  const index = draft.indexes[indexPosition]
  if (!index) return
  const existing = index.columns.some((column) => column.columnId === columnId)
  if (checked && !existing) {
    const column = allColumns.value.find((item) => item.id === columnId)
    index.columns.push({ columnId, columnName: column?.physicalName ?? columnId, desc: false })
  } else if (!checked) {
    index.columns = index.columns.filter((column) => column.columnId !== columnId)
  }
}

/** 卡片折叠状态：索引与组合唯一键共用同一套 key 和逻辑 */
const expandedCards = shallowRef<Set<string>>(new Set())

/** 判断卡片是否展开 */
function isCardExpanded(key: string): boolean {
  return expandedCards.value.has(key)
}

/** 切换卡片展开/折叠 */
function toggleCard(key: string): void {
  const next = new Set(expandedCards.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  expandedCards.value = next
}

/** 展开卡片，新增条目后立即显示内容 */
function expandCard(key: string): void {
  const next = new Set(expandedCards.value)
  next.add(key)
  expandedCards.value = next
}

/** 索引卡片的稳定 key：已有索引用 origin，新增索引用位置 */
function indexCardKey(index: IndexDraft, position: number): string {
  return index.origin >= 0 ? `idx-${index.origin}` : `idx-new-${position}`
}

/** 组合唯一键卡片的稳定 key：已有键用 id，新增键用位置 */
function uniqueKeyCardKey(key: TableDraft['complexUniqueKeys'][number], position: number): string {
  return key.id ? `uk-${key.id}` : `uk-new-${position}`
}

/** 新增索引草稿：默认名称 idx_表名_序号，仅存在于本地，保存时统一创建 XML 节点 */
function addIndexDraft(): void {
  draft.indexes.push({
    origin: -1,
    name: defaultIndexName(
      draft.physicalName || props.table.physicalName,
      draft.indexes.map((index) => index.name),
    ),
    type: '',
    nonUnique: true,
    fullText: false,
    description: '',
    columns: [],
  })
  // 新增后自动展开，便于立即填写名称和字段
  expandCard(`idx-new-${draft.indexes.length - 1}`)
}

/** 删除索引草稿：已有索引在保存时整节点移除 */
function removeIndexDraft(indexPosition: number): void {
  draft.indexes.splice(indexPosition, 1)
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

/** 新增组合唯一键草稿，名称与成员列在保存前由用户在卡片内填写 */
function addUniqueKeyDraft(): void {
  draft.complexUniqueKeys.push(createComplexUniqueKeyDraft())
  // 新增后自动展开，便于立即填写名称和字段
  expandCard(`uk-new-${draft.complexUniqueKeys.length - 1}`)
}

/** 删除组合唯一键草稿；被关系引用的已有键会在保存时由核心命令阻止 */
function removeUniqueKeyDraft(keyPosition: number): void {
  draft.complexUniqueKeys.splice(keyPosition, 1)
}

/** 校验组合唯一键：至少选择一列，且不允许两组成员列完全相同的键 */
function validateUniqueKeys(): boolean {
  const signatures = new Set<string>()
  for (const key of draft.complexUniqueKeys) {
    if (key.columnIds.length === 0) {
      validationError.value = store.zh
        ? '组合唯一键至少要选择一个字段'
        : 'A complex unique key needs at least one column'
      tab.value = 'unique'
      return false
    }
    const signature = [...key.columnIds].toSorted().join(',')
    if (signatures.has(signature)) {
      validationError.value = store.zh ? '存在字段组合相同的组合唯一键' : 'Two complex unique keys use the same columns'
      tab.value = 'unique'
      return false
    }
    signatures.add(signature)
  }
  return true
}

/** 提交整张表草稿，关系依赖冲突由核心命令校验并保持弹窗打开 */
function save(): void {
  const zh = store.zh

  if (!draft.physicalName.trim()) {
    validationError.value = zh ? '表物理名不能为空' : 'Physical table name is required'
    tab.value = 'properties'
    return
  }
  if (allColumns.value.some((column) => !column.physicalName.trim())) {
    validationError.value = zh ? '字段物理名不能为空' : 'Column physical names are required'
    tab.value = 'properties'
    return
  }

  // P0-6：物理名校验（非法字符 + 保留字；重复名由核心命令写入时处理）
  {
    const illegalMsg = validatePhysicalName(draft.physicalName, '表')
    if (illegalMsg) {
      validationError.value = illegalMsg
      tab.value = 'properties'
      return
    }
    for (const column of allColumns.value) {
      const columnMsg = validatePhysicalName(column.physicalName, '字段')
      if (columnMsg) {
        validationError.value = columnMsg
        tab.value = 'properties'
        return
      }
    }
  }

  // P0-5：MySQL 数据库 + 文本类型主键 → 需要 primaryKeyLengthOfText（对齐 Java MySQLAdvancedComposite）
  if (isTextPkNeedingLength()) {
    validationError.value = zh
      ? '表中存在文本类型的主键列，需要在"高级"页签填写"文本主键长度"'
      : 'The table has a text-type primary key; fill in "Text PK length" in the Advanced tab'
    tab.value = 'advanced'
    return
  }

  if (!validateUniqueKeys()) return

  // P0-5 数值校验：文本主键长度必须是非负整数
  const pkLength = draft.tableProperties.primaryKeyLengthOfText.trim()
  if (pkLength && !/^\d+$/.test(pkLength)) {
    validationError.value = zh ? '文本主键长度必须是非负整数' : 'Text PK length must be a non-negative integer'
    tab.value = 'advanced'
    return
  }

  validationError.value = ''
  emit('save', draft)
}

/**
 * P0-6：校验物理名合法性。
 * 规则来自 constants.ts：只能含字母、数字、下划线（不能空格/特殊符号），且不能是方言保留字。
 * @returns 错误消息，校验通过返回空字符串
 */
function validatePhysicalName(name: string, kindLabel: string): string {
  const zh = store.zh
  const trimmed = name.trim()
  // 非法字符检测：空格、连字符、点、@、$、#、/、\ 等
  if (ILLEGAL_PHYSICAL_NAME_PATTERN.test(trimmed)) {
    return zh
      ? `${kindLabel}物理名 "${trimmed}" 包含非法字符（只允许字母、数字、下划线）`
      : `${kindLabel} physical name "${trimmed}" contains invalid characters (letters, digits, underscore only)`
  }
  // 保留字检测
  if (RESERVED_PHYSICAL_NAMES.has(trimmed.toLowerCase())) {
    return zh
      ? `${kindLabel}物理名 "${trimmed}" 是 SQL 保留字，请改名`
      : `${kindLabel} physical name "${trimmed}" is a SQL reserved word; please rename`
  }
  return ''
}

/**
 * P0-5 判断：当前表是否有文本类型的主键列，且没设置 primaryKeyLengthOfText。
 * Java 版逻辑等价：for each primaryKey → type.isFullTextIndexable() && !type.isNeedLength()。
 * Web 版简化：MySQL 数据库 + 主键列类型是文本类 + pkLengthOfText 为空或 0。
 * 用原始表 ColumnModel（有 typeName）而非 ColumnDraft（只有 typeId）。
 */
function isTextPkNeedingLength(): boolean {
  // 只有 MySQL 数据库才需要此校验（Java 版只在 MySQLAdvancedComposite 里实现）
  const db = (store.model?.database ?? store.database ?? '').toLowerCase()
  if (!db.includes('mysql')) return false

  // 文本类型关键字（覆盖 MySQL 主要文本类型）
  const textTypeKeywords = [
    'char',
    'varchar',
    'text',
    'tinytext',
    'mediumtext',
    'longtext',
    'blob',
    'tinyblob',
    'mediumblob',
    'longblob',
    'binary',
    'varbinary',
  ]
  const hasTextPk = props.table.columns.some((column) => {
    if (!column.primaryKey) return false
    // ColumnModel.type 是已渲染的完整类型，如 "varchar(255)"、"TEXT"
    const type = column.type.toLowerCase()
    return textTypeKeywords.some((keyword) => type.includes(keyword))
  })
  if (!hasTextPk) return false

  const pkLength = Number(draft.tableProperties.primaryKeyLengthOfText.trim())
  return !Number.isFinite(pkLength) || pkLength <= 0
}
</script>

<template>
  <AppDialog
    :title="`${store.zh ? '表编辑' : 'Edit table'}：${table.logicalName || table.physicalName}`"
    width="1080px"
    deletable
    :delete-title="store.zh ? '删除表' : 'Delete table'"
    @close="emit('close')"
    @delete="emit('delete')"
  >
    <div class="table-dialog__tabs" role="tablist">
      <button
        v-for="item in tabs"
        :key="item.id"
        class="button"
        :class="{ 'button--primary': tab === item.id }"
        type="button"
        @click="tab = item.id"
      >
        {{ item.label }}
      </button>
    </div>

    <section v-if="tab === 'properties'">
      <div class="table-dialog__names">
        <label class="table-dialog__field">
          <span>{{ store.zh ? '物理名' : 'Physical name' }}</span>
          <input v-model="draft.physicalName" class="input" />
        </label>
        <label class="table-dialog__field">
          <span>{{ store.zh ? '逻辑名' : 'Logical name' }}</span>
          <input v-model="draft.logicalName" class="input" />
        </label>
      </div>
      <div class="table-dialog__columns-toolbar">
        <strong>{{ store.zh ? '字段与组' : 'Columns and groups' }}（{{ allColumns.length }}）</strong>
        <span class="table-dialog__spacer"></span>
        <SearchableSelect
          v-model="selectedGroupId"
          class="table-dialog__group-select"
          :options="groupOptions"
          :disabled="availableGroupOptions.length === 0"
          :placeholder="store.zh ? '选择要添加的组' : 'Select a group'"
        />
        <button class="button" type="button" :disabled="!selectedGroupId" @click="addGroup">
          {{ store.zh ? '添加组' : 'Add group' }}
        </button>
        <button class="button" type="button" @click="addColumn">{{ store.zh ? '新增字段' : 'Add column' }}</button>
      </div>
      <div ref="tableWrapRef" class="table-dialog__table-wrap">
        <table class="table-dialog__grid">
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
              <th class="table-dialog__actions">{{ store.zh ? '操作' : 'Actions' }}</th>
            </tr>
          </thead>
          <tbody
            v-for="(entry, entryIndex) in draft.entries"
            :key="entry.kind === 'column' ? `column:${entry.column.id}` : `group:${entry.groupId}:${entryIndex}`"
            class="table-dialog__entry"
            :class="{
              'table-dialog__entry--over':
                dragActive && dragOverIndex === entryIndex && draggingIndex >= 0 && draggingIndex !== entryIndex,
            }"
            @pointerdown.stop.prevent="onEntryPointerDown(entryIndex, $event)"
          >
            <template v-if="entry.kind === 'column'">
              <tr
                :class="{ 'table-dialog__row--selected': selectedEntryIndex === entryIndex }"
                @click="selectedEntryIndex = entryIndex"
                @dblclick="editingColumnId = entry.column.id"
              >
                <td class="table-dialog__drag" :title="store.zh ? '拖拽排序' : 'Drag to reorder'">⋮⋮</td>
                <td>{{ columnNumber(entry.column) }}</td>
                <td>
                  <span>{{ entry.column.logicalName || entry.column.physicalName }}</span>
                  <span v-if="entry.column.logicalName && entry.column.physicalName" class="muted">
                    / {{ entry.column.physicalName }}
                  </span>
                </td>
                <td class="mono">{{ entry.column.typeId }}</td>
                <td>{{ entry.column.primaryKey ? '✓' : '' }}</td>
                <td>{{ entry.column.notNull ? '✓' : '' }}</td>
                <td>{{ entry.column.uniqueKey ? '✓' : '' }}</td>
                <td>{{ entry.column.foreignKey ? '✓' : '' }}</td>
                <td class="table-dialog__actions">
                  <button
                    class="table-dialog__link"
                    type="button"
                    @pointerdown.stop
                    @click.stop="editEntry(entryIndex)"
                  >
                    {{ store.zh ? '编辑' : 'Edit' }}
                  </button>
                  <button
                    class="table-dialog__link table-dialog__link--danger"
                    type="button"
                    @pointerdown.stop
                    @click.stop="removeEntry(entryIndex)"
                  >
                    {{ store.zh ? '删除' : 'Delete' }}
                  </button>
                </td>
              </tr>
            </template>
            <template v-else>
              <tr
                draggable="true"
                class="table-dialog__group-row"
                :class="{ 'table-dialog__row--selected': selectedEntryIndex === entryIndex }"
                @click="selectedEntryIndex = entryIndex"
                @dblclick="editingGroupId = entry.groupId"
              >
                <td class="table-dialog__drag" :title="store.zh ? '整组拖拽排序' : 'Drag the whole group'">⋮⋮</td>
                <td colspan="7">
                  <strong>{{ groupOf(entry)?.groupName || entry.groupId }}</strong>
                  <span class="table-dialog__badge">
                    {{ store.zh ? '共享组 · 双击管理' : 'Shared group · double-click to manage' }}
                  </span>
                </td>
                <td class="table-dialog__actions">
                  <button
                    class="table-dialog__link"
                    type="button"
                    @pointerdown.stop
                    @click.stop="editEntry(entryIndex)"
                  >
                    {{ store.zh ? '编辑' : 'Edit' }}
                  </button>
                  <button
                    class="table-dialog__link table-dialog__link--danger"
                    type="button"
                    @pointerdown.stop
                    @click.stop="removeEntry(entryIndex)"
                  >
                    {{ store.zh ? '删除' : 'Delete' }}
                  </button>
                </td>
              </tr>
              <tr
                v-for="column in groupOf(entry)?.columns ?? []"
                :key="column.id"
                draggable="true"
                :class="{ 'table-dialog__row--selected': selectedEntryIndex === entryIndex }"
                @click="selectedEntryIndex = entryIndex"
                @dblclick="editingGroupId = entry.groupId"
              >
                <td></td>
                <td>{{ columnNumber(column) }}</td>
                <td class="table-dialog__group-column">
                  <span>{{ column.logicalName || column.physicalName }}</span>
                  <span v-if="column.logicalName && column.physicalName" class="muted">
                    / {{ column.physicalName }}
                  </span>
                </td>
                <td class="mono">{{ column.typeId }}</td>
                <td>{{ column.primaryKey ? '✓' : '' }}</td>
                <td>{{ column.notNull ? '✓' : '' }}</td>
                <td>{{ column.uniqueKey ? '✓' : '' }}</td>
                <td>{{ column.foreignKey ? '✓' : '' }}</td>
                <td class="table-dialog__actions"></td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>
      <p class="muted">
        {{
          store.zh
            ? '拖动普通字段或组块排序，组不会拆分。双击普通字段编辑，双击组或组字段进入组管理；删除组仅移除当前表引用。'
            : 'Drag columns or whole groups to reorder. Double-click a group or its columns to manage it. Removing a group only removes this table reference.'
        }}
      </p>
    </section>

    <section v-else-if="tab === 'description'">
      <label class="table-dialog__field">
        <span>{{ store.zh ? '表描述' : 'Table description' }}</span>
        <textarea v-model="draft.description" class="input table-dialog__textarea" rows="12"></textarea>
      </label>
    </section>

    <section v-else-if="tab === 'unique'">
      <div class="table-dialog__columns-toolbar">
        <strong>{{ store.zh ? '组合唯一键' : 'Complex unique keys' }}（{{ draft.complexUniqueKeys.length }}）</strong>
        <span class="table-dialog__spacer"></span>
        <button class="button" type="button" @click="addUniqueKeyDraft">
          {{ store.zh ? '新增组合唯一键' : 'Add unique key' }}
        </button>
      </div>
      <div v-if="draft.complexUniqueKeys.length === 0" class="table-dialog__empty">
        {{
          store.zh
            ? '当前表没有组合唯一键，可点击“新增组合唯一键”创建。'
            : 'No complex unique keys. Use "Add unique key" to create one.'
        }}
      </div>
      <!-- key 只使用稳定 id：名称可编辑，放进 key 会让输入框在每次按键后重新挂载而失焦 -->
      <fieldset
        v-for="(key, keyPosition) in draft.complexUniqueKeys"
        :key="key.id || `uk-new-${keyPosition}`"
        class="table-dialog__card"
      >
        <CollapsibleCardHeader
          :expanded="isCardExpanded(uniqueKeyCardKey(key, keyPosition))"
          :title="key.uniqueKeyName || (store.zh ? '（未命名唯一键）' : '(unnamed unique key)')"
          :count="`${key.columnIds.length} ${store.zh ? '列' : 'cols'}`"
          :delete-label="store.zh ? '删除唯一键' : 'Delete unique key'"
          @toggle="toggleCard(uniqueKeyCardKey(key, keyPosition))"
          @delete="removeUniqueKeyDraft(keyPosition)"
        />
        <div v-if="isCardExpanded(uniqueKeyCardKey(key, keyPosition))" class="table-dialog__card-body">
          <label class="table-dialog__field">
            <span>{{ store.zh ? '唯一键名' : 'Unique key name' }}</span>
            <input v-model="key.uniqueKeyName" class="input" />
          </label>
          <div class="table-dialog__members">
            <label v-for="column in allColumns" :key="`${column.columnGroupId}:${column.id}`">
              <input
                type="checkbox"
                :checked="key.columnIds.includes(column.id)"
                @change="toggleUniqueColumn(keyPosition, column.id, ($event.target as HTMLInputElement).checked)"
              />
              {{ column.logicalName || column.physicalName }}
              <span class="mono">{{ column.physicalName }}</span>
            </label>
          </div>
        </div>
      </fieldset>
    </section>

    <section v-else-if="tab === 'constraint'" class="table-dialog__form">
      <label class="table-dialog__field">
        <span>{{ store.zh ? '主键约束名' : 'Primary key constraint name' }}</span>
        <input v-model="draft.primaryKeyName" class="input" />
      </label>
      <label class="table-dialog__field table-dialog__field--wide">
        <span>{{ store.zh ? '表约束' : 'Table constraint' }}</span>
        <textarea v-model="draft.constraint" class="input" rows="10"></textarea>
      </label>
    </section>

    <section v-else-if="tab === 'indexes'">
      <div class="table-dialog__columns-toolbar">
        <strong>{{ store.zh ? '索引' : 'Indexes' }}（{{ draft.indexes.length }}）</strong>
        <span class="table-dialog__spacer"></span>
        <button class="button" type="button" @click="addIndexDraft">{{ store.zh ? '新增索引' : 'Add index' }}</button>
      </div>
      <div v-if="draft.indexes.length === 0" class="table-dialog__empty">
        {{ store.zh ? '当前表没有索引，可点击“新增索引”创建。' : 'No indexes. Use "Add index" to create one.' }}
      </div>
      <!-- 已有索引用固定 origin，新增索引用位置，避免编辑名称时重建输入框导致失焦 -->
      <fieldset
        v-for="(index, indexPosition) in draft.indexes"
        :key="indexCardKey(index, indexPosition)"
        class="table-dialog__card"
      >
        <CollapsibleCardHeader
          :expanded="isCardExpanded(indexCardKey(index, indexPosition))"
          :title="index.name || (store.zh ? '（未命名索引）' : '(unnamed index)')"
          :count="`${index.columns.length} ${store.zh ? '列' : 'cols'}`"
          :delete-label="store.zh ? '删除索引' : 'Delete index'"
          @toggle="toggleCard(indexCardKey(index, indexPosition))"
          @delete="removeIndexDraft(indexPosition)"
        />
        <template v-if="isCardExpanded(indexCardKey(index, indexPosition))">
          <div class="table-dialog__form">
            <label class="table-dialog__field">
              <span>{{ store.zh ? '索引名' : 'Index name' }}</span>
              <input v-model="index.name" class="input" />
            </label>
            <label class="table-dialog__field">
              <span>{{ store.zh ? '类型' : 'Type' }}</span>
              <SearchableSelect
                v-model="index.type"
                :options="indexTypeOptions(index.type)"
                :placeholder="store.zh ? '（默认）' : '(Default)'"
              />
            </label>
            <label class="table-dialog__field table-dialog__field--wide">
              <span>{{ store.zh ? '描述' : 'Description' }}</span>
              <input v-model="index.description" class="input" />
            </label>
            <div class="table-dialog__checks table-dialog__field--wide">
              <!-- 界面按“唯一”勾选，写回时取反到 non_unique；新建索引默认不勾选（非唯一） -->
              <label>
                <input
                  type="checkbox"
                  :checked="!index.nonUnique"
                  @change="index.nonUnique = !($event.target as HTMLInputElement).checked"
                />
                {{ store.zh ? '唯一 (UNIQUE)' : 'UNIQUE' }}
              </label>
              <label>
                <input v-model="index.fullText" type="checkbox" />
                {{ store.zh ? '全文索引 (FULL TEXT)' : 'FULL TEXT' }}
              </label>
            </div>
          </div>
          <div class="table-dialog__members">
            <div
              v-for="column in allColumns"
              :key="`${column.columnGroupId}:${column.id}`"
              class="table-dialog__member-row"
            >
              <label
                class="table-dialog__member-label"
                :title="`${column.logicalName || column.physicalName} ${column.physicalName}`"
              >
                <input
                  type="checkbox"
                  :checked="index.columns.some((item) => item.columnId === column.id)"
                  @change="toggleIndexColumn(indexPosition, column.id, ($event.target as HTMLInputElement).checked)"
                />
                <span class="table-dialog__member-name">
                  {{ column.logicalName || column.physicalName }}
                  <span class="mono">{{ column.physicalName }}</span>
                </span>
              </label>
              <label v-if="index.columns.some((item) => item.columnId === column.id)" class="table-dialog__member-desc">
                <input
                  type="checkbox"
                  :checked="index.columns.find((item) => item.columnId === column.id)?.desc"
                  @change="updateIndexColumnDesc(indexPosition, column.id, ($event.target as HTMLInputElement).checked)"
                />
                {{ store.zh ? '降序 (DESC)' : 'DESC' }}
              </label>
            </div>
          </div>
        </template>
      </fieldset>
    </section>

    <section v-else class="table-dialog__advanced">
      <!-- 与 ERM 设置“高级”页签共用同一套字段组件 -->
      <TablePropertiesFields :model="draft.tableProperties" />
      <label class="table-dialog__field">
        <span>{{ store.zh ? '表 option' : 'Table option' }}</span>
        <textarea v-model="draft.option" class="input" rows="4"></textarea>
      </label>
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

    <GroupDialog
      v-if="editingGroup"
      :key="editingGroup.id"
      :draft="editingGroup"
      :database="database"
      @close="editingGroupId = ''"
      @save="applyGroup"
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
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
  margin-bottom: 8px;
}

.table-dialog__group-select {
  width: 180px;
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

/* 行内操作列：文字按钮，避免每行放大按钮挤占空间 */
.table-dialog__actions {
  text-align: left;
}

/* 表头与行内按钮文字左对齐：单元格内边距 9px + 按钮内边距 6px */
.table-dialog__grid th.table-dialog__actions {
  padding-left: 15px;
  text-align: left;
}

.table-dialog__link {
  padding: 2px 6px;
  border: 0;
  border-radius: 3px;
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
}

.table-dialog__link:hover {
  background: var(--active);
}

.table-dialog__link--danger {
  color: var(--danger, #d14343);
}

.table-dialog__grid th {
  position: sticky;
  z-index: 1;
  top: 0;
  background: var(--panel);
}

.table-dialog__grid tbody tr {
  cursor: grab;
}

.table-dialog__grid tbody tr:hover {
  background: var(--hover);
}

.table-dialog__entry--over > tr:first-child > td {
  border-top: 2px solid var(--accent);
}

.table-dialog__drag {
  width: 24px;
  color: var(--muted);
  cursor: grab;
  user-select: none;
}

.table-dialog__group-row td {
  background: var(--panel);
}

.table-dialog__group-column {
  padding-left: 22px !important;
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
  margin: 0 0 8px;
  padding: 6px 10px;
  border: 1px solid var(--border);
  border-radius: 6px;
}

/* 折叠卡片展开后的内容与标题行留白 */
.table-dialog__card-body,
.table-dialog__card > .table-dialog__form {
  margin-top: 10px;
}

/* 高级页签：公共属性组件与表级 option 纵向排列 */
.table-dialog__advanced {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.table-dialog__members {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 4px 20px;
  align-items: center;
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

/* 每行固定单行高度：名称过长时省略，避免多列参差不齐 */
.table-dialog__member-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 26px;
}

/* 名称不占满整格，降序选项紧跟在本字段名称后，避免看起来属于下一列 */
.table-dialog__member-label {
  min-width: 0;
  max-width: 100%;
}

.table-dialog__member-name {
  min-width: 0;
  max-width: 176px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.table-dialog__member-desc {
  flex: none;
  white-space: nowrap;
}

.table-dialog__checks {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 18px;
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
