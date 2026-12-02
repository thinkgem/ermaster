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
 * 高级表属性字段：表编辑与 ERM 设置共用同一套界面和数据结构。
 * 存储引擎、字符集、排序规则改为可搜索下拉框，支持：
 *   - 预置候选值快速选择
 *   - 字符集 → 排序规则 自动联动（MySQLDBManager.getCollationList 同款行为）
 *   - 自定义输入兜底（SearchableSelect 支持自由值）
 -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { TablePropertiesModel } from '../../core/model/types'
import { ALL_COLLATIONS, CHARSET_COLLATIONS, MYSQL_STORAGE_ENGINES } from '../../core/model/constants'
import { useDiagramStore } from '../../stores/diagram'
import SearchableSelect from './SearchableSelect.vue'

const props = defineProps<{ model: TablePropertiesModel }>()
const store = useDiagramStore()
const model = props.model

/** 存储引擎候选：硬编码 MySQL 常用引擎 + 允许自定义输入 */
const engineOptions = MYSQL_STORAGE_ENGINES.map((engine) => ({ value: engine, label: engine }))

/** 字符集候选：从 CHARSET_COLLATIONS 的 key 派生 */
const charsetOptions = Object.keys(CHARSET_COLLATIONS).map((charset) => ({ value: charset, label: charset }))

/**
 * 排序规则候选：跟随当前字符集变化。
 * 选了某个字符集 → 下拉框只展示该字符集的排序规则；
 * 留空或选了不在预置列表里的字符集 → 展示全部排序规则作为兜底。
 */
const collationOptions = computed(() => {
  const current = model.characterSet?.trim().toLowerCase()
  if (current && CHARSET_COLLATIONS[current]) {
    return CHARSET_COLLATIONS[current].map((c) => ({ value: c, label: c }))
  }
  return ALL_COLLATIONS.map((c) => ({ value: c, label: c }))
})

/**
 * 监听字符集变化，自动重置排序规则。
 * 行为对齐 MySQLAdvancedComposite.addListener()：字符集变化时清空排序规则让用户重新选择。
 */
watch(
  () => model.characterSet,
  (next, prev) => {
    if (next === prev) return
    const normalized = next?.trim().toLowerCase()
    const collations = normalized ? CHARSET_COLLATIONS[normalized] : undefined
    // 当前排序规则不在新候选里 → 清空，让用户重新选
    if (model.collation && collations && !collations.includes(model.collation.toLowerCase())) {
      model.collation = ''
    }
  },
)

/** 文本主键长度：只允许非负整数 */
function pkLengthValid(value: string): boolean {
  if (!value.trim()) return true // 空值允许（保存时 P0-5 校验会在"表有文本类型主键且该值为空"时阻止）
  return /^\d+$/.test(value.trim())
}
</script>

<template>
  <div class="properties-fields">
    <label class="properties-fields__field">
      <span>Schema</span>
      <input v-model="model.schema" class="input" />
    </label>
    <label class="properties-fields__field">
      <span>Tablespace ID</span>
      <input v-model="model.tablespaceId" class="input" />
    </label>

    <label class="properties-fields__field">
      <span>{{ store.zh ? '存储引擎' : 'Storage engine' }}</span>
      <SearchableSelect
        v-model="model.storageEngine"
        :options="engineOptions"
        :placeholder="store.zh ? '默认引擎' : 'Default'"
      />
    </label>

    <label class="properties-fields__field">
      <span>{{ store.zh ? '字符集' : 'Character set' }}</span>
      <SearchableSelect
        v-model="model.characterSet"
        :options="charsetOptions"
        :placeholder="store.zh ? '默认字符集' : 'Default'"
      />
    </label>

    <label class="properties-fields__field">
      <span>{{ store.zh ? '排序规则' : 'Collation' }}</span>
      <SearchableSelect
        v-model="model.collation"
        :options="collationOptions"
        :placeholder="store.zh ? '默认排序规则' : 'Default'"
      />
    </label>

    <label class="properties-fields__field">
      <span>{{ store.zh ? '文本主键长度' : 'Text PK length' }}</span>
      <input
        v-model="model.primaryKeyLengthOfText"
        class="input"
        type="number"
        min="0"
        :class="{
          'properties-fields__invalid': model.primaryKeyLengthOfText && !pkLengthValid(model.primaryKeyLengthOfText),
        }"
      />
    </label>

    <label class="properties-fields__check">
      <input v-model="model.withoutOids" type="checkbox" />
      {{ store.zh ? '无 OIDS（WITHOUT OIDS）' : 'WITHOUT OIDS' }}
    </label>
  </div>
</template>

<style scoped>
.properties-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px 16px;
}

.properties-fields__field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
}

.properties-fields__field > span {
  color: var(--muted);
  font-size: 11px;
}

.properties-fields__check {
  display: flex;
  grid-column: 1 / -1;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}

.properties-fields__check input {
  accent-color: var(--accent);
}

.properties-fields__invalid {
  border-color: var(--danger, #c0392b) !important;
}

@media (max-width: 720px) {
  .properties-fields {
    grid-template-columns: 1fr;
  }
}
</style>
