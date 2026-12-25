import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises } from '@vue/test-utils'
import { radioService } from '../../services/api'
import { onNarrowScreen, renderWithProviders } from '../../tests/test-utils'
import RadioRecordings from './radio-recordings.vue'
import { dayDigest, digest, digestBuild } from './radio-digest-fixture'
import { recording, station } from './radio-fixture'
import {
  CutState,
  DigestStep,
  RecordingState,
  Station,
  TranscriptState,
} from '../../models/generated/domain-models'
import { useRadioPlayer } from '../../composables/use-radio-player'
import { toasts } from '../../composables/use-toast'

const { confirm } = vi.hoisted(() => ({ confirm: vi.fn() }))

vi.mock('../../services/api', () => ({
  radioService: {
    recordings: vi.fn(),
    digests: vi.fn().mockResolvedValue([]),
    digestBuild: vi.fn().mockResolvedValue(null),
    deleteRecording: vi.fn(),
    savePlayer: () => Promise.resolve(),
    stations: vi.fn().mockResolvedValue([]),
  },
}))
vi.mock('../../composables/use-confirm', () => ({ useConfirm: () => ({ confirm }) }))

enableAutoUnmount(afterEach)
afterEach(() => vi.unstubAllGlobals())

const mount = async () => {
  const wrapper = renderWithProviders(RadioRecordings)
  await flushPromises()
  return wrapper
}

const remove = async () => {
  const wrapper = await mount()
  await wrapper.find('button[aria-label="Delete: Keskpäevatund Sat 17.10"]').trigger('click')
  await flushPromises()
  return wrapper
}

