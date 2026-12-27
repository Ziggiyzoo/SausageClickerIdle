import { fromNumber } from '../core/big/index.ts'
import type { Big } from '../core/big/index.ts'
import { NUMBER_FORMATS, format, formatSpoken } from '../ui/format/index.ts'
import type { NumberFormat } from '../ui/format/index.ts'
import type { SettingsPanelProps } from '../ui/SettingsPanel.tsx'
import { BUY_AMOUNTS, TIMING_LEVELS } from '../ui/settings-values.ts'
import type { BuyAmount, TimingLevel } from '../ui/settings-values.ts'
import { nextBuyAmount } from './buy-amount.ts'
import { createChannel } from './channel.ts'
import type { Settings, SettingsStore } from './settings.ts'

export type SettingsControllerDeps = {
  readonly store: SettingsStore
  readonly bulkBuyUnlocked: () => boolean
  readonly redraw: () => void
}

const NOT_SAVED =
  'This setting could not be saved on this device, so it lasts only until you close or reload the page. Storage may be full or blocked.'

const SAMPLE: Big = fromNumber(1_234_567)
const examples = (): Record<NumberFormat, string> =>
  Object.fromEntries(NUMBER_FORMATS.map((numberFormat) => [numberFormat, format(SAMPLE, { numberFormat })])) as Record<
    NumberFormat,
    string
  >

const examplesSaid = (): Record<NumberFormat, string> =>
  Object.fromEntries(
    NUMBER_FORMATS.map((numberFormat) => [numberFormat, formatSpoken(SAMPLE, { numberFormat })]),
  ) as Record<NumberFormat, string>

// The values arrive from form controls as text, so each is matched against the list the schema allows; the store checks
// them again.
const formatOf = (value: string): NumberFormat | undefined => NUMBER_FORMATS.find((f) => f === value)
const timingOf = (value: string): TimingLevel | undefined => TIMING_LEVELS.find((t) => t === value)
const buyAmountOf = (value: string): BuyAmount | undefined => BUY_AMOUNTS.find((a) => String(a) === value)

export const createSettingsController = ({ store, bulkBuyUnlocked, redraw }: SettingsControllerDeps) => {
  const notice = createChannel()
  const sample = examples()
  const said = examplesSaid()

  store.subscribe(redraw)
  const change = (patch: Partial<Settings>) => {
    void store.set(patch).then((outcome) => {
      // A refused value was never written, so it says nothing about storage.
      if (outcome === 'refused') return
      // A second failed write says it again: the same words twice are two messages (WCAG 4.1.3).
      if (outcome === 'stored') {
        if (notice.text === '') return
        notice.clear()
      } else notice.say(NOT_SAVED)
      redraw()
    })
  }

  return {
    // The `B` key. Null while bulk-buy is locked: the stored amount is then not in use and is left as it is.
    cycleBuyAmount: (): BuyAmount | null => {
      if (!bulkBuyUnlocked()) return null
      const buyAmount = nextBuyAmount(store.get().buyAmount)
      change({ buyAmount })
      return buyAmount
    },
    props: (): SettingsPanelProps => ({
      settings: store.get(),
      bulkBuyUnlocked: bulkBuyUnlocked(),
      examples: sample,
      examplesSaid: said,
      relaxedScale: store.relaxedScale(),
      notice: notice.text === '' ? null : notice.text,
      noticeSeq: notice.seq,
      onNumberFormat: (value) => {
        const numberFormat = formatOf(value)
        if (numberFormat !== undefined) change({ numberFormat })
      },
      onBuyAmount: (value) => {
        const buyAmount = buyAmountOf(value)
        if (buyAmount !== undefined) change({ buyAmount })
      },
      onReducedMotion: (reducedMotion) => change({ reducedMotion }),
      onSound: (sound) => change({ sound }),
      onTiming: (value) => {
        const timing = timingOf(value)
        if (timing !== undefined) change({ timing })
      },
      onKeyboardShortcuts: (keyboardShortcuts) => change({ keyboardShortcuts }),
    }),
  }
}
