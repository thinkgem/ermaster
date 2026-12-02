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
  右侧详情与属性编辑面板。
  所有输入都回写领域对象的 source XML；列分组列直接编辑全局共享定义。
-->
<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { useDiagramStore } from '../../stores/diagram'
import { child, childText, type XmlElement } from '../../core/xml/types'
import PropertyEditor from '../components/PropertyEditor.vue'
import SearchableSelect from '../components/SearchableSelect.vue'
import type {
  ColumnGroupModel,
  ColumnModel,
  IndexModel,
  NoteModel,
  RelationModel,
  SequenceModel,
  TableModel,
  ViewModel,
  WordModel,
} from '../../core/model/types'

const store = useDiagramStore()
const selectedColumnId = shallowRef('')
const selectedIndexPosition = shallowRef(-1)

/** 字段配置与 PropertyEditor 的公共结构 */
interface FieldOption {
  value: string
  label: string
}
interface Field {
  name: string
  label: string
  kind?: 'text' | 'textarea' | 'boolean' | 'number' | 'select'
  wide?: boolean
  options?: FieldOption[]
}

/** 创建当前语言下的字段配置 */
function field(
  name: string,
  zh: string,
  en: string,
  kind: Field['kind'] = 'text',
  wide = false,
  options?: FieldOption[],
): Field {
  return { name, label: store.zh ? zh : en, kind, wide, options }
}

/** 表、视图、备注共有的布局字段 */
const nodeFields = [
  field('x', 'X 坐标', 'X', 'number'),
  field('y', 'Y 坐标', 'Y', 'number'),
  field('width', '宽度', 'Width', 'number'),
  field('height', '高度', 'Height', 'number'),
  field('font_name', '字体', 'Font name'),
  field('font_size', '字号', 'Font size', 'number'),
]
const colorFields = [
  field('r', '红色 (R)', 'Red (R)', 'number'),
  field('g', '绿色 (G)', 'Green (G)', 'number'),
  field('b', '蓝色 (B)', 'Blue (B)', 'number'),
]
const tableFields = [
  field('physical_name', '物理名', 'Physical name'),
  field('logical_name', '逻辑名', 'Logical name'),
  field('description', '描述', 'Description', 'textarea', true),
  field('constraint', '表约束', 'Constraint', 'textarea', true),
  field('primary_key_name', '主键约束名', 'Primary key name'),
  field('option', '表选项', 'Options', 'textarea', true),
]
const tablePropertyFields = [
  field('schema', 'Schema', 'Schema'),
  field('without_oids', 'WITHOUT OIDS', 'WITHOUT OIDS', 'boolean'),
]
const viewFields = [
  field('physical_name', '物理名', 'Physical name'),
  field('logical_name', '逻辑名', 'Logical name'),
  field('description', '描述', 'Description', 'textarea', true),
  field('sql', '视图 SQL', 'View SQL', 'textarea', true),
]
const wordFields = [
  field('physical_name', '物理名', 'Physical name'),
  field('logical_name', '逻辑名', 'Logical name'),
  field('type', '类型模板', 'Type template'),
  field('length', '长度', 'Length', 'number'),
  field('decimal', '小数位', 'Decimal', 'number'),
  field('args', '类型参数', 'Type arguments'),
  field('description', '描述', 'Description', 'textarea', true),
  field('unsigned', '无符号', 'Unsigned', 'boolean'),
  field('zerofill', '零填充', 'Zerofill', 'boolean'),
  field('binary', '二进制', 'Binary', 'boolean'),
  field('array', '数组', 'Array', 'boolean'),
  field('array_dimension', '数组维度', 'Array dimension', 'number'),
  field('char_semantics', '字符语义', 'Char semantics', 'boolean'),
]
const relationLayoutFields = [
  field('source_xp', '源连接点 X (%)', 'Source X (%)', 'number'),
  field('source_yp', '源连接点 Y (%)', 'Source Y (%)', 'number'),
  field('target_xp', '目标连接点 X (%)', 'Target X (%)', 'number'),
  field('target_yp', '目标连接点 Y (%)', 'Target Y (%)', 'number'),
]
const sequenceFields = [
  field('name', '名称', 'Name'),
  field('schema', 'Schema', 'Schema'),
  field('increment', '步长', 'Increment', 'number'),
  field('start', '起始值', 'Start', 'number'),
  field('min_value', '最小值', 'Minimum', 'number'),
  field('max_value', '最大值', 'Maximum', 'number'),
  field('cache', '缓存', 'Cache', 'number'),
  field('data_type', '数据类型', 'Data type'),
  field('decimal_size', '小数位', 'Decimal size', 'number'),
  field('description', '描述', 'Description', 'textarea', true),
  field('nocache', '不缓存', 'No cache', 'boolean'),
  field('cycle', '循环', 'Cycle', 'boolean'),
  field('order', '有序', 'Order', 'boolean'),
]
const indexFields = [
  field('name', '名称', 'Name'),
  field('type', '类型', 'Type'),
  field('description', '描述', 'Description', 'textarea', true),
  field('non_unique', '非唯一索引', 'Non-unique', 'boolean'),
  field('full_text', '全文索引', 'Full text', 'boolean'),
]
const noteFields = [field('text', '注释内容', 'Note text', 'textarea', true)]
const groupFields = [field('group_name', '分组名称', 'Group name')]

