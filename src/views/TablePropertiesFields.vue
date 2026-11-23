<!--
 * Copyright (c) 2013-Now `https://jeesite.com` All rights reserved.
 * No deletion without permission, or be held responsible to law.
 * @author ThinkGem
-->

<!-- 高级表属性字段：表编辑与 ERM 设置共用同一套界面和数据结构 -->
<script setup lang="ts">
import type { TablePropertiesModel } from '../core/model/types'
import { useDiagramStore } from '../stores/diagram'

const props = defineProps<{ model: TablePropertiesModel }>()
const store = useDiagramStore()
const model = props.model
</script>

<template>
  <div class="properties-fields">
    <label class="properties-fields__field"><span>Schema</span><input v-model="model.schema" class="input" /></label>
    <label class="properties-fields__field"><span>Tablespace ID</span><input v-model="model.tablespaceId" class="input" /></label>
    <label class="properties-fields__field"><span>{{ store.zh ? '存储引擎' : 'Storage engine' }}</span><input v-model="model.storageEngine" class="input" /></label>
    <label class="properties-fields__field"><span>{{ store.zh ? '字符集' : 'Character set' }}</span><input v-model="model.characterSet" class="input" /></label>
    <label class="properties-fields__field"><span>{{ store.zh ? '排序规则' : 'Collation' }}</span><input v-model="model.collation" class="input" /></label>
    <label class="properties-fields__field"><span>{{ store.zh ? '文本主键长度' : 'Text primary key length' }}</span><input v-model="model.primaryKeyLengthOfText" class="input" type="number" min="0" /></label>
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

@media (max-width: 720px) {
  .properties-fields {
    grid-template-columns: 1fr;
  }
}
</style>
