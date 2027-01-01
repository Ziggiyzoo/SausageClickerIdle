/// <reference types="vite/client" />
import { GRILL_MASTER_ID, createCore } from '../core/index.ts'
import type { OfflineSummary } from '../core/index.ts'
import { toNumber } from '../core/big/index.ts'
import { config } from '../data/index.ts'
import { createGames, createRegistry } from '../minigames/registry.ts'
import { SAUSAGE_CATCH_ID } from '../minigames/sausage-catch/game.ts'
import { createWebPlatform } from '../platform/index.ts'
import '../ui/app.css'
import { bootGame } from './boot.ts'
import type { BootReady } from './boot.ts'
import { watchBulkBuy } from './bulk-buy-watcher.ts'
import { buyAction, effectiveBuyAmount } from './buy-amount.ts'
import { createCustomerController } from './customer-controller.ts'
import { createOfflineOffersController, offerFigures } from './offline-offers-controller.ts'
import { createBareDiagnostics, createDiagnostics, createDiagnosticsController } from './diagnostics.ts'
import { format, formatSpoken } from '../ui/format/index.ts'
import { focusOrReturn, offerFocusRow, returnFocus } from '../ui/focus.ts'
import type { NumberFormat } from '../ui/format/index.ts'
import { createMiniGameController } from './minigame-controller.ts'
import type { FocusTarget } from './minigame-controller.ts'
import { mountOrStop, routeFailures, routeShellError } from './game-failure.ts'
import { createPlayController } from './play-controller.ts'
import { createProblems } from './problems.ts'
import { createRenderGuard } from './render-guard.ts'
import { createReportError } from './report-error.ts'
import { createShowBootFailure } from './show-boot-failure.ts'
import { createSettingsController } from './settings-controller.ts'
import { bulkBuyUnlocked, createSettingsStore, readSettings } from './settings.ts'
import type { BuyAmount } from './settings.ts'
import { createShowFailure } from './show-failure.ts'
import { commitToGame, createExport, prepareImport } from './transfer.ts'
import { createTransferController } from './transfer-controller.ts'
import { GAME_VERSION } from './version.ts'
import type { GameView } from '../ui/useGame.ts'

const root = document.getElementById('app')
if (!root) throw new Error('index.html has no #app element')
const mountPoint = root

// The imported game is stored; a reload boots it through the ordinary load path (offline settling, welcome back, debug
// panel), which a second boot in this page would have to repeat. The stopped message offers it too.
const reload = () => window.location.reload()
// Whichever screen is showing sets this, so the shell's own state (settings, problems, the motion preference) can redraw it.
let redraw: () => void = () => {}
const problems = createProblems({ redraw: () => redraw(), focus: (row) => returnFocus(row) })
// Every listener, import and save error goes here: the console, and the problems log behind the player message and Copy diagnostics.
const reportError = createReportError({
  log: (error) => console.error(error),
  record: (error) => problems.record(error),
})
const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
let settings: ReturnType<typeof createSettingsController> | undefined
let reducedSetting = () => false
// The unlock is in the loaded game, which does not exist until boot is done; the settings screen asks for it when it
// draws.
let bulkBuy = () => false
let stopWatchingBulkBuy = () => {}
// The customer's visit, once a game runs (Story 9.1), and the time scale Relaxed timing sets: 1 until the settings store exists.
let customer: ReturnType<typeof createCustomerController> | undefined
let timeScale = () => 1
let customersWait = () => false
// The welcome-back and before-you-go offers (Story 9.6), once a game runs, and the player's number format for them.
let offlineOffers: ReturnType<typeof createOfflineOffersController> | undefined
// A Shares-only absence (issue 152) is settled inside `start()`, before the shell and its controller exist: it is held here and
// handed over when the controller is built. Never saved: a reload cannot bring it back.
let pendingAwayNotice: OfflineSummary | null = null
let offersBuilt = false
let numberFormat: () => NumberFormat = () => 'named'
let miniGame: ReturnType<typeof createMiniGameController> | undefined
let characterKeys = () => true
let play: ReturnType<typeof createPlayController> | undefined
let buyAmountSetting = (): BuyAmount => 1