/** 当前选中的表 */
const table = computed<TableModel | null>(() => {
  const selection = store.selection
  if (selection.kind !== 'table') return null
  return store.model?.tables.find((item) => item.id === selection.id) ?? null
})
/** 当前选中的视图 */
const view = computed<ViewModel | null>(() => {
  const selection = store.selection
  if (selection.kind !== 'view') return null
  return store.model?.views.find((item) => item.id === selection.id) ?? null
})
/** 当前选中的词典 */
const word = computed<WordModel | null>(() => {
  const selection = store.selection
  if (selection.kind !== 'word') return null
  return store.model?.words.find((item) => item.id === selection.id) ?? null
})
/** 当前选中的关系 */
const relation = computed<RelationModel | null>(() => {
  const selection = store.selection
  if (selection.kind !== 'relation') return null
  return store.model?.relations.find((item) => item.id === selection.id) ?? null
})
/** 当前选中的序列 */
const sequence = computed<SequenceModel | null>(() => {
  const selection = store.selection
  if (selection.kind !== 'sequence') return null
  return store.model?.sequences.find((item) => item.id === selection.id) ?? null
})
/** 当前选中的注释 */
const note = computed<NoteModel | null>(() => {
  const selection = store.selection
  if (selection.kind !== 'note') return null
  return store.model?.notes.find((item) => item.id === selection.id) ?? null
})
/** 当前选中的全局列分组 */
const columnGroup = computed<ColumnGroupModel | null>(() => {
  const selection = store.selection
  if (selection.kind !== 'columnGroup') return null
  return store.model?.columnGroups.find((item) => item.id === selection.id) ?? null
})

/** 当前可编辑列集合，表、视图和列分组共用同一编辑器 */
const currentColumns = computed<ColumnModel[]>(
  () => table.value?.columns ?? view.value?.columns ?? columnGroup.value?.columns ?? [],
)
const selectedColumn = computed(
  () => currentColumns.value.find((column) => column.id === selectedColumnId.value) ?? null,
)
const selectedIndex = computed(() => table.value?.indexes[selectedIndexPosition.value] ?? null)
const activeNode = computed(() => table.value ?? view.value ?? note.value)
const nodeColor = computed(() => (activeNode.value ? child(activeNode.value.source, 'color') : undefined))
const tableProperties = computed(() => (table.value ? child(table.value.source, 'table_properties') : undefined))
const relationColor = computed(() => (relation.value ? child(relation.value.source, 'color') : undefined))
const selectedColumnSequence = computed(() => {
  if (!selectedColumn.value) return undefined
  return child(selectedColumn.value.source, 'sequence') ?? child(selectedColumn.value.source, 'auto_increment_setting')
})

