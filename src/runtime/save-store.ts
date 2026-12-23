import { SaveError } from '../core/index.ts'
import type { Core, GameState, LoadedSave, SaveErrorCode } from '../core/index.ts'
import type { StorageAdapter } from '../core/ports/index.ts'

// The storage protocol of architecture 9.2: keys, time-spaced backups, the write order and the load order. It knows
// nothing of timers or lifecycle (the autosave) and nothing of screens (the app).
export const SAVE_KEYS = {
  current: 'sc:save:current',
  backups: ['sc:save:backup:1', 'sc:save:backup:2', 'sc:save:backup:3'],
} as const

// Ten minutes between backups, so three of them reach back half an hour or more (ADR-7). A constant here, not a balance
// key: it is not game balance, and a balance key would change the config hash (owner decision OD1).
export const BACKUP_MIN_INTERVAL_MS = 10 * 60 * 1000

export type SlotName = 'current' | 1 | 2 | 3
export type SlotFailure = {
  readonly slot: SlotName
  // `storage` when the key could not be read at all.
  readonly code: SaveErrorCode | 'storage'
  // What a player may read. Never a stack, never the raw text.
  readonly message: string
}

export type LoadResult =
  // No key is present: a first visit.
  | { readonly kind: 'empty' }
  | {
      readonly kind: 'loaded'
      readonly slot: SlotName
      readonly loaded: LoadedSave
      // The backup number when `current` could not be used, for the "Restored from backup N" notice.
      readonly restoredFrom: 1 | 2 | 3 | null
    }
  // Every key that is present failed. Nothing has been written or removed.
  | { readonly kind: 'failed'; readonly failures: readonly SlotFailure[] }

export type WriteMeta = {
  readonly savedAt: number
  readonly highWater: number
  // A rotation the caller wants before an import or a Move on: the new save goes to backup 1 as well as to
  // current, and the older backups shift down.
  readonly force?: boolean
  // For `hidden` and `pagehide`: write at once from what the store believes is stored, even after a failed write. The
  // re-read that a failure calls for is asynchronous and the page may be gone before it ends. What is written is a whole
  // valid envelope either way, so only which backups survive can differ.
  readonly urgent?: boolean
}
export type WriteOutcome = { readonly ok: boolean; readonly failedKeys: readonly string[] }

export type SaveStore = {
  // Reads every key and remembers what each holds. Must run before `write`, which needs to know what is stored.
  load(): Promise<LoadResult>
  // Checks that what it writes would load, then issues the writes in order and without waiting between them, so that a
  // `pagehide` handler gets them all stored. Rejects, writing nothing, for a state that cannot be written.
  write(state: GameState, meta: WriteMeta): Promise<WriteOutcome>
}

type Slot = { readonly text: string; readonly savedAt: number }
type Read = {
  // The text as stored, whether it decodes or not. A `null` is an absent key or one that could not be read.
  readonly raw: string | null
  readonly slot: Slot | null
  readonly decoded: LoadedSave | null
  readonly failure: SlotFailure | null
  readonly present: boolean
}
const KEYS = [SAVE_KEYS.current, ...SAVE_KEYS.backups] as const
const SLOT_NAMES: readonly SlotName[] = ['current', 1, 2, 3]

// What a player may read about a slot that failed. A `SaveError` carries a message written for that; anything else
// escaping the reader is a fault in it, not something to show.
const failureOf = (slot: SlotName, error: unknown): SlotFailure =>
  error instanceof SaveError
    ? { slot, code: error.code, message: error.message }
    : { slot, code: 'invalid', message: 'This save could not be read.' }

