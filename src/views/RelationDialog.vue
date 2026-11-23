<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 关系新增与编辑：选择父子表、引用项、基数和参照操作，保存时统一维护外键 -->
<script setup lang="ts">
import { computed, reactive, shallowRef } from 'vue'
import {
  createRelationDraft,
  relationReferenceOptions,
  toRelationDraft,
  type RelationReferenceKind,
} from '../core/model/relation-editor'
import type { RelationModel } from '../core/model/types'
import { useDiagramStore } from '../stores/diagram'
import AppDialog from './AppDialog.vue'
import SearchableSelect, { type SearchableOption } from './SearchableSelect.vue'

const props = defineProps<{
  relation: RelationModel | null
}>()

const emit = defineEmits<{
  close: []
  save: [draft: ReturnType<typeof createRelationDraft>]
}>()

const store = useDiagramStore()
const model = store.model
if (!model) throw new Error('尚未打开 ERM 模型')
const draft = reactive(props.relation ? toRelationDraft(props.relation) : createRelationDraft(model))
const validationError = shallowRef('')

const tableOptions = computed<SearchableOption[]>(() => (store.model?.tables ?? []).map((table) => ({
  value: table.id,
  label: `${table.logicalName || table.physicalName || '(未命名)'} / ${table.physicalName}`,
  keywords: table.description,
})))

const references = computed(() => store.model
  ? relationReferenceOptions(store.model, draft.sourceTableId)
  : [])

const referenceOptions = computed<SearchableOption[]>(() => references.value.map((reference) => ({
  value: `${reference.kind}:${reference.id}`,
  label: reference.label,
  keywords: reference.columnIds.join(' '),
})))

const referenceValue = computed({
  get: () => `${draft.referenceKind}:${draft.referenceId}`,
  set: (value: string) => selectReference(value),
})

/** 参照动作：带中文说明，实际值仍是 SQL 标准动作，便于直接生成 DDL */
function actionOptions(current: string): SearchableOption[] {
  const values = ['RESTRICT', 'CASCADE', 'NO ACTION', 'SET NULL']
  if (current && !values.includes(current)) values.push(current)
  const zhLabel = (v: string): string => ({
    RESTRICT: '限制(RESTRICT)',
    CASCADE: '级联(CASCADE)',
    'NO ACTION': '无动作(NO ACTION)',
    'SET NULL': '置空(SET NULL)',
  } as Record<string, string>)[v] ?? v
  return values.map((value) => ({ value, label: store.zh ? zhLabel(value) : value }))
}

/** 切换父表后必须重置引用项，避免沿用另一张表的字段 id */
function sourceChanged(): void {
  const first = references.value[0]
  draft.referenceKind = first?.kind ?? 'primaryKey'
  draft.referenceId = first?.id ?? ''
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
}

/** 保存前校验基本引用，具体外键重绑由核心命令原子执行 */
function save(): void {
  if (!draft.sourceTableId || !draft.targetTableId) {
    validationError.value = store.zh ? '请选择父表和子表' : 'Select both parent and child tables'
    return
  }
  if (references.value.length === 0) {
    validationError.value = store.zh ? '父表没有可用于关系的主键、组合唯一键或唯一字段' : 'The parent table has no primary key, complex unique key, or unique column'
    return
  }
  validationError.value = ''
  emit('save', { ...draft })
}
</script>

<template>
  <AppDialog
    :title="relation ? (store.zh ? '编辑关系' : 'Edit relation') : (store.zh ? '新增关系' : 'New relation')"
    width="760px"
    @close="emit('close')"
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
        <SearchableSelect v-model="draft.targetTableId" :options="tableOptions" />
      </label>
      <label class="relation-dialog__field relation-dialog__field--wide">
        <span>{{ store.zh ? '引用项' : 'Reference' }}</span>
        <SearchableSelect v-model="referenceValue" :options="referenceOptions" />
        <small v-if="referenceOptions.length === 0" class="relation-dialog__warning">{{ store.zh ? '当前父表没有可用的引用项。' : 'No reference is available in the parent table.' }}</small>
      </label>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '父表基数' : 'Parent cardinality' }}</span>
        <select v-model="draft.parentCardinality" class="input">
          <option value="1">1</option><option value="0..1">0..1</option>
        </select>
      </label>
      <label class="relation-dialog__field">
        <span>{{ store.zh ? '子表基数' : 'Child cardinality' }}</span>
        <select v-model="draft.childCardinality" class="input">
          <option value="1">1</option><option value="0..1">0..1</option><option value="1..n">1..n</option><option value="0..n">0..n</option>
        </select>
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
    <p class="muted">{{ store.zh ? '更改父表、子表或引用项会同步重绑外键；仅修改名称、基数或参照动作不会重建字段。' : 'Changing tables or references rebinds foreign keys. Name, cardinality, and action changes keep existing columns.' }}</p>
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
}
</style>
