import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { trackAnalyticsEvent } from '~/lib/analytics-events'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, toValue, watch, type ComputedRef, type MaybeRefOrGetter, type Ref } from 'vue'
import { excludeUnderPaths, matchLocalPhotos, unknownExtensionSummary, type MatchOptions, type PhotoMatchResult } from '~~/shared/domain/file-matching'
import { ambiguousFolderOptions, applyFolderPreference, keepValidResolutions, resolutionKey, skipRemaining, SKIP_RESOLUTION } from '~~/shared/domain/ambiguous-resolution'
import { destinationCollisionKey, parseDestinationPath } from '~~/shared/domain/destination-path'
import { buildFilterReports, type FilterManifestItem, type FilterReportEntry } from '~~/shared/domain/local-filter-reports'
import { scanDirectory, type IndexedFile } from '~~/app/services/local-filter/directoryScanner'
import { destinationFiles, openRelativeDestination } from '~~/app/services/local-filter/destination'
import { copyLocalFiles, type CopyJobItem, type CopyOutcome } from '~~/app/services/local-filter/copyEngine'
import { writeFilterReports, writeOutputMarker } from '~~/app/services/local-filter/reportExporter'
import { forgetRememberedSource, loadRememberedSource, saveRememberedSource, type RememberedSource } from '~~/app/services/local-filter/rememberedSource'

export interface FilterManifest {
  analytics?: AnalyticsIdentity
  cycle: number
  albumId: string
  selectionVersionId: string
  versionNumber: number
  finalizedAt: string
  items: FilterManifestItem[]
}

type PickerWindow = Window & { showDirectoryPicker?: (options: { mode: 'read' | 'readwrite' }) => Promise<FileSystemDirectoryHandle> }
type DestinationMode = 'auto' | 'relative' | 'picker'
type PermissionMode = RememberedSource['mode']
type PermissionHandle = FileSystemHandle & {
  queryPermission?: (descriptor: { mode: PermissionMode }) => Promise<PermissionState>
  requestPermission?: (descriptor: { mode: PermissionMode }) => Promise<PermissionState>
}
// The browser refused a permission (no user gesture, denied prompt, policy): never show its raw message.
const isPermissionError = (error: unknown) => error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError')
type Selected = { photoId: string; requested: string; file: IndexedFile }

export type FileMatchCounts = { matchedCount: number; missingCount: number; ambiguousCount: number }

export interface LocalFilterOptions {
  mode: 'album' | 'standalone'
  /** Standalone: { cycle: 0, albumId: '', selectionVersionId: '', versionNumber: 0, finalizedAt: '', items } */
  manifest: MaybeRefOrGetter<FilterManifest>
  /** 'album:<albumId>' | 'standalone'; key for the remembered source folder. */
  storageKey: string
  reportMatch?: (counts: FileMatchCounts) => Promise<void>
}

export interface PreviousCopy { copied: number; skipped: number; failed: number; cancelled: number; reports: { notes: string; report: string } }

