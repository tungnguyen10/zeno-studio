import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendNoteSuggestion, useNoteDraft, type NoteDraftOptions, type NoteSaveInput, type NoteSaveResult } from '../../app/composables/useNoteDraft'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

const saved = (body: string, version: number): NoteSaveResult => ({ status: 'saved', version, body, changed: true })
const conflicted = (body: string, version: number): NoteSaveResult => ({ status: 'conflict', version, body, changed: false })

// Every save stays pending until the test settles it, in call order.
function harness(overrides: Partial<NoteDraftOptions> = {}) {
  const calls: NoteSaveInput[] = []
  const pending: ReturnType<typeof deferred<NoteSaveResult>>[] = []
  const load = vi.fn(async (_photoId: string) => ({ body: '', version: 1 }))
  const onSaved = vi.fn()
  const onStale = vi.fn()
  const draft = useNoteDraft({
    load,
    save: input => {
      calls.push(input)
      const request = deferred<NoteSaveResult>()
      pending.push(request)
      return request.promise
    },
    onSaved,
    onStale,
    ...overrides
  })
  const settle = async (result: NoteSaveResult) => {
    pending.shift()!.resolve(result)
    await vi.advanceTimersByTimeAsync(0)
  }
  const fail = async (reason: unknown) => {
    pending.shift()!.reject(reason)
    await vi.advanceTimersByTimeAsync(0)
  }
  const sent = () => calls.map(call => call.text)
  return { draft, calls, sent, load, onSaved, onStale, settle, fail }
}

