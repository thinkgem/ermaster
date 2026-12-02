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

<!-- 字段编辑对话框：参照 Java Basic / Detail 布局，所有输入只修改本地草稿 -->
<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import type { ColumnDraft } from '../../core/model/editor'
import { getDialectProfile, getSqlType } from '../../core/dialect/registry'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'
import SearchableSelect, { type SearchableOption } from '../components/SearchableSelect.vue'

const props = withDefaults(
  defineProps<{
    draft: ColumnDraft
    database: string
    shared?: boolean
  }>(),
  {
    shared: false,
  },
)

const emit = defineEmits<{
  close: []
  save: [draft: ColumnDraft]
}>()

const store = useDiagramStore()
const form = reactive<ColumnDraft>({
  ...props.draft,
  autoIncrementSetting: { ...props.draft.autoIncrementSetting },
})
const tab = shallowRef<'basic' | 'detail'>('basic')
const validationError = shallowRef('')

/** 词典选项使用词条 id，空值明确表示保存时新建词典 */
const wordOptions = computed<SearchableOption[]>(() => [
  { value: '', label: store.zh ? '（不选择词典，保存时新建）' : '(Create a new word on save)' },
  ...(store.model?.words ?? []).map((word) => ({
    value: word.id,
    label: `${word.logicalName || word.physicalName || '(未命名)'} / ${word.physicalName}`,
    keywords: `${word.type} ${word.description}`,
  })),
])

/** 类型选项来自当前模型方言，并保留旧文件中可能已不存在的类型 */
const typeOptions = computed<SearchableOption[]>(() => {
  let types = [] as ReturnType<typeof getDialectProfile>['types']
  try {
    types = getDialectProfile(props.database).types
  } catch {
    types = getDialectProfile('StandardSQL').types
  }
  const options = types.map((type) => ({
    value: type.id,
    label: type.alias ? `${type.id} → ${type.alias}` : type.id,
  }))
  if (form.typeId && !options.some((option) => option.value === form.typeId)) {
    options.unshift({ value: form.typeId, label: `${form.typeId}（当前值）` })
  }
  return options
})

const currentType = computed(() => {
  try {
    return getSqlType(getDialectProfile(props.database), form.typeId)
  } catch {
    return undefined
  }
})
const typeDisabled = computed(() => form.foreignKey)
const lengthDisabled = computed(() => typeDisabled.value || currentType.value?.needLength === false)
const decimalDisabled = computed(() => typeDisabled.value || currentType.value?.needDecimal === false)

/** 选择词典立即填充表单；清空只清空选择，确认时才创建新词条 */
function applyWord(wordId: string): void {
  if (!wordId) return
  const word = store.model?.words.find((item) => item.id === wordId)
  if (!word) return
  form.physicalName = word.physicalName
  form.logicalName = word.logicalName
  form.description = word.description
  form.typeId = word.type
  form.length = word.length
  form.decimal = word.decimal
  form.unsigned = word.unsigned
  form.zerofill = word.zerofill
  form.binary = word.binary
  form.args = word.args
  form.array = word.array
  form.arrayDimension = word.arrayDimension
  form.charSemantics = word.charSemantics
}

/** 最外层或表对话框确认时返回独立草稿，避免后续响应式变更串改 */
function save(): void {
  if (!form.physicalName.trim()) {
    validationError.value = store.zh ? '字段物理名不能为空' : 'Physical name is required'
    tab.value = 'basic'
    return
  }
  validationError.value = ''
  emit('save', { ...form, autoIncrementSetting: { ...form.autoIncrementSetting } })
}
</script>

