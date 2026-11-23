<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- ERM 设置：页面、数据库和导出选项在本地编辑，最外层一次提交 -->
<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import type { DdlTarget } from '../core/dialect/ddl'
import { dialectProfiles } from '../core/dialect/registry'
import { PAPER_SIZES, type ErSettingsDraft } from '../core/model/settings'
import { useDiagramStore } from '../stores/diagram'
import AppDialog from './AppDialog.vue'
import SearchableSelect, { type SearchableOption } from './SearchableSelect.vue'

const emit = defineEmits<{
  close: []
  save: [draft: ErSettingsDraft]
}>()

const store = useDiagramStore()
const initial = store.createSettingsDraft()
const form = reactive<ErSettingsDraft>({
  ...initial,
  page: { ...initial.page },
  ddlTarget: { ...initial.ddlTarget },
  tableProperties: { ...initial.tableProperties },
})
const tab = shallowRef<'canvas' | 'page' | 'database' | 'advanced' | 'export'>('canvas')
const validationError = shallowRef('')

const paperOptions: SearchableOption[] = PAPER_SIZES.map((value) => ({ value, label: value }))
const databaseOptions: SearchableOption[] = dialectProfiles.map((profile) => ({ value: profile.id, label: profile.id }))
const direction = computed({
  get: () => form.page.directionHorizontal ? 'horizontal' : 'vertical',
  set: (value: string) => { form.page.directionHorizontal = value === 'horizontal' },
})

/** 画布详情统计信息，只读展示 */
const canvasStats = computed(() => {
  const model = store.model
  if (!model) return null
  const columnCount = [...model.tables, ...model.views].reduce((sum, item) => sum + item.columns.length, 0)
  return {
    fileName: store.fileName || (store.zh ? '(未命名)' : '(Untitled)'),
    database: store.database,
    tables: model.tables.length,
    views: model.views.length,
    relations: model.relations.length,
    notes: model.notes.length,
    columnGroups: model.columnGroups.length,
    sequences: model.sequences.length,
    words: model.words.length,
    columns: columnCount,
    dirty: store.dirty,
  }
})
type BooleanDdlKey = Exclude<keyof DdlTarget, 'commentReplaceString'>
interface DdlOption { key: BooleanDdlKey; zh: string; en: string }

/** 与 DDL 生成器读取的开关一一对应，不展示尚未生效的导出参数 */
const createOptions: DdlOption[] = [
  { key: 'createTable', zh: '创建表', en: 'Create tables' },
  { key: 'createForeignKey', zh: '创建外键', en: 'Create foreign keys' },
  { key: 'createIndex', zh: '创建索引', en: 'Create indexes' },
  { key: 'createSequence', zh: '创建序列', en: 'Create sequences' },
  { key: 'createView', zh: '创建视图', en: 'Create views' },
  { key: 'createTrigger', zh: '创建触发器', en: 'Create triggers' },
  { key: 'createTablespace', zh: '创建表空间', en: 'Create tablespaces' },
  { key: 'createComment', zh: '创建注释', en: 'Create comments' },
]
const dropOptions: DdlOption[] = [
  { key: 'dropTable', zh: '删除表', en: 'Drop tables' },
  { key: 'dropIndex', zh: '删除索引', en: 'Drop indexes' },
  { key: 'dropSequence', zh: '删除序列', en: 'Drop sequences' },
  { key: 'dropView', zh: '删除视图', en: 'Drop views' },
  { key: 'dropTrigger', zh: '删除触发器', en: 'Drop triggers' },
  { key: 'dropTablespace', zh: '删除表空间', en: 'Drop tablespaces' },
]
const commentOptions: DdlOption[] = [
  { key: 'inlineColumnComment', zh: '字段行内注释', en: 'Inline column comments' },
  { key: 'inlineTableComment', zh: '表行内注释', en: 'Inline table comments' },
  { key: 'commentValueDescription', zh: '注释使用描述', en: 'Use descriptions in comments' },
  { key: 'commentValueLogicalName', zh: '注释使用逻辑名', en: 'Use logical names in comments' },
  { key: 'commentValueLogicalNameDescription', zh: '注释使用逻辑名和描述', en: 'Use logical names and descriptions' },
  { key: 'commentReplaceLineFeed', zh: '替换注释换行', en: 'Replace comment line feeds' },
]