export const createSaveStore = ({
  storage,
  save,
  gameVersion,
}: {
  readonly storage: StorageAdapter
  readonly save: Core['save']
  readonly gameVersion: string
}): SaveStore => {
  // What each key holds as far as this store knows: a text that decodes, or null for absent or damaged. Updated when
  // a write is issued, not when it settles, because two saves can be issued in the same tick (hidden, then pagehide).
  let slots: (Slot | null)[] = [null, null, null, null]
  // The text of every key as stored, decodable or not, so that a failed `current` is not copied to a backup that holds it.
  let raws: (string | null)[] = [null, null, null, null]
  // A key whose read rejected: occupied by something unknown, so never written over with the kept text.
  let unreadable: boolean[] = [false, false, false, false]
  // The text of a `current` that is present and failed (damage, a migration that does not run, a newer build's save), until
  // a write has put it in backup 1. The next write replaces `current`, and nothing else would hold the text. A `current`
  // that could not be read has no text to keep.
  let damaged: string | null = null
  // The failed text this session put in backup 1, and when. The slot picture holds backup 1 as failed (null), as a reload
  // would, and 7.2 reads that as "no backup 1", due at the very next save. Spacing from this time keeps the text for one
  // interval; after a reload the time is gone and the next save replaces it (deferred-work.md, owner decision).
  let kept: { readonly text: string; readonly at: number } | null = null
  let loaded = false
  // Set when a write was rejected: the picture above may be wrong, so the next save reads the keys first.
  let stale = false
  let reading: Promise<void> | null = null
  // Counts the writes issued, so a re-read that began before one is not allowed to overwrite the picture it updated.
  let issued = 0
  // Counts the urgent writes issued, so a save that waited for a re-read can tell that a newer state was stored first.
  let urgentIssued = 0

  // Reads all four keys. A key that rejects is a failure of that key, so a flaky store never looks like an empty one.
  const readAll = (): Promise<Read[]> =>
    Promise.all(
      KEYS.map(async (key, i): Promise<Read> => {
        const slot = SLOT_NAMES[i]!
        let text: string | null
        try {
          text = await storage.read(key)
        } catch {
          const failure: SlotFailure = { slot, code: 'storage', message: 'This save could not be read from storage.' }
          return { raw: null, slot: null, decoded: null, failure, present: true }
        }
        if (text === null) return { raw: null, slot: null, decoded: null, failure: null, present: false }
        try {
          const decoded = save.decode(text)
          return { raw: text, slot: { text, savedAt: decoded.meta.savedAt }, decoded, failure: null, present: true }
        } catch (error) {
          return { raw: text, slot: null, decoded: null, failure: failureOf(slot, error), present: true }
        }
      }),
    )

  const remember = (read: readonly Read[]) => {
    slots = read.map((r) => r.slot)
    raws = read.map((r) => r.raw)
    unreadable = read.map((r) => r.failure?.code === 'storage')
    const current = read[0]!
    // A `current` that could not be read this time may still hold the text the last read found: keep what is armed.
    if (current.failure === null) damaged = null
    else if (current.raw !== null) damaged = current.raw
    if (kept !== null && raws[1] !== kept.text) kept = null
  }

  const load = async (): Promise<LoadResult> => {
    const read = await readAll()
    damaged = null
    kept = null
    remember(read)
    stale = false
    loaded = true
    const failures: SlotFailure[] = []
    for (const [i, r] of read.entries()) {
      if (r.decoded !== null) {
        const slot = SLOT_NAMES[i]!
        // Only `current` needs the copy: a backup that migrates is already a copy of its own text. If the copy cannot be
        // stored the load stops, because the first autosave would write the migrated game over a save that has no
        // backup, and the old save is still on disk.
        if (slot === 'current' && r.decoded.meta.schemaVersion < save.schemaVersion) {
          const kept = await keepBeforeMigration(r.slot!.text, r.slot!.savedAt)
          if (!kept.ok) {
            const message =
              'This save needs to be upgraded, but a copy of it could not be stored first. Storage may be full or unavailable. Your save is unchanged: free some space, then reload this page to try again.'
            return { kind: 'failed', failures: [{ slot, code: 'storage', message }] }
          }
        }
        return {
          kind: 'loaded',
          slot,
          loaded: r.decoded,
          restoredFrom: slot === 'current' ? null : (slot as 1 | 2 | 3),
        }
      }
      if (r.failure === null) continue
      failures.push(r.failure)
      // A save from a newer build stops the search: an older backup would silently throw that progress away. So does a key
      // that could not be read: it may be sound, and the next save would write an older backup over it.
      if (r.failure.code === 'newer-version' || r.failure.code === 'storage') return { kind: 'failed', failures }
    }
    return read.some((r) => r.present) ? { kind: 'failed', failures } : { kind: 'empty' }
  }

  // A damaged slot is never copied over a good one: `shiftDown` moves only text that decodes.
  const plan = () => {
    const next: (Slot | null)[] = [...slots]
    const nextRaws: (string | null)[] = [...raws]
    const writes: [string, string][] = []
    // One write per key: a key put twice keeps its place and its last text.
    const write = (index: number, text: string) => {
      const at = writes.findIndex(([key]) => key === KEYS[index])
      if (at === -1) writes.push([KEYS[index]!, text])
      else writes[at] = [KEYS[index]!, text]
      nextRaws[index] = text
    }
    const put = (index: number, slot: Slot) => {
      write(index, slot.text)
      next[index] = slot
    }
    const shiftDown = () => {
      const [, b1, b2] = slots
      if (b1 === null) return
      // Two backups with one text (a shift that stopped half way, retried): shifting would push the older one out for a copy.
      if (b2 !== null && b2.text === b1.text) return
      if (b2 !== null) put(3, b2)
      put(2, b1)
    }
    return { next, nextRaws, writes, put, write, shiftDown }
  }

  // Each write is a whole valid envelope to one key and the backups go first, so however far this gets, a load finds a
  // valid current or backup. Not awaited in turn: a pagehide handler cannot wait, and a store that has stored a write
  // before it returns (architecture 5.2) keeps the order.
  const send = (
    next: (Slot | null)[],
    nextRaws: (string | null)[],
    writes: readonly (readonly [string, string])[],
    // The failed text this call put in backup 1, so that a rejected write can put it back on the list.
    copied: string | null = null,
  ): Promise<WriteOutcome> => {
    slots = next
    raws = nextRaws
    const mine = ++issued
    const results = writes.map(([key, value]) => {
      // The port returns a promise, but an adapter that throws instead must not leave the picture above unchecked.
      let pending: Promise<void>
      try {
        pending = storage.write(key, value)
      } catch (error) {
        pending = Promise.reject(error instanceof Error ? error : new Error(String(error)))
      }
      return pending.then(
        () => null,
        () => key,
      )
    })
    return Promise.all(results).then((failed) => {
      const failedKeys = failed.filter((k): k is string => k !== null)
      if (failedKeys.length > 0) stale = true
      // `current` still holds the failed text and the next save, an urgent one that skips the re-read, must copy it. Only
      // while this is the latest write: a later one has its own picture.
      if (copied !== null && failedKeys.includes(KEYS[0]) && issued === mine) {
        damaged = copied
        if (failedKeys.includes(KEYS[1])) {
          raws[1] = null
          kept = null
        }
      }
      return { ok: failedKeys.length === 0, failedKeys }
    })
  }

  const issue = (state: GameState, meta: WriteMeta): Promise<WriteOutcome> => {
    const text = save.encode(state, { gameVersion, savedAt: meta.savedAt, highWater: meta.highWater })
    // Only text that loads is written: a bad `current` would cost the player the run, and a bad backup the way back.
    save.decode(text)
    const fresh: Slot = { text, savedAt: meta.savedAt }
    const [current, b1] = slots
    const { next, nextRaws, writes, put, write, shiftDown } = plan()
    const failed = damaged
    damaged = null
    let copied: string | null = null
    if (failed !== null) {
      // The rotation of architecture 9.2 with the failed text as `current`: the backups shift down, it takes backup 1, then
      // `current`. For a forced save this is also the forced rotation's `current->1` step, so the new save is not written to
      // backup 1 as well and at most the oldest good backup is lost. Not written when backup 1 already holds it (a retry), nor
      // over a backup that could not be read.
      shiftDown()
      if (raws[1] !== failed && !unreadable[1]) {
        write(1, failed)
        // Held as text that failed, not as a save: what a reload would find.
        next[1] = null
        kept = { text: failed, at: meta.savedAt }
        copied = failed
      }
    } else if (meta.force === true) {
      // The new save is the backup too, so the state a Move on or an import replaces can be restored exactly.
      shiftDown()
      put(1, fresh)
    } else if (current !== null && due(current, b1)) {
      shiftDown()
      put(1, current)
    }
    put(0, fresh)
    return send(next, nextRaws, writes, copied)
  }

  // Current is a full interval from backup 1, in either direction (a clock set back must not freeze the backups), or there
  // is no backup 1. Backup 1 holding the text this session kept counts from when it was kept.
  const due = (current: Slot, b1: Slot | null): boolean => {
    const from = b1?.savedAt ?? (kept !== null && raws[1] === kept.text ? kept.at : null)
    return from === null || Math.abs(current.savedAt - from) >= BACKUP_MIN_INTERVAL_MS
  }

  // The forced rotation before a migration (architecture 9.3). It cannot be `write`: that saves a new state and needs a
  // runtime, and a migration runs on load before there is one. `current` is not touched.
  const keepBeforeMigration = (raw: string, savedAt: number): Promise<WriteOutcome> => {
    // Already there, as after a reload before the first autosave: backups must not fill with copies of one save.
    if (slots[1]?.text === raw) return Promise.resolve({ ok: true, failedKeys: [] })
    const { next, nextRaws, writes, put, shiftDown } = plan()
    shiftDown()
    put(1, { text: raw, savedAt })
    return send(next, nextRaws, writes)
  }

  const write = (state: GameState, meta: WriteMeta): Promise<WriteOutcome> => {
    if (!loaded) return Promise.reject(new Error('The save store must load before it writes.'))
    try {
      if (meta.urgent === true) {
        urgentIssued++
        return issue(state, meta)
      }
      if (stale && reading === null) {
        const before = issued
        reading = readAll()
          .then((read) => {
            if (issued !== before) return
            remember(read)
            stale = false
          })
          .finally(() => {
            reading = null
          })
      }
      if (reading !== null) {
        const urgentBefore = urgentIssued
        return reading.then(() => {
          // An urgent save stored a newer state while this one waited: writing this older one would replace it. A forced
          // save is still written, because its backup is the point of it. `stale` is left alone: the urgent write set it
          // if it failed, and this early return is deliberate.
          if (urgentIssued !== urgentBefore && meta.force !== true) return { ok: true, failedKeys: [] }
          return issue(state, meta)
        })
      }
      return issue(state, meta)
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error(String(error), { cause: error }))
    }
  }

  return { load, write }
}