<template>
  <AppDialog
    :title="`${store.zh ? '字段编辑' : 'Edit column'}：${form.logicalName || form.physicalName}`"
    width="760px"
    @close="emit('close')"
  >
    <div class="column-dialog__tabs" role="tablist">
      <button class="button" :class="{ 'button--primary': tab === 'basic' }" type="button" @click="tab = 'basic'">
        {{ store.zh ? '基本' : 'Basic' }}
      </button>
      <button class="button" :class="{ 'button--primary': tab === 'detail' }" type="button" @click="tab = 'detail'">
        {{ store.zh ? '详细' : 'Detail' }}
      </button>
    </div>

    <p v-if="shared" class="column-dialog__notice">
      {{
        store.zh
          ? '这是共享分组字段，修改会影响所有引用表；不能从单个表中删除。'
          : 'This shared column affects every referencing table.'
      }}
    </p>
    <p v-if="form.wordId" class="column-dialog__notice">
      {{
        store.zh
          ? '保留当前词典并保存会更新原词典，所有引用列同步；清空词典则仅当前字段换绑新词典。'
          : 'Saving with the selected word updates it globally; clearing it creates a private new word.'
      }}
    </p>
    <p v-if="form.foreignKey" class="column-dialog__notice">
      {{
        store.zh
          ? '外键类型和 TypeData 由被引用字段继承，此处只读。'
          : 'Foreign-key type and TypeData are inherited and read-only.'
      }}
    </p>

    <div v-if="tab === 'basic'" class="column-dialog__form">
      <!-- 约束标记优先展示，便于创建字段时先确定主键、非空、唯一和自增 -->
      <div class="column-dialog__checks column-dialog__field--wide column-dialog__checks--top">
        <label>
          <input v-model="form.primaryKey" type="checkbox" />
          {{ store.zh ? '主键(PK)' : 'Primary key (PK)' }}
        </label>
        <label>
          <input v-model="form.notNull" type="checkbox" />
          {{ store.zh ? '非空(NOT NULL)' : 'Not null (NOT NULL)' }}
        </label>
        <label>
          <input v-model="form.uniqueKey" type="checkbox" />
          {{ store.zh ? '唯一(UNIQUE)' : 'Unique (UNIQUE)' }}
        </label>
        <label>
          <input v-model="form.autoIncrement" type="checkbox" />
          {{ store.zh ? '自增(AUTO INCREMENT)' : 'Auto increment' }}
        </label>
        <label v-if="form.foreignKey">
          <input v-model="form.foreignKey" type="checkbox" disabled />
          {{ store.zh ? '外键(FK)' : 'Foreign key (FK)' }}
        </label>
      </div>
      <label class="column-dialog__field column-dialog__field--wide">
        <span>{{ store.zh ? '词典（可输入搜索）' : 'Word (searchable)' }}</span>
        <SearchableSelect
          v-model="form.wordId"
          :options="wordOptions"
          :disabled="form.foreignKey"
          clearable
          :placeholder="store.zh ? '输入名称或类型搜索词典' : 'Search words'"
          @change="applyWord"
        />
      </label>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '物理名' : 'Physical name' }}</span>
        <input v-model="form.physicalName" class="input" type="text" />
      </label>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '逻辑名' : 'Logical name' }}</span>
        <input v-model="form.logicalName" class="input" type="text" />
      </label>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '类型' : 'Type' }}</span>
        <SearchableSelect v-model="form.typeId" :options="typeOptions" :disabled="typeDisabled" />
      </label>
      <div class="column-dialog__field column-dialog__sizes">
        <label>
          <span>{{ store.zh ? '长度' : 'Length' }}</span>
          <input v-model="form.length" class="input" type="number" min="0" :disabled="lengthDisabled" />
        </label>
        <label>
          <span>{{ store.zh ? '小数位' : 'Decimal' }}</span>
          <input v-model="form.decimal" class="input" type="number" min="0" :disabled="decimalDisabled" />
        </label>
      </div>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '默认值' : 'Default value' }}</span>
        <input v-model="form.defaultValue" class="input" type="text" />
      </label>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '唯一键名' : 'Unique key name' }}</span>
        <input v-model="form.uniqueKeyName" class="input" type="text" />
      </label>
      <label class="column-dialog__field column-dialog__field--wide">
        <span>{{ store.zh ? '约束' : 'Constraint' }}</span>
        <textarea v-model="form.constraint" class="input" rows="2"></textarea>
      </label>
      <label class="column-dialog__field column-dialog__field--wide">
        <span>{{ store.zh ? '描述' : 'Description' }}</span>
        <textarea v-model="form.description" class="input" rows="3"></textarea>
      </label>
    </div>

    <div v-else class="column-dialog__form">
      <label class="column-dialog__field">
        <span>{{ store.zh ? '字符集' : 'Character set' }}</span>
        <input v-model="form.characterSet" class="input" type="text" />
      </label>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '排序规则' : 'Collation' }}</span>
        <input v-model="form.collation" class="input" type="text" />
      </label>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '类型参数 args' : 'Type arguments' }}</span>
        <input v-model="form.args" class="input" type="text" :disabled="typeDisabled" />
      </label>
      <label class="column-dialog__field">
        <span>{{ store.zh ? '数组维度' : 'Array dimension' }}</span>
        <input
          v-model="form.arrayDimension"
          class="input"
          type="number"
          min="0"
          :disabled="typeDisabled || !form.array"
        />
      </label>
      <div class="column-dialog__checks column-dialog__field--wide">
        <label>
          <input v-model="form.unsigned" type="checkbox" :disabled="typeDisabled" />
          UNSIGNED
        </label>
        <label>
          <input v-model="form.zerofill" type="checkbox" :disabled="typeDisabled" />
          ZEROFILL
        </label>
        <label>
          <input v-model="form.binary" type="checkbox" :disabled="typeDisabled" />
          BINARY
        </label>
        <label>
          <input v-model="form.array" type="checkbox" :disabled="typeDisabled" />
          ARRAY
        </label>
        <label>
          <input v-model="form.charSemantics" type="checkbox" :disabled="typeDisabled" />
          CHAR SEMANTICS
        </label>
      </div>
      <fieldset class="column-dialog__sequence column-dialog__field--wide">
        <legend>{{ store.zh ? '自动增量序列设置' : 'Auto-increment sequence' }}</legend>
        <div class="column-dialog__form">
          <label class="column-dialog__field">
            <span>{{ store.zh ? '序列名' : 'Name' }}</span>
            <input v-model="form.autoIncrementSetting.name" class="input" />
          </label>
          <label class="column-dialog__field">
            <span>Schema</span>
            <input v-model="form.autoIncrementSetting.schema" class="input" />
          </label>
          <label class="column-dialog__field">
            <span>{{ store.zh ? '步长' : 'Increment' }}</span>
            <input v-model="form.autoIncrementSetting.increment" class="input" type="number" />
          </label>
          <label class="column-dialog__field">
            <span>{{ store.zh ? '起始值' : 'Start' }}</span>
            <input v-model="form.autoIncrementSetting.start" class="input" type="number" />
          </label>
          <label class="column-dialog__field">
            <span>{{ store.zh ? '最小值' : 'Minimum' }}</span>
            <input v-model="form.autoIncrementSetting.minValue" class="input" type="number" />
          </label>
          <label class="column-dialog__field">
            <span>{{ store.zh ? '最大值' : 'Maximum' }}</span>
            <input v-model="form.autoIncrementSetting.maxValue" class="input" type="number" />
          </label>
          <label class="column-dialog__field">
            <span>{{ store.zh ? '缓存' : 'Cache' }}</span>
            <input v-model="form.autoIncrementSetting.cache" class="input" type="number" />
          </label>
          <label class="column-dialog__field">
            <span>{{ store.zh ? '数据类型' : 'Data type' }}</span>
            <input v-model="form.autoIncrementSetting.dataType" class="input" />
          </label>
          <div class="column-dialog__checks column-dialog__field--wide">
            <label>
              <input v-model="form.autoIncrementSetting.nocache" type="checkbox" />
              NO CACHE
            </label>
            <label>
              <input v-model="form.autoIncrementSetting.cycle" type="checkbox" />
              CYCLE
            </label>
            <label>
              <input v-model="form.autoIncrementSetting.order" type="checkbox" />
              ORDER
            </label>
          </div>
        </div>
      </fieldset>
    </div>

    <p v-if="validationError || store.error" class="column-dialog__error">{{ validationError || store.error }}</p>

    <template #footer>
      <button class="button" type="button" @click="emit('close')">{{ store.zh ? '取消' : 'Cancel' }}</button>
      <button class="button button--primary" type="button" @click="save">{{ store.zh ? '确定' : 'OK' }}</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.column-dialog__tabs {
  display: flex;
  gap: 6px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border);
  padding-bottom: 10px;
}