/** 列字段包含词典选项；类型是否可编辑由继承关系决定 */
const columnFields = computed<Field[]>(() => [
  field('word_id', '词典', 'Word', 'select', false, [
    { value: '', label: store.zh ? '（不使用词典）' : '(No word)' },
    ...(store.model?.words ?? []).map((item) => ({
      value: item.id,
      label: `${item.logicalName || item.physicalName} (${item.physicalName})`,
    })),
  ]),
  field('logical_name', '逻辑名（可覆盖词典）', 'Logical name (override)'),
  field('physical_name', '物理名（可覆盖词典）', 'Physical name (override)'),
  field('type', '类型模板', 'Type template'),
  field('length', '长度', 'Length', 'number'),
  field('decimal', '小数位', 'Decimal', 'number'),
  field('description', '描述', 'Description', 'textarea', true),
  field('unique_key_name', '唯一约束名', 'Unique key name'),
  field('constraint', '约束', 'Constraint', 'textarea', true),
  field('default_value', '默认值', 'Default value'),
  field('character_set', '字符集', 'Character set'),
  field('collation', '排序规则', 'Collation'),
  field('not_null', 'NOT NULL', 'NOT NULL', 'boolean'),
  field('primary_key', '主键', 'Primary key', 'boolean'),
  field('unique_key', '唯一', 'Unique', 'boolean'),
  field('auto_increment', '自增', 'Auto increment', 'boolean'),
  field('foreign_key', '外键（由关系维护）', 'Foreign key (managed by relations)', 'boolean'),
])

/** 外键列与词典列的类型必须沿继承链修改，不能在副本上直接覆盖 */
const disabledColumnFields = computed(() => {
  const disabled = ['foreign_key']
  const column = selectedColumn.value
  if (!column) return disabled
  if (column.wordId || column.referencedColumnIds.length > 0) disabled.push('type', 'length', 'decimal')
  if (column.referencedColumnIds.length > 0) disabled.push('word_id')
  return disabled
})

/** 关系业务字段，引用列选项来自父表 */
const relationFields = computed<Field[]>(() => {
  const target = store.model?.tables.find((item) => item.id === relation.value?.sourceTableId)
  return [
    field('name', '名称', 'Name'),
    field('child_cardinality', '子表基数', 'Child cardinality'),
    field('parent_cardinality', '父表基数', 'Parent cardinality'),
    field('referenced_column', '被引用列（空表示主键）', 'Referenced column (blank = PK)', 'select', false, [
      { value: '', label: store.zh ? '（主键）' : '(Primary key)' },
      ...(target?.columns ?? []).map((column) => ({ value: column.id, label: column.physicalName })),
    ]),
    field('on_delete_action', 'ON DELETE', 'ON DELETE'),
    field('on_update_action', 'ON UPDATE', 'ON UPDATE'),
    field('reference_for_pk', '引用主键', 'Reference for PK', 'boolean'),
  ]
})

/** 是否展示模型概览 */
const showOverview = computed(
  () =>
    store.selection.kind === 'diagram' ||
    (!table.value &&
      !view.value &&
      !word.value &&
      !relation.value &&
      !sequence.value &&
      !note.value &&
      !columnGroup.value),
)
const totalColumns = computed(() => store.model?.tables.reduce((sum, item) => sum + item.columns.length, 0) ?? 0)
const totalIndexes = computed(() => store.model?.tables.reduce((sum, item) => sum + item.indexes.length, 0) ?? 0)
const primaryKeys = computed(() => table.value?.columns.filter((column) => column.primaryKey) ?? [])
const incomingRelations = computed(() => {
  if (!table.value || !store.model) return []
  return store.model.relations.filter((item) => item.targetTable === table.value?.physicalName)
})
const outgoingRelations = computed(() => {
  if (!table.value || !store.model) return []
  return store.model.relations.filter((item) => item.sourceTable === table.value?.physicalName)
})