// Closing a dialog removes the button that held focus: it goes to the play screen's first control (WCAG 2.4.3), unless another
// dialog opened in the same redraw (the end-of-slice one follows the welcome-back one) and took it. Every return of focus goes
// through `returnFocus` and the table in src/ui/focus.ts (Story 10.6).
const whenNoDialog = (row: 'welcomeBackClosed' | 'keptPlaying') => () => {
  if (document.querySelector('[role="dialog"]') === null) returnFocus(row)
}

// Set when the first screen is drawn. Until then an error leaves a blank page, so it is shown as a boot failure instead.
let drawn = false
// Set when the boot chain starts. From then on its own `catch` reports a failure, so an unrelated early error (an extension,
// a third-party script) cannot put the boot failure screen over a boot that is going fine.
let bootStarted = false
// What a render failure stops, set once a game runs: a draw that throws leaves the plain message, and the runtime and
// autosave must not go on saving the state that broke it over the last good save.
let stopGame = () => {}
let gameView: GameView | undefined
const guard = createRenderGuard({
  mountPoint,
  problems,
  reducedMotion: () => reducedSetting() || motionQuery?.matches === true,
  settingsProps: () => (settings === undefined ? {} : { settings: settings.props() }),
  customerProps: () => (customer === undefined ? {} : { customer: customer.props() }),
  offlineOffersProps: () => (offlineOffers === undefined ? {} : { offlineOffers: offlineOffers.props() }),
  miniGameProps: () => {
    const props = miniGame?.props()
    return props === null || props === undefined ? {} : { miniGame: props }
  },
  gameProps: () => (gameView === undefined ? {} : { game: gameView }),
  playProps: () => (play === undefined ? {} : { play: play.props() }),
  onShellError: (error) => onShellError(error),
  reload,
  onBroken: () => stopGame(),
})
const onShellError = routeShellError({ stop: () => stopGame(), report: reportError, problems })
const show: typeof guard = (build) => {
  drawn = true
  guard(build)
}
// Safari before 14 has `matchMedia` but a `MediaQueryList` that only has `addListener`.
if (typeof motionQuery?.addEventListener === 'function') motionQuery.addEventListener('change', () => redraw())
else if (typeof motionQuery?.addListener === 'function') motionQuery.addListener(() => redraw())

// The boot failure screen is built before anything that can fail, so an error while building the rest has somewhere to go.
// An error with no screen yet would otherwise leave a blank page (Epic 1 retro, Story 7.6).
// `async` so that a missing clipboard (an insecure page) rejects instead of throwing out of the button's handler.
const copy = async (text: string) => navigator.clipboard.writeText(text)
// No game exists on the failure screens, so their Copy diagnostics holds no save.
const bareDiagnostics = createDiagnosticsController({
  diagnostics: createBareDiagnostics({
    gameVersion: GAME_VERSION,
    userAgent: navigator.userAgent,
    errors: problems.errors,
  }),
  copy,
  redraw: () => redraw(),
  includesSave: false,
})
const showBootFailure = createShowBootFailure({
  show,
  setRedraw: (next) => {
    redraw = next
  },
  record: (error) => problems.record(error),
  reload,
  diagnostics: () => bareDiagnostics.props(),
})
// An error nobody caught still reaches the player as the plain message, and the diagnostics.
// An event with no error object is browser noise (a cross-origin "Script error.", a ResizeObserver notice), not ours.
window.addEventListener('error', (event) => {
  if (event.error === null || event.error === undefined) return
  problems.record(event.error)
  if (!drawn && !bootStarted) showBootFailure(event.error)
})
// A rejection with no reason is noise for the same reason.
window.addEventListener('unhandledrejection', (event) => {
  if (event.reason === null || event.reason === undefined) return
  problems.record(event.reason)
  if (!drawn && !bootStarted) showBootFailure(event.reason)
})