export function useLocalPhotoFilter(options: LocalFilterOptions) {
  const { mode, reportMatch, storageKey } = options
  const currentManifest = () => toValue(options.manifest)
  const supported = ref(false)
  const source = shallowRef<FileSystemDirectoryHandle | null>(null)
  const externalDestination = shallowRef<FileSystemDirectoryHandle | null>(null)
  const sourceReadOnly = ref(false)
  /** The folder saved for this page, offered for one-click reuse; null when none or storage is unavailable. */
  const remembered = shallowRef<RememberedSource | null>(null)
  const destinationMode = ref<DestinationMode>('auto')
  const relativePath = ref('KhachA/DaLoc')
  const fileType = ref<MatchOptions['fileType']>('raw')
  const matchBy = ref<MatchOptions['matchBy']>('stem')
  const customExtensions = ref('')
  const includeSidecar = ref(false)
  const preserveFolders = ref(false)
  const indexed = shallowRef<IndexedFile[]>([])
  const preview = shallowRef<PhotoMatchResult | null>(null)
  /** The manifest the current preview was matched against; reports pair outcomes with these names. */
  const matchedManifest = shallowRef<FilterManifest | null>(null)
  const resolutions = ref<Record<string, string>>({})
  const outputNames = ref<Record<string, string>>({})
  const existingPaths = shallowRef<Set<string>>(new Set())
  const scanWarnings = shallowRef<string[]>([])
  const scanCount = ref(0)
  const phase = ref<'setup' | 'scanning' | 'preview' | 'copying' | 'result'>('setup')
  const isCopying = () => phase.value === 'copying'
  const message = ref('')
  /** 'error' messages describe a problem (announced as alerts); 'info' messages report progress. */
  const messageTone = ref<'info' | 'error'>('info')
  const reportError = ref('')
  const previousCopy: Ref<PreviousCopy | null> = ref(null)
  const outcomes = shallowRef<CopyOutcome[]>([])
  const progressName = ref('')
  const writtenReports = shallowRef<string[]>([])
  let scanController: AbortController | null = null
  let copyController: AbortController | null = null
  let lastPlan: CopyJobItem[] = []
  let lastDestination: FileSystemDirectoryHandle | null = null
  let pendingReport = false
  let matchRun = 0
  let rematchQueued = false
  /** Names or options changed while copying: match again once the copy has finished. */
  let rematchAfterCopy = false
  let rememberedTouched = false
  /** Reports of the finished copy, built when it finished (and after each retry), so later edits cannot rewrite them. */
  let finishedReports: { notes: string; report: string } | null = null
  /** Ambiguous keys whose pick came from "Ưu tiên thư mục"; a later folder choice may replace them, manual picks never. */
  let folderAssigned = new Set<string>()

  onMounted(() => {
    supported.value = window.isSecureContext && typeof (window as PickerWindow).showDirectoryPicker === 'function'
    if (!supported.value) return
    void loadRememberedSource(storageKey).then(entry => {
      // A folder chosen or forgotten while loading wins over the stored one.
      if (!rememberedTouched) remembered.value = entry
    })
  })
  const destinationLabel = computed(() => destinationMode.value === 'picker' ? externalDestination.value?.name ?? 'Chưa chọn thư mục' : destinationMode.value === 'auto' ? 'RAW/SELECTED' : `RAW/${relativePath.value.replaceAll('\\', '/')}`)
  const pathError = computed(() => {
    if (destinationMode.value !== 'relative') return ''
    try { parseDestinationPath(relativePath.value); return '' }
    catch (error) { return error instanceof Error ? error.message : 'Đường dẫn không hợp lệ' }
  })

  const selected = computed<Selected[]>(() => {
    if (!preview.value) return []
    const byPath = new Map(indexed.value.map(file => [file.path, file]))
    const automatic = preview.value.matched.flatMap(item => {
      const file = byPath.get(item.file.path)
      return file ? [{ photoId: item.photoId, requested: item.requested, file }] : []
    })
    const manual = preview.value.ambiguous.flatMap(item => {
      const chosen = resolutions.value[resolutionKey(item)]
      const file = chosen && item.files.some(candidate => candidate.path === chosen) ? byPath.get(chosen) : undefined
      return file ? [{ photoId: item.photoId, requested: item.requested, file }] : []
    })
    const photos = [...automatic, ...manual]
    if (!includeSidecar.value) return photos
    const sidecars = new Map<string, IndexedFile[]>()
    for (const file of indexed.value) {
      if (!/\.xmp$/i.test(file.name)) continue
      const key = file.path.slice(0, file.path.lastIndexOf('.')).normalize('NFC').toLowerCase()
      const group = sidecars.get(key) ?? []
      group.push(file)
      sidecars.set(key, group)
    }
    const extra = photos.flatMap(item => {
      const key = item.file.path.slice(0, item.file.path.lastIndexOf('.')).normalize('NFC').toLowerCase()
      const group = sidecars.get(key) ?? []
      return group.length === 1 ? [{ photoId: item.photoId, requested: item.requested, file: group[0]! }] : []
    })
    return [...photos, ...extra]
  })
  const unresolved = computed(() => preview.value?.ambiguous.filter(item => !resolutions.value[resolutionKey(item)]).length ?? 0)
  const planned = computed<CopyJobItem[]>(() => {
    const byPath = new Map<string, CopyJobItem>()
    for (const item of selected.value) {
      const custom = outputNames.value[item.file.path]
      const outputPath = custom || (preserveFolders.value ? item.file.path : item.file.name)
      byPath.set(item.file.path, { id: item.file.path, requested: item.requested, sourcePath: item.file.path, outputPath, handle: item.file.handle })
    }
    return [...byPath.values()]
  })
  const conflicts = computed(() => {
    const names = new Map<string, string>()
    const found: string[] = []
    for (const item of planned.value) {
      try { parseDestinationPath(item.outputPath) }
      catch { found.push(`${item.outputPath}: tên đích không hợp lệ`); continue }
      const key = destinationCollisionKey(item.outputPath)
      if (names.has(key) && names.get(key) !== item.sourcePath) found.push(`${item.outputPath}: nhiều file cùng tên đích`)
      else if (existingPaths.value.has(key)) found.push(`${item.outputPath}: đã có ở đích`)
      names.set(key, item.sourcePath)
    }
    return found
  })
  const blockingConflicts = computed(() => conflicts.value.filter(item => !item.endsWith(': đã có ở đích')))
  const existingConflicts = computed(() => conflicts.value.filter(item => item.endsWith(': đã có ở đích')))
  const skippedUnknown = computed(() => preview.value?.skippedUnknown ?? [])
  const unknownSummary = computed(() => preview.value ? unknownExtensionSummary(preview.value) : [])
  const folderOptions: ComputedRef<Array<{ folder: string; resolves: number }>> = computed(() => preview.value ? ambiguousFolderOptions(preview.value.ambiguous) : [])
  const indexedCount = computed(() => indexed.value.length)
  const matchedPhotoCount = computed(() => new Set(selected.value.map(item => item.photoId)).size)
  const copyCounts = computed(() => ({
    copied: outcomes.value.filter(item => item.status === 'copied').length,
    skipped: outcomes.value.filter(item => item.status === 'skipped').length,
    failed: outcomes.value.filter(item => item.status === 'failed' || item.status === 'partial').length,
    cancelled: outcomes.value.filter(item => item.status === 'cancelled').length,
  }))

  function info(text: string) { message.value = text; messageTone.value = 'info' }
  function fail(text: string) { message.value = text; messageTone.value = 'error' }

  /** Applies a preferred folder; returns how many photos it assigned. */
  function resolveByFolder(folder: string): number {
    if (!preview.value || isCopying()) return 0
    const result = applyFolderPreference(preview.value.ambiguous, folder, resolutions.value, folderAssigned)
    folderAssigned = new Set(result.assigned)
    resolutions.value = result.resolutions
    return result.assigned.length
  }
  /** A per-row choice is manual: a later folder choice keeps it. Clearing a row ('') makes it unresolved again. */
  function setResolution(key: string, value: string) {
    if (isCopying()) return
    folderAssigned.delete(key)
    const { [key]: _previous, ...rest } = resolutions.value
    resolutions.value = value ? { ...rest, [key]: value } : rest
  }
  function skipRemainingAmbiguous() {
    if (preview.value) resolutions.value = skipRemaining(preview.value.ambiguous, resolutions.value)
  }

  // Leaving the result phase: keep a summary of the finished copy, drop the retry plan.
  function archiveResult() {
    if (phase.value !== 'result') return
    previousCopy.value = { ...copyCounts.value, reports: finishedReports ?? { ...reports.value } }
    finishedReports = null
    outcomes.value = []
    writtenReports.value = []
    lastPlan = []
  }

  // A different source folder: nothing from the previous folder may survive into the new one.
  function resetSourceState() {
    archiveResult()
    matchRun++
    indexed.value = []
    preview.value = null
    matchedManifest.value = null
    resolutions.value = {}
    folderAssigned = new Set()
    outputNames.value = {}
    existingPaths.value = new Set()
    scanWarnings.value = []
    if (phase.value === 'preview') phase.value = 'setup'
  }

  // Single path for picked, dropped and remembered folders: reset if it is a different folder, remember it, scan.
  async function useSource(handle: FileSystemDirectoryHandle, readOnly: boolean, fromMemory = false) {
    if (!source.value || !(await handle.isSameEntry(source.value))) resetSourceState()
    source.value = handle
    sourceReadOnly.value = readOnly
    if (!fromMemory) void remember({ handle, mode: readOnly ? 'read' : 'readwrite' })
    await scan()
  }

  async function remember(entry: RememberedSource) {
    rememberedTouched = true
    if (await saveRememberedSource(storageKey, entry)) remembered.value = entry
  }

  async function forgetSource() {
    rememberedTouched = true
    remembered.value = null
    await forgetRememberedSource(storageKey)
  }

  // The remembered folder cannot be used any more: drop it and fall back to the normal picker.
  async function cannotReopen(name: string) {
    fail(`Không mở lại được thư mục ${name}, hãy chọn lại.`)
    await forgetSource()
  }

  async function chooseSource(readOnly = false) {
    const picker = (window as PickerWindow).showDirectoryPicker
    if (!picker) return
    try {
      const chosen = await picker({ mode: readOnly ? 'read' : 'readwrite' })
      await useSource(chosen, readOnly)
    } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) fail(error instanceof Error ? error.message : 'Không chọn được thư mục RAW') }
  }

  async function reuseSource() {
    const entry = remembered.value
    if (!entry || phase.value === 'copying' || phase.value === 'scanning') return
    const handle = entry.handle as PermissionHandle
    let state: PermissionState | undefined
    // First await of the click: the browser only shows its prompt inside the user's gesture.
    // It resolves to 'granted' without prompting when access is already granted. Only read access is asked
    // for here; write access for a destination inside the folder is requested by the Copy click.
    try { state = await handle.requestPermission?.({ mode: 'read' }) }
    catch { state = undefined }
    if (state !== 'granted') { await cannotReopen(entry.handle.name); return }
    try { await useSource(entry.handle, entry.mode === 'read', true) }
    catch (error) {
      if (isPermissionError(error)) await cannotReopen(entry.handle.name)
      else fail(error instanceof Error ? error.message : 'Không mở được thư mục RAW')
    }
  }

  // A drop is not a user gesture, so only read access is asked for here (Chrome usually grants it with the drop).
  // Write access for a destination inside the folder is requested by the Copy click (ensureSourceWritable).
  async function useDroppedHandle(handle: FileSystemHandle | null) {
    if (phase.value === 'copying' || phase.value === 'scanning') return
    if (handle?.kind !== 'directory') { fail('Hãy thả cả thư mục chứa ảnh gốc.'); return }
    const denied = `Chưa được cấp quyền dùng thư mục ${handle.name}.`
    const permissionHandle = handle as PermissionHandle
    try {
      let state = await permissionHandle.queryPermission?.({ mode: 'read' })
      if (state !== 'granted') state = await permissionHandle.requestPermission?.({ mode: 'read' })
      if (state !== 'granted') { fail(denied); return }
      await useSource(handle as FileSystemDirectoryHandle, sourceReadOnly.value)
    } catch (error) { fail(isPermissionError(error) ? denied : error instanceof Error ? error.message : 'Không dùng được thư mục vừa thả') }
  }

  function rejectMultipleDrop() {
    if (phase.value === 'copying' || phase.value === 'scanning') return
    fail('Chỉ thả một thư mục chứa ảnh gốc.')
  }

  // Must be the first await of the Copy click so the browser can show its prompt. requestPermission resolves
  // to 'granted' without prompting when write access is already granted (picked or reused read-write).
  async function ensureSourceWritable(handle: FileSystemDirectoryHandle): Promise<boolean> {
    const permissionHandle = handle as PermissionHandle
    if (!permissionHandle.requestPermission) return true
    try { return await permissionHandle.requestPermission({ mode: 'readwrite' }) === 'granted' }
    catch (error) { if (isPermissionError(error)) return false; throw error }
  }

  async function chooseExternalDestination() {
    const picker = (window as PickerWindow).showDirectoryPicker
    if (!picker) return
    try {
      const chosen = await picker({ mode: 'readwrite' })
      if (source.value && await chosen.isSameEntry(source.value)) throw new Error('Hãy chọn thư mục đích khác RAW hoặc dùng path con.')
      externalDestination.value = chosen
      destinationMode.value = 'picker'
    } catch (error) { if (!(error instanceof DOMException && error.name === 'AbortError')) fail(error instanceof Error ? error.message : 'Không chọn được thư mục đích') }
  }

  // Reads the disk only; matching happens in rematch().
  async function scan() {
    if (!source.value || phase.value === 'copying') return
    scanController?.abort()
    scanController = new AbortController()
    const current = scanController
    matchRun++
    archiveResult()
    phase.value = 'scanning'
    scanCount.value = 0
    info('Đang quét tên file…')
    try {
      const result = await scanDirectory(source.value, { signal: current.signal, onProgress: count => { scanCount.value = count } })
      if (current.signal.aborted) throw new DOMException('Scan stopped', 'AbortError')
      if (isCopying()) return
      indexed.value = result.files
      scanWarnings.value = result.warnings
      outputNames.value = {}
      reportError.value = ''
      pendingReport = true
      info(`Đã quét ${scanCount.value} mục.`)
      rematchQueued = false
      await runMatch()
      while (rematchQueued && scanController === current) {
        rematchQueued = false
        await runMatch()
      }
    } catch (error) {
      if (scanController !== current) return
      if (error instanceof DOMException && error.name === 'NotFoundError') {
        // The source folder itself is gone; a remembered copy of it is useless too.
        const gone = source.value
        resetSourceState()
        source.value = null
        phase.value = 'setup'
        if (gone && remembered.value && (gone === remembered.value.handle || await remembered.value.handle.isSameEntry(gone).catch(() => false))) await cannotReopen(gone.name)
        else fail(`Không tìm thấy thư mục ${gone?.name ?? 'RAW'}, hãy chọn lại.`)
        return
      }
      const aborted = error instanceof DOMException && error.name === 'AbortError'
      phase.value = aborted && preview.value ? 'preview' : 'setup'
      if (aborted) info('Đã dừng quét.')
      else fail(error instanceof Error ? error.message : 'Không quét được RAW.')
      // Options changed during the scan: the restored preview was built with the old ones.
      if (rematchQueued && preview.value) { rematchQueued = false; void rematch() }
    }
  }

  async function destinationExclusions(): Promise<string[]> {
    if (destinationMode.value === 'auto') return ['SELECTED']
    if (destinationMode.value === 'relative') return [relativePath.value.replaceAll('\\', '/')]
    if (!source.value || !externalDestination.value) return []
    const path = await source.value.resolve(externalDestination.value)
    return path?.length ? [path.join('/')] : []
  }

  function sendMatchReports(result: PhotoMatchResult) {
    const counts = { matched_count: result.matched.length, missing_count: result.missing.length, ambiguous_count: result.ambiguous.length }
    if (mode === 'album') {
      const manifest = currentManifest()
      trackAnalyticsEvent({ name: 'file_match_completed', context: 'album', analytics: manifest.analytics, version_number: manifest.versionNumber, cycle: manifest.cycle, screen_name: 'file_filter', ...counts })
      if (reportMatch) void reportMatch({ matchedCount: counts.matched_count, missingCount: counts.missing_count, ambiguousCount: counts.ambiguous_count })
        .catch(() => { reportError.value = 'Đối chiếu đã xong nhưng chưa ghi được số liệu thống kê.' })
    } else {
      trackAnalyticsEvent({ name: 'file_match_completed', context: 'standalone', screen_name: 'file_filter', ...counts })
    }
  }

  // Pure re-match over the already indexed files; never touches the disk listing.
  async function runMatch() {
    const run = ++matchRun
    const manifest = currentManifest()
    const items = manifest.items
    if (!source.value) return
    if (!items.length) {
      archiveResult()
      preview.value = null
      matchedManifest.value = null
      existingPaths.value = new Set()
      phase.value = 'setup'
      return
    }
    const exclusions = await destinationExclusions()
    if (run !== matchRun || isCopying()) return
    const result = matchLocalPhotos(items.map(item => ({ photoId: item.photoId, filename: item.originalFilename })), excludeUnderPaths(indexed.value, exclusions), {
      matchBy: matchBy.value, fileType: fileType.value,
      customExtensions: customExtensions.value.split(',').map(value => value.trim()).filter(Boolean),
    })
    archiveResult()
    preview.value = result
    matchedManifest.value = manifest
    resolutions.value = keepValidResolutions(result.ambiguous, resolutions.value)
    folderAssigned = new Set([...folderAssigned].filter(key => key in resolutions.value))
    phase.value = 'preview'
    const existing = await inspectExisting()
    if (run !== matchRun || isCopying()) return
    existingPaths.value = existing
    // Once per disk scan, after the first match that fully succeeds (superseded runs leave it pending).
    if (pendingReport) { pendingReport = false; sendMatchReports(result) }
  }

  async function rematch() {
    if (phase.value === 'copying') { rematchAfterCopy = true; return }
    if (phase.value === 'scanning') { rematchQueued = true; return }
    try { await runMatch() }
    catch (error) { fail(`Không so khớp được: ${error instanceof Error ? error.message : 'lỗi không xác định'}`) }
  }
  watch([() => currentManifest().items, fileType, matchBy, customExtensions, destinationMode, relativePath, externalDestination], () => { void rematch() })

  async function destinationForPreview(): Promise<FileSystemDirectoryHandle | null> {
    if (destinationMode.value === 'picker') return externalDestination.value
    if (!source.value || pathError.value) return null
    return openRelativeDestination(source.value, destinationMode.value === 'auto' ? 'SELECTED' : relativePath.value, false)
  }

  async function inspectExisting(): Promise<Set<string>> {
    const result = new Set<string>()
    const root = await destinationForPreview()
    if (!root) return result
    const parents = new Set(planned.value.map(item => parseDestinationPath(item.outputPath).slice(0, -1).join('/')))
    parents.add('')
    for (const parent of parents) {
      const folder = parent ? await openRelativeDestination(root, parent, false) : root
      for (const name of await destinationFiles(folder)) result.add(destinationCollisionKey(parent ? `${parent}/${name}` : name))
    }
    return result
  }

  async function refreshConflicts() {
    existingPaths.value = await inspectExisting()
  }
  watch([resolutions, outputNames, includeSidecar, preserveFolders], () => {
    if (phase.value === 'preview') void refreshConflicts().catch(error => { fail(`Không kiểm tra được thư mục đích: ${error instanceof Error ? error.message : 'lỗi không xác định'}`) })
  }, { deep: true })

  function reportEntries(): FilterReportEntry[] {
    const result: FilterReportEntry[] = []
    const outcomeByPath = new Map(outcomes.value.map(item => [item.sourcePath, item]))
    for (const item of selected.value) {
      const outcome = outcomeByPath.get(item.file.path)
      result.push({ photoId: item.photoId, sourcePath: item.file.path, outputPath: outcome?.outputPath ?? '', status: outcome?.status ?? 'cancelled', reason: outcome?.reason ?? '' })
    }
    for (const item of preview.value?.missing ?? []) result.push({ photoId: item.photoId, sourcePath: '', outputPath: '', status: 'missing', reason: '' })
    for (const item of preview.value?.ambiguous ?? []) {
      if (resolutions.value[resolutionKey(item)] === SKIP_RESOLUTION) result.push({ photoId: item.photoId, sourcePath: '', outputPath: '', status: 'ambiguous', reason: 'Đã bỏ qua file mơ hồ' })
    }
    for (const item of preview.value?.skippedUnknown ?? []) result.push({ photoId: item.photoId, sourcePath: item.file.path, outputPath: '', status: 'skipped', reason: 'bỏ qua vì đã có RAW' })
    return result
  }
  const reports = computed(() => {
    const manifest = matchedManifest.value ?? currentManifest()
    return buildFilterReports(String(manifest.versionNumber), manifest.items, reportEntries())
  })

  async function writeReports() {
    finishedReports = { ...reports.value }
    if (!lastDestination) return
    try {
      writtenReports.value = mode === 'standalone'
        ? await writeFilterReports(lastDestination, 0, finishedReports, ['report'])
        : await writeFilterReports(lastDestination, (matchedManifest.value ?? currentManifest()).versionNumber, finishedReports)
    }
    catch (error) { fail(`${message.value} Báo cáo chưa ghi được vào đích: ${error instanceof Error ? error.message : 'lỗi không xác định'}. Có thể tải báo cáo từ trang.`) }
  }

  async function runCopy(retry = false) {
    if (!source.value || !preview.value || unresolved.value || blockingConflicts.value.length || pathError.value) return
    if (sourceReadOnly.value && destinationMode.value !== 'picker') { fail('Nguồn chỉ đọc: chọn thư mục đích khác.'); return }
    if (destinationMode.value !== 'picker') {
      const writable = await ensureSourceWritable(source.value).catch(() => false)
      if (!writable) { fail(`Cần quyền ghi vào thư mục ${source.value.name} để tạo thư mục đích. Hãy cho phép hoặc chọn "Thư mục khác".`); return }
    }
    if (!retry) {
      try { await refreshConflicts() }
      catch (error) { fail(`Không kiểm tra được thư mục đích: ${error instanceof Error ? error.message : 'lỗi không xác định'}`); return }
    }
    const candidates = retry ? lastPlan.filter(item => outcomes.value.some(outcome => outcome.id === item.id && ['failed', 'cancelled'].includes(outcome.status))) : planned.value
    if (!candidates.length) return
    phase.value = 'copying'
    copyController = new AbortController()
    rematchAfterCopy = false
    try {
      const destination = retry ? lastDestination : destinationMode.value === 'picker' ? externalDestination.value : await openRelativeDestination(source.value, destinationMode.value === 'auto' ? 'SELECTED' : relativePath.value, true)
      if (!destination) throw new Error('Chưa chọn thư mục đích')
      lastDestination = destination
      if (!retry) { lastPlan = [...candidates]; previousCopy.value = null; finishedReports = null }
      if (!retry) await writeOutputMarker(destination)
      const newOutcomes = await copyLocalFiles(candidates, destination, { signal: copyController.signal, onCurrent: item => { progressName.value = item.outputPath }, onProgress: current => { outcomes.value = retry ? [...outcomes.value.filter(old => !current.some(next => next.id === old.id)), ...current] : current } })
      outcomes.value = retry ? [...outcomes.value.filter(old => !newOutcomes.some(next => next.id === old.id)), ...newOutcomes] : newOutcomes
      phase.value = 'result'
      info(`Đã copy ${copyCounts.value.copied} file; bỏ qua ${copyCounts.value.skipped}; lỗi ${copyCounts.value.failed}.`)
      await writeReports()
    } catch (error) { phase.value = 'preview'; fail(error instanceof Error ? error.message : 'Không thể copy') }
    if (rematchAfterCopy) { rematchAfterCopy = false; await rematch() }
  }

  function stop() { if (phase.value === 'scanning') scanController?.abort(); if (phase.value === 'copying') copyController?.abort() }
  function downloadReport(kind: 'notes' | 'report') {
    // In the result phase the page offers the finished copy's report.
    const source = phase.value === 'result' && finishedReports ? finishedReports : reports.value
    const blob = new Blob([source[kind]], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = kind === 'notes' ? 'RETOUCH_NOTES.csv' : 'SELECTION_REPORT.csv'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const beforeUnload = (event: BeforeUnloadEvent) => { if (phase.value === 'copying') { event.preventDefault(); event.returnValue = '' } }
  if (import.meta.client) window.addEventListener('beforeunload', beforeUnload)
  onBeforeUnmount(() => { scanController?.abort(); copyController?.abort(); if (import.meta.client) window.removeEventListener('beforeunload', beforeUnload) })

  return { supported, source, sourceReadOnly, remembered, externalDestination, destinationMode, relativePath, destinationLabel, pathError,
    fileType, matchBy, customExtensions, includeSidecar, preserveFolders, preview, resolutions, outputNames, conflicts, blockingConflicts, existingConflicts, selected, planned, unresolved,
    matchedPhotoCount, scanWarnings, scanCount, phase, message, messageTone, reportError, outcomes, copyCounts, progressName, writtenReports,
    skippedUnknown, unknownSummary, folderOptions, indexedCount, previousCopy,
    chooseSource, reuseSource, forgetSource, useDroppedHandle, rejectMultipleDrop, chooseExternalDestination, scan, rematch, resolveByFolder, setResolution, skipRemainingAmbiguous, refreshConflicts, runCopy, stop, downloadReport }
}

export type LocalFilterJob = ReturnType<typeof useLocalPhotoFilter>