/** 切换对象时清理嵌套编辑器，避免把旧字段选择用于新对象 */
watch(
  () => store.selection,
  () => {
    selectedColumnId.value = ''
    selectedIndexPosition.value = -1
  },
)

/** 打开列编辑，并收起索引编辑 */
function selectColumn(id: string): void {
  selectedColumnId.value = id
  selectedIndexPosition.value = -1
}

/** 打开索引编辑，并收起列编辑 */
function selectIndex(index: number): void {
  selectedIndexPosition.value = index
  selectedColumnId.value = ''
}

/** 定位索引列的 source 节点 */
function indexColumnElement(index: IndexModel, columnId: string): XmlElement | undefined {
  return child(index.source, 'columns')?.children.find((element) => childText(element, 'id') === columnId)
}

/** 修改索引列的 DESC 标记 */
function updateIndexColumn(columnId: string, event: Event): void {
  const index = selectedIndex.value
  const element = index ? indexColumnElement(index, columnId) : undefined
  if (element) store.editElement(element, 'desc', (event.target as HTMLInputElement).checked)
}

/** 在当前表末尾追加一个空索引 */
function handleAddIndex(): void {
  if (!table.value) return
  store.addIndex(table.value.id)
}

/** 删除当前选中的索引；删除后取消选中 */
function handleRemoveIndex(): void {
  if (!table.value || selectedIndexPosition.value < 0) return
  store.removeIndex(table.value.id, selectedIndexPosition.value)
  selectedIndexPosition.value = -1
}

/** 布尔值显示 */
function yesNo(value: boolean): string {
  if (!value) return ''
  return store.zh ? '是' : 'YES'
}
</script>

