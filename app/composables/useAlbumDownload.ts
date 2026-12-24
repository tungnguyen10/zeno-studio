import type { DownloadAction } from '~~/shared/domain/download-policy'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { CodedError, KeyedError, errorCodeOf, type Failure } from '~/lib/error-code'
import type { Message } from '~/composables/useMessageText'

export type DownloadMode = 'selected' | 'basket' | 'all'
export type FileTicket = { photoId: string; ticket: string; sizeBytes: number }
export type ClientDownloadPart = { index: number; format: 'file' | 'zip'; filename: string; count: number;
  byteLength: number; photoIds: string[]; ticket: string; fileTickets: FileTicket[] }
export type ClientDownloadPlan = { kind: DownloadMode; cycle: number; totalFiles: number; totalBytes: number;
  parts: ClientDownloadPart[]; unavailable: Array<{ photoId: string; reason: string }> }
export type SaveBatch = { index: number; start: number; items: FileTicket[]; bytes: number }
export type SaveBatchState = { status: 'loading' | 'ready' | 'saved' | 'error'; loaded: number; failure?: Failure }
/** A progress message, or a failure with the ZIP part it happened in. */
export type TransferNotice = Message | (Failure & { part?: number }) | null

const maxShareBytes = 48 * 1024 * 1024
const batchMaxFiles = 12
// One prepared batch in RAM keeps phones cool; the rest waits on disk in Cache Storage.
const batchesAhead = 1
const prefetchDelayMs = 300
class TooLargeError extends KeyedError {}
const localFailure = (key: string): Failure => ({ cause: new KeyedError(`gallery.downloadError.${key}`), action: 'download' })
// One object per message, so setting the same one again changes nothing.
const shareUnsupported: Message = { key: 'gallery.transfer.shareUnsupported' }
const shareFailed: Message = { key: 'gallery.transfer.shareFailed' }
const stopped: Message = { key: 'gallery.transfer.stopped' }
type SaveHandle = { createWritable(): Promise<{ write(data: Uint8Array): Promise<void>; close(): Promise<void>; abort(): Promise<void> }> }

function responseFilename(response: Response): string {
  const header = response.headers.get('content-disposition') ?? ''
  const extended = header.match(/filename\*=UTF-8''([^;]+)/i)?.[1]
  if (extended) {
    try { return decodeURIComponent(extended).split(/[/\\]/).at(-1) || 'image' } catch { /* fallback below */ }
  }
  return header.match(/filename="([^"]+)"/)?.[1]?.split(/[/\\]/).at(-1) || 'image'
}