describe('RadioRecordings', () => {
  it('should show the digest being built above the latest digest', async () => {
    vi.mocked(radioService.digests).mockResolvedValueOnce([digest()])
    vi.mocked(radioService.digestBuild).mockResolvedValueOnce(
      digestBuild({ step: DigestStep.STORIES })
    )
    const wrapper = await mount()
    const cards = wrapper.findAll(
      '[data-testid="radio-digest-build"], [data-testid="radio-digest"]'
    )
    expect(cards.map(card => card.attributes('data-testid'))).toEqual([
      'radio-digest-build',
      'radio-digest',
    ])
  })

  beforeEach(() => {
    confirm.mockReset().mockResolvedValue(true)
    vi.mocked(radioService.deleteRecording).mockReset().mockResolvedValue()
    toasts.value = []
    vi.mocked(radioService.stations).mockClear()
    vi.mocked(radioService.recordings).mockResolvedValue([
      recording(),
      recording({
        name: '2026-10-16',
        status: {
          state: RecordingState.RECORDING,
          programmes: ['Keskpäevatund'],
          startedAt: 1792170142,
          lostSeconds: 0,
          slot: null,
          station: Station.KUKU,
          seconds: 60,
          parts: [],
        },
        sizeBytes: 1_600_000,
        transcribed: false,
        editList: null,
        episodeBytes: null,
        cuts: [],
        timeline: [],
        transcriptState: TranscriptState.RECORDING,
        cutState: CutState.NONE,
      }),
    ])
  })

  it('should show the day show above the week', async () => {
    vi.mocked(radioService.digests).mockResolvedValueOnce([digest(), dayDigest()])
    const headings = (await mount()).findAll('[data-testid="radio-digest"] h3')
    expect(headings.map(heading => heading.text())).toEqual([
      'Day in Radio',
      'Week in Radio 09.11–15.11.2026',
    ])
  })

  it('should show the week in radio on the recordings tab', async () => {
    vi.mocked(radioService.digests).mockResolvedValueOnce([digest()])
    expect((await mount()).find('[data-testid="radio-digest"]').exists()).toBe(true)
  })

  it('should show when and how long the show was recorded', async () => {
    expect((await mount()).text()).toContain('Sat 17.10 · 11:55–13:05')
  })

  it('should show a recording over the airing it was planned for', async () => {
    const noon = Date.UTC(2026, 9, 17, 9) / 1000
    vi.mocked(radioService.recordings).mockResolvedValue([
      recording({ span: { start: noon, end: noon + 3600 } }),
    ])
    expect((await mount()).text()).toContain('Sat 17.10 · 12:00–13:00')
  })

  it('should leave the cuts out of the table', async () => {
    expect((await mount()).text()).not.toContain('Cuts')
  })

  it('should show the show, station, recorded time and length of a recording', async () => {
    const headers = (await mount()).findAll('thead th').map(th => th.text())
    expect(headers).toEqual(['Show', 'Station', 'Recorded', 'Length', 'Actions'])
  })

  const SCREENS = [
    ['a wide screen', () => {}],
    ['a phone', onNarrowScreen],
  ] as const

  it.each(SCREENS)('should name each recording link in full on %s', async (_, use) => {
    use()
    const link = (await mount()).find('a[href="/radio/2026-10-17"]')
    expect(link.attributes('aria-label')).toBe('Keskpäevatund Sat 17.10 · 11:55–13:05')
  })

  it('should stretch the recording link over its row', async () => {
    const wrapper = await mount()
    const stretched = [
      ...wrapper.find('a[href="/radio/2026-10-17"]').classes(),
      ...wrapper.find('tbody tr').classes(),
    ]
    expect(stretched).toEqual(
      expect.arrayContaining(['after:absolute', 'after:inset-0', 'relative'])
    )
  })

  it('should keep the brass focus outline every link takes on the recording link', async () => {
    const link = (await mount()).find('a[href="/radio/2026-10-17"]')
    expect(link.classes()).not.toContain('focus-visible:outline-none')
  })

  it('should stay on the list when the trash is clicked', async () => {
    expect((await remove()).vm.$router.currentRoute.value.path).toBe('/')
  })

  it('should open a recording that is still being recorded', async () => {
    expect((await mount()).find('a[href="/radio/2026-10-16"]').exists()).toBe(true)
  })

  it('should not offer a Listen button', async () => {
    expect((await mount()).text()).not.toContain('Listen')
  })

  it.each(SCREENS)('should keep the trash above the row link on %s', async (_, use) => {
    use()
    const trash = (await mount()).find('button[aria-label="Delete: Keskpäevatund Sat 17.10"]')
    expect(trash.classes()).toContain('z-10')
  })

  it('should give a phone row the cleaned episode length', async () => {
    onNarrowScreen()
    expect((await mount()).get('[data-testid="radio-recording-row"]').text()).toContain('42 min')
  })

  it('should give a phone row the time the recording started', async () => {
    onNarrowScreen()
    expect((await mount()).get('[data-testid="radio-recording-row"]').text()).toMatch(
      /11:55 ·\s+42 min/
    )
  })

  it('should call a phone row without an edit list not cleaned', async () => {
    onNarrowScreen()
    vi.mocked(radioService.recordings).mockResolvedValue([recording({ editList: null })])
    expect((await mount()).get('[data-testid="radio-recording-row"]').text()).toContain(
      'not cleaned'
    )
  })

  it('should mark a phone row that is still being recorded', async () => {
    onNarrowScreen()
    const rows = (await mount()).findAll('[data-testid="radio-recording-row"]')
    expect(rows[1]!.text()).toContain('recording · 1 min')
  })

  const LENGTH = '[data-testid="radio-length"]'

  it('should give a desktop row the cleaned episode length', async () => {
    expect((await mount()).get(LENGTH).text()).toBe('42 min')
  })

  it('should give a desktop row still being recorded its length so far', async () => {
    expect((await mount()).findAll(LENGTH)[1]!.text()).toBe('recording · 1 min')
  })

  it('should say a desktop row is being recorded in the live colour', async () => {
    expect((await mount()).findAll(LENGTH)[1]!.classes()).toContain('text-notice')
  })

  it('should call a desktop row without an edit list not cleaned', async () => {
    vi.mocked(radioService.recordings).mockResolvedValue([recording({ editList: null })])
    expect((await mount()).get(LENGTH).text()).toBe('not cleaned')
  })

  it('should soften a desktop row that is not cleaned', async () => {
    vi.mocked(radioService.recordings).mockResolvedValue([recording({ editList: null })])
    expect((await mount()).get(LENGTH).classes()).toContain('text-ink-soft')
  })

  it.each([
    [RecordingState.PARTIAL, 'partial', 'text-brass-deep'],
    [RecordingState.FAILED, 'failed', 'text-loss-deep'],
  ])('should say a %s desktop row is %s in its tone', async (state, text, tone) => {
    vi.mocked(radioService.recordings).mockResolvedValue([
      recording({ status: { ...recording().status, state } }),
    ])
    const cell = (await mount()).get(LENGTH)
    expect([cell.text(), cell.classes(tone)]).toEqual([text, true])
  })

  it('should leave the actions empty for a recording still being recorded', async () => {
    const cells = (await mount()).findAll('tbody tr')[1]!.findAll('td')
    expect(cells[cells.length - 1]!.text()).toBe('')
  })

  it('should name the actions column for screen readers', async () => {
    expect((await mount()).find('thead th .sr-only').text()).toBe('Actions')
  })

  it('should ask before deleting a recording', async () => {
    await remove()
    expect(confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Delete recording?',
        message: expect.stringContaining('Keskpäevatund, Sat 17.10 · 11:55–13:05'),
        confirmText: 'Delete',
        cancelText: 'Cancel',
      })
    )
  })

  it('should keep the recording when the user cancels the delete', async () => {
    confirm.mockResolvedValue(false)
    await remove()
    expect(radioService.deleteRecording).not.toHaveBeenCalled()
  })

  it('should delete the recording once the user confirms', async () => {
    await remove()
    expect(radioService.deleteRecording).toHaveBeenCalledWith('2026-10-17')
  })

  it('should close the player before deleting the recording in it', async () => {
    const player = useRadioPlayer()
    player.load(recording())
    let playing: string | undefined = 'nothing asked yet'
    vi.mocked(radioService.deleteRecording).mockImplementation(async () => {
      playing = player.recording.value?.name
    })
    await remove()
    expect(playing).toBeUndefined()
  })

  it('should leave the player alone when deleting another recording', async () => {
    const player = useRadioPlayer()
    player.load(recording({ name: '2026-10-18' }))
    await remove()
    const name = player.recording.value?.name
    player.close()
    expect(name).toBe('2026-10-18')
  })

  it('should list the recordings again after a delete', async () => {
    await remove()
    expect(radioService.recordings).toHaveBeenCalledTimes(2)
  })

  it('should count the last recording again after a delete', async () => {
    await remove()
    expect(radioService.stations).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['the recordings of each show', ['radio-programmes']],
    ['the search results', ['radio', 'search', 'valimis']],
  ])('should mark %s stale after a delete', async (_, key) => {
    const wrapper = await mount()
    wrapper.queryClient.setQueryDefaults(key, { gcTime: Infinity })
    wrapper.queryClient.setQueryData(key, {})
    await wrapper.find('button[aria-label="Delete: Keskpäevatund Sat 17.10"]').trigger('click')
    await flushPromises()
    expect(wrapper.queryClient.getQueryState(key)?.isInvalidated).toBe(true)
  })

  it('should say so when a recording cannot be deleted', async () => {
    vi.mocked(radioService.deleteRecording).mockRejectedValue(new Error('409'))
    await remove()
    expect(toasts.value.map(toast => [toast.message, toast.type])).toEqual([
      ['Could not delete the recording', 'error'],
    ])
  })

  it.each(SCREENS)('should offer no delete while still recording on %s', async (_, use) => {
    use()
    const labels = (await mount())
      .findAll('button[aria-label^="Delete"]')
      .map(button => button.attributes('aria-label'))
    expect(labels).toEqual(['Delete: Keskpäevatund Sat 17.10'])
  })

  const aripaev = () =>
    recording({
      name: '2026-10-17-aripaev',
      programme: 'Kuum tool',
      status: { ...recording().status, station: Station.ARIPAEV },
    })

  it('should name the station of a recording in its column', async () => {
    vi.mocked(radioService.recordings).mockResolvedValue([aripaev()])
    expect((await mount()).find('tbody tr').text()).toContain('Äripäev')
  })

  it('should lead the line of a recording on a phone with its station', async () => {
    onNarrowScreen()
    vi.mocked(radioService.recordings).mockResolvedValue([aripaev()])
    expect((await mount()).find('[data-testid="radio-recording-row"]').text()).toContain(
      'Äripäev · 11:55 ·'
    )
  })

  it('should show only the recordings of the chosen station', async () => {
    vi.mocked(radioService.recordings).mockResolvedValue([recording(), aripaev()])
    const wrapper = await mount()
    await wrapper.vm.$router.replace({ query: { station: 'aripaev' } })
    await flushPromises()
    expect(wrapper.findAll('tbody tr').map(row => row.text().includes('Kuum tool'))).toEqual([true])
  })

  it('should keep the Station column on a chip', async () => {
    const wrapper = await mount()
    await wrapper.vm.$router.replace({ query: { station: 'kuku' } })
    await flushPromises()
    expect(wrapper.findAll('thead th').map(header => header.text())).toContain('Station')
  })

  it('should put the Stations card before the recordings on a phone', async () => {
    const onAir = { name: 'Tarkade klubi', start: 1792170142, end: 1792173742, recorded: false }
    vi.mocked(radioService.stations).mockResolvedValueOnce([station({ onAir })])
    const wrapper = await mount()
    const heading = wrapper.findAll('h3').find(h => h.text() === 'Stations')!.element
    const row = wrapper.find('tbody tr').element
    expect(heading.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