/** 校验页面设置和数据库；画布详情是只读展示，不需要校验 */
function validate(): boolean {
  if (tab.value === 'canvas') {
    validationError.value = ''
    return true
  }
  const scale = Number(form.page.scale)
  if (!Number.isInteger(scale) || scale < 10 || scale > 400) {
    validationError.value = store.zh ? '缩放必须是 10–400 的整数' : 'Scale must be an integer from 10 to 400'
    tab.value = 'page'
    return false
  }
  const margins = [form.page.topMargin, form.page.leftMargin, form.page.bottomMargin, form.page.rightMargin]
  if (margins.some((value) => !Number.isInteger(Number(value)) || Number(value) < 0 || Number(value) > 1000 || Number(value) % 5 !== 0)) {
    validationError.value = store.zh ? '边距必须是 0–1000 之间、步进为 5 的整数' : 'Margins must be integers from 0 to 1000 in steps of 5'
    tab.value = 'page'
    return false
  }
  if (!dialectProfiles.some((profile) => profile.id === form.database)) {
    validationError.value = store.zh ? '请选择有效的数据库类型' : 'Select a valid database'
    tab.value = 'database'
    return false
  }
  const pkLength = form.tableProperties.primaryKeyLengthOfText.trim()
  if (pkLength && (!Number.isInteger(Number(pkLength)) || Number(pkLength) < 0)) {
    validationError.value = store.zh ? '文本主键长度必须是非负整数' : 'Text primary key length must be a non-negative integer'
    tab.value = 'advanced'
    return false
  }
  validationError.value = ''
  return true
}

/** 返回完全独立的草稿，避免弹窗后续响应式修改影响调用方 */
function save(): void {
  if (!validate()) return
  emit('save', {
    page: { ...form.page },
    database: form.database,
    ddlTarget: { ...form.ddlTarget },
    excelUseLogicalName: form.excelUseLogicalName,
    tableProperties: { ...form.tableProperties },
  })
}
</script>

