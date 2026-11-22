import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './style.css'

// 插件入口：Pinia 负责文档与撤销栈状态，宿主桥接在 bridge/ 中按需初始化
createApp(App).use(createPinia()).mount('#app')
