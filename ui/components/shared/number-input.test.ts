import { h, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { mount, type DOMWrapper } from '@vue/test-utils'
import NumberInput from './number-input.vue'

const createField = (start: number, attachTo?: HTMLElement) => {
  const stored = ref(start)
  const wrapper = mount(
    () =>
      h(NumberInput, {
        modelValue: stored.value,
        'onUpdate:modelValue': (value: number) => {
          stored.value = value
        },
      }),
    { attachTo }
  )
  return { wrapper, stored, input: wrapper.find('input') }
}

const type = (input: DOMWrapper<HTMLInputElement>, text: string) => {
  input.element.value = text
  return input.trigger('input')
}

const typeUnfinishedNumber = (input: DOMWrapper<HTMLInputElement>) => {
  Object.defineProperty(input.element, 'validity', { value: { badInput: true } })
  return type(input, '')
}

describe('NumberInput', () => {
  it('stores the typed number', async () => {
    const { stored, input } = createField(25)
    await type(input, '8.25')
    expect(stored.value).toBe(8.25)
  })

  it('stores 0 when the field is emptied', async () => {
    const { stored, input } = createField(25)
    await type(input, '')
    expect(stored.value).toBe(0)
  })

  it('keeps the stored number while the typed one is unfinished', async () => {
    const { stored, input } = createField(25)
    await typeUnfinishedNumber(input)
    expect(stored.value).toBe(25)
  })

  it('shows the stored number again when an unfinished one is left', async () => {
    const { input } = createField(25)
    await typeUnfinishedNumber(input)
    await input.trigger('blur')
    expect(input.element.value).toBe('25')
  })

  it('leaves an unfinished number alone while another window is in front', async () => {
    const { wrapper, input } = createField(25, document.body)
    input.element.focus()
    await typeUnfinishedNumber(input)
    await input.trigger('change')
    await input.trigger('blur')
    expect(input.element.value).toBe('')
    wrapper.unmount()
  })

  it('leaves a typed 8.0 alone so that 8.05 can follow', async () => {
    const { input } = createField(25)
    await type(input, '8.0')
    expect(input.element.value).toBe('8.0')
  })

  it('leaves a typed 8.0 alone when Enter is pressed', async () => {
    const { input } = createField(25)
    await type(input, '8.0')
    await input.trigger('change')
    expect(input.element.value).toBe('8.0')
  })

  it('ignores a number below zero', async () => {
    const { stored, input } = createField(25)
    await type(input, '-3')
    expect(stored.value).toBe(25)
  })

  it('loses the focus on the mouse wheel so that scrolling does not change the number', async () => {
    const { wrapper, input } = createField(25, document.body)
    input.element.focus()
    await input.trigger('wheel')
    expect(document.activeElement).not.toBe(input.element)
    wrapper.unmount()
  })

  it('reports no error when the browser sends a blur after the field is gone', () => {
    const errorHandler = vi.fn()
    const wrapper = mount(NumberInput, {
      props: { modelValue: 8 },
      global: { config: { errorHandler } },
    })
    const { element } = wrapper.find('input')
    wrapper.unmount()
    element.dispatchEvent(new Event('blur'))
    expect(errorHandler).not.toHaveBeenCalled()
  })
})
