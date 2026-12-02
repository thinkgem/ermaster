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

<!-- 帮助与快捷键：画布操作、快捷键与关于信息 -->
<script setup lang="ts">
import packageInfo from '../../../package.json'
import { useDiagramStore } from '../../stores/diagram'
import AppDialog from './AppDialog.vue'

const emit = defineEmits<{
  close: []
}>()

const store = useDiagramStore()
const appVersion = packageInfo.version
const isMac = /mac/i.test(globalThis.navigator?.platform ?? '')
</script>

<template>
  <AppDialog :title="store.zh ? '帮助与快捷键' : 'Help & shortcuts'" width="560px" @close="emit('close')">
    <div class="help">
      <h3 class="help__section">{{ store.zh ? '画布操作' : 'Canvas' }}</h3>
      <ul class="help__list">
        <li>
          <kbd>{{ store.zh ? '双击画布' : 'Double-click canvas' }}</kbd>
          <span>{{ store.zh ? '打开 ERM 设置（画布详情）' : 'Open ERM settings' }}</span>
        </li>
        <li>
          <kbd>{{ store.zh ? '双击节点' : 'Double-click node' }}</kbd>
          <span>{{ store.zh ? '编辑表/字段/备注/组/关系' : 'Edit table / column / note / group / relation' }}</span>
        </li>
        <li>
          <kbd>{{ store.zh ? '鼠标滚轮' : 'Mouse wheel' }}</kbd>
          <span>{{ store.zh ? '缩放画布' : 'Zoom canvas' }}</span>
        </li>
        <li>
          <kbd>{{ store.zh ? '拖动节点' : 'Drag node' }}</kbd>
          <span>{{ store.zh ? '移动位置' : 'Move position' }}</span>
        </li>
        <li>
          <kbd>{{ isMac ? '按住 ⌘ + 点击' : '按住 Ctrl + 点击' }}</kbd>
          <span>
            {{ store.zh ? '追加 / 取消选择节点（仅高亮）' : 'Add / remove node from selection (highlight only)' }}
          </span>
        </li>
        <li>
          <kbd>{{ store.zh ? '按住 Shift + 拖拽' : 'Shift + drag' }}</kbd>
          <span>{{ store.zh ? '区域框选多个节点（仅高亮）' : 'Marquee-select nodes (highlight only)' }}</span>
        </li>
        <li>
          <kbd>{{ store.zh ? '悬停右下角 + 拖拽' : 'Hover bottom-right corner + drag' }}</kbd>
          <span>{{ store.zh ? '调整节点大小' : 'Resize node' }}</span>
        </li>
      </ul>
      <h3 class="help__section">{{ store.zh ? '快捷键' : 'Keyboard shortcuts' }}</h3>
      <ul class="help__list">
        <li>
          <kbd>{{ isMac ? '⌘Z' : 'Ctrl+Z' }}</kbd>
          <span>{{ store.zh ? '撤销' : 'Undo' }}</span>
        </li>
        <li>
          <kbd>{{ isMac ? '⇧⌘Z' : 'Ctrl+Y' }}</kbd>
          <span>{{ store.zh ? '重做' : 'Redo' }}</span>
        </li>
        <li>
          <kbd>{{ isMac ? '⌘A' : 'Ctrl+A' }}</kbd>
          <span>{{ store.zh ? '画布上选中第一个可编辑节点' : 'Select first node on canvas' }}</span>
        </li>
        <li>
          <kbd>{{ isMac ? '⌘C' : 'Ctrl+C' }}</kbd>
          <span>{{ store.zh ? '复制选中节点到内存剪贴板' : 'Copy selected node to clipboard' }}</span>
        </li>
        <li>
          <kbd>{{ isMac ? '⌘V' : 'Ctrl+V' }}</kbd>
          <span>{{ store.zh ? '粘贴节点（偏移位置 + 名称加 _copy）' : 'Paste node (offset + rename _copy)' }}</span>
        </li>
        <li>
          <kbd>{{ isMac ? '⌘D' : 'Ctrl+D' }}</kbd>
          <span>{{ store.zh ? '快速复制（原地偏移）' : 'Quick duplicate' }}</span>
        </li>
        <li>
          <kbd>Esc</kbd>
          <span>{{ store.zh ? '取消放置模式 / 关闭下拉' : 'Cancel placement / close dropdown' }}</span>
        </li>
        <li>
          <kbd>Delete / Backspace</kbd>
          <span>
            {{ store.zh ? '删除选中的表、视图、备注或关系' : 'Delete selected table, view, note, or relation' }}
          </span>
        </li>
      </ul>
      <h3 class="help__section">{{ store.zh ? '关于' : 'About' }}</h3>
      <div class="help__about">
        <p>
          <template v-if="store.zh">
            <strong>ERMaster</strong>
            包括 Web / DBX 插件版，提供 ER 图查看与编辑、*.erm 模型保真读写，并可导出十多种数据库方言的 DDL、
            HTML、Excel、SVG 和 PNG。*.erm 也可作为静态网页直接部署查阅。
          </template>
          <template v-else>
            <strong>ERMaster</strong>
            includes Web / DBX plugin editions, providing ER diagram viewing and editing, lossless *.erm read/write, and
            exporting DDL for more than ten database dialects, HTML, Excel, SVG and PNG. *.erm can also be deployed
            directly as a static web page for viewing.
          </template>
        </p>
        <p>
          {{ store.zh ? '版本' : 'Version' }}：
          <strong>v{{ appVersion }}</strong>
          &nbsp;·&nbsp; {{ store.zh ? '作者' : 'Author' }}：
          <strong>ThinkGem</strong>
          &nbsp;·&nbsp; {{ store.zh ? '网址' : 'Website' }}：
          <a href="https://jeesite.com" target="_blank" rel="noopener noreferrer">jeesite.com</a>
        </p>
        <p>
          {{ store.zh ? '仓库' : 'Repository' }}：
          <a href="https://github.com/thinkgem/ermaster" target="_blank" rel="noopener noreferrer">github.com/thinkgem/ermaster</a>
        </p>
      </div>
    </div>
    <template #footer>
      <button class="button button--primary" type="button" @click="emit('close')">
        {{ store.zh ? '关闭' : 'Close' }}
      </button>
    </template>
  </AppDialog>
</template>

<style scoped>
/* 帮助对话框 */
.help {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0 8px;
}
.help__section {
  margin: 14px 0 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.help__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.help__list li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.help__list kbd {
  display: inline-block;
  padding: 2px 8px;
  border: 1px solid var(--border);
  border-radius: 4px;
  background: var(--panel);
  font-family: var(--mono);
  font-size: 12px;
  min-width: 80px;
  text-align: center;
  color: var(--text);
}
.help__list span {
  color: var(--text);
}
.help__about {
  margin-top: 4px;
  padding: 12px 14px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--panel);
}
.help__about p {
  margin: 4px 0;
  font-size: 13px;
}
.help__about a {
  color: var(--accent);
  text-decoration: none;
}
.help__about a:hover {
  text-decoration: underline;
}
</style>