.column-dialog__notice {
  margin: 0 0 12px;
  padding: 8px 10px;
  border-left: 3px solid var(--accent);
  background: var(--hover);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.5;
}

.column-dialog__form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.column-dialog__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.column-dialog__field > span,
.column-dialog__sizes span {
  color: var(--muted);
  font-size: 11px;
}

.column-dialog__field--wide {
  grid-column: 1 / -1;
}

.column-dialog__sizes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.column-dialog__sizes label {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.column-dialog__checks {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
}

/* 约束标记固定在 Basic 顶部，避免长表单中反复滚动查找 */
.column-dialog__checks--top {
  padding: 9px 11px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--panel);
}

.column-dialog__checks label {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 12px;
}

.column-dialog__checks input {
  accent-color: var(--accent);
}

.column-dialog__sequence {
  margin: 4px 0 0;
  padding: 12px;
  border: 1px solid var(--border);
  border-radius: 5px;
}

.column-dialog__sequence legend {
  padding: 0 6px;
  color: var(--muted);
  font-size: 12px;
}

.column-dialog__error {
  margin: 14px 0 0;
  color: var(--danger);
  font-size: 12px;
}

textarea.input {
  resize: vertical;
}

@media (max-width: 640px) {
  .column-dialog__form {
    grid-template-columns: 1fr;
  }

  .column-dialog__field--wide {
    grid-column: auto;
  }
}
</style>