describe('note draft', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('autosaves once, 800 ms after the last change', async () => {
    const { draft, calls, sent, settle, onSaved } = harness()
    await draft.open('p1', 3)

    draft.text.value = 'A'
    await vi.advanceTimersByTimeAsync(500)
    draft.text.value = 'AB'
    await vi.advanceTimersByTimeAsync(799)
    expect(calls).toEqual([])
    await vi.advanceTimersByTimeAsync(1)

    expect(calls).toEqual([{ photoId: 'p1', text: 'AB', expectedVersion: 1, expectedCycle: 3 }])
    expect(draft.state.value).toBe('saving')
    await settle(saved('AB', 2))
    expect(draft.state.value).toBe('saved')
    expect(draft.dirty.value).toBe(false)
    expect(onSaved).toHaveBeenCalledExactlyOnceWith(saved('AB', 2))
    await vi.advanceTimersByTimeAsync(5000)
    expect(sent()).toEqual(['AB'])
  })

  it('flush saves immediately and calls save synchronously', async () => {
    const { draft, sent, settle } = harness()
    await draft.open('p1')
    await expect(draft.flush()).resolves.toBe(true)
    draft.text.value = 'A'

    const done = draft.flush()

    expect(sent()).toEqual(['A'])
    await settle(saved('A', 2))
    await expect(done).resolves.toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(sent()).toEqual(['A'])
  })

  it('flush keeps saving until text typed during a save is confirmed', async () => {
    const { draft, calls, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    const done = draft.flush()
    draft.text.value = 'AB'

    await settle(saved('A', 2))
    expect(sent()).toEqual(['A', 'AB'])
    expect(calls[1]!.expectedVersion).toBe(2)
    await settle(saved('AB', 3))

    await expect(done).resolves.toBe(true)
    expect(draft.text.value).toBe('AB')
    expect(draft.dirty.value).toBe(false)
  })

  it('never runs two saves at once', async () => {
    const { draft, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    const first = draft.flush()
    draft.text.value = 'AB'
    await vi.advanceTimersByTimeAsync(800)
    const second = draft.flush()

    expect(sent()).toEqual(['A'])
    await settle(saved('A', 2))
    expect(sent()).toEqual(['A', 'AB'])
    await settle(saved('AB', 3))

    await expect(Promise.all([first, second])).resolves.toEqual([true, true])
    expect(sent()).toEqual(['A', 'AB'])
  })

  it('keeps the text on failure and saves it on the next flush', async () => {
    const { draft, sent, settle, fail, onStale } = harness()
    await draft.open('p1')
    draft.text.value = 'A'

    for (const reason of [Object.assign(new Error('Forbidden'), { statusCode: 403 }), new Error('network')]) {
      const done = draft.flush()
      await fail(reason)
      await expect(done).resolves.toBe(false)
      expect(draft.state.value).toBe('save-error')
      expect(draft.text.value).toBe('A')
      expect(draft.needsAttention.value).toBe(true)
    }
    const retry = draft.flush()
    await settle(saved('A', 2))

    await expect(retry).resolves.toBe(true)
    expect(sent()).toEqual(['A', 'A', 'A'])
    expect(draft.needsAttention.value).toBe(false)
    expect(onStale).not.toHaveBeenCalled()

    const thrown = harness({ save: () => { throw new Error('sync') } })
    await thrown.draft.open('p1')
    thrown.draft.text.value = 'A'
    await expect(thrown.draft.flush()).resolves.toBe(false)
    expect(thrown.draft.state.value).toBe('save-error')
  })

  it('keeps both versions on conflict and stops autosaving', async () => {
    const { draft, sent, settle, onSaved } = harness()
    await draft.open('p1')
    draft.text.value = 'mine'
    const done = draft.flush()
    await settle(conflicted('theirs', 5))

    await expect(done).resolves.toBe(false)
    expect(draft.state.value).toBe('conflict')
    expect(draft.text.value).toBe('mine')
    expect(draft.conflict.value).toEqual({ body: 'theirs', version: 5 })
    expect(draft.needsAttention.value).toBe(true)
    draft.text.value = 'mine too'
    await vi.advanceTimersByTimeAsync(5000)
    await expect(draft.flush()).resolves.toBe(false)
    expect(sent()).toEqual(['mine'])
    expect(onSaved).not.toHaveBeenCalled()

    draft.discard()
    expect(draft.text.value).toBe('')
    expect(draft.state.value).toBe('idle')
    expect(draft.conflict.value).toBeNull()
  })

  it('keepMine saves against the server version, and a second conflict asks again', async () => {
    const { draft, calls, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'mine'
    void draft.flush()
    await settle(conflicted('theirs', 5))

    const first = draft.keepMine()
    expect(calls[1]).toMatchObject({ text: 'mine', expectedVersion: 5 })
    await settle(conflicted('newer', 7))

    await expect(first).resolves.toBe(false)
    expect(draft.state.value).toBe('conflict')
    expect(draft.conflict.value).toEqual({ body: 'newer', version: 7 })
    const second = draft.keepMine()
    expect(calls[2]).toMatchObject({ text: 'mine', expectedVersion: 7 })
    await settle(saved('mine', 8))
    await expect(second).resolves.toBe(true)
    expect(draft.conflict.value).toBeNull()
    expect(draft.dirty.value).toBe(false)
  })

  it('calling keepMine twice sends one request', async () => {
    const { draft, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'mine'
    void draft.flush()
    await settle(conflicted('theirs', 5))

    const both = [draft.keepMine(), draft.keepMine()]

    expect(sent()).toEqual(['mine', 'mine'])
    await settle(saved('mine', 6))
    await expect(Promise.all(both)).resolves.toEqual([true, true])
    expect(sent()).toEqual(['mine', 'mine'])
  })

  it('useTheirs adopts the server note without a request', async () => {
    const { draft, calls, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'mine'
    void draft.flush()
    await settle(conflicted('theirs', 5))

    draft.useTheirs()

    expect(draft.text.value).toBe('theirs')
    expect(draft.state.value).toBe('idle')
    expect(draft.conflict.value).toBeNull()
    expect(draft.dirty.value).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(calls).toHaveLength(1)
    draft.text.value = 'theirs!'
    void draft.flush()
    expect(calls[1]).toMatchObject({ expectedVersion: 5 })
  })

  it('treats a conflict with identical text as saved', async () => {
    const { draft, calls, sent, settle, onSaved } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    const first = draft.flush()
    await settle(conflicted('A', 4))

    await expect(first).resolves.toBe(true)
    expect(draft.state.value).toBe('saved')
    expect(draft.conflict.value).toBeNull()
    expect(onSaved).toHaveBeenCalledExactlyOnceWith({ ...conflicted('A', 4), status: 'saved' })

    draft.text.value = 'AB'
    const second = draft.flush()
    draft.text.value = 'ABC'
    await settle(conflicted('AB', 6))
    expect(sent()).toEqual(['A', 'AB', 'ABC'])
    expect(calls[2]!.expectedVersion).toBe(6)
    await settle(saved('ABC', 7))
    await expect(second).resolves.toBe(true)
  })

  it('marks the draft stale on stale_cycle and on 409, keeping the text', async () => {
    const outcomes = [
      (h: ReturnType<typeof harness>) => h.settle({ status: 'stale_cycle', version: 0, body: '', cycle: 2 }),
      (h: ReturnType<typeof harness>) => h.fail(Object.assign(new Error('Conflict'), { statusCode: 409 }))
    ]
    for (const outcome of outcomes) {
      const h = harness()
      await h.draft.open('p1', 1)
      h.draft.text.value = 'A'
      const done = h.draft.flush()
      await outcome(h)

      await expect(done).resolves.toBe(false)
      expect(h.draft.state.value).toBe('stale')
      expect(h.draft.text.value).toBe('A')
      expect(h.draft.needsAttention.value).toBe(true)
      h.draft.text.value = 'AB'
      await vi.advanceTimersByTimeAsync(5000)
      await expect(h.draft.flush()).resolves.toBe(false)
      expect(h.sent()).toEqual(['A'])
      expect(h.onStale).toHaveBeenCalledOnce()
    }
  })

  it('saves an emptied note', async () => {
    const { draft, calls, settle, load } = harness()
    load.mockResolvedValueOnce({ body: 'old', version: 3 })
    await draft.open('p1')
    draft.text.value = ''
    expect(draft.dirty.value).toBe(true)

    await vi.advanceTimersByTimeAsync(800)

    expect(calls).toEqual([{ photoId: 'p1', text: '', expectedVersion: 3, expectedCycle: undefined }])
    await settle(saved('', 4))
    expect(draft.dirty.value).toBe(false)
  })

  it('ignores a late load or save response after another photo is opened', async () => {
    const slow = deferred<{ body: string; version: number }>()
    const { draft, sent, settle, fail, load, onSaved, onStale } = harness()
    load.mockReturnValueOnce(slow.promise)
    const opening = draft.open('p1')
    await draft.open('p2')
    slow.resolve({ body: 'from p1', version: 9 })
    await opening
    expect(draft.photoId.value).toBe('p2')
    expect(draft.text.value).toBe('')

    for (const late of [() => settle(saved('A', 2)), () => fail(Object.assign(new Error('Conflict'), { statusCode: 409 }))]) {
      await draft.open('p1')
      draft.text.value = 'A'
      const done = draft.flush()
      await draft.open('p2')
      draft.text.value = 'B'
      await late()

      await expect(done).resolves.toBe(false)
      expect(draft.state.value).toBe('idle')
      expect(draft.text.value).toBe('B')
      expect(draft.dirty.value).toBe(true)
    }
    expect(onSaved).not.toHaveBeenCalled()
    expect(onStale).not.toHaveBeenCalled()

    void draft.flush()
    expect(sent()).toEqual(['A', 'A', 'B'])
    draft.close()
    await settle(saved('B', 2))
    expect(draft.photoId.value).toBeNull()
    expect(draft.text.value).toBe('')
    expect(draft.state.value).toBe('idle')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('a failed load is not dirty and reopening retries', async () => {
    const { draft, calls, load } = harness()
    load.mockRejectedValueOnce(new Error('offline'))

    const opening = draft.open('p1')
    expect(draft.state.value).toBe('loading')
    draft.text.value = 'typed too early'
    await opening

    expect(draft.state.value).toBe('load-error')
    expect(draft.text.value).toBe('')
    expect(draft.dirty.value).toBe(false)
    draft.discard()
    expect(draft.state.value).toBe('load-error')
    await expect(draft.flush()).resolves.toBe(true)
    expect(calls).toEqual([])

    load.mockResolvedValueOnce({ body: 'note', version: 2 })
    await draft.open('p1')
    expect(draft.state.value).toBe('idle')
    expect(draft.text.value).toBe('note')
  })

  it('sends nothing more while typing during an autosave, until 800 ms after the last change', async () => {
    const { draft, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    await vi.advanceTimersByTimeAsync(800)
    draft.text.value = 'AB'
    await vi.advanceTimersByTimeAsync(300)
    draft.text.value = 'ABC'

    await settle(saved('A', 2))
    await vi.advanceTimersByTimeAsync(799)
    expect(sent()).toEqual(['A'])
    expect(draft.dirty.value).toBe(true)
    await vi.advanceTimersByTimeAsync(1)

    expect(sent()).toEqual(['A', 'ABC'])
  })

  it('saves the newest text when the timer fires during a pending save', async () => {
    const { draft, calls, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    await vi.advanceTimersByTimeAsync(800)
    draft.text.value = 'AB'
    await vi.advanceTimersByTimeAsync(800)
    expect(sent()).toEqual(['A'])

    await settle(saved('A', 2))

    expect(sent()).toEqual(['A', 'AB'])
    expect(calls[1]!.expectedVersion).toBe(2)
    await settle(saved('AB', 3))
    expect(draft.state.value).toBe('saved')
  })

  it('waits for the pause again when typing resumes after the timer fired', async () => {
    const { draft, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    await vi.advanceTimersByTimeAsync(800)
    draft.text.value = 'AB'
    await vi.advanceTimersByTimeAsync(800)
    draft.text.value = 'ABC'

    await settle(saved('A', 2))
    expect(sent()).toEqual(['A'])
    await vi.advanceTimersByTimeAsync(800)

    expect(sent()).toEqual(['A', 'ABC'])
  })

  it('drains an autosave joined by flush before resolving', async () => {
    const { draft, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    await vi.advanceTimersByTimeAsync(800)
    draft.text.value = 'AB'
    let result: boolean | undefined
    void draft.flush().then(value => { result = value })

    await settle(saved('A', 2))
    expect(sent()).toEqual(['A', 'AB'])
    expect(result).toBeUndefined()
    await settle(saved('AB', 3))

    expect(result).toBe(true)
  })

  it('leaves save-error when the text returns to the confirmed note', async () => {
    const { draft, sent, fail } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    void draft.flush()
    await fail(Object.assign(new Error('Forbidden'), { statusCode: 403 }))

    draft.text.value = ''

    expect(draft.state.value).toBe('idle')
    await expect(draft.flush()).resolves.toBe(true)
    await vi.advanceTimersByTimeAsync(5000)
    expect(sent()).toEqual(['A'])
  })

  it('adopts the server note on a conflict that arrives after discard', async () => {
    const { draft, calls, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'mine'
    await vi.advanceTimersByTimeAsync(800)
    draft.discard()

    await settle(conflicted('theirs', 5))

    expect(draft.state.value).toBe('idle')
    expect(draft.conflict.value).toBeNull()
    expect(draft.text.value).toBe('theirs')
    expect(draft.dirty.value).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(calls).toHaveLength(1)
    draft.text.value = 'theirs!'
    void draft.flush()
    expect(calls[1]).toMatchObject({ expectedVersion: 5 })
  })

  it('stays idle when a discarded save fails', async () => {
    const { draft, sent, fail } = harness()
    await draft.open('p1')
    draft.text.value = 'mine'
    await vi.advanceTimersByTimeAsync(800)
    draft.discard()

    await fail(Object.assign(new Error('Forbidden'), { statusCode: 403 }))

    expect(draft.state.value).toBe('idle')
    expect(draft.dirty.value).toBe(false)
    await vi.advanceTimersByTimeAsync(5000)
    expect(sent()).toEqual(['mine'])
  })

  it('saves the restored note after a discarded save succeeds', async () => {
    const { draft, calls, sent, load, settle } = harness()
    load.mockResolvedValueOnce({ body: 'old', version: 1 })
    await draft.open('p1')
    draft.text.value = 'mine'
    await vi.advanceTimersByTimeAsync(800)
    draft.discard()

    await settle(saved('mine', 2))

    expect(sent()).toEqual(['mine', 'old'])
    expect(calls[1]!.expectedVersion).toBe(2)
    await settle(saved('old', 3))
    expect(draft.text.value).toBe('old')
    expect(draft.dirty.value).toBe(false)
    expect(draft.state.value).toBe('saved')
  })

  it('is not saving during the pause after an autosave, even if the text is typed back', async () => {
    const { draft, sent, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'A'
    await vi.advanceTimersByTimeAsync(800)
    draft.text.value = 'AB'

    await settle(saved('A', 2))
    expect(draft.state.value).toBe('idle')
    draft.text.value = 'A'
    expect(draft.state.value).toBe('idle')
    await vi.advanceTimersByTimeAsync(5000)

    expect(draft.state.value).toBe('idle')
    expect(draft.dirty.value).toBe(false)
    expect(sent()).toEqual(['A'])
  })

  it('stays saving after discard until the pending request ends', async () => {
    const { draft, settle } = harness()
    await draft.open('p1')
    draft.text.value = 'mine'
    await vi.advanceTimersByTimeAsync(800)

    draft.discard()
    expect(draft.state.value).toBe('saving')
    await settle(conflicted('theirs', 5))

    expect(draft.state.value).toBe('idle')
  })
})

/** Stores one note and checks versions; `next` decides what happens to the reply of each write. */
function fakeServer(body = 'old') {
  const server = {
    note: { body, version: 1 },
    next: [] as ('lost' | 'refused' | 'never-arrived' | 'gateway')[],
    loadFails: false,
    puts: [] as NoteSaveInput[],
  }
  const draft = useNoteDraft({
    load: async () => {
      if (server.loadFails) throw new Error('offline')
      return { ...server.note }
    },
    save: async input => {
      server.puts.push(input)
      const fault = server.next.shift()
      if (fault === 'refused') throw Object.assign(new Error('Forbidden'), { statusCode: 403 })
      if (fault === 'never-arrived') throw new Error('network')
      if (input.expectedVersion !== server.note.version) return conflicted(server.note.body, server.note.version)
      server.note = { body: input.text, version: server.note.version + 1 }
      if (fault === 'lost') throw new Error('timeout')
      if (fault === 'gateway') throw Object.assign(new Error('Bad gateway'), { statusCode: 502 })
      return saved(server.note.body, server.note.version)
    },
  })
  const run = () => vi.advanceTimersByTimeAsync(800)
  return { server, draft, run }
}

describe('note draft when a reply is lost', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  /** 'old' is confirmed, 'A' was sent and stored, and the reply never came. */
  async function lostReply(fault: 'lost' | 'gateway' = 'lost') {
    const h = fakeServer()
    await h.draft.open('p1')
    h.server.next.push(fault)
    h.draft.text.value = 'A'
    await h.run()
    expect(h.draft.state.value).toBe('save-error')
    expect(h.server.note.body).toBe('A')
    return h
  }

  it('keeps typing without a conflict and ends saved', async () => {
    for (const fault of ['lost', 'gateway'] as const) {
      const { server, draft, run } = await lostReply(fault)
      draft.text.value = 'AB'
      await run()

      expect(draft.conflict.value).toBeNull()
      expect(draft.state.value).toBe('saved')
      expect(draft.dirty.value).toBe(false)
      expect(server.note).toEqual({ body: 'AB', version: 3 })
    }
  })

  it('recognises a text sent before the latest lost one', async () => {
    const { server, draft, run } = await lostReply()
    server.next.push('never-arrived')
    draft.text.value = 'AB'
    await run()
    draft.text.value = 'ABC'
    await run()

    expect(draft.conflict.value).toBeNull()
    expect(server.note.body).toBe('ABC')
    expect(draft.state.value).toBe('saved')
  })

  it('restores the old text on the server after discard', async () => {
    const { server, draft, run } = await lostReply()

    draft.discard()
    await run()

    expect(draft.text.value).toBe('old')
    expect(server.note.body).toBe('old')
    expect(draft.dirty.value).toBe(false)
    expect(draft.conflict.value).toBeNull()
  })

  it('makes flush wait for the restore that discard started', async () => {
    const { server, draft } = await lostReply()

    draft.discard()

    await expect(draft.flush()).resolves.toBe(true)
    expect(server.note.body).toBe('old')
  })

  it('still restores the old text when the restore itself loses its reply', async () => {
    const { server, draft, run } = await lostReply()
    server.next.push('never-arrived')
    draft.discard()
    await run()
    expect(draft.state.value).toBe('save-error')
    expect(draft.text.value).toBe('old')
    expect(draft.dirty.value).toBe(true)

    draft.discard()
    await run()

    expect(server.note.body).toBe('old')
    expect(draft.text.value).toBe('old')
    expect(draft.dirty.value).toBe(false)
  })

  it('stays unsaved when the text is typed back, and sends it', async () => {
    const { server, draft, run } = await lostReply()

    draft.text.value = 'old'

    expect(draft.dirty.value).toBe(true)
    expect(draft.state.value).toBe('save-error')
    expect(draft.needsAttention.value).toBe(true)
    await run()
    expect(server.note.body).toBe('old')
    expect(draft.text.value).toBe('old')
    expect(draft.state.value).toBe('saved')
    expect(draft.dirty.value).toBe(false)
  })

  it('is not dirty when the reload after discard fails', async () => {
    const { server, draft, run } = await lostReply()
    server.loadFails = true

    draft.discard()
    await run()

    expect(draft.state.value).toBe('load-error')
    expect(draft.dirty.value).toBe(false)
    await expect(draft.flush()).resolves.toBe(true)
    expect(server.puts).toHaveLength(1)
  })

  it('adopts the server note after discard when the lost text never arrived', async () => {
    const { server, draft, run } = fakeServer()
    await draft.open('p1')
    server.next.push('never-arrived')
    draft.text.value = 'A'
    await run()
    server.note = { body: 'theirs', version: 4 }

    draft.discard()
    await run()

    expect(draft.text.value).toBe('theirs')
    expect(draft.state.value).toBe('idle')
    expect(draft.dirty.value).toBe(false)
    expect(server.puts).toHaveLength(1)
  })

  it('still asks about a real conflict from another device', async () => {
    const { server, draft, run } = await lostReply()
    server.note = { body: 'theirs', version: 7 }

    draft.text.value = 'AB'
    await run()

    expect(draft.state.value).toBe('conflict')
    expect(draft.conflict.value).toEqual({ body: 'theirs', version: 7 })
    expect(server.note.body).toBe('theirs')
  })

  it('discards without any request after a refused save', async () => {
    const { server, draft, run } = fakeServer()
    await draft.open('p1')
    server.next.push('refused')
    draft.text.value = 'A'
    await run()

    draft.discard()
    await run()

    expect(draft.text.value).toBe('old')
    expect(draft.state.value).toBe('idle')
    expect(server.puts).toHaveLength(1)
  })

  it('discards a stale draft without writing to the closed round', async () => {
    const save = vi.fn<NoteDraftOptions['save']>()
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValue(Object.assign(new Error('Conflict'), { statusCode: 409 }))
    const draft = useNoteDraft({ load: async () => ({ body: 'old', version: 1 }), save })
    await draft.open('p1')
    draft.text.value = 'A'
    await vi.advanceTimersByTimeAsync(800)
    draft.text.value = 'AB'
    await vi.advanceTimersByTimeAsync(800)
    expect(draft.state.value).toBe('stale')

    draft.discard()
    await vi.advanceTimersByTimeAsync(800)

    expect(draft.text.value).toBe('old')
    expect(draft.state.value).toBe('idle')
    expect(draft.dirty.value).toBe(false)
    expect(save).toHaveBeenCalledTimes(2)
  })
})

describe('appendNoteSuggestion', () => {
  it('writes the suggestion into an empty note', () => {
    expect(appendNoteSuggestion('', 'Brighten')).toBe('Brighten')
    expect(appendNoteSuggestion('  \n', 'Brighten')).toBe('Brighten')
  })

  it('puts it on a new line after what is there, without leaving a blank one', () => {
    expect(appendNoteSuggestion('Smooth skin', 'Brighten')).toBe('Smooth skin\nBrighten')
    expect(appendNoteSuggestion('Smooth skin\n', 'Brighten')).toBe('Smooth skin\nBrighten')
  })

  it('does not add a line that is already there', () => {
    expect(appendNoteSuggestion('Brighten\nSmooth skin', 'Brighten')).toBe('Brighten\nSmooth skin')
    expect(appendNoteSuggestion('Smooth skin\n Brighten ', 'Brighten')).toBe('Smooth skin\n Brighten ')
    expect(appendNoteSuggestion('Brighten the faces', 'Brighten')).toBe('Brighten the faces\nBrighten')
  })

  it('leaves the note alone when the result would be too long', () => {
    const full = 'a'.repeat(4991)
    expect(appendNoteSuggestion(full, 'Brighten')).toBe(`${full}\nBrighten`)
    expect(appendNoteSuggestion(`${full}a`, 'Brighten')).toBe(`${full}a`)
    expect(appendNoteSuggestion('', 'Brighten', 3)).toBe('')
  })
})
