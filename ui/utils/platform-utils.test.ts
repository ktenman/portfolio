import { expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

it('knows the platform names of the last visit before the server answers', async () => {
  const lastVisit = await import('./platform-utils')
  lastVisit.setPlatformDisplayNames([{ name: 'LIGHTYEAR', displayName: 'Lightyear Õ' }])
  await nextTick()
  vi.resetModules()

  const { formatPlatformName } = await import('./platform-utils')

  expect(formatPlatformName('LIGHTYEAR')).toBe('Lightyear Õ')
})