/** `onForbidden` reads the album again and answers whether the selection may still be downloaded. */
export function useAlbumDownload(apiRoot: string, onForbidden?: () => Promise<boolean | undefined>,
  cachedFile: (photoId: string) => Promise<File | null> = async () => null) {
  const basket = ref<Set<string>>(new Set())
  const mode = ref<DownloadMode>('selected')
  const sheetOpen = ref(false)
  const plan = ref<ClientDownloadPlan | null>(null)
  const busy = ref(false)
  const error = shallowRef<Failure | null>(null)
  const preparedFiles = ref<File[]>([])
  const shareReady = ref(false)
  const shareStatus = shallowRef<Message | null>(null)
  const transferBusy = ref(false)
  const transferPart = ref<number | null>(null)
  const transferBytes = ref(0)
  const completedParts = ref<Set<number>>(new Set())
  const failedParts = shallowRef<Record<number, Failure>>({})
  const transferMessage = shallowRef<TransferNotice>(null)
  let activeController: AbortController | null = null
  const objectUrls = new Set<string>()
  const shareEligible = computed(() => !!plan.value && plan.value.totalFiles > 0 &&
    plan.value.totalBytes <= maxShareBytes &&
    plan.value.parts.reduce((sum, part) => sum + part.fileTickets.length, 0) === plan.value.totalFiles)

  function clearPrepared() { preparedFiles.value = []; shareReady.value = false; shareStatus.value = null; resetBatches() }
  // The ticked photos go only when the customer may no longer use them: the album is closed to them, or
  // the selection itself may not be downloaded. A refused single photo or whole album says nothing about
  // that, and an expired ticket or a changed selection only calls for a new plan.
  const ACCESS_LOST = new Set(['permission.denied', 'link.invalid'])
  const NOT_ALLOWED = new Set(['download.notAllowed', 'download.waitingForFinalize'])
  const plannedAction = (): DownloadAction => plan.value?.kind === 'all' ? 'all' : 'selected'
  function invalidateRights(code: string | null, action: DownloadAction, failure = localFailure('rightsChanged')) {
    if (code && (ACCESS_LOST.has(code) || (action === 'selected' && NOT_ALLOWED.has(code)))) clearBasket()
    else plan.value = null
    clearPrepared()
    error.value = failure
    transferMessage.value = error.value
    void onForbidden?.().then(canSelected => { if (canSelected === false) clearBasket() })
  }
  async function assertResponse(response: Response, action: DownloadAction) {
    if (response.ok) return
    const code = errorCodeOf(await response.json().catch(() => null)) ?? (response.status === 429 ? 'download.limited' : null)
    if (response.status === 403) {
      const cause = code ? new CodedError(code) : null
      invalidateRights(code, action, cause ? { cause, action: 'download' } : undefined)
      throw cause ?? new KeyedError('gallery.downloadError.rightsChangedShort')
    }
    if (code) throw new CodedError(code)
    throw new Error(`HTTP ${response.status}`)
  }
  async function boundedFile(response: Response, signal: AbortSignal, remainingBytes: number, action: DownloadAction): Promise<File> {
    await assertResponse(response, action)
    const length = Number(response.headers.get('content-length'))
    if (Number.isFinite(length) && length > remainingBytes) throw new TooLargeError('gallery.downloadError.shareTooLarge')
    if (!response.body) throw new KeyedError('gallery.downloadError.noOriginal')
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let count = 0
    try {
      while (true) {
        const item = await reader.read()
        if (item.done) break
        count += item.value.byteLength
        if (count > remainingBytes) { await reader.cancel(); throw new TooLargeError('gallery.downloadError.shareTooLarge') }
        chunks.push(item.value)
      }
    } finally { reader.releaseLock() }
    if (signal.aborted) throw new KeyedError('gallery.downloadError.prepareStopped')
    return new File(chunks as BlobPart[], responseFilename(response), { type: response.headers.get('content-type') || 'application/octet-stream' })
  }

  function toggleBasket(photoId: string) {
    const next = new Set(basket.value)
    if (next.has(photoId)) next.delete(photoId)
    else next.add(photoId)
    basket.value = next
    plan.value = null
    clearPrepared()
  }
  function clearBasket() { basket.value = new Set(); plan.value = null; clearPrepared() }
  function setMode(next: DownloadMode) { mode.value = next; plan.value = null; clearPrepared(); error.value = null }
  function openSheet() { sheetOpen.value = true; error.value = null }
  function closeSheet() { sheetOpen.value = false; clearPrepared() }

  async function prepare(beforeSelected?: () => Promise<void>) {
    if (busy.value || (mode.value === 'basket' && !basket.value.size)) return
    busy.value = true
    error.value = null
    plan.value = null
    clearPrepared()
    completedParts.value = new Set()
    failedParts.value = {}
    const action: DownloadAction = mode.value === 'all' ? 'all' : 'selected'
    try {
      if (mode.value === 'selected') await beforeSelected?.()
      plan.value = await $fetch<ClientDownloadPlan>(`${apiRoot}/download/plan`, {
        method: 'POST', body: mode.value === 'basket'
          ? { kind: 'basket', photoIds: [...basket.value] }
          : { kind: mode.value },
      })
      if (photosMode.value) void pumpBatches()
    } catch (cause) {
      if ((cause as { statusCode?: number } | null)?.statusCode === 403) invalidateRights(errorCodeOf(cause), action)
      error.value = { cause, action: 'download' }
    } finally { busy.value = false }
  }

  async function prepareFiles() {
    if (!shareEligible.value || transferBusy.value || !plan.value) return
    transferBusy.value = true
    transferMessage.value = null
    clearPrepared()
    activeController = new AbortController()
    const files: File[] = []
    let remaining = maxShareBytes
    const action = plannedAction()
    try {
      for (const part of plan.value.parts) for (const item of part.fileTickets) {
        const response = await fetch(`${apiRoot}/download/file`, { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ticket: item.ticket }), signal: activeController.signal })
        const file = await boundedFile(response, activeController.signal, remaining, action)
        remaining -= file.size
        files.push(file)
      }
      preparedFiles.value = files
      shareReady.value = !!navigator.canShare?.({ files })
      if (!shareReady.value) transferMessage.value = shareUnsupported
    } catch (cause) {
      clearPrepared()
      if (!activeController.signal.aborted) transferMessage.value = { cause, action: 'download' }
    } finally { activeController = null; transferBusy.value = false }
  }

  // iOS only reaches Photos via the share sheet or long-press on an image, and both must start from a direct tap.
  function isIOS(): boolean {
    return /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  }
  function canShareFile(file: File): boolean {
    return canShareFiles([file])
  }
  function canShareFiles(files: File[]): boolean {
    try { return !!navigator.share && !!navigator.canShare?.({ files }) }
    catch { return false }
  }

  const single = ref<{ photoId: string; status: 'loading' | 'ready' | 'error'; file?: File } | null>(null)
  const singleSaving = ref(false)
  const singleMessage = shallowRef<Message | Failure | null>(null)
  const sharePrompt = ref(false)
  const previewUrl = ref('')
  let singleController: AbortController | null = null
  let singleTask: Promise<File> | null = null
  let prefetchTimer: ReturnType<typeof setTimeout> | undefined

  function closePreview() {
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = ''
  }
  function cancelSingle() {
    clearTimeout(prefetchTimer)
    singleController?.abort()
    singleController = null
    singleTask = null
    single.value = null
    singleSaving.value = false
    sharePrompt.value = false
    closePreview()
  }
  function loadSingle(photoId: string): Promise<File> {
    if (single.value?.photoId === photoId && single.value.status !== 'error' && singleTask) return singleTask
    cancelSingle()
    const controller = new AbortController()
    singleController = controller
    single.value = { photoId, status: 'loading' }
    const task = cachedFile(photoId).then(async cached => cached ?? boundedFile(
      await fetch(`${apiRoot}/photos/${photoId}/download`, { signal: controller.signal }), controller.signal, maxShareBytes, 'single'))
    singleTask = task
    task.then(file => { if (singleTask === task) single.value = { photoId, status: 'ready', file } },
      () => { if (singleTask === task) single.value = { photoId, status: 'error' } })
    return task
  }
  function focusSingle(photoId: string | null, allowed: boolean) {
    clearTimeout(prefetchTimer)
    singleMessage.value = null
    if (single.value && single.value.photoId !== photoId) cancelSingle()
    if (photoId && allowed && isIOS()) {
      prefetchTimer = setTimeout(() => { loadSingle(photoId).catch(() => {}) }, prefetchDelayMs)
    }
  }
  function showPreview(file: File) {
    closePreview()
    previewUrl.value = URL.createObjectURL(file)
  }
  // Must run synchronously inside a tap handler, otherwise iOS rejects the share sheet.
  function shareSingle(file: File) {
    sharePrompt.value = false
    navigator.share({ files: [file] }).catch(cause => {
      if (cause instanceof DOMException && cause.name === 'AbortError') return
      if (cause instanceof DOMException && cause.name === 'NotAllowedError') { sharePrompt.value = true; return }
      showPreview(file)
    })
  }
  function presentIOS(file: File, inTap: boolean) {
    if (!canShareFile(file)) { showPreview(file); return }
    if (inTap) shareSingle(file)
    else sharePrompt.value = true
  }
  function shareReadySingle() {
    const file = single.value?.status === 'ready' ? single.value.file : undefined
    if (file) shareSingle(file)
  }
  async function saveSingle(photoId: string) {
    if (singleSaving.value) return
    singleMessage.value = null
    const ready = single.value?.photoId === photoId && single.value.status === 'ready' ? single.value.file : undefined
    if (ready && isIOS()) { presentIOS(ready, true); return }
    singleSaving.value = true
    let file: File
    try { file = ready ?? await loadSingle(photoId) }
    catch (cause) {
      if (single.value?.photoId !== photoId) return
      if (cause instanceof TooLargeError) {
        singleMessage.value = { key: 'gallery.downloadError.tooLargeDirect' }
        window.location.assign(`${apiRoot}/photos/${photoId}/download`)
        return
      }
      singleMessage.value = { cause, action: 'download' }
      return
    } finally { singleSaving.value = false }
    if (single.value?.photoId !== photoId) return
    if (isIOS()) presentIOS(file, false)
    else saveBlob(file, file.name)
  }

  function saveBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob)
    objectUrls.add(url)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => { URL.revokeObjectURL(url); objectUrls.delete(url) }, 1000)
  }

  function sharePrepared(): boolean {
    const files = preparedFiles.value
    if (!files.length || !navigator.canShare?.({ files }) || !navigator.share) {
      transferMessage.value = shareFailed
      return false
    }
    try {
      void navigator.share({ files }).then(() => { shareStatus.value = { key: 'gallery.transfer.shared' } })
        .catch(cause => {
          if (cause instanceof DOMException && cause.name === 'AbortError') return
          transferMessage.value = shareFailed
        })
      return true
    } catch { transferMessage.value = shareFailed; return false }
  }

  function submitDirectFile(ticket: string, kind: 'file' | 'zip' = 'file') {
    const form = document.createElement('form')
    form.method = 'POST'
    form.action = `${apiRoot}/download/${kind}`
    form.style.display = 'none'
    const input = document.createElement('input')
    input.name = 'ticket'
    input.value = ticket
    form.append(input)
    document.body.append(form)
    form.submit()
    form.remove()
    transferMessage.value = kind === 'zip' && isIOS()
      ? { key: 'gallery.transfer.zipToFiles' }
      : { key: 'gallery.transfer.processing' }
  }

  // iOS: originals are fetched in batches ahead of time so each "Lưu vào Ảnh" tap can open the share sheet directly.
  const photosMode = computed(() => !!plan.value && import.meta.client && isIOS() && !!navigator.share)
  const batches = computed<SaveBatch[]>(() => {
    const items = plan.value?.parts.flatMap(part => part.fileTickets) ?? []
    if (!plan.value || items.length !== plan.value.totalFiles) return []
    const result: SaveBatch[] = []
    let start = 0
    for (const item of items) {
      const last = result.at(-1)
      if (last && last.items.length < batchMaxFiles && last.bytes + item.sizeBytes <= maxShareBytes) {
        last.items.push(item)
        last.bytes += item.sizeBytes
      } else result.push({ index: result.length, start, items: [item], bytes: item.sizeBytes })
      start++
    }
    return result
  })
  const batchState = ref<Record<number, SaveBatchState>>({})
  const batchFiles = new Map<number, File[]>()
  let batchController: AbortController | null = null

  function setBatch(index: number, state: SaveBatchState) { batchState.value = { ...batchState.value, [index]: state } }
  function resetBatches() {
    batchController?.abort()
    batchController = null
    batchFiles.clear()
    batchState.value = {}
  }
  async function pumpBatches() {
    if (batchController) return
    const controller = new AbortController()
    batchController = controller
    const action = plannedAction()
    try {
      while (!controller.signal.aborted) {
        const waiting = Object.values(batchState.value).filter(state => state.status === 'ready').length
        const next = batches.value.find(batch => !batchState.value[batch.index])
        if (!next || waiting >= batchesAhead) return
        setBatch(next.index, { status: 'loading', loaded: 0 })
        try {
          const files: File[] = []
          for (const item of next.items) {
            const cached = await cachedFile(item.photoId)
            if (cached) files.push(cached)
            else {
              const response = await fetch(`${apiRoot}/download/file`, { method: 'POST', headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ ticket: item.ticket }), signal: controller.signal })
              files.push(await boundedFile(response, controller.signal, Math.max(maxShareBytes, item.sizeBytes), action))
            }
            if (controller.signal.aborted) return
            setBatch(next.index, { status: 'loading', loaded: files.length })
          }
          batchFiles.set(next.index, files)
          setBatch(next.index, { status: 'ready', loaded: files.length })
        } catch (cause) {
          if (controller.signal.aborted) return
          setBatch(next.index, { status: 'error', loaded: 0, failure: { cause, action: 'download' } })
        }
      }
    } finally { if (batchController === controller) batchController = null }
  }
  // Must run synchronously inside the tap handler, otherwise iOS refuses the share sheet.
  function saveBatch(index: number) {
    const files = batchFiles.get(index)
    if (!files) return
    if (!canShareFiles(files)) {
      setBatch(index, { status: 'error', loaded: 0, failure: localFailure('batchUnsupported') })
      return
    }
    navigator.share({ files }).then(() => {
      batchFiles.delete(index)
      setBatch(index, { status: 'saved', loaded: files.length })
      void pumpBatches()
    }).catch(cause => {
      if (cause instanceof DOMException && cause.name === 'AbortError') return
      transferMessage.value = { key: 'gallery.transfer.batchShareFailed' }
    })
  }
  function retryBatch(index: number) {
    const next = { ...batchState.value }
    delete next[index]
    batchState.value = next
    void pumpBatches()
  }

  async function downloadPart(index: number) {
    const part = plan.value?.parts.find(item => item.index === index)
    if (!part || transferBusy.value) return
    if (part.format === 'file') { submitDirectFile(part.ticket); return }
    if (isIOS()) { submitDirectFile(part.ticket, 'zip'); return }
    let handle: SaveHandle | undefined
    const pickerWindow = window as Window & { showSaveFilePicker?: (options: { suggestedName: string }) => Promise<SaveHandle> }
    if (pickerWindow.showSaveFilePicker) {
      try { handle = await pickerWindow.showSaveFilePicker({ suggestedName: part.filename }) }
      catch (cause) { if (cause instanceof DOMException && cause.name === 'AbortError') return }
    }
    transferBusy.value = true
    transferPart.value = index
    transferBytes.value = 0
    transferMessage.value = null
    activeController = new AbortController()
    const action = plannedAction()
    let writable: Awaited<ReturnType<SaveHandle['createWritable']>> | undefined
    try {
      const response = await fetch(`${apiRoot}/download/zip`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ticket: part.ticket }), signal: activeController.signal })
      await assertResponse(response, action)
      if (!response.body) throw new KeyedError('gallery.downloadError.noZip')
      writable = await handle?.createWritable()
      const chunks: Uint8Array[] = []
      const reader = response.body.getReader()
      try {
        while (true) {
          const item = await reader.read()
          if (item.done) break
          transferBytes.value += item.value.byteLength
          if (!writable && transferBytes.value > 104 * 1024 * 1024) { await reader.cancel(); throw new KeyedError('gallery.downloadError.zipTooLarge') }
          if (writable) await writable.write(item.value)
          else chunks.push(item.value)
        }
      } finally { reader.releaseLock() }
      if (writable) { await writable.close(); writable = undefined }
      else saveBlob(new Blob(chunks as BlobPart[], { type: 'application/zip' }), part.filename)
      completedParts.value = new Set([...completedParts.value, index])
      const nextErrors = { ...failedParts.value }
      delete nextErrors[index]
      failedParts.value = nextErrors
      transferMessage.value = { key: 'gallery.transfer.partsDone', params: { done: completedParts.value.size, total: plan.value?.parts.length ?? 0 } }
    } catch (cause) {
      await writable?.abort().catch(() => {})
      if (activeController.signal.aborted) transferMessage.value = stopped
      else {
        const failure: Failure = { cause, action: 'download' }
        failedParts.value = { ...failedParts.value, [index]: failure }
        transferMessage.value = { ...failure, part: index }
      }
    } finally { activeController = null; transferBusy.value = false; transferPart.value = null }
  }

  function cancelTransfer() { activeController?.abort(); transferMessage.value = stopped }
  onBeforeUnmount(() => { activeController?.abort(); cancelSingle(); resetBatches(); for (const url of objectUrls) URL.revokeObjectURL(url); objectUrls.clear() })
  return { basket, mode, sheetOpen, plan, busy, error, toggleBasket, clearBasket, setMode, openSheet, closeSheet, prepare,
    preparedFiles, shareReady, shareStatus, shareEligible, transferBusy, transferPart, transferBytes,
    completedParts, failedParts, transferMessage, prepareFiles, sharePrepared, downloadPart, cancelTransfer,
    singleSaving, singleMessage, sharePrompt, previewUrl, focusSingle, saveSingle, shareReadySingle, closePreview,
    singleStatus: computed(() => single.value?.status ?? null),
    photosMode, batches, batchState, saveBatch, retryBatch }
}