const core = createCore(
  config,
  {},
  {},
  undefined,
  undefined,
  () => timeScale(),
  () => customersWait(),
)
const platform = createWebPlatform()
// Asserts every registered game's limit and unlock rule at startup (architecture 11), and that every config game is registered.
const miniGames = createRegistry(createGames(config.balance), config.minigames)

// Where each part of a running session puts focus (WCAG 2.4.3). Looked up after the redraw that drew it.
const FOCUS_SELECTORS: Readonly<Record<FocusTarget, string>> = {
  playArea: 'section[aria-label="Mini-game"] [aria-label^="Play area"]',
  resume: 'section[aria-label="Mini-game"] [aria-label="Paused"] button',
  result: 'section[aria-label="Mini-game"] [aria-label="Result"]',
}

// The file goes through a link that the page clicks, so no markup is built from it.
const download = (name: string, content: string) => {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  // Revoked late: some browsers and WebViews start the download after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

function mount(game: BootReady) {
  const { runtime, autosave } = game
  // Without this a hot reload leaves the old runtime's frame loop, timer and lifecycle listeners running.
  import.meta.hot?.dispose(() => {
    autosave.stop()
    runtime.stop()
    miniGame?.dispose()
    customer?.dispose()
    offlineOffers?.dispose()
    play?.dispose()
  })

  // Test-only: Vite replaces MODE at build time, so the production bundle drops this branch
  // (scripts/smoke.mjs checks that). Read-only, and exposes numbers, not the runtime.
  if (import.meta.env.MODE === 'e2e') {
    Object.defineProperty(window, '__sausageProbe', {
      configurable: true,
      value: () => {
        const { state } = runtime.getSnapshot()
        return {
          time: state.time,
          revision: state.revision,
          attention: state.attention,
          debugUsed: state.debugUsed,
          grillMaster: state.grillMaster,
          clicks: state.clicks,
          location: state.location,
          win: state.win !== null,
          endOfSlice: state.endOfSlice,
          achievements: state.achievements.length,
          activeEvent:
            state.activeEvent === null ? null : { id: state.activeEvent.id, endsAt: state.activeEvent.endsAt },
          nextEventAt: state.boundaries.find((b) => b.kind === 'eventStart')?.at ?? null,
          cash: toNumber(state.cash),
          shares: toNumber(state.shares),
          incomePerSecond: toNumber(runtime.getSnapshot().derived.incomePerSecond),
          eventsCountered: state.eventsCountered,
          customer:
            state.customer === null
              ? null
              : {
                  type: state.customer.type,
                  stay: Number.isFinite(state.customer.leavesAt)
                    ? state.customer.leavesAt - state.customer.arrivedAt
                    : null,
                  held: state.customer.session !== undefined,
                  waits: !Number.isFinite(state.customer.leavesAt),
                },
          customersServed: state.customersServed,
          boost: state.customerBoost,
          nextCustomerAt: state.boundaries.find((b) => b.kind === 'customerSpawn')?.at ?? null,
          minigameReadyAt: state.minigameReadyAt,
          welcomeBack: state.welcomeBack === null ? null : { claimed: state.welcomeBack.claimed },
          beforeYouGo: state.beforeYouGo === null ? null : state.beforeYouGo.band,
          offlineHeld: state.offlineSession !== null,
        }
      },
    })
  }

  // Sessions are in memory only (architecture 11): a new mount closes the old controller's session and listeners.
  miniGame?.dispose()
  miniGame = createMiniGameController({
    frames: platform.frames,
    clock: platform.clock,
    lifecycle: platform.lifecycle,
    onBlur: (cb) => {
      window.addEventListener('blur', cb)
      return () => window.removeEventListener('blur', cb)
    },
    timeScale: () => timeScale(),
    characterKeys: () => characterKeys(),
    redraw: () => redraw(),
    focus: (target) => focusOrReturn(FOCUS_SELECTORS[target], 'customerGameClosed'),
  })

  // What a perfect score pays, for the offer line: the core's own figures, so the line cannot drift from the payment.
  const topScore = config.minigames.find((g) => g.id === SAUSAGE_CATCH_ID)!.bands.at(-1)!.minScore
  const bestCritic = core.customerReward('food-critic', SAUSAGE_CATCH_ID, topScore)
  // A second mount (a new game after a failed boot) replaces the controller, which listened to the first runtime.
  customer?.dispose()
  customer = createCustomerController({
    store: runtime,
    dispatch: (action) => runtime.dispatch(action),
    redraw: () => redraw(),
    focusRegion: (row) => returnFocus(row),
    holdsFocus: () =>
      document.querySelector('section[aria-label="Customer"]')?.contains(document.activeElement) === true,
    rewards: {
      criticMultiplier: core.config.balance.CUSTOMER_CRITIC_FREE_MULTIPLIER,
      criticSeconds: core.config.balance.CUSTOMER_CRITIC_FREE_SECONDS,
      bulkSeconds: core.config.balance.CUSTOMER_BULK_FREE_SECONDS,
      bigCriticBest: bestCritic.multiplier ?? 1,
      bigCriticSeconds: bestCritic.seconds,
      bigBulkBestSeconds: core.customerReward('bulk-order', SAUSAGE_CATCH_ID, topScore).seconds,
    },
    formatCash: (amount) => `£${formatSpoken(amount, { numberFormat: numberFormat() })}`,
    miniGame,
    game: miniGames.get(SAUSAGE_CATCH_ID)!,
    reward: (type, gameId, score) => core.customerReward(type, gameId, score),
  })

  play?.dispose()
  play = createPlayController({
    store: runtime,
    dispatch: (action) => runtime.dispatch(action),
    buyAction: (item) => buyAction(item, { buyAmount: buyAmountSetting() }, bulkBuy()),
    cycleBuyAmount: () => settings?.cycleBuyAmount() ?? null,
    config,
    format: (value) => format(value, { numberFormat: numberFormat() }),
    say: (value) => formatSpoken(value, { numberFormat: numberFormat() }),
    redraw: () => redraw(),
    focusStatus: () => returnFocus('movedOn'),
    focusPlay: whenNoDialog('keptPlaying'),
    focusPanel: () => returnFocus('purchaseMaxed'),
  })

  // The welcome-back and before-you-go offers play the same game as a customer's bigger reward. Their wording quotes the
  // balance config, so a line cannot drift from what the core pays.
  offlineOffers?.dispose()
  offlineOffers = createOfflineOffersController({
    store: runtime,
    dispatch: (action) => runtime.dispatch(action),
    redraw: () => redraw(),
    // An offer played from the welcome-back dialog returns to it. The Before you go panel is drawn only while the Upgrades tab is
    // open, so the table falls back to the tab panel and then the offers region.
    focusRegion: (_route, from) => returnFocus(offerFocusRow(from)),
    focusPlay: whenNoDialog('welcomeBackClosed'),
    ...offerFigures(core.config.balance, config.minigames, SAUSAGE_CATCH_ID),
    miniGame,
    game: miniGames.get(SAUSAGE_CATCH_ID)!,
    formatCash: (cash) => format(cash, { numberFormat: numberFormat() }),
    bandOf: (gameId, score) => core.bands.resolveBand(gameId, score),
  })
  offersBuilt = true
  if (pendingAwayNotice !== null) offlineOffers.showNotice(pendingAwayNotice)
  pendingAwayNotice = null

  // The Buy amount control appears the moment bulk-buy unlocks, not at the next change of a setting (Story 8.5).
  bulkBuy = () => bulkBuyUnlocked(core, runtime.getSnapshot().state)
  // A second mount (a new game after a failed boot) replaces the first one's listener instead of adding to it.
  stopWatchingBulkBuy()
  stopWatchingBulkBuy = watchBulkBuy({ store: runtime, unlocked: () => bulkBuy(), redraw: () => redraw() })

  // The shell reads the game through this (Story 10.1); `format` follows the player's number format as it changes.
  gameView = {
    store: runtime,
    core,
    config,
    format: (value) => format(value, { numberFormat: numberFormat() }),
    say: (value) => formatSpoken(value, { numberFormat: numberFormat() }),
    buyAmount: () => effectiveBuyAmount({ buyAmount: buyAmountSetting() }, bulkBuy()),
    keyboardShortcuts: () => characterKeys(),
  }
  // A core failure halts the runtime: the player is told the game has stopped, and no autosave runs. A draw that fails stops
  // both, so the state that broke the render is not saved over the last good game.
  stopGame = routeFailures({ runtime, autosave, problems })

  let notice = game.restoredFrom
  // What the restored notice says to a screen reader: empty on the first draw, so the region is in the page before its message.
  let noticeSaid = { text: '', seq: 0 }
  const controller = createTransferController({
    prepare: (text) => prepareImport(core, config, text, reportError),
    commit: (prepared) => commitToGame(game, prepared, platform, reportError),
    replaces: 'game',
    exporter: createExport({ core, runtime, platform, gameVersion: GAME_VERSION }),
    readFile: (file) => file.text(),
    copy,
    download,
    reload,
    redraw: () => draw(),
    reportError,
    focus: (row) => returnFocus(row),
    onScreen: () => document.querySelector('#import-heading, #import-preview-heading') !== null,
  })
  const diagnostics = createDiagnosticsController({
    diagnostics: createDiagnostics({
      core,
      runtime,
      platform,
      gameVersion: GAME_VERSION,
      userAgent: navigator.userAgent,
      errors: problems.errors,
    }),
    copy,
    redraw: () => draw(),
  })
  const draw = () =>
    show(() => {
      const transfer = controller.shellProps()
      return {
        diagnostics: diagnostics.props(),
        ...(notice === null
          ? {}
          : {
              notice: {
                ...notice,
                announcement: noticeSaid.text,
                announcementSeq: noticeSaid.seq,
                onDismiss: () => {
                  notice = null
                  noticeSaid = { text: '', seq: noticeSaid.seq + 1 }
                  draw()
                  returnFocus('noticeDismissed')
                },
              },
            }),
        ...(transfer === undefined ? {} : { transfer }),
      }
    })
  redraw = draw
  draw()
  // What was already true when the screen opened is said once the empty regions have been in the page for a frame: a region
  // inserted already holding text is not announced (WCAG 4.1.3). Two frames, because the first may run before the insertion
  // is seen by the accessibility tree.
  const opening = { customer, offlineOffers }
  platform.frames.request(() =>
    platform.frames.request(() => {
      if (customer !== opening.customer || offlineOffers !== opening.offlineOffers) return
      if (notice !== null) noticeSaid = { text: `Restored from backup ${notice.backup}.`, seq: 1 }
      customer.start()
      offlineOffers.start()
      draw()
    }),
  )

  // A release build has __DEBUG__ false, so this branch and the whole of src/debug are dropped.
  if (__DEBUG__ && runtime.debugHooks) {
    const hooks = runtime.debugHooks
    const items = [{ id: GRILL_MASTER_ID, name: 'Grill Master' }, ...config.items.map(({ id, name }) => ({ id, name }))]
    const host = miniGame
    // The test game is only ever imported here, so a release build carries none (scripts/check-release-bundle.mjs).
    const gameFor = (which: 'test' | typeof SAUSAGE_CATCH_ID) =>
      which === SAUSAGE_CATCH_ID
        ? Promise.resolve(miniGames.get(SAUSAGE_CATCH_ID)!)
        : // eslint-disable-next-line no-restricted-syntax -- the one caller: the debug build's test game, behind `__DEBUG__`
          import('../minigames/fixture.testing.ts').then(({ tapGame, tapGameConfig }) =>
            createRegistry([...miniGames.list().map((e) => e.game), tapGame], [...config.minigames, tapGameConfig]).get(
              tapGame.id,
            )!,
          )
    const miniGameCheck = {
      open: (kind: 'test' | typeof SAUSAGE_CATCH_ID, rewards: 'none' | 'claim', report: (text: string) => void) => {
        const from = document.activeElement
        const returnFocus = () => {
          if (from instanceof HTMLElement && from.isConnected) from.focus()
        }
        gameFor(kind)
          .then((entry) =>
            host.open(
              entry,
              rewards === 'none'
                ? { seed: 1, rewards, returnFocus }
                : {
                    seed: 1,
                    rewards,
                    returnFocus,
                    onClaim: (claim) =>
                      report(`Claim handed over: ${claim.gameId}, score ${claim.score}. The host paid nothing.`),
                  },
            ),
          )
          .catch((error: unknown) => report(`Not done: ${error instanceof Error ? error.message : String(error)}`))
      },
    }
    import('../debug/index.ts')
      .then(({ mountDebugPanel }) => mountDebugPanel({ hooks, store: runtime, items, miniGame: miniGameCheck }))
      .catch((error: unknown) => {
        console.error(error)
        // A dev who sees no panel would otherwise not know why.
        const banner = document.createElement('div')
        banner.setAttribute('role', 'alert')
        banner.textContent = 'DEBUG PANEL FAILED: see the console'
        banner.style.cssText = 'background:#000;color:#fff;padding:8px;font-weight:bold;text-align:center'
        document.body.prepend(banner)
      })
  }
}

const showFailure = createShowFailure({
  core,
  config,
  platform,
  show,
  setRedraw: (next) => {
    redraw = next
  },
  mount,
  copy,
  download,
  reload,
  reportError,
  showBootFailure,
  diagnostics: () => bareDiagnostics.props(),
  focus: (row) => returnFocus(row),
})

// An invalid config is a boot failure, never a silent default (architecture 6.5), and so is any other failure before the
// first screen: it is shown as the boot failure screen, not a blank page (Story 10.1).
// Settings first, so the first draw already has the player's reduced-motion choice. A read that fails gives the defaults.
bootStarted = true
readSettings(platform.storage)
  .then((initial) => {
    const store = createSettingsStore({
      storage: platform.storage,
      initial,
      balance: config.balance,
      reportError,
    })
    reducedSetting = () => store.get().reducedMotion
    buyAmountSetting = () => store.get().buyAmount
    numberFormat = () => store.get().numberFormat
    timeScale = () => store.timeScale()
    customersWait = () => store.customersWait()
    characterKeys = () => store.get().keyboardShortcuts
    settings = createSettingsController({ store, bulkBuyUnlocked: () => bulkBuy(), redraw: () => redraw() })
    return bootGame({
      core,
      platform,
      gameVersion: GAME_VERSION,
      seed: Date.now() >>> 0,
      reportError,
      onSaveResult: (stored) => problems.saveResult(stored),
      onSuperseded: () => problems.superseded(),
      beforeStart: (runtime) => {
        offersBuilt = false
        pendingAwayNotice = null
        runtime.onAwayNotice((summary) => {
          if (offersBuilt && offlineOffers !== undefined) offlineOffers.showNotice(summary)
          else pendingAwayNotice = summary
        })
      },
    })
  })
  .then((result) => {
    if (result.status === 'ready') {
      mountOrStop({ ready: result, mount, drawn: () => drawn, problems })
    } else showFailure(result)
  })
  .catch((error: unknown) => {
    reportError(error)
    if (!drawn) showBootFailure(error)
  })
