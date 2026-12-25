import { createApp } from 'vue'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import App from './app.vue'
import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import './styles/theme.css'
import router from './router/index'
import { useEnumValues } from './composables/use-enum-values'
import { recallSettings } from './composables/use-setting'
import { useTheme } from './composables/use-theme'
import { preferencesService } from './services/api'
import { forgetReload, reloadOnce } from './utils/dom'
import { keepSnapshot } from './utils/query-snapshot'

window.addEventListener('vite:preloadError', reloadOnce)

const saved = preferencesService.get().catch(() => null)
useTheme().recall(saved)
recallSettings(saved)
useEnumValues().loadAll()

const queryClient = new QueryClient()
const restored = keepSnapshot(queryClient, import.meta.url)

const app = createApp(App)

app.use(VueQueryPlugin, { queryClient })
app.use(router)

Promise.all([router.isReady(), restored]).then(() => {
  forgetReload()
  app.mount('#app')
})