<template>
  <AppDialog :title="store.zh ? 'ERM 设置' : 'ERM settings'" width="860px" @close="emit('close')">
    <div class="settings-dialog__tabs" role="tablist">
      <button class="button" :class="{ 'button--primary': tab === 'canvas' }" type="button" @click="tab = 'canvas'">{{ store.zh ? '画布详情' : 'Canvas' }}</button>
      <button class="button" :class="{ 'button--primary': tab === 'page' }" type="button" @click="tab = 'page'">{{ store.zh ? '页面设置' : 'Page' }}</button>
      <button class="button" :class="{ 'button--primary': tab === 'database' }" type="button" @click="tab = 'database'">{{ store.zh ? '数据库' : 'Database' }}</button>
      <button class="button" :class="{ 'button--primary': tab === 'advanced' }" type="button" @click="tab = 'advanced'">{{ store.zh ? '高级' : 'Advanced' }}</button>
      <button class="button" :class="{ 'button--primary': tab === 'export' }" type="button" @click="tab = 'export'">{{ store.zh ? '导出设置' : 'Export' }}</button>
    </div>

    <section v-if="tab === 'canvas'" class="settings-dialog__canvas">
      <div v-if="canvasStats" class="settings-dialog__stats">
        <div class="settings-dialog__stats-row settings-dialog__stats-row--head">
          <span>{{ store.zh ? '文件' : 'File' }}</span>
          <span class="settings-dialog__stats-value">
            {{ canvasStats.fileName }}<span v-if="canvasStats.dirty" class="toolbar__dirty"> *</span>
          </span>
        </div>
        <div class="settings-dialog__stats-row">
          <span>{{ store.zh ? '模型数据库' : 'Model database' }}</span>
          <span class="settings-dialog__stats-value">{{ canvasStats.database }}</span>
        </div>
        <div class="settings-dialog__stats-grid">
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.tables }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '表' : 'Tables' }}</div>
          </div>
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.views }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '视图' : 'Views' }}</div>
          </div>
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.relations }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '关系' : 'Relations' }}</div>
          </div>
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.columns }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '字段' : 'Columns' }}</div>
          </div>
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.columnGroups }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '列分组' : 'Groups' }}</div>
          </div>
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.notes }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '备注' : 'Notes' }}</div>
          </div>
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.sequences }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '序列' : 'Sequences' }}</div>
          </div>
          <div class="settings-dialog__stat">
            <div class="settings-dialog__stat-num">{{ canvasStats.words }}</div>
            <div class="settings-dialog__stat-label">{{ store.zh ? '词典' : 'Words' }}</div>
          </div>
        </div>
        <p class="settings-dialog__notice">{{ store.zh ? '提示：双击画布空白区域也能打开此对话框；点击画布左下角 ⊞ 按钮可自动布局所有表和视图（备注保持原位）。' : 'Tip: double-click empty canvas to open this dialog. Click the bottom-left grid button to auto-layout tables and views (notes stay in place).' }}</p>
      </div>
      <p v-else class="muted">{{ store.zh ? '尚未打开模型。' : 'No model loaded.' }}</p>
    </section>

    <section v-else-if="tab === 'page'" class="settings-dialog__form">
      <label class="settings-dialog__field"><span>{{ store.zh ? '方向' : 'Orientation' }}</span><SearchableSelect v-model="direction" :options="[{ value: 'horizontal', label: store.zh ? '横向' : 'Landscape' }, { value: 'vertical', label: store.zh ? '纵向' : 'Portrait' }]" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '纸张大小' : 'Paper size' }}</span><SearchableSelect v-model="form.page.paperSize" :options="paperOptions" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '缩放（10–400%）' : 'Scale (10–400%)' }}</span><input v-model="form.page.scale" class="input" type="number" min="10" max="400" step="1" /></label>
      <span></span>
      <label class="settings-dialog__field"><span>{{ store.zh ? '上边距' : 'Top margin' }}</span><input v-model="form.page.topMargin" class="input" type="number" min="0" max="1000" step="5" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '左边距' : 'Left margin' }}</span><input v-model="form.page.leftMargin" class="input" type="number" min="0" max="1000" step="5" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '下边距' : 'Bottom margin' }}</span><input v-model="form.page.bottomMargin" class="input" type="number" min="0" max="1000" step="5" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '右边距' : 'Right margin' }}</span><input v-model="form.page.rightMargin" class="input" type="number" min="0" max="1000" step="5" /></label>
    </section>

    <section v-else-if="tab === 'database'" class="settings-dialog__form">
      <label class="settings-dialog__field settings-dialog__field--wide">
        <span>{{ store.zh ? '数据库类型（可输入搜索）' : 'Database (searchable)' }}</span>
        <SearchableSelect v-model="form.database" :options="databaseOptions" :placeholder="store.zh ? '输入数据库名称' : 'Search databases'" />
      </label>
      <p class="settings-dialog__notice settings-dialog__field--wide">{{ store.zh ? '这里只修改模型默认数据库，不会批量改写现有字段类型；DDL 导出时仍可另选一个或多个目标数据库。' : 'This changes the model database only. Existing column types are not rewritten.' }}</p>
    </section>

    <section v-else-if="tab === 'advanced'" class="settings-dialog__form">
      <label class="settings-dialog__field"><span>Schema</span><input v-model="form.tableProperties.schema" class="input" /></label>
      <label class="settings-dialog__field"><span>Tablespace ID</span><input v-model="form.tableProperties.tablespaceId" class="input" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '存储引擎' : 'Storage engine' }}</span><input v-model="form.tableProperties.storageEngine" class="input" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '字符集' : 'Character set' }}</span><input v-model="form.tableProperties.characterSet" class="input" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '排序规则' : 'Collation' }}</span><input v-model="form.tableProperties.collation" class="input" /></label>
      <label class="settings-dialog__field"><span>{{ store.zh ? '文本主键长度' : 'Text primary key length' }}</span><input v-model="form.tableProperties.primaryKeyLengthOfText" class="input" type="number" min="0" /></label>
      <label class="settings-dialog__check settings-dialog__field--wide">
        <input v-model="form.tableProperties.withoutOids" type="checkbox" />
        {{ store.zh ? '无 OIDS（WITHOUT OIDS）' : 'WITHOUT OIDS' }}
      </label>
      <p class="settings-dialog__notice settings-dialog__field--wide">{{ store.zh ? '这些是全局默认值：表自身的高级属性为空时，DDL 导出会使用这里的值。' : 'Global defaults: used by DDL export when a table does not set its own advanced properties.' }}</p>
    </section>

    <section v-else class="settings-dialog__export">
      <fieldset class="settings-dialog__card">
        <legend>{{ store.zh ? 'DDL 创建项' : 'DDL create options' }}</legend>
        <div class="settings-dialog__checks">
          <label v-for="item in createOptions" :key="item.key"><input v-model="form.ddlTarget[item.key]" type="checkbox" />{{ store.zh ? item.zh : item.en }}</label>
        </div>
      </fieldset>
      <fieldset class="settings-dialog__card">
        <legend>{{ store.zh ? 'DDL 删除项' : 'DDL drop options' }}</legend>
        <div class="settings-dialog__checks">
          <label v-for="item in dropOptions" :key="item.key"><input v-model="form.ddlTarget[item.key]" type="checkbox" />{{ store.zh ? item.zh : item.en }}</label>
        </div>
      </fieldset>
      <fieldset class="settings-dialog__card">
        <legend>{{ store.zh ? 'DDL 注释' : 'DDL comments' }}</legend>
        <div class="settings-dialog__checks">
          <label v-for="item in commentOptions" :key="item.key"><input v-model="form.ddlTarget[item.key]" type="checkbox" />{{ store.zh ? item.zh : item.en }}</label>
        </div>
        <label class="settings-dialog__field settings-dialog__replace"><span>{{ store.zh ? '换行替换字符串' : 'Line-feed replacement' }}</span><input v-model="form.ddlTarget.commentReplaceString" class="input" /></label>
      </fieldset>
      <fieldset class="settings-dialog__card">
        <legend>Excel</legend>
        <label class="settings-dialog__check"><input v-model="form.excelUseLogicalName" type="checkbox" />{{ store.zh ? '工作表名称使用逻辑名' : 'Use logical names for worksheets' }}</label>
      </fieldset>
    </section>

    <p v-if="validationError || store.error" class="settings-dialog__error">{{ validationError || store.error }}</p>
    <template #footer>
      <button class="button" type="button" @click="emit('close')">{{ store.zh ? '取消' : 'Cancel' }}</button>
      <button class="button button--primary" type="button" @click="save">{{ store.zh ? '确定' : 'OK' }}</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.settings-dialog__tabs { display: flex; gap: 6px; margin-bottom: 16px; padding-bottom: 10px; border-bottom: 1px solid var(--border); }