<template>
  <div class="detail">
    <!-- 模型概览 -->
    <template v-if="showOverview && store.model">
      <h2 class="detail__title">{{ store.fileName }}</h2>
      <div class="cards">
        <div class="card">
          <span class="card__value">{{ store.model.tables.length }}</span>
          <span class="card__label">{{ store.zh ? '表' : 'Tables' }}</span>
        </div>
        <div class="card">
          <span class="card__value">{{ store.model.views.length }}</span>
          <span class="card__label">{{ store.zh ? '视图' : 'Views' }}</span>
        </div>
        <div class="card">
          <span class="card__value">{{ store.model.relations.length }}</span>
          <span class="card__label">{{ store.zh ? '关系' : 'Relations' }}</span>
        </div>
        <div class="card">
          <span class="card__value">{{ store.model.words.length }}</span>
          <span class="card__label">{{ store.zh ? '词典' : 'Words' }}</span>
        </div>
        <div class="card">
          <span class="card__value">{{ store.model.sequences.length }}</span>
          <span class="card__label">{{ store.zh ? '序列' : 'Sequences' }}</span>
        </div>
        <div class="card">
          <span class="card__value">{{ store.model.notes.length }}</span>
          <span class="card__label">{{ store.zh ? '注释' : 'Notes' }}</span>
        </div>
      </div>
      <dl class="props">
        <div>
          <dt>{{ store.zh ? '目标数据库' : 'Database' }}</dt>
          <dd>{{ store.database }}</dd>
        </div>
        <div>
          <dt>{{ store.zh ? '列总数' : 'Total columns' }}</dt>
          <dd>{{ totalColumns }}</dd>
        </div>
        <div>
          <dt>{{ store.zh ? '索引总数' : 'Total indexes' }}</dt>
          <dd>{{ totalIndexes }}</dd>
        </div>
      </dl>
      <p class="muted">
        {{
          store.zh
            ? '从左侧选择对象编辑属性；字段失焦后提交，可撤销或重做。'
            : 'Select an object to edit. Changes commit on blur and support undo/redo.'
        }}
      </p>
    </template>

    <!-- 表详情与编辑 -->
    <template v-else-if="table">
      <h2 class="detail__title">{{ table.logicalName || table.physicalName }}</h2>
      <h3 class="detail__subtitle">{{ store.zh ? '基本属性' : 'General' }}</h3>
      <PropertyEditor :element="table.source" :fields="tableFields" @update="store.editElement" />
      <template v-if="tableProperties">
        <h3 class="detail__subtitle">{{ store.zh ? '数据库属性' : 'Database properties' }}</h3>
        <PropertyEditor :element="tableProperties" :fields="tablePropertyFields" @update="store.editElement" />
      </template>
      <h3 class="detail__subtitle">{{ store.zh ? '布局与颜色' : 'Layout and color' }}</h3>
      <PropertyEditor :element="table.source" :fields="nodeFields" @update="store.editElement" />
      <PropertyEditor v-if="nodeColor" :element="nodeColor" :fields="colorFields" @update="store.editElement" />

      <h3 class="detail__subtitle">
        {{ store.zh ? '列（点击物理名编辑）' : 'Columns (click physical name to edit)' }}（{{ table.columns.length }}）
      </h3>
      <div class="table-wrap">
        <table class="grid">
          <thead>
            <tr>
              <th>#</th>
              <th>{{ store.zh ? '逻辑名' : 'Logical' }}</th>
              <th>{{ store.zh ? '物理名' : 'Physical' }}</th>
              <th>{{ store.zh ? '类型' : 'Type' }}</th>
              <th>PK</th>
              <th>NOT NULL</th>
              <th>UNIQUE</th>
              <th>FK</th>
              <th>{{ store.zh ? '默认值' : 'Default' }}</th>
              <th>{{ store.zh ? '描述' : 'Description' }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(column, index) in table.columns"
              :key="column.id"
              :class="{ 'grid__row--active': selectedColumnId === column.id }"
            >
              <td class="muted">{{ index + 1 }}</td>
              <td>{{ column.logicalName }}</td>
              <td>
                <button class="grid-link mono" type="button" @click="selectColumn(column.id)">
                  {{ column.physicalName || '(未命名)' }}
                </button>
                <span v-if="column.columnGroupId" class="badge">{{ store.zh ? '共享' : 'Shared' }}</span>
              </td>
              <td class="mono">{{ column.type }}</td>
              <td>{{ yesNo(column.primaryKey) }}</td>
              <td>{{ yesNo(column.notNull) }}</td>
              <td>{{ yesNo(column.uniqueKey) }}</td>
              <td>{{ yesNo(column.foreignKey) }}</td>
              <td class="mono">{{ column.defaultValue }}</td>
              <td>{{ column.description }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <template v-if="primaryKeys.length">
        <h3 class="detail__subtitle">{{ store.zh ? '主键' : 'Primary key' }}</h3>
        <p class="mono">{{ primaryKeys.map((column) => column.physicalName).join(', ') }}</p>
      </template>
      <h3 class="detail__subtitle detail__subtitle--actions">
        <span>
          {{ store.zh ? '索引（点击名称编辑）' : 'Indexes (click name to edit)' }}（{{ table.indexes.length }}）
        </span>
        <div class="detail__actions">
          <button class="button button--sm button--primary" type="button" @click="handleAddIndex">
            {{ store.zh ? '+ 添加索引' : '+ Add index' }}
          </button>
          <button
            v-if="selectedIndexPosition >= 0"
            class="button button--sm"
            type="button"
            :disabled="!selectedIndex"
            @click="handleRemoveIndex"
          >
            {{ store.zh ? '删除选中' : 'Delete selected' }}
          </button>
        </div>
      </h3>
      <p v-if="table.indexes.length === 0" class="muted">
        {{ store.zh ? '当前表没有索引，可点击“添加索引”创建。' : 'No indexes. Use "Add index" to create one.' }}
      </p>
      <div v-else class="table-wrap">
        <table class="grid">
          <thead>
            <tr>
              <th>{{ store.zh ? '名称' : 'Name' }}</th>
              <th>UNIQUE</th>
              <th>FULLTEXT</th>
              <th>{{ store.zh ? '类型' : 'Type' }}</th>
              <th>{{ store.zh ? '列' : 'Columns' }}</th>
              <th>{{ store.zh ? '描述' : 'Description' }}</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(index, position) in table.indexes"
              :key="`${index.name}-${position}`"
              :class="{ 'grid__row--active': selectedIndexPosition === position }"
            >
              <td>
                <button class="grid-link mono" type="button" @click="selectIndex(position)">
                  {{ index.name || '(未命名)' }}
                </button>
              </td>
              <td>{{ yesNo(index.nonUnique === false) }}</td>
              <td>{{ yesNo(index.fullText) }}</td>
              <td>{{ index.type }}</td>
              <td class="mono">
                {{ index.columns.map((column) => column.columnName + (column.desc ? ' DESC' : '')).join(', ') }}
              </td>
              <td>{{ index.description }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <template v-if="incomingRelations.length || outgoingRelations.length">
        <h3 class="detail__subtitle">{{ store.zh ? '关系' : 'Relations' }}</h3>
        <ul class="plain">
          <li v-for="item in outgoingRelations" :key="item.id" class="mono">
            {{ table.physicalName }} → {{ item.targetTable }}（{{ item.childCardinality }} :
            {{ item.parentCardinality }}）
          </li>
          <li v-for="item in incomingRelations" :key="item.id" class="mono">
            {{ item.sourceTable }} → {{ table.physicalName }}（{{ item.childCardinality }} :
            {{ item.parentCardinality }}）
          </li>
        </ul>
      </template>
    </template>

    <!-- 视图详情与编辑 -->
    <template v-else-if="view">
      <h2 class="detail__title">{{ view.logicalName || view.physicalName }}</h2>
      <PropertyEditor :element="view.source" :fields="viewFields" @update="store.editElement" />
      <h3 class="detail__subtitle">{{ store.zh ? '布局与颜色' : 'Layout and color' }}</h3>
      <PropertyEditor :element="view.source" :fields="nodeFields" @update="store.editElement" />
      <PropertyEditor v-if="nodeColor" :element="nodeColor" :fields="colorFields" @update="store.editElement" />
    </template>

    <!-- 词典详情与编辑 -->
    <template v-else-if="word">
      <h2 class="detail__title">{{ word.logicalName || word.physicalName }}</h2>
      <p class="notice">
        {{
          store.zh ? '词典修改会同步到所有引用该词条的列。' : 'Word changes apply to every column that references it.'
        }}
      </p>
      <PropertyEditor :element="word.source" :fields="wordFields" @update="store.editElement" />
    </template>

    <!-- 关系详情与编辑 -->
    <template v-else-if="relation">
      <h2 class="detail__title">{{ relation.name || (store.zh ? '关系' : 'Relation') }}</h2>
      <dl class="props">
        <div>
          <dt>{{ store.zh ? '父表（被引用）' : 'Parent' }}</dt>
          <dd class="mono">{{ relation.sourceTable }}</dd>
        </div>
        <div>
          <dt>{{ store.zh ? '子表（外键侧）' : 'Child' }}</dt>
          <dd class="mono">{{ relation.targetTable }}</dd>
        </div>
      </dl>
      <PropertyEditor :element="relation.source" :fields="relationFields" @update="store.editElement" />
      <h3 class="detail__subtitle">{{ store.zh ? '连接点与颜色' : 'Endpoints and color' }}</h3>
      <PropertyEditor :element="relation.source" :fields="relationLayoutFields" @update="store.editElement" />
      <PropertyEditor v-if="relationColor" :element="relationColor" :fields="colorFields" @update="store.editElement" />
    </template>

    <!-- 序列详情与编辑 -->
    <template v-else-if="sequence">
      <h2 class="detail__title">{{ sequence.name }}</h2>
      <PropertyEditor :element="sequence.source" :fields="sequenceFields" @update="store.editElement" />
    </template>

    <!-- 注释详情与编辑 -->
    <template v-else-if="note">
      <h2 class="detail__title">{{ store.zh ? '注释' : 'Note' }}</h2>
      <PropertyEditor :element="note.source" :fields="noteFields" @update="store.editElement" />
      <h3 class="detail__subtitle">{{ store.zh ? '布局与颜色' : 'Layout and color' }}</h3>
      <PropertyEditor :element="note.source" :fields="nodeFields" @update="store.editElement" />
      <PropertyEditor v-if="nodeColor" :element="nodeColor" :fields="colorFields" @update="store.editElement" />
    </template>

    <!-- 全局列分组 -->
    <template v-else-if="columnGroup">
      <h2 class="detail__title">{{ columnGroup.groupName }}</h2>
      <p class="notice">
        {{
          store.zh
            ? '此分组及其列由所有引用表共享，修改会同步到每张引用表。'
            : 'This group and its columns are shared by every referencing table.'
        }}
      </p>
      <PropertyEditor :element="columnGroup.source" :fields="groupFields" @update="store.editElement" />
    </template>

    <!-- 视图和全局分组通过下拉框选择列；表可直接点击网格 -->
    <section v-if="(view || columnGroup) && currentColumns.length" class="nested-editor">
      <h3 class="detail__subtitle">{{ store.zh ? '选择列编辑' : 'Select a column to edit' }}</h3>
      <SearchableSelect
        v-model="selectedColumnId"
        class="column-picker"
        :options="
          currentColumns.map((column) => ({
            value: column.id,
            label: `${column.physicalName} / ${column.logicalName}`,
          }))
        "
        :placeholder="store.zh ? '输入名称搜索字段' : 'Search columns'"
      />
    </section>

    <!-- 嵌套列属性编辑器 -->
    <section v-if="selectedColumn" class="nested-editor" data-testid="column-editor">
      <h3 class="detail__subtitle">
        {{ store.zh ? '列属性' : 'Column properties' }}：
        <span class="mono">{{ selectedColumn.physicalName }}</span>
      </h3>
      <p v-if="selectedColumn.columnGroupId || columnGroup" class="notice">
        {{
          store.zh
            ? '这是全局列分组中的共享列，修改会影响所有引用表。'
            : 'This is a shared group column. Changes affect every referencing table.'
        }}
      </p>
      <p v-else-if="selectedColumn.wordId" class="muted">
        {{
          store.zh
            ? '名称与描述可覆盖词典；类型请在对应词典词条中修改。'
            : 'Names and description can override the word; edit its type in the dictionary.'
        }}
      </p>
      <p v-if="selectedColumn.referencedColumnIds.length" class="muted">
        {{
          store.zh
            ? '外键列的名称和类型继承被引用列。'
            : 'Foreign-key names and types inherit from the referenced column.'
        }}
      </p>
      <dl class="props">
        <div>
          <dt>ID</dt>
          <dd class="mono">{{ selectedColumn.id }}</dd>
        </div>
        <div v-if="selectedColumn.referencedColumnIds.length">
          <dt>{{ store.zh ? '被引用列 ID' : 'Referenced column ID' }}</dt>
          <dd class="mono">{{ selectedColumn.referencedColumnIds.join(', ') }}</dd>
        </div>
      </dl>
      <PropertyEditor
        :element="selectedColumn.source"
        :fields="columnFields"
        :disabled-fields="disabledColumnFields"
        @update="store.editElement"
      />
      <template v-if="selectedColumnSequence">
        <h4 class="detail__subtitle">{{ store.zh ? '自增序列设置' : 'Auto-increment sequence' }}</h4>
        <PropertyEditor :element="selectedColumnSequence" :fields="sequenceFields" @update="store.editElement" />
      </template>
    </section>

    <!-- 嵌套索引属性编辑器 -->
    <section v-if="selectedIndex" class="nested-editor" data-testid="index-editor">
      <h3 class="detail__subtitle">
        {{ store.zh ? '索引属性' : 'Index properties' }}：
        <span class="mono">{{ selectedIndex.name }}</span>
      </h3>
      <PropertyEditor :element="selectedIndex.source" :fields="indexFields" @update="store.editElement" />
      <h4 class="detail__subtitle">{{ store.zh ? '索引列' : 'Index columns' }}</h4>
      <div class="index-columns">
        <label v-for="column in selectedIndex.columns" :key="column.columnId" class="index-column">
          <span class="mono">{{ column.columnName }}</span>
          <input type="checkbox" :checked="column.desc" @change="updateIndexColumn(column.columnId, $event)" />
          <span>DESC</span>
        </label>
      </div>
    </section>
  </div>
</template>

<style scoped>
.detail {
  padding: 16px 20px 40px;
  overflow: auto;
  height: 100%;
  box-sizing: border-box;
}
.detail__title {
  margin: 0 0 12px;
  font-size: 18px;
  font-weight: 600;
  word-break: break-all;
}
.detail__subtitle {
  margin: 20px 0 8px;
  font-size: 13px;
  font-weight: 600;
}
.detail__subtitle--actions {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.detail__actions {
  display: flex;
  gap: 6px;
}
.button--sm {
  font-size: 12px;
  padding: 2px 10px;
  line-height: 22px;
}
.cards {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}
.card {
  display: flex;
  flex-direction: column;
  min-width: 84px;
  padding: 10px 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--panel);
}
.card__value {
  font-size: 22px;
  font-weight: 600;
}
.card__label {
  font-size: 11px;
  color: var(--muted);
}
.props {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 6px 20px;
  margin: 0 0 12px;
}
.props > div {
  display: flex;
  gap: 8px;
  min-width: 0;
}
.props dt {
  flex: 0 0 110px;
  color: var(--muted);
}
.props dd {
  margin: 0;
  word-break: break-all;
  white-space: pre-wrap;
}
.table-wrap {
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 6px;
}
.grid {
  border-collapse: collapse;
  width: 100%;
  font-size: 12px;
}
.grid th,
.grid td {
  padding: 6px 10px;
  border-bottom: 1px solid var(--border);
  text-align: left;
  white-space: nowrap;
}
.grid th {
  position: sticky;
  top: 0;
  background: var(--panel);
  font-weight: 600;
}
.grid tr:last-child td {
  border-bottom: 0;
}
.grid__row--active td {
  background: var(--active);
}
.grid-link {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--accent);
  font: inherit;
  cursor: pointer;
  text-align: left;
}
.grid-link:hover {
  text-decoration: underline;
}
.badge {
  margin-left: 6px;
  padding: 1px 4px;
  border-radius: 3px;
  background: var(--active);
  color: var(--accent);
  font-size: 10px;
}
.mono {
  font-family: var(--mono);
}
.code {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 12px;
  font-family: var(--mono);
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-all;
}
.plain {
  margin: 0;
  padding-left: 18px;
}
.notice {
  padding: 8px 10px;
  border-left: 3px solid var(--accent);
  background: var(--hover);
  color: var(--muted);
  font-size: 12px;
}
.nested-editor {
  margin-top: 18px;
  padding-top: 2px;
  border-top: 1px solid var(--border);
}
.column-picker {
  max-width: 480px;
}
.index-columns {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.index-column {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) auto 50px;
  align-items: center;
  gap: 8px;
  max-width: 420px;
}
.index-column input {
  accent-color: var(--accent);
}
</style>
