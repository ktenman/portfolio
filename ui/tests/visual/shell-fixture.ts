import { API_ENDPOINTS } from '../../constants/api'
import { Theme } from '../../models/generated/domain-models'
import { apiRoute, type RouteStub } from './stub'

const BUILD_INFO = {
  hash: 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678',
  time: '2026-08-07T09:15:00Z',
}

export const stubShell: RouteStub = async page => {
  await page.clock.setSystemTime(new Date('2026-12-30T12:00:00Z'))
  await page.route(apiRoute(API_ENDPOINTS.BUILD_INFO), route => route.fulfill({ json: BUILD_INFO }))
  await page.route(apiRoute(API_ENDPOINTS.PREFERENCES), route =>
    route.fulfill({ json: { owner: 'visual', theme: Theme.AUTO, settings: {} } })
  )
  await page.route(apiRoute(`${API_ENDPOINTS.PREFERENCES}/settings/\\w+`), route =>
    route.fulfill({ status: 204 })
  )
  await page.route(apiRoute(`${API_ENDPOINTS.POFF}/enabled`), route =>
    route.fulfill({ json: true })
  )
}