.settings-dialog__form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 18px; }
.settings-dialog__field { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.settings-dialog__field > span { color: var(--muted); font-size: 11px; }
.settings-dialog__field--wide { grid-column: 1 / -1; }
.settings-dialog__notice { margin: 0; padding: 10px; border-left: 3px solid var(--accent); background: var(--hover); color: var(--muted); font-size: 12px; line-height: 1.6; }
.settings-dialog__canvas { display: flex; flex-direction: column; gap: 14px; }
.settings-dialog__stats { display: flex; flex-direction: column; gap: 10px; }
.settings-dialog__stats-row { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; border: 1px solid var(--border); border-radius: 5px; background: var(--panel); font-size: 13px; }
.settings-dialog__stats-row > span:first-child { color: var(--muted); font-size: 12px; }
.settings-dialog__stats-value { font-weight: 500; font-variant-numeric: tabular-nums; }
.settings-dialog__stats-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
.settings-dialog__stat { display: flex; flex-direction: column; align-items: center; padding: 16px 8px; border: 1px solid var(--border); border-radius: 6px; background: var(--panel); }
.settings-dialog__stat-num { font-size: 28px; font-weight: 700; color: var(--accent); font-variant-numeric: tabular-nums; line-height: 1.1; }
.settings-dialog__stat-label { margin-top: 4px; font-size: 12px; color: var(--muted); }
.settings-dialog__export { display: flex; flex-direction: column; gap: 12px; }
.settings-dialog__card { margin: 0; padding: 12px; border: 1px solid var(--border); border-radius: 5px; }
.settings-dialog__card legend { padding: 0 6px; font-size: 12px; font-weight: 600; }
.settings-dialog__checks { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px 14px; }
.settings-dialog__checks label, .settings-dialog__check { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.settings-dialog__checks input, .settings-dialog__check input { accent-color: var(--accent); }
.settings-dialog__replace { max-width: 360px; margin-top: 12px; }
.settings-dialog__error { margin: 14px 0 0; color: var(--danger); font-size: 12px; }
@media (max-width: 680px) {
  .settings-dialog__form, .settings-dialog__checks { grid-template-columns: 1fr; }
  .settings-dialog__field--wide { grid-column: auto; }
}
</style>
