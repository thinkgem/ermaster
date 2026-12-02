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
  通用 XML 属性编辑器：字段配置由详情面板提供，修改通过事件交给 store。
  使用 change 而非 input 提交，确保一次字段提交只生成一条撤销记录。
-->
<script setup lang="ts">
import { childText, type XmlElement } from '../../core/xml/types'
import SearchableSelect from './SearchableSelect.vue'

/** 下拉选项 */
interface FieldOption {
  value: string
  label: string
}

/** 属性字段配置 */
interface PropertyField {
  name: string
  label: string
  kind?: 'text' | 'textarea' | 'boolean' | 'number' | 'select'
  wide?: boolean
  options?: FieldOption[]
}

const props = withDefaults(
  defineProps<{
    element: XmlElement
    fields: PropertyField[]
    disabledFields?: string[]
  }>(),
  {
    disabledFields: () => [],
  },
)

const emit = defineEmits<{
  update: [element: XmlElement, name: string, value: string | boolean]
}>()

/** 读取字段显示值；ERMaster 的 null 文本在输入框中表现为空 */
function valueOf(name: string): string {
  const value = childText(props.element, name)
  return value === 'null' ? '' : value
}

/** 字段是否只读 */
function isDisabled(name: string): boolean {
  return props.disabledFields.includes(name)
}

/** 提交文本、数值或下拉字段 */
function updateText(field: PropertyField, event: Event): void {
  const target = event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
  emit('update', props.element, field.name, target.value)
}

/** 提交布尔字段 */
function updateBoolean(field: PropertyField, event: Event): void {
  emit('update', props.element, field.name, (event.target as HTMLInputElement).checked)
}
</script>

<template>
  <div class="property-editor">
    <label
      v-for="field in fields"
      :key="field.name"
      class="property-field"
      :class="{
        'property-field--wide': field.wide || field.kind === 'textarea',
        'property-field--boolean': field.kind === 'boolean',
      }"
      :data-field="field.name"
    >
      <span v-if="field.kind !== 'boolean'" class="property-field__label">{{ field.label }}</span>
      <textarea
        v-if="field.kind === 'textarea'"
        class="input property-field__textarea"
        :value="valueOf(field.name)"
        :disabled="isDisabled(field.name)"
        rows="3"
        @change="updateText(field, $event)"
      ></textarea>
      <SearchableSelect
        v-else-if="field.kind === 'select'"
        :model-value="valueOf(field.name)"
        :options="field.options ?? []"
        :disabled="isDisabled(field.name)"
        @update:model-value="emit('update', props.element, field.name, $event)"
      />
      <input
        v-else-if="field.kind === 'boolean'"
        type="checkbox"
        :checked="valueOf(field.name) === 'true'"
        :disabled="isDisabled(field.name)"
        @change="updateBoolean(field, $event)"
      />
      <input
        v-else
        class="input"
        :type="field.kind === 'number' ? 'number' : 'text'"
        :step="field.kind === 'number' ? 'any' : undefined"
        :value="valueOf(field.name)"
        :disabled="isDisabled(field.name)"
        @change="updateText(field, $event)"
      />
      <span v-if="field.kind === 'boolean'" class="property-field__label">{{ field.label }}</span>
    </label>
  </div>
</template>

<style scoped>
.property-editor {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px 14px;
  margin: 8px 0 16px;
}

.property-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.property-field--wide {
  grid-column: 1 / -1;
}

.property-field--boolean {
  flex-direction: row;
  align-items: center;
  align-self: end;
  min-height: 32px;
}

.property-field--boolean input {
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--accent);
}

.property-field__label {
  color: var(--muted);
  font-size: 11px;
}

.property-field__textarea {
  min-height: 66px;
  resize: vertical;
}

.input:disabled,
.input:read-only {
  opacity: 0.65;
  cursor: not-allowed;
}
</style>
