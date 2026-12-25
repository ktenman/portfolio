import { mount, VueWrapper } from '@vue/test-utils'
import { QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { createMemoryHistory, createRouter } from 'vue-router'
import { vi } from 'vitest'
import router from '../router/index'

export function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

export function onNarrowScreen() {
  const screen = Object.assign(new EventTarget(), { matches: false })
  vi.stubGlobal('matchMedia', () => screen)
  return screen
}

export function renderWithProviders(
  component: any,
  attachTo?: HTMLElement
): VueWrapper<any> & {
  queryClient: QueryClient
} {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
        staleTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  })

  const testRouter = createRouter({
    history: createMemoryHistory(),
    routes: router.options.routes,
  })

  testRouter.push('/')

  const wrapper = mount(component, {
    attachTo,
    global: {
      plugins: [[VueQueryPlugin, { queryClient }], testRouter],
    },
  })

  return Object.assign(wrapper, { queryClient })
}

export const gridOf = (wrapper: VueWrapper) => wrapper.find('[role="application"]')

export const cellNamed = (wrapper: VueWrapper, name: string) =>
  wrapper.find(`[aria-label^="${name}"]`)

export const pressKey = (wrapper: VueWrapper, init: KeyboardEventInit) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  gridOf(wrapper).element.dispatchEvent(event)
  return event.defaultPrevented
}

export const selections = (wrapper: VueWrapper) => wrapper.emitted('select')?.map(([key]) => key)
