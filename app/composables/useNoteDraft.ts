import { computed, readonly, ref, shallowRef, type ComputedRef, type Ref } from 'vue'

export type NoteDraftState = 'idle' | 'loading' | 'load-error' | 'saving' | 'saved' | 'save-error' | 'conflict' | 'stale'
export interface NoteSaveInput { photoId: string; text: string; expectedVersion: number; expectedCycle?: number }
export interface NoteSaveResult { status: 'saved' | 'conflict' | 'stale_cycle'; version: number; body: string; cycle?: number; changed?: boolean }
export interface NoteDraftOptions {
  load: (photoId: string) => Promise<{ body: string; version: number }>
  save: (input: NoteSaveInput) => Promise<NoteSaveResult>
  onSaved?: (result: NoteSaveResult) => void
  onStale?: () => void
  delay?: number // default 800
}

/** The one open note draft. Kept in memory only; `open` and `close` drop it, so `flush` first. */
export function useNoteDraft(options: NoteDraftOptions) {
  const delay = options.delay ?? 800
  const photoId = ref<string | null>(null)
  const draft = ref('')
  const confirmed = ref('')
  const state = ref<NoteDraftState>('idle')
  const conflict = shallowRef<{ body: string; version: number } | null>(null)
  let version = 0
  let cycle: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<boolean> | null = null
  // For the run in `saving`: `draining` sends until nothing is unsaved; `due` sends once more without a new timer.
  let draining = false
  let due = false
  // Bumped by `open` and `close` so that responses for an earlier draft land nowhere.
  let generation = 0

  const editable = () => photoId.value !== null && state.value !== 'loading' && state.value !== 'load-error'
  const blocked = () => state.value === 'conflict' || state.value === 'stale'
  const dirty: ComputedRef<boolean> = computed(() => editable() && draft.value !== confirmed.value)
  const needsAttention = computed(() => dirty.value && (state.value === 'save-error' || blocked()))

  const text: Ref<string> = computed({
    get: () => draft.value,
    set: value => {
      if (!editable() || value === draft.value) return
      draft.value = value
      due = false
      if (state.value === 'save-error' && value === confirmed.value) state.value = 'idle'
      clearTimeout(timer)
      if (!blocked()) timer = setTimeout(autosave, delay)
    }
  })

  function reset(nextPhotoId: string | null, nextState: NoteDraftState): number {
    clearTimeout(timer)
    saving = null
    photoId.value = nextPhotoId
    state.value = nextState
    draft.value = ''
    confirmed.value = ''
    conflict.value = null
    version = 0
    cycle = undefined
    return ++generation
  }

  async function open(nextPhotoId: string, nextCycle?: number): Promise<void> {
    const run = reset(nextPhotoId, 'loading')
    cycle = nextCycle
    try {
      const note = await options.load(nextPhotoId)
      if (run !== generation) return
      draft.value = note.body
      confirmed.value = note.body
      version = note.version
      state.value = 'idle'
    } catch {
      if (run === generation) state.value = 'load-error'
    }
  }

  function markStale(): false {
    clearTimeout(timer)
    state.value = 'stale'
    options.onStale?.()
    return false
  }

  // Nothing may be awaited before the first `save` call: `flush` has to send it from `pagehide`.
  async function send(run: number): Promise<boolean> {
    do {
      due = false
      const sent = draft.value
      clearTimeout(timer)
      state.value = 'saving'
      let result: NoteSaveResult
      try {
        result = await options.save({ photoId: photoId.value!, text: sent, expectedVersion: version, expectedCycle: cycle })
      } catch (cause) {
        if (run !== generation) return false
        if ((cause as { statusCode?: number } | null)?.statusCode === 409) return markStale()
        const unsaved = draft.value !== confirmed.value
        state.value = unsaved ? 'save-error' : 'idle'
        return !unsaved
      }
      if (run !== generation) return false
      if (result.status === 'stale_cycle') return markStale()
      if (result.status === 'conflict' && result.body !== sent) {
        clearTimeout(timer)
        // Nothing of the customer's is left to choose between, so take the server note.
        if (draft.value === confirmed.value) {
          adopt(result)
          return true
        }
        conflict.value = { body: result.body, version: result.version }
        state.value = 'conflict'
        return false
      }
      // The sent text is what is confirmed, even if the server reformatted it.
      confirmed.value = sent
      version = result.version
      state.value = draft.value === sent ? 'saved' : 'idle'
      options.onSaved?.({ ...result, status: 'saved' })
      if (run !== generation) return false
    } while (draft.value !== confirmed.value && (draining || due))
    return draft.value === confirmed.value
  }

  function start(drain: boolean): Promise<boolean> {
    draining = drain
    const request = send(generation).finally(() => {
      if (saving === request) saving = null
    })
    saving = request
    return request
  }

  function autosave(): void {
    if (saving) due = true
    else if (dirty.value && !blocked()) void start(false)
  }

  function flush(): Promise<boolean> {
    if (saving) {
      draining = true
      return saving
    }
    if (!dirty.value) return Promise.resolve(true)
    if (blocked()) return Promise.resolve(false)
    return start(true)
  }

  function adopt(note: { body: string; version: number }): void {
    draft.value = note.body
    confirmed.value = note.body
    version = note.version
    conflict.value = null
    state.value = 'idle'
  }

  function keepMine(): Promise<boolean> {
    const theirs = conflict.value
    if (!theirs) return flush()
    confirmed.value = theirs.body
    version = theirs.version
    conflict.value = null
    state.value = 'idle'
    return flush()
  }

  function useTheirs(): void {
    const theirs = conflict.value
    if (!theirs) return
    clearTimeout(timer)
    adopt(theirs)
  }

  function discard(): void {
    if (!editable()) return
    clearTimeout(timer)
    draft.value = confirmed.value
    conflict.value = null
    // A pending request still shows as `saving` until it ends.
    if (state.value !== 'saving') state.value = 'idle'
    // A pending save may still store the discarded text; the restored text then has to follow it.
    due = saving !== null
  }

  function close(): void {
    reset(null, 'idle')
  }

  return {
    photoId: readonly(photoId),
    text,
    state: readonly(state),
    conflict: readonly(conflict),
    dirty,
    needsAttention,
    open,
    flush,
    keepMine,
    useTheirs,
    discard,
    close
  }
}
