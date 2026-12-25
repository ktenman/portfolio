import { expect, it, vi } from 'vitest'
import NavBar from './components/nav-bar.vue'
import { utilityService } from './services/api'
import { renderWithProviders } from './tests/test-utils'
import App from './app.vue'

const { player } = vi.hoisted(() => ({
  player: { recall: vi.fn(), attach: vi.fn(), started: { value: false } },
}))

vi.mock('./services/api')
vi.mock('./composables/use-radio-player', () => ({ useRadioPlayer: () => player }))
vi.mock('./composables/use-live-updates', () => ({ useLiveUpdates: vi.fn() }))

it('should show the page and recall the player before the build info has answered', () => {
  vi.mocked(utilityService.getBuildInfo).mockReturnValue(new Promise(() => {}))

  const wrapper = renderWithProviders(App)

  expect([wrapper.findComponent(NavBar).exists(), player.recall.mock.calls.length]).toEqual([
    true,
    1,
  ])
})
