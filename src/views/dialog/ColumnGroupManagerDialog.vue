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

<!-- 字段组管理：统一查看、新建、编辑和删除全局字段组 -->
<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { toColumnGroupDraft, type ColumnGroupDraft } from '../../core/model/editor'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'
import GroupDialog from './GroupDialog.vue'

const emit = defineEmits<{
  close: []
}>()

const store = useDiagramStore()
const editingDraft = shallowRef<ColumnGroupDraft | null>(null)
const pendingDeleteId = shallowRef('')
const validationError = shallowRef('')

/** 当前文档中的全部全局字段组 */
const groups = computed(() => store.model?.columnGroups ?? [])

/** 统计字段组被哪些表或视图引用 */
function usedBy(groupId: string): string[] {
  return [...(store.model?.tables ?? []), ...(store.model?.views ?? [])]
    .filter((item) => item.columns.some((column) => column.columnGroupId === groupId))
    .map((item) => item.physicalName || item.logicalName || item.id)
}

/** 新建空白字段组草稿，id 为空表示保存时创建 */
function startCreate(): void {
  validationError.value = ''
  editingDraft.value = { id: '', groupName: '', columns: [] }
}

/** 编辑已有字段组 */
function startEdit(groupId: string): void {
  const group = groups.value.find((item) => item.id === groupId)
  if (!group) return
  validationError.value = ''
  editingDraft.value = toColumnGroupDraft(group)
}

/** 组编辑弹窗返回：新增与编辑分别走不同命令，成功后关闭子弹窗 */
function applyGroup(draft: ColumnGroupDraft): void {
  const saved = draft.id ? store.saveColumnGroup(draft) : store.createColumnGroup(draft)
  if (!saved) {
    validationError.value = store.error
    return
  }
  validationError.value = ''
  editingDraft.value = null
}

/** 第一次点击进入确认态，再次点击才真正删除，避免误删 */
function requestDelete(groupId: string): void {
  validationError.value = ''
  if (pendingDeleteId.value !== groupId) {
    pendingDeleteId.value = groupId
    return
  }
  if (store.deleteColumnGroup(groupId)) {
    pendingDeleteId.value = ''
  } else {
    validationError.value = store.error
    pendingDeleteId.value = ''
  }
}
</script>

<template>
  <AppDialog :title="store.zh ? '字段组管理' : 'Column groups'" width="760px" @close="emit('close')">
    <div class="group-manager__toolbar">
      <strong>{{ store.zh ? '全局字段组' : 'Global column groups' }}（{{ groups.length }}）</strong>
      <span class="group-manager__spacer"></span>
      <button class="button button--primary" type="button" @click="startCreate">
        {{ store.zh ? '新增字段组' : 'Add group' }}
      </button>
    </div>

    <p v-if="groups.length === 0" class="muted">
      {{ store.zh ? '还没有字段组，点击“新增字段组”创建。' : 'No column groups yet. Use "Add group" to create one.' }}
    </p>
    <ul v-else class="group-manager__list">
      <li v-for="group in groups" :key="group.id" class="group-manager__item">
        <div class="group-manager__info">
          <strong>{{ group.groupName || (store.zh ? '（未命名组）' : '(unnamed group)') }}</strong>
          <span class="muted">{{ group.columns.length }} {{ store.zh ? '个字段' : 'columns' }}</span>
          <span class="muted group-manager__usage">
            {{ store.zh ? '引用：' : 'Used by: ' }}{{ usedBy(group.id).join('、') || (store.zh ? '未被引用' : 'none') }}
          </span>
        </div>
        <div class="group-manager__actions">
          <button class="button button--sm" type="button" @click="startEdit(group.id)">
            {{ store.zh ? '编辑' : 'Edit' }}
          </button>
          <button
            class="button button--sm"
            :class="{ 'group-manager__danger': pendingDeleteId === group.id }"
            type="button"
            @click="requestDelete(group.id)"
          >
            {{ pendingDeleteId === group.id ? (store.zh ? '确认删除' : 'Confirm') : store.zh ? '删除' : 'Delete' }}
          </button>
        </div>
      </li>
    </ul>

    <p v-if="validationError" class="group-manager__error">{{ validationError }}</p>
    <p class="muted">
      {{
        store.zh
          ? '修改组字段会影响所有引用该组的表；被引用的组不能删除。'
          : 'Editing a group affects every table referencing it; groups in use cannot be deleted.'
      }}
    </p>

    <GroupDialog
      v-if="editingDraft"
      :key="editingDraft.id || '__new_group__'"
      :draft="editingDraft"
      :database="store.database"
      @close="editingDraft = null"
      @save="applyGroup"
    />

    <template #footer>
      <button class="button" type="button" @click="emit('close')">{{ store.zh ? '关闭' : 'Close' }}</button>
    </template>
  </AppDialog>
</template>

<style scoped>
.group-manager__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.group-manager__spacer {
  flex: 1;
}

.group-manager__list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0 0 12px;
  padding: 0;
  list-style: none;
}

.group-manager__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--border);
  border-radius: 5px;
}

.group-manager__info {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.group-manager__usage {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-manager__actions {
  display: flex;
  flex: none;
  gap: 8px;
}

.group-manager__danger {
  border-color: var(--danger, #d14343);
  color: var(--danger, #d14343);
}

.group-manager__error {
  margin: 0 0 8px;
  color: var(--danger, #d14343);
}
</style>
