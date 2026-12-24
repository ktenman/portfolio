import { createApp } from 'vue'
import { VueQueryPlugin } from '@tanstack/vue-query'
import App from './app.vue'
import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/geist-mono/wght.css'
import './styles/theme.css'
import router from './router/index'
import { useAuthState } from './composables/use-auth-state'
import { useEnumValues } from './composables/use-enum-values'
import { recallSettings } from './composables/use-setting'
import { useTheme } from './composables/use-theme'
import { preferencesService } from './services/api'
import { forgetReload, reloadOnce } from './utils/dom'

window.addEventListener('vite:preloadError', reloadOnce)

const saved = preferencesService.get().catch(() => null)
useTheme().recall(saved)
recallSettings(saved)
useAuthState().checkAuth()
useEnumValues().loadAll()

const app = createApp(App)

app.use(VueQueryPlugin)
app.use(router)

router.isReady().then(() => {
  forgetReload()
  app.mount('#app')
})
