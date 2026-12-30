<script setup lang="ts">
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { normalizeAnalyticsError, photoCountBucket } from '~/lib/analytics-model'
import { newAnalyticsAttemptId, trackAnalyticsEvent } from '~/lib/analytics-events'
import { reportGalleryOpen } from '~/lib/studio-analytics'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DownloadCapabilities } from '~~/shared/domain/download-policy'
import { driveFitSrcset, driveFocusSrc, driveFocusSrcset, driveGridSrc, driveGridSrcset, driveThumbnailUrl, focusWidthCap } from '~/lib/drive-image'
import type { GalleryLayout } from '~/lib/gallery-layout'
import { usePagedPhotos, type PhotoFilter, type PhotoPageResponse } from '~/composables/usePagedPhotos'
import { useGalleryLayout } from '~/composables/useGalleryLayout'
import GalleryLayoutSwitch from '~/components/album/GalleryLayoutSwitch.vue'
import PhotoGallery from '~/components/album/PhotoGallery.vue'
import PhotoTile from '~/components/album/PhotoTile.vue'
import SelectionDock from '~/components/album/SelectionDock.vue'
import GalleryHeader from '~/components/album/GalleryHeader.vue'
import DownloadSheet from '~/components/album/DownloadSheet.vue'
import PhotoNotePanel from '~/components/album/PhotoNotePanel.vue'
import PhotoFilmstrip from '~/components/album/PhotoFilmstrip.vue'
import PicksList from '~/components/album/PicksList.vue'
import FinishSheet from '~/components/album/FinishSheet.vue'
import InAppBrowserNotice from '~/components/album/InAppBrowserNotice.vue'
import { buildAndroidIntentUrl, detectInAppBrowser, type InAppBrowser } from '~/lib/in-app-browser'
import { useAlbumDownload, type DownloadMode } from '~/composables/useAlbumDownload'
import { useOriginalCache } from '~/composables/useOriginalCache'
import { KeyedError, type Failure } from '~/lib/error-code'
import type { Message } from '~/composables/useMessageText'
import { useNoteDraft, type NoteSaveInput, type NoteSaveResult } from '~/composables/useNoteDraft'

type Photo = { id: string; sourceFileId: string; filename: string; width: number | null; height: number | null; status: 'READY' | 'MISSING' | 'BROKEN'; sortOrder: number; selected: boolean }
type Overview = { analytics?: AnalyticsIdentity; id: string; title: string; status: string; currentCycle: number; expiresAt: string; joined: boolean; canJoin: boolean; settings: { limitKind: string; limitMin: number | null; limitMax: number | null }; download?: DownloadCapabilities }
type SaveResult = { cycle: number; changed: boolean; status: 'saved' | 'conflict' | 'limit_reached'; version: number; selected: boolean; count: number }
// For requests a note can wait on: without it a stalled one holds the customer in the photo.
const NOTE_WAIT_TIMEOUT = 15000
// One object per message, so a repeated failure neither restarts its timer nor is announced again.
const SYNC_LOST: Message = { key: 'gallery.status.syncLost' }
const SYNC_PENDING: Message = { key: 'gallery.status.syncPending' }
const UNSELECT_BLOCKED: Message = { key: 'gallery.status.unselectBlocked' }
const CHANGED_ELSEWHERE: Message = { key: 'gallery.status.changedElsewhere' }
const OPEN_NOT_COUNTED: Message = { key: 'gallery.status.openNotCounted' }
const NOTES_NOT_LOADED: Message = { key: 'gallery.status.notesNotLoaded' }
const NOTE_SAVING: Message = { key: 'gallery.note.saving' }
const route = useRoute()
const analyticsConfig = useRuntimeConfig().public
const format = useLocaleFormat()
const { t } = useI18n()
const { say, messageText } = useMessageText()
const galleryReady = ref(false)
let reportedOpen = false
let active = true
let entryGeneration = 0
const albumId = String(route.params.albumId)
const root = `/api/album/${albumId}`
const originals = useOriginalCache(root)
const {
  basket: downloadBasket, mode: downloadMode, sheetOpen: downloadSheetOpen,
  plan: downloadPlan, busy: downloadBusy, error: downloadError,
  toggleBasket, clearBasket, setMode: setDownloadMode, openSheet: openDownloadSheet,
  closeSheet: closeDownloadSheet, prepare: prepareDownload,
  shareReady, shareStatus, shareEligible, transferBusy, transferPart, transferBytes,
  completedParts, failedParts, transferMessage, prepareFiles, sharePrepared, downloadPart, cancelTransfer,
  singleSaving, singleMessage, sharePrompt, previewUrl, focusSingle, saveSingle, shareReadySingle, closePreview, singleStatus,
  photosMode, batches: saveBatches, batchState, saveBatch, retryBatch,
} = useAlbumDownload(root, async () => {
  await refreshAlbumState()
  return overview.value?.download?.canSelected
}, originals.getFile)
const overview = ref<Overview | null>(null)
const selectedIds = ref<string[]>([])
const selectionVersion = ref(0)
const selectionLoaded = ref(false)
const focusPhoto = ref<Photo | null>(null)
const noteDraft = useNoteDraft({
  load: photoId => $fetch<{ body: string; version: number }>(`${root}/notes/${photoId}`, { timeout: NOTE_WAIT_TIMEOUT, retry: 0 }),
  save: saveNoteRequest,
  onSaved: result => {
    if (result.changed) trackAnalyticsEvent({ name: 'photo_note_saved', analytics: overview.value?.analytics, cycle: result.cycle, actor_type: 'customer', screen_name: 'guest_album' })
  },
  onStale: () => { void refreshAlbumState().catch(() => { status.value = SYNC_LOST }) },
})
const { text: noteText, state: noteState, conflict: noteConflict, dirty: noteDirty, needsAttention: noteNeedsAttention, restoring: noteRestoring } = noteDraft
const noteOpen = ref(false)
const layout = useGalleryLayout('zeno-gallery-layout', 'auto')
// This participant's notes by photo, as far as they are known. The server lists one only while its photo is chosen.
const noteBodies = ref(new Map<string, string>())
const notesFailed = ref(false)
// Notes settled on this screen, by order: a list asked for earlier must not put the older text back.
const noteEdits = new Map<string, number>()
let noteEditCount = 0
// Size of the studio's final set, as last answered; the overview counts it only when downloads are allowed.
const finalSetSize = ref<number | null>(null)
// The download sheet falls back to basket mode by itself; this is set only when the customer asked for it.
const basketChosen = ref(false)
async function fetchPhotos(params: { cursor?: string; filter: PhotoFilter; limit: number }) {
  const page = await $fetch<PhotoPageResponse<Photo>>(`${root}/photos`, { query: { limit: params.limit, filter: params.filter, ...(params.cursor ? { cursor: params.cursor } : {}) } })
  if (params.filter === 'final') finalSetSize.value = page.selectedCount
  return page
}
const paged = usePagedPhotos<Photo>(fetchPhotos)
const filter = computed(() => paged.filter.value)
// The tab asked for last; loading the wall again keeps it.
let requestedTab: PhotoFilter = 'all'
const busy = ref(false)
const loading = ref(true)
const error = shallowRef<Failure | null>(null)
const status = shallowRef<Message | Failure | null>(null)
const { failureText } = useErrorText()
const statusText = computed(() => messageText(status.value))
const singleText = computed(() => messageText(singleMessage.value))
const thumbnailState = ref<Record<string, 'proxy' | 'original' | 'failed'>>({})
const focusImageFailed = ref(false)
const focusStage = ref<'drive' | 'original'>('drive')
const focusLoaded = ref(false)
const focusWidthLimit = ref(2560)
const stageEl = ref<HTMLElement | null>(null)
const stageSize = ref({ width: 0, height: 0 })
const focusCloseButton = ref<HTMLButtonElement | null>(null)
let pollTimer: ReturnType<typeof setInterval> | undefined
let stageObserver: ResizeObserver | undefined
let returnFocus: HTMLElement | null = null
let navigating = false
// The viewer owns one history entry on top of the album's, so that Back closes the photo.
let albumPath = ''
let closePending = false // waiting for the note to be saved
let photosOutdated = false // the album changed under the open viewer
let backPending = false // `history.back()` is called and its `popstate` has not arrived
let touchStart: { x: number; y: number } | null = null
let lastTap = 0
let lastTouchEnd = 0
let statusTimer: ReturnType<typeof setTimeout> | undefined
let selectionQueue: Promise<void> = Promise.resolve()
const pendingSelections = ref(0)
// Queued select requests by photo: a note cannot be saved before its photo is selected on the server.
const pendingSelects = new Map<string, Promise<void>>()
// Photos whose unselect waits for their note; further heart presses are ignored until it ends.
const heldHearts = reactive(new Set<string>())
// Saves queued per photo: the answer to an earlier one must not undo what a later one asked for.
const queuedToggles = new Map<string, number>()
const heartPop = ref(false)
const poppedId = ref<string | null>(null)
// The dock explains the limit for a few seconds after a heart it refused.
const limitHit = ref(false)
let limitTimer: ReturnType<typeof setTimeout> | undefined
// Stays true while the selection is read again, so the dock does not blink away.
const selectionSeen = ref(false)
const wallTop = ref<HTMLElement | null>(null)
const knownPhotos = new Map<string, Photo>()
const preloaded = new Map<string, HTMLImageElement>()
let navigationDirection: 1 | -1 = 1
const inAppGate = ref<(InAppBrowser & { link: string }) | null>(null)
const inAppNoticeVisible = ref(false)
const inAppContinueKey = `zeno:inapp-continue:${albumId}`
let intentTimer: ReturnType<typeof setTimeout> | undefined

// "Your picks" covers the wall, which keeps its place underneath. It owns one history entry, like the viewer.
const picks = usePagedPhotos<Photo>(fetchPhotos)
const picksOpen = ref(false)
// False while the pending saves are waited for, so that the server's list includes them.
const picksReady = ref(false)
const picksCycle = ref(0)
const finishOpen = ref(false)
// The last save that did not take. Kept for the finish sheet, which the toast cannot be seen from.
const saveFailure = shallowRef<Message | Failure | null>(null)
let picksRun = 0
// Picks already accounted for in the list on screen.
let picksKnown: Set<string> | null = null
let picksBackPending = false
let picksOpener: HTMLElement | null = null
const picksTab = ref<HTMLButtonElement | null>(null)

useSeoMeta({ title: () => overview.value ? `${overview.value.title} — Zeno Studio` : 'Album — Zeno Studio' })
const visiblePhotos = computed(() => paged.items.value)
const selectedSet = computed(() => new Set(selectedIds.value))
const focusSelected = computed(() => !!focusPhoto.value && selectedSet.value.has(focusPhoto.value.id))
const canSelect = computed(() => !!overview.value?.joined && overview.value.status === 'PUBLISHED' && selectionLoaded.value)
const canBasket = computed(() => !!overview.value?.download?.canSelected)
// While the customer is still choosing, the hearts on screen are ahead of the polled download rights.
const downloadSelectedCount = computed(() => {
  const download = overview.value?.download
  // Picks that may not be downloaded count as none here, whatever the hearts say.
  if (!download?.canSelected) return 0
  return overview.value?.status === 'PUBLISHED' && selectionLoaded.value ? selectedIds.value.length : download.selectedCount
})
// The viewer walks the list it was opened from.
const viewed = computed(() => picksOpen.value ? picks : paged)
const viewerPhotos = computed(() => viewed.value.items.value)
const focusIndex = computed(() => focusPhoto.value ? viewerPhotos.value.findIndex(photo => photo.id === focusPhoto.value!.id) : -1)
// How many photos the wall on screen holds: the server's `total` is always the whole album.
const wallTotal = computed(() => Math.max(filter.value === 'final' ? paged.selectedCount.value : paged.total.value, visiblePhotos.value.length))
const viewerTotal = computed(() => {
  if (!picksOpen.value) return wallTotal.value
  return picks.hasMore.value ? Math.max(selectedIds.value.length, viewerPhotos.value.length) : viewerPhotos.value.length
})
const hasPrev = computed(() => focusIndex.value > 0)
const hasNext = computed(() => focusIndex.value >= 0 && (focusIndex.value < viewerPhotos.value.length - 1 || viewed.value.hasMore.value))
// Text that is unsaved or being sent keeps the note on screen, unless an unselect is waiting for it.
const noteUnsettled = computed(() => noteNeedsAttention.value || (noteDirty.value && noteState.value === 'saving' && !heldHearts.has(noteDraft.photoId.value ?? '')))
const showNote = computed(() => focusSelected.value || noteUnsettled.value)
const focusBox = computed(() => focusPhoto.value ? fitBox(focusPhoto.value) : null)

const noteToggle = ref<HTMLButtonElement | null>(null)
const noteCloseButton = ref<HTMLButtonElement | null>(null)
// Below 640 px the note is a sheet over the viewer; from there up it is part of the side panel.
const phone = ref(false)
let phoneQuery: MediaQueryList | undefined
const followWidth = () => { phone.value = !!phoneQuery?.matches }
const sheetUp = computed(() => phone.value && noteOpen.value && showNote.value)
function showNoteSheet() {
  noteOpen.value = true
  // The heading, not the field: the keyboard would cover the suggestions.
  void nextTick(() => (document.getElementById('focus-note-heading') ?? noteCloseButton.value)?.focus({ preventScroll: true }))
}
function closeNoteSheet() {
  noteOpen.value = false
  // A save that fails brings the sheet back through `noteNeedsAttention`; a failure already read may be put away.
  if (!noteNeedsAttention.value) void noteDraft.flush()
  void nextTick(() => noteToggle.value?.focus({ preventScroll: true }))
}
function handleNoteFocus(event: FocusEvent) {
  // A field being typed in stays on screen when the phone is turned upright.
  if (event.target instanceof HTMLTextAreaElement) noteOpen.value = true
}
// A keyboard covers the bottom of the layout viewport, so the sheet is lifted by what it covers.
const sheetLift = shallowRef<{ transform: string; maxHeight: string }>()
function followKeyboard() {
  const viewport = window.visualViewport
  // Pinch zoom shrinks the visual viewport too, and is no keyboard.
  const covered = viewport && viewport.scale <= 1.01 ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)) : 0
  sheetLift.value = viewport && covered ? { transform: `translateY(-${covered}px)`, maxHeight: `min(75dvh, ${viewport.height}px)` } : undefined
}
function stopFollowingKeyboard() {
  window.visualViewport?.removeEventListener('resize', followKeyboard)
  window.visualViewport?.removeEventListener('scroll', followKeyboard)
  sheetLift.value = undefined
}
watch(sheetUp, up => {
  if (!up) return stopFollowingKeyboard()
  window.visualViewport?.addEventListener('resize', followKeyboard)
  window.visualViewport?.addEventListener('scroll', followKeyboard)
  followKeyboard()
})
const maxSelected = computed(() => {
  const s = overview.value?.settings
  return !s || s.limitKind === 'unlimited' || s.limitKind === 'minimum' ? null : s.limitMax ?? s.limitMin
})
const limitMessage = computed<Message>(() => maxSelected.value === null
  ? { key: 'gallery.limit.reached.unlimited' }
  : { key: 'gallery.dock.full', params: { count: maxSelected.value } })
function explainLimit() {
  // The open photo and the picks cover the dock, so their own status line says it.
  if (focusPhoto.value || picksOpen.value) { status.value = limitMessage.value; return }
  limitHit.value = true
  clearTimeout(limitTimer)
  limitTimer = setTimeout(() => { limitHit.value = false }, 4000)
}
// A finalized album opens on the studio's final set; the rest of the album stays one tab away.
const finalView = computed(() => !!overview.value?.joined && overview.value.status !== 'PUBLISHED')
const pickingOthers = computed(() => downloadMode.value === 'basket' && canBasket.value)
// `null` until it is known: with downloads off only the final set itself can say how many photos it has.
const finalCount = computed(() => finalView.value ? overview.value?.download?.selectedCount || finalSetSize.value : null)
// A7 puts the download of the final set under its heading; the header button stands in for every other case.
const finalDownload = computed(() => finalView.value && filter.value === 'final' && canBasket.value && !!overview.value?.download?.selectedCount && !pickingOthers.value)
const headerDownload = computed(() => !finalDownload.value && !!(overview.value?.download?.canSelected || overview.value?.download?.canAll))
const intro = computed(() => {
  const o = overview.value
  if (!o) return ''
  // The deadline is usually weeks away, so the year is written only when it is not this one.
  const thisYear = new Date(o.expiresAt).getFullYear() === new Date().getFullYear()
  const date = format.date(o.expiresAt, { day: 'numeric', month: 'long', year: thisYear ? undefined : 'numeric' })
  if (o.status !== 'PUBLISHED') return t('gallery.final.body', { date })
  const { limitKind, limitMin, limitMax } = o.settings
  if (limitKind === 'unlimited') return t('gallery.intro.unlimited', { date })
  if (limitKind === 'range') return say('gallery.intro.range', { min: limitMin ?? 0, max: limitMax ?? 0, date })
  const count = limitKind === 'minimum' ? limitMin ?? limitMax ?? 0 : limitMax ?? limitMin ?? 0
  return say(`gallery.intro.${limitKind === 'exact' || limitKind === 'minimum' ? limitKind : 'maximum'}`, { count, date })
})
const dockVisible = computed(() => !!overview.value?.joined && overview.value.status === 'PUBLISHED' && selectionSeen.value)
function smallSrc(id: string, photo: Photo | undefined) {
  return photo && !thumbnailState.value[id] ? driveThumbnailUrl(photo.sourceFileId, 'w', 160) : `${root}/photos/${id}/image?variant=thumbnail`
}
// Reading the list makes this follow pages as they arrive.
const covers = computed(() => selectedIds.value.slice(-3).map(id => ({ id, src: smallSrc(id, visiblePhotos.value.find(item => item.id === id) ?? knownPhotos.get(id)) })))
// Kept apart from the wall's: a strip image is another size and may fail on its own.
const stripFailed = ref(new Set<string>())
// Getters: with thousands of photos, only the thumbnails on screen are worked out, and a heart does not rebuild the list.
const stripItems = computed(() => viewerPhotos.value.map(photo => ({
  id: photo.id,
  filename: photo.filename,
  get src() { return stripFailed.value.has(photo.id) ? `${root}/photos/${photo.id}/image?variant=thumbnail` : smallSrc(photo.id, photo) },
  get selected() { return (!picksOpen.value && filter.value === 'final') || selectedSet.value.has(photo.id) },
})))

function showTab(next: PhotoFilter) {
  requestedTab = next
  if (next !== paged.filter.value) void paged.reset(next)
}
function scrollToWall() {
  const top = wallTop.value?.getBoundingClientRect().top ?? 0
  if (top < 0) window.scrollTo({ top: window.scrollY + top })
}
async function showPicks() {
  if (picksOpen.value || !overview.value) return
  const run = ++picksRun
  picksOpener = document.activeElement instanceof HTMLElement ? document.activeElement : null
  picksBackPending = false
  // A reload while the picks were open leaves their entry behind; reuse it.
  if (!history.state?.zenoPicks) history.pushState({ ...history.state, zenoPicks: true }, '')
  picksCycle.value = overview.value.currentCycle
  picksReady.value = false
  picksOpen.value = true
  void loadNotes()
  await selectionQueue
  if (run !== picksRun) return
  picksKnown = selectionSeen.value ? new Set(selectedIds.value) : null
  const loaded = picks.reset('selected')
  picksReady.value = true
  await loaded
}
function closePicks() {
  if (!picksOpen.value || picksBackPending) return
  if (!history.state?.zenoPicks) return hidePicks()
  picksBackPending = true
  history.back()
}
function hidePicks() {
  picksRun++
  picksOpen.value = false
  finishOpen.value = false
  // The dock's button may have gone with the last pick.
  void nextTick(() => (picksOpener?.isConnected ? picksOpener : picksTab.value)?.focus({ preventScroll: true }))
}
const removedPicks = computed(() => new Set(selectionSeen.value && !picksExpired.value
  ? picks.items.value.filter(photo => !selectedSet.value.has(photo.id)).map(photo => photo.id)
  : []))
// The studio finalized or started a new round: nothing on this screen may change anything now.
const picksExpired = computed(() => picksOpen.value && !!overview.value && (overview.value.status !== 'PUBLISHED' || overview.value.currentCycle !== picksCycle.value))
const picksCount = computed(() => {
  const count = selectedIds.value.length
  if (!count) return t('gallery.dock.empty')
  return maxSelected.value === null ? say('gallery.dock.chosen', { count }) : say('gallery.dock.chosenOf', { count, max: maxSelected.value })
})
const unmetLimit = computed(() => {
  const settings = overview.value?.settings
  if (!settings) return null
  const count = selectedIds.value.length
  const exact = settings.limitMax ?? settings.limitMin
  if (settings.limitKind === 'exact') return exact !== null && count !== exact ? { kind: 'exact' as const, count: exact } : null
  const minimum = settings.limitKind === 'minimum' ? settings.limitMin ?? settings.limitMax : settings.limitKind === 'range' ? settings.limitMin : null
  return minimum !== null && count < minimum ? { kind: 'minimum' as const, count: minimum } : null
})
function openFinish() {
  // A failure from before is already behind the count on screen; one still on its way is not.
  if (!pendingSelections.value) saveFailure.value = null
  finishOpen.value = true
}
function pickSrc(photo: Photo) {
  return thumbnailState.value[photo.id] === 'failed' ? null : thumbnailSrc(photo, 'masonry')
}
// The sheet opens over the viewer, with the same editor as everywhere else.
let noteWanted = false
function editPickNote(photo: Photo) {
  noteWanted = true
  openPhoto(photo)
  showNoteSheet()
}
function showAll() {
  scrollToWall()
  showTab('all')
}
function showFinalSet() {
  scrollToWall()
  if (pickingOthers.value) chooseDownloadMode('selected')
  showTab('final')
}
// Picking other photos to download is something the customer asked for, or has ticked photos in.
const pickingWanted = () => pickingOthers.value && (basketChosen.value || downloadBasket.value.size > 0)
// The tab a wall starts on, when the album is opened and each time its round changes.
function startTab(): PhotoFilter {
  return finalView.value && !pickingWanted() ? 'final' : 'all'
}

async function loadNotes() {
  if (!overview.value?.joined || overview.value.status !== 'PUBLISHED') return
  const cycle = overview.value.currentCycle
  const asked = noteEditCount
  try {
    const result = await $fetch<{ notes: { photoId: string; body: string }[] }>(`${root}/notes`, { timeout: NOTE_WAIT_TIMEOUT, retry: 0 })
    if (overview.value?.currentCycle !== cycle) return
    const next = new Map(result.notes.map(note => [note.photoId, note.body]))
    for (const [id, body] of noteBodies.value) {
      // Kept for Undo: the server holds a removed photo's note without listing it.
      const unlisted = !next.has(id) && !selectedSet.value.has(id)
      if (unlisted || (noteEdits.get(id) ?? 0) > asked) next.set(id, body)
    }
    for (const [id, at] of noteEdits) if (at > asked && !noteBodies.value.has(id)) next.delete(id)
    noteBodies.value = next
    notesFailed.value = false
  } catch {
    notesFailed.value = true
    status.value = NOTES_NOT_LOADED
  }
}

async function loadSelection() {
  if (!overview.value?.joined || overview.value.status !== 'PUBLISHED') return
  const cycle = overview.value.currentCycle
  const result = await $fetch<{ version: number; selectedPhotoIds?: string[] }>(`${root}/selection`, { query: selectionLoaded.value ? { since: selectionVersion.value } : {}, timeout: NOTE_WAIT_TIMEOUT, retry: 0 })
  if (overview.value?.currentCycle !== cycle) return
  selectionVersion.value = result.version
  if (result.selectedPhotoIds) selectedIds.value = result.selectedPhotoIds
  selectionLoaded.value = true
  selectionSeen.value = true
}

async function loadPhotos() {
  await paged.reset(requestedTab)
  if (paged.error.value) error.value = paged.error.value
}

async function refreshAlbumState() {
  if (!overview.value) return
  const next = (await $fetch<{ album: Overview }>(`${root}/access`)).album
  const changed = next.status !== overview.value.status || next.currentCycle !== overview.value.currentCycle
  const newRound = next.currentCycle !== overview.value.currentCycle || (next.status === 'PUBLISHED') !== (overview.value.status === 'PUBLISHED')
  overview.value = next
  if (changed) {
    if (newRound) {
      // A basket mode nobody asked for must not hide the final set behind the whole album.
      if (finalView.value && pickingOthers.value && !pickingWanted()) setDownloadMode('selected')
      requestedTab = startTab()
      finalSetSize.value = null
    }
    noteBodies.value = new Map()
    noteEdits.clear()
    selectionSeen.value = false
    selectionLoaded.value = false
    selectionVersion.value = 0
    selectedIds.value = []
    try { await loadSelection() }
    finally {
      // The wall follows the new round even when the picks cannot be read; the next poll reads them again.
      // Reloading would empty the list under the open viewer and lose the customer's place.
      if (focusPhoto.value) photosOutdated = true
      else await loadPhotos()
      void loadNotes()
    }
  } else if (!focusPhoto.value || !selectionLoaded.value) await loadSelection()
}

async function loadOverview(token: string | null): Promise<Overview> {
  try {
    return (await $fetch<{ album: Overview }>(`${root}/access`)).album
  } catch (cause) {
    const code = (cause as { statusCode?: number } | null)?.statusCode
    if (code !== 403) throw cause
    if (!token) throw new KeyedError('gallery.missingToken')
    // Redeem only when the cookie is missing/stale; redeeming on every load would mint a new participant token each time.
    await $fetch(`${root}/access`, { method: 'POST', body: { token } })
    return (await $fetch<{ album: Overview }>(`${root}/access`)).album
  }
}

async function enter() {
  const generation = ++entryGeneration
  const current = () => active && generation === entryGeneration
  loading.value = true
  error.value = null
  try {
    const token = typeof route.query.token === 'string' ? route.query.token : null
    const loaded = await loadOverview(token)
    if (!current()) return
    overview.value = loaded
    if (overview.value.canJoin) {
      try { await joinAlbum() }
      catch (cause) { error.value = { cause, action: 'loadAlbum' } }
    }
    if (!current()) return
    const selectionPromise = loadSelection().catch(() => { status.value = SYNC_PENDING })
    requestedTab = startTab()
    await loadPhotos()
    if (!current()) return
    loading.value = false
    // Behind the photos: the labels must not delay the first one.
    void loadNotes()
    await selectionPromise
    if (!current()) return
    if (!paged.error.value && !error.value) {
      galleryReady.value = true
      await nextTick()
      if (!current()) return
      trackAnalyticsEvent({ name: 'album_opened', analytics: overview.value?.analytics, actor_type: 'customer', screen_name: 'guest_album', cycle: overview.value?.currentCycle, photo_count_bucket: photoCountBucket(paged.total.value), guest_auth_type: 'token' })
    }
    if (current() && import.meta.client) {
      pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible' && !busy.value && !pendingSelections.value) void refreshAlbumState().catch(() => { status.value = SYNC_LOST })
      }, 4000)
    }
  } catch (cause) { if (current()) error.value = { cause, action: 'loadAlbum' } }
  finally { if (current()) loading.value = false }
}

async function joinAlbum() {
  await $fetch(`${root}/join`, { method: 'POST' })
  overview.value = (await $fetch<{ album: Overview }>(`${root}/access`)).album
}

async function retryJoin() {
  busy.value = true
  error.value = null
  try {
    await joinAlbum()
    // Joining is what reveals a finalized album, so the tab is decided again.
    requestedTab = startTab()
    if (!paged.items.value.length || paged.filter.value !== requestedTab) await loadPhotos()
    selectionLoaded.value = false
    await loadSelection()
    void loadNotes()
  } catch (cause) { error.value = { cause, action: 'loadAlbum' } }
  finally { busy.value = false }
}

function setSelected(photoId: string, selected: boolean) {
  const has = selectedSet.value.has(photoId)
  if (selected && !has) selectedIds.value = [...selectedIds.value, photoId]
  else if (!selected && has) selectedIds.value = selectedIds.value.filter(id => id !== photoId)
}

// The heart flips instantly; saves run one at a time so each carries the version returned by the previous one.
function toggle(photo: Photo) {
  if (!canSelect.value || heldHearts.has(photo.id)) return
  const cycle = overview.value?.currentCycle
  const wanted = !selectedSet.value.has(photo.id)
  const noteFirst = !wanted && noteDraft.photoId.value === photo.id && (noteDirty.value || noteState.value === 'saving' || noteRestoring.value)
  // A heart past the limit is not filled ahead of the answer. It is still sent: a pick may have been removed elsewhere.
  const overLimit = wanted && maxSelected.value !== null && selectedIds.value.length >= maxSelected.value
  if (!overLimit) setSelected(photo.id, wanted)
  if (!wanted) limitHit.value = false
  poppedId.value = wanted && !overLimit ? photo.id : null
  if (noteFirst) heldHearts.add(photo.id)
  if (!pendingSelections.value) saveFailure.value = null
  pendingSelections.value++
  queuedToggles.set(photo.id, (queuedToggles.get(photo.id) ?? 0) + 1)
  const job: Promise<void> = selectionQueue.then(async () => {
    // Another open photo means this note was already saved on the way there.
    if (noteFirst && noteDraft.photoId.value === photo.id && !await noteDraft.flush()) {
      if (overview.value?.currentCycle === cycle) setSelected(photo.id, true)
      status.value = saveFailure.value = UNSELECT_BLOCKED
      return
    }
    await saveSelection(photo.id, wanted, cycle)
  }).finally(() => {
    pendingSelections.value--
    queuedToggles.set(photo.id, queuedToggles.get(photo.id)! - 1)
    // A note that was not listed while its photo was unchosen.
    if (wanted && picksOpen.value && !noteBodies.value.has(photo.id)) void loadNotes()
    if (noteFirst) heldHearts.delete(photo.id)
    if (pendingSelects.get(photo.id) === job) pendingSelects.delete(photo.id)
  })
  if (wanted) pendingSelects.set(photo.id, job)
  selectionQueue = job
}

function showDownloadSheet() {
  if (downloadMode.value === 'selected' && !downloadSelectedCount.value) setDownloadMode('basket')
  openDownloadSheet()
  if (downloadMode.value === 'selected' && !downloadPlan.value) void prepareCurrentDownload()
}

function chooseDownloadMode(next: DownloadMode) {
  basketChosen.value = next === 'basket'
  setDownloadMode(next)
}

function openBasket() {
  chooseDownloadMode('basket')
  openDownloadSheet()
}

function downloadFinalSet() {
  if (downloadMode.value !== 'selected') setDownloadMode('selected')
  showDownloadSheet()
}

async function prepareCurrentDownload() {
  await prepareDownload(() => selectionQueue)
}

async function saveSelection(photoId: string, wanted: boolean, queuedCycle: number | undefined) {
  if (overview.value?.currentCycle !== queuedCycle) return
  const context = { analytics: overview.value?.analytics, cycle: queuedCycle, actor_type: 'customer' as const, screen_name: 'guest_album' as const }
  const attempt_id = newAnalyticsAttemptId()
  const expectedVersion = selectionVersion.value
  try {
    const result = await $fetch<SaveResult>(`${root}/selection/${photoId}`, { method: 'PUT', timeout: NOTE_WAIT_TIMEOUT, body: { selected: wanted, expectedVersion } })
    if (result.status === 'saved') {
      if (result.changed) {
        trackAnalyticsEvent({ name: 'guest_selection_started', ...context, cycle: result.cycle, selection_count: result.count })
        trackAnalyticsEvent({ name: result.selected ? 'photo_selected' : 'photo_unselected', ...context, cycle: result.cycle, selected_count: result.count })
      }
      if (overview.value?.currentCycle !== result.cycle) return
      selectionVersion.value = result.version
      if (queuedToggles.get(photoId) === 1) setSelected(photoId, result.selected)
      return
    }
    trackAnalyticsEvent({ name: 'guest_selection_save_rejected', ...context, cycle: result.cycle, attempt_id, outcome: result.status })
    if (overview.value?.currentCycle !== result.cycle) return
    if (result.status === 'limit_reached') {
      saveFailure.value = limitMessage.value
      explainLimit()
    } else status.value = saveFailure.value = CHANGED_ELSEWHERE
  } catch (cause) {
    trackAnalyticsEvent({ name: 'guest_selection_save_failed', ...context, attempt_id, ...normalizeAnalyticsError(cause) })
    if (overview.value?.currentCycle !== queuedCycle) return
    status.value = saveFailure.value = { cause, action: 'save' }
  }
  selectionLoaded.value = false
  try { await loadSelection() }
  catch { status.value = SYNC_LOST; return }
  // Another device may have filled the limit: the version conflict alone would not say why the photo stays out.
  if (wanted && !selectedSet.value.has(photoId) && maxSelected.value !== null && selectedIds.value.length >= maxSelected.value) explainLimit()
}

function likeFocusPhoto() {
  if (!focusPhoto.value || !canSelect.value || heldHearts.has(focusPhoto.value.id)) return
  if (!focusSelected.value) toggle(focusPhoto.value)
  heartPop.value = true
  setTimeout(() => { heartPop.value = false }, 650)
}

function handleStageDoubleClick() {
  if (Date.now() - lastTouchEnd > 600) likeFocusPhoto()
}

function openNote(photoId: string) {
  if (overview.value?.joined) void noteDraft.open(photoId, overview.value.currentCycle)
  else noteDraft.close()
}

// Not `async`: with no selection in flight the request has to leave in the same tick as `flush`.
function saveNoteRequest({ photoId, text, expectedVersion, expectedCycle }: NoteSaveInput): Promise<NoteSaveResult> {
  const put = () => $fetch<NoteSaveResult>(`${root}/notes/${photoId}`, { method: 'PUT', keepalive: true, timeout: NOTE_WAIT_TIMEOUT, body: { text, expectedVersion, expectedCycle } })
  const selecting = pendingSelects.get(photoId)
  return selecting ? selecting.then(put) : put()
}

function discardNote() {
  const stale = noteState.value === 'stale'
  noteDraft.discard()
  if (stale && overview.value?.status === 'PUBLISHED' && focusPhoto.value) openNote(focusPhoto.value.id)
}

function openPhoto(photo: Photo) {
  if (focusPhoto.value?.id !== photo.id) noteOpen.value = false
  if (!focusPhoto.value && import.meta.client) {
    navigationDirection = 1
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    backPending = false
    // A reload while the viewer was open leaves its entry behind; reuse it.
    if (!history.state?.zenoViewer) pushViewerEntry()
    focusPhoto.value = photo
    void nextTick(() => focusCloseButton.value?.focus())
  }
  focusImageFailed.value = false
  focusStage.value = 'drive'
  focusLoaded.value = false
  focusWidthLimit.value = focusWidthCap()
  focusPhoto.value = photo
  cancelPreloads(photo.id)
  openNote(photo.id)
}

// Vue Router keeps its own fields in `history.state`; they are copied so it sees the same album entry.
function pushViewerEntry() {
  history.pushState({ ...history.state, zenoViewer: true }, '')
}

// A restore after `discard` is waited for like a save: leaving now would drop it.
const notePending = () => noteDirty.value || noteState.value === 'saving' || noteRestoring.value

// A closed sheet stays down while saving; the message says why the photo has not moved yet.
async function flushNoteBeforeMoving() {
  if (notePending() && phone.value && !noteOpen.value) status.value = NOTE_SAVING
  try { return await noteDraft.flush() }
  finally { if (status.value === NOTE_SAVING) status.value = null }
}

// ✕ and Escape end here too: the viewer is only hidden once `popstate` reports that its entry is gone.
async function closePhoto() {
  if (!focusPhoto.value || closePending || backPending) return
  closePending = true
  let saved = false
  try { saved = await flushNoteBeforeMoving() }
  finally { closePending = false }
  // The page may have been left while the note was being saved.
  if (!active || location.pathname !== albumPath) return
  if (!saved) { noteOpen.value = true; return }
  backPending = true
  history.back()
}

function handlePopState() {
  const asked = backPending
  backPending = false
  // Leaving the album is for the route leave guard.
  if (location.pathname !== albumPath) return
  // Vue Router scrolls next, to the position stored on this entry or else to the top. The gallery has not changed, so store where it is.
  history.replaceState({ ...history.state, scroll: { left: window.scrollX, top: window.scrollY } }, '')
  if (!focusPhoto.value) {
    picksBackPending = false
    if (!picksOpen.value || history.state?.zenoPicks) return
    // Back puts the finish sheet away first.
    if (finishOpen.value) {
      history.pushState({ ...history.state, zenoPicks: true }, '')
      finishOpen.value = false
    } else hidePicks()
    return
  }
  if (history.state?.zenoViewer) return
  // The original preview sits above the viewer, so Back closes only that.
  if (previewUrl.value) {
    closePreview()
    pushViewerEntry()
    return
  }
  // The customer's Back puts the note sheet away first; one the viewer asked for goes through.
  if (!asked && sheetUp.value) {
    pushViewerEntry()
    closeNoteSheet()
    return
  }
  // A running save can leave more to send even when the text looks saved.
  if (notePending()) {
    pushViewerEntry()
    void closePhoto()
  } else hideViewer()
}

// `open` and `close` drop the draft, so this only runs once nothing is left to save.
function hideViewer() {
  noteDraft.close()
  focusPhoto.value = null
  noteWanted = false
  cancelPreloads()
  // After the render: the picks underneath take no focus while the viewer covers them.
  const opener = returnFocus
  returnFocus = null
  // A photo taken out of the picks has no button to go back to.
  void nextTick(() => (opener?.isConnected ? opener : picksOpen.value ? document.getElementById('picks-heading') : null)?.focus({ preventScroll: true }))
  if (photosOutdated) {
    photosOutdated = false
    void loadPhotos()
  }
  if (reviewAfterClose) {
    reviewAfterClose = false
    // After Vue Router has restored the wall's scroll position, which would otherwise undo the move.
    requestAnimationFrame(() => { void showPicks() })
  }
}

// Unsaved notes are saved before moving on so switching photos never drops typed text.
async function step(delta: 1 | -1) {
  if (navigating || focusIndex.value < 0) return
  navigating = true
  try {
    const index = focusIndex.value
    let target = viewerPhotos.value[index + delta]
    const source = viewed.value
    if (!target && delta === 1 && source.hasMore.value) {
      if (source.loading.value) await new Promise<void>(resolve => { const stop = watch(source.loading, value => { if (!value) { stop(); resolve() } }) })
      else await source.loadMore()
      target = viewerPhotos.value[index + 1]
    }
    if (target) await moveTo(target, delta)
  } finally { navigating = false }
}

async function moveTo(target: Photo, direction: 1 | -1) {
  if (!await flushNoteBeforeMoving()) { noteOpen.value = true; return }
  if (!focusPhoto.value) return
  navigationDirection = direction
  openPhoto(target)
}

async function openFromStrip(id: string) {
  const index = viewerPhotos.value.findIndex(photo => photo.id === id)
  const target = viewerPhotos.value[index]
  if (navigating || !target || !focusPhoto.value || id === focusPhoto.value.id) return
  navigating = true
  try { await moveTo(target, index < focusIndex.value ? -1 : 1) }
  finally { navigating = false }
}

// Set while the viewer closes so that the picks can be shown once it is gone.
let reviewAfterClose = false
async function reviewFromViewer() {
  reviewAfterClose = true
  await closePhoto()
  // The note could not be saved, so the photo stays.
  if (!backPending) reviewAfterClose = false
}

// Largest box with the photo's own ratio that fits the stage, so there are no letterbox bands.
function fitBox(photo: Photo) {
  const { width, height } = stageSize.value
  if (!width || !height) return null
  const ratio = photo.width && photo.height ? photo.width / photo.height : 0.8
  const boxHeight = Math.min(height, width / ratio)
  return { width: Math.round(boxHeight * ratio), height: Math.round(boxHeight) }
}

function focusSizes(photo: Photo) {
  const box = fitBox(photo)
  return box ? `${box.width}px` : '100vw'
}

function cancelPreloads(keepId?: string) {
  for (const [id, image] of preloaded) {
    if (id === keepId) continue
    image.onload = null
    image.onerror = null
    image.srcset = ''
    image.src = ''
    preloaded.delete(id)
  }
}

function preloadNext() {
  const photo = viewerPhotos.value[focusIndex.value + navigationDirection]
  cancelPreloads(photo?.id)
  if (!photo || preloaded.has(photo.id) || focusWidthLimit.value <= 1280) return
  const image = new Image()
  image.fetchPriority = 'low'
  image.referrerPolicy = 'no-referrer'
  image.sizes = focusSizes(photo)
  image.onerror = () => { if (preloaded.get(photo.id) === image) preloaded.delete(photo.id) }
  preloaded.set(photo.id, image)
  image.srcset = driveFocusSrcset(photo.sourceFileId, focusWidthLimit.value)
  image.src = driveFocusSrc(photo.sourceFileId, focusWidthLimit.value)
}

async function handleFocusImageLoad(event: Event) {
  const image = event.target as HTMLImageElement
  const photoId = focusPhoto.value?.id
  const stage = focusStage.value
  if (!image.isConnected || !photoId) return
  preloadNext()
  try { await image.decode() } catch { /* A completed image can still be displayed if decode rejects. */ }
  if (!image.isConnected || focusPhoto.value?.id !== photoId || focusStage.value !== stage) return
  focusLoaded.value = true
}

function onStageTouchStart(event: TouchEvent) {
  const touch = event.touches.length === 1 ? event.touches[0] : undefined
  touchStart = touch ? { x: touch.clientX, y: touch.clientY } : null
}

function onStageTouchEnd(event: TouchEvent) {
  const touch = event.changedTouches[0]
  if (!touchStart || !touch) return
  const dx = touch.clientX - touchStart.x
  const dy = touch.clientY - touchStart.y
  touchStart = null
  const now = Date.now()
  lastTouchEnd = now
  if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { void step(dx < 0 ? 1 : -1); return }
  const isTap = Math.abs(dx) < 10 && Math.abs(dy) < 10 && !(event.target instanceof Element && event.target.closest('button'))
  if (!isTap) return
  if (now - lastTap < 300) { lastTap = 0; likeFocusPhoto() }
  else lastTap = now
}

function handleFocusKey(event: KeyboardEvent) {
  // Safari ends composition before the keydown that closed it; 229 still marks that key as the IME's.
  if (event.isComposing || event.keyCode === 229 || downloadSheetOpen.value) return
  if (!focusPhoto.value) {
    // An open dialog takes Escape for itself.
    if (event.key === 'Escape' && picksOpen.value && !finishOpen.value) closePicks()
    return
  }
  if (event.key === 'Escape') {
    if (previewUrl.value) closePreview()
    else if (sheetUp.value) closeNoteSheet()
    else void closePhoto()
    return
  }
  if (event.target instanceof HTMLElement && event.target.closest('textarea, input')) return
  if (event.key === 'ArrowRight') { event.preventDefault(); void step(1) }
  else if (event.key === 'ArrowLeft') { event.preventDefault(); void step(-1) }
}

watch(stageEl, element => {
  stageObserver?.disconnect()
  if (!element) return
  stageObserver = new ResizeObserver(([entry]) => { if (entry) stageSize.value = { width: entry.contentRect.width, height: entry.contentRect.height } })
  stageObserver.observe(element)
})

watch([() => paged.items.value, () => picks.items.value], lists => { for (const items of lists) for (const photo of items) knownPhotos.set(photo.id, photo) })
// Picks made on another device after the list was read are fetched in, keeping the rows already on screen.
watch([selectedIds, pendingSelections], () => {
  if (!picksOpen.value || !picksReady.value || !selectionSeen.value || pendingSelections.value) return
  const known = picksKnown ?? new Set<string>()
  const added = selectedIds.value.filter(id => !known.has(id))
  picksKnown = new Set([...known, ...added])
  if (added.length) void picks.merge(added, (a, b) => a.sortOrder - b.sortOrder).catch(() => { status.value = SYNC_LOST })
})
watch([picksExpired, focusPhoto, finishOpen], ([expired, photo, finishing]) => {
  // An open note or message keeps its text on screen until the customer leaves it.
  if (!expired || photo || finishing) return
  status.value = { key: overview.value?.status === 'PUBLISHED' ? 'gallery.picks.changed' : 'gallery.picks.finalized' }
  closePicks()
})
watch(noteState, state => {
  if (!noteWanted || state === 'loading') return
  noteWanted = false
  void nextTick(() => document.getElementById('focus-note-heading')?.focus({ preventScroll: true }))
})
// Other photos to download are picked from the whole album.
watch(pickingOthers, picking => { if (picking && finalView.value) showTab('all') })
// The viewer is where notes change; a settled draft says whether its photo has one.
watch([noteDraft.photoId, noteState, noteDirty], ([id, state, dirty]) => {
  if (!id || dirty || (state !== 'idle' && state !== 'saved')) return
  const body = noteText.value.trim() ? noteText.value : ''
  if (body === (noteBodies.value.get(id) ?? '')) return
  noteEdits.set(id, ++noteEditCount)
  const next = new Map(noteBodies.value)
  if (body) next.set(id, body)
  else next.delete(id)
  noteBodies.value = next
})

watch(() => !!focusPhoto.value || picksOpen.value, open => { if (import.meta.client) document.documentElement.style.overflow = open ? 'hidden' : '' })
watch(focusSelected, selected => { if (!selected && !noteNeedsAttention.value) noteOpen.value = false })
watch(noteNeedsAttention, needed => { if (needed) noteOpen.value = true })
watch(() => overview.value?.currentCycle, () => { if (focusPhoto.value && !noteDirty.value) openNote(focusPhoto.value.id) })
watch([selectedIds, selectionLoaded, () => overview.value?.download, () => overview.value?.status], () => {
  const album = overview.value
  if (!album || (album.status === 'PUBLISHED' && !selectionLoaded.value)) return
  const count = album.status === 'PUBLISHED' ? selectedIds.value.length : album.download?.selectedCount ?? 0
  originals.schedule({
    allowed: !!album.download?.canSelected && count > 0,
    key: `${album.status}:${album.currentCycle}:${count}:${selectedIds.value.join(',')}`,
    beforePlan: () => selectionQueue,
  })
})

watch([() => focusPhoto.value?.id ?? null, () => !!overview.value?.download?.canSingle], ([id, allowed]) => focusSingle(id, allowed))

watch(focusIndex, index => { if (index >= 0 && index >= viewerPhotos.value.length - 3 && viewed.value.hasMore.value && !viewed.value.loading.value) void viewed.value.loadMore() })

watch(status, message => {
  clearTimeout(statusTimer)
  if (message) statusTimer = setTimeout(() => { if (status.value === message) status.value = null }, 4000)
})

function thumbnailBase(photo: Photo, mode: GalleryLayout) {
  return mode === 'grid' ? driveGridSrc(photo.sourceFileId, photo.width, photo.height) : driveThumbnailUrl(photo.sourceFileId, 'w', 480)
}

function thumbnailSrc(photo: Photo, mode: GalleryLayout = layout.value) {
  const state = thumbnailState.value[photo.id]
  if (!state) return thumbnailBase(photo, mode)
  return state === 'proxy' ? `${root}/photos/${photo.id}/image?variant=thumbnail` : `${root}/photos/${photo.id}/image`
}

function thumbnailSrcset(photo: Photo, mode: GalleryLayout = layout.value) {
  if (thumbnailState.value[photo.id]) return undefined
  return mode === 'grid' ? driveGridSrcset(photo.sourceFileId, photo.width, photo.height) : driveFitSrcset(photo.sourceFileId)
}

// The authenticated proxy uses Drive's official thumbnail link when the direct image request fails.
function handleThumbnailError(photoId: string) {
  const state = thumbnailState.value[photoId]
  thumbnailState.value[photoId] = !state ? 'proxy' : state === 'proxy' ? 'original' : 'failed'
}

function focusSrc(photo: Photo) {
  if (focusStage.value === 'original') return `${root}/photos/${photo.id}/image`
  return driveFocusSrc(photo.sourceFileId, focusWidthLimit.value)
}

function focusSrcset(photo: Photo) {
  return focusStage.value === 'drive' ? driveFocusSrcset(photo.sourceFileId, focusWidthLimit.value) : undefined
}

function handleFocusImageError() {
  focusLoaded.value = false
  if (focusStage.value === 'drive') focusStage.value = 'original'
  else focusImageFailed.value = true
}

function revealInAppNotice() {
  if (inAppGate.value && document.visibilityState === 'visible') inAppNoticeVisible.value = true
}

function openInBrowser() {
  clearTimeout(intentTimer)
  // If the app ignores the intent we are still visible after the delay; show manual steps instead.
  intentTimer = setTimeout(revealInAppNotice, 1500)
  location.href = buildAndroidIntentUrl(location.href)
}

function continueInApp() {
  try { sessionStorage.setItem(inAppContinueKey, '1') } catch { /* storage may be blocked in webviews */ }
  clearTimeout(intentTimer)
  document.removeEventListener('visibilitychange', revealInAppNotice)
  inAppGate.value = null
  inAppNoticeVisible.value = false
  void enter()
}

function startInAppGate(): boolean {
  const detected = detectInAppBrowser(navigator.userAgent)
  if (!detected) return false
  try { if (sessionStorage.getItem(inAppContinueKey)) return false } catch { /* storage may be blocked in webviews */ }
  // Defer token redemption so the external browser, not this webview, becomes the participant.
  inAppGate.value = { ...detected, link: location.href }
  document.addEventListener('visibilitychange', revealInAppNotice)
  if (detected.platform === 'android') openInBrowser()
  else inAppNoticeVisible.value = true
  return true
}

// Sends the request in this tick, so it also works from `pagehide`.
function flushNote() {
  void noteDraft.flush()
}

function flushNoteWhenHidden() {
  if (document.visibilityState === 'hidden') flushNote()
}

function warnUnsavedNote(event: BeforeUnloadEvent) {
  if (noteDirty.value) event.preventDefault()
}

onBeforeRouteLeave(async () => {
  if (await noteDraft.flush()) return true
  return window.confirm(t('gallery.note.leave'))
})

onMounted(() => {
  albumPath = location.pathname
  phoneQuery = window.matchMedia('(max-width: 639.98px)')
  phoneQuery.addEventListener('change', followWidth)
  followWidth()
  window.addEventListener('keydown', handleFocusKey)
  // Capture: runs ahead of Vue Router's own listener, so the entry is updated however soon the router reads it.
  window.addEventListener('popstate', handlePopState, true)
  window.addEventListener('pagehide', flushNote)
  window.addEventListener('beforeunload', warnUnsavedNote)
  document.addEventListener('visibilitychange', flushNoteWhenHidden)
  if (!startInAppGate()) void enter()
})
watch(galleryReady, ready => {
  if (!ready || reportedOpen) return
  reportedOpen = true
  void reportGalleryOpen(albumId, analyticsConfig.studioGalleryAnalyticsEnabled)
    .catch(() => { status.value = OPEN_NOT_COUNTED })
})
onBeforeUnmount(() => {
  active = false
  entryGeneration++
  if (pollTimer) clearInterval(pollTimer)
  noteDraft.close()
  clearTimeout(statusTimer)
  clearTimeout(limitTimer)
  clearTimeout(intentTimer)
  document.removeEventListener('visibilitychange', revealInAppNotice)
  window.removeEventListener('keydown', handleFocusKey)
  window.removeEventListener('popstate', handlePopState, true)
  window.removeEventListener('pagehide', flushNote)
  window.removeEventListener('beforeunload', warnUnsavedNote)
  document.removeEventListener('visibilitychange', flushNoteWhenHidden)
  stageObserver?.disconnect()
  cancelPreloads()
  phoneQuery?.removeEventListener('change', followWidth)
  if (sheetUp.value) stopFollowingKeyboard()
  document.documentElement.style.overflow = ''
})
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <GalleryHeader :inert="picksOpen" :downloadable="headerDownload" @download="showDownloadSheet" />
    <main :inert="picksOpen" :class="!dockVisible ? 'pb-24' : downloadBasket.size ? 'pb-[calc(15rem+env(safe-area-inset-bottom))]' : 'pb-[calc(11rem+env(safe-area-inset-bottom))]'">
      <div v-if="inAppGate && inAppNoticeVisible" class="px-4 pt-3 sm:px-8">
        <InAppBrowserNotice :app="inAppGate.app" :platform="inAppGate.platform" :link="inAppGate.link" @continue="continueInApp" @retry="openInBrowser" />
      </div>
      <div v-else-if="loading" role="status" aria-busy="true" :aria-label="t('gallery.loading.album')">
        <div class="px-4 pt-3 sm:px-8">
          <UiSkeleton class="h-9 w-2/3 max-w-md sm:h-12" />
          <UiSkeleton class="mt-3 h-4 w-64 max-w-full" />
          <div class="mt-4 flex justify-end">
            <UiSkeleton class="size-11 rounded-full" />
          </div>
        </div>
        <div class="mt-1 grid grid-cols-2 gap-1 px-1 sm:grid-cols-3 sm:gap-1.5 sm:px-1.5 lg:grid-cols-5">
          <UiPhotoSkeleton v-for="n in 10" :key="n" heart class="aspect-[.8]" />
        </div>
        <span class="sr-only">{{ t('gallery.loading.albumText') }}</span>
      </div>
      <div v-else-if="error && !overview" class="px-4 pt-4 sm:px-8">
        <UiNotice tone="error" class="p-5 sm:p-6">{{ failureText(error) }}</UiNotice>
      </div>
      <template v-else-if="overview">
        <div class="px-4 pb-1.5 pt-2.5 sm:px-8">
          <p v-if="filter === 'final' && finalCount" class="mb-1 text-[0.9375rem] font-semibold break-words text-brand">{{ overview.title }}</p>
          <h1 class="text-[2rem] font-bold leading-[1.1] tracking-[-0.03em] text-balance break-words sm:text-[2.75rem]">{{ filter === 'final' && finalCount ? say('gallery.final.title', { count: finalCount }) : overview.title }}</h1>
          <p class="mt-2 text-[0.9375rem] leading-normal text-muted tabular-nums">{{ intro }}</p>
        </div>
        <div v-if="overview.canJoin && error" class="surface mx-4 mt-4 max-w-md p-5 shadow-sm sm:mx-8 sm:p-6">
          <p role="alert" class="text-sm text-danger">{{ failureText(error) }}</p>
          <UiButton class="mt-4" :loading="busy" @click="retryJoin">{{ t('gallery.retry') }}</UiButton>
        </div>
        <div v-else-if="overview.canJoin" role="status" aria-busy="true" :aria-label="t('gallery.loading.joining')" class="mt-4 grid grid-cols-2 gap-1 px-1 sm:grid-cols-3 sm:gap-1.5 sm:px-1.5 lg:grid-cols-5">
          <UiPhotoSkeleton v-for="n in 10" :key="n" heart class="aspect-[.8]" />
          <span class="sr-only">{{ t('gallery.loading.joiningText') }}</span>
        </div>
        <template v-else>
          <div ref="wallTop" />
          <div v-if="finalDownload" class="px-4 pb-4 pt-1.5 sm:px-8">
            <button type="button" class="focus-ring flex min-h-[3.375rem] w-full items-center justify-center gap-2 rounded-full bg-brand px-6 text-base font-bold text-white sm:w-auto" @click="downloadFinalSet">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-[1.1875rem] shrink-0"><path d="M12 4v11M8 11l4 4 4-4M5 20h14" /></svg>
              {{ say('gallery.final.download', { count: overview.download?.selectedCount ?? 0 }) }}
            </button>
          </div>
          <div class="sticky top-0 z-10 mb-1 flex items-center justify-between gap-2 bg-canvas pl-4 pr-2 sm:pl-8 sm:pr-6">
            <div role="group" :aria-label="t('gallery.tabs.label')" class="flex min-w-0 gap-4 min-[360px]:gap-[1.375rem]">
              <button v-if="finalView" type="button" class="focus-ring min-h-[2.875rem] border-b-[3px] text-[0.9375rem] leading-tight tabular-nums" :class="filter === 'final' ? 'border-brand font-bold' : 'border-transparent font-semibold text-muted'" :aria-pressed="filter === 'final'" @click="showFinalSet">{{ finalCount === null ? t('gallery.tabs.finalUncounted') : say('gallery.tabs.final', { count: finalCount }) }}</button>
              <button type="button" class="focus-ring min-h-[2.875rem] border-b-[3px] text-[0.9375rem] leading-tight" :class="filter === 'all' ? 'border-brand font-bold' : 'border-transparent font-semibold text-muted'" :aria-pressed="filter === 'all'" @click="showAll">{{ t('gallery.tabs.all') }}</button>
              <button v-if="!finalView" ref="picksTab" type="button" class="focus-ring min-h-[2.875rem] border-b-[3px] border-transparent text-[0.9375rem] font-semibold leading-tight text-muted tabular-nums" :disabled="!overview.joined" @click="showPicks">{{ say('gallery.tabs.picks', { count: selectedIds.length }) }}</button>
            </div>
            <GalleryLayoutSwitch v-model="layout" compact class="shrink-0" @changed="next => trackAnalyticsEvent({ name: 'gallery_view_changed', analytics: overview?.analytics, cycle: overview?.currentCycle, actor_type: 'customer', screen_name: 'guest_album', layout: next, surface: 'customer' })" />
          </div>
          <p v-if="overview.status === 'PUBLISHED' && !selectionLoaded" role="status" class="px-4 pb-2 text-xs text-muted sm:px-8">{{ t('gallery.loading.selection') }}</p>
          <div v-if="!paged.started.value" role="status" :aria-label="t('gallery.loading.photos')" class="grid grid-cols-2 gap-1 px-1 sm:grid-cols-3 sm:gap-1.5 sm:px-1.5 lg:grid-cols-5">
            <UiPhotoSkeleton v-for="n in 10" :key="n" heart class="aspect-[.8]" />
          </div>
          <div v-else-if="!visiblePhotos.length && !paged.loading.value" class="surface mx-4 p-6 text-center text-muted sm:mx-8 sm:p-8">{{ failureText(paged.error.value) || t(`gallery.empty.${filter === 'final' ? 'final' : 'all'}`) }}</div>
          <ClientOnly v-else>
            <PhotoGallery
              class="px-1 sm:px-1.5"
              compact
              :items="visiblePhotos"
              :layout="layout"
              :total="wallTotal"
              :has-more="paged.hasMore.value"
              :loading="paged.loading.value"
              :caption-height="32"
              :label="t('gallery.photo.list')"
              @end="paged.loadMore"
            >
              <template #default="{ item: photo, box, layout: mode, eager, priority }">
                <PhotoTile
                  bare
                  :filename="photo.filename"
                  :layout="mode"
                  :box="box"
                  :src="thumbnailSrc(photo, mode)"
                  :srcset="thumbnailSrcset(photo, mode)"
                  :eager="eager"
                  :priority="priority"
                  :failed="thumbnailState[photo.id] === 'failed'"
                  :action-label="t('gallery.photo.open', { name: photo.filename })"
                  :caption-height="32"
                  @activate="openPhoto(photo)"
                  @error="handleThumbnailError(photo.id)"
                >
                  <template v-if="overview.status === 'PUBLISHED' || (downloadMode === 'basket' && canBasket)" #action>
                    <div class="flex items-center gap-1">
                      <label v-if="downloadMode === 'basket' && canBasket" class="focus-ring grid min-h-11 min-w-11 place-items-center rounded-full bg-white/95 shadow-sm" :title="t('gallery.photo.basket', { name: photo.filename })"><input type="checkbox" class="size-5 accent-brand" :aria-label="t('gallery.photo.basket', { name: photo.filename })" :checked="downloadBasket.has(photo.id)" @change="toggleBasket(photo.id)"></label>
                      <button v-if="overview.status === 'PUBLISHED'" type="button" class="grid size-11 shrink-0 place-items-center rounded-full text-white transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:scale-95 disabled:cursor-wait disabled:opacity-50 motion-reduce:transition-none" :class="[selectedSet.has(photo.id) ? 'border-2 border-white bg-heart' : mode === 'list' ? 'border border-line text-muted!' : 'bg-night/40', poppedId === photo.id && 'motion-safe:animate-heart-pop']" :aria-label="t(selectedSet.has(photo.id) ? 'gallery.photo.unselect' : 'gallery.photo.select', { name: photo.filename })" :aria-pressed="selectedSet.has(photo.id)" :disabled="!canSelect" @click="toggle(photo)" @animationend="poppedId = null"><UiHeartIcon :filled="selectedSet.has(photo.id)" :class="selectedSet.has(photo.id) ? 'size-[1.375rem]' : 'size-6'" /></button>
                    </div>
                  </template>
                  <template v-if="overview.status === 'PUBLISHED' && selectedSet.has(photo.id) && noteBodies.has(photo.id)" #badge>
                    <span class="block rounded-full bg-white px-2.5 py-1 text-xs font-semibold leading-tight text-brand shadow-sm">{{ t('gallery.note.title') }}</span>
                  </template>
                </PhotoTile>
              </template>
            </PhotoGallery>
          </ClientOnly>
          <div v-if="paged.error.value && visiblePhotos.length" role="alert" class="mt-6 flex flex-wrap items-center justify-center gap-2 px-4 text-center text-sm text-danger">
            {{ failureText(paged.error.value) }}
            <UiButton variant="secondary" size="sm" @click="paged.loadMore">{{ t('gallery.retry') }}</UiButton>
          </div>
        </template>
      </template>
    </main>
    <div v-if="!focusPhoto && overview && !overview.canJoin" :inert="picksOpen" class="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-2.5 pb-[max(.875rem,env(safe-area-inset-bottom))] sm:pb-6">
      <p role="status" aria-live="polite" class="max-w-sm rounded-full bg-ink/90 px-4 py-2 text-center text-sm text-white shadow-lg transition-opacity motion-reduce:transition-none" :class="status ? 'opacity-100' : 'opacity-0'">{{ statusText }}</p>
      <button v-if="downloadBasket.size" type="button" class="focus-ring pointer-events-auto min-h-11 rounded-full border border-brand bg-white px-5 text-sm font-semibold text-brand shadow-lg tabular-nums" @click="openBasket">{{ say('gallery.island.basket', { count: downloadBasket.size }) }}</button>
      <SelectionDock v-if="dockVisible" :count="selectedIds.length" :max="maxSelected" :limit-text="messageText(limitMessage)" :covers="covers" :full="limitHit" :can-review="!!overview.joined" @review="showPicks" />
    </div>
    <PicksList v-if="picksOpen && overview" :inert="!!focusPhoto" :items="picks.items.value" :removed="removedPicks" :notes="noteBodies" :count-text="picksCount" :editable="!picksExpired" :can-select="canSelect" :ready="picksReady && picks.started.value || !!picks.error.value" :has-more="picks.hasMore.value" :loading="picks.loading.value" :error-text="failureText(picks.error.value)" :notes-failed="notesFailed" :status="focusPhoto ? '' : statusText" :can-finish="!picksExpired && selectedIds.length > 0" :src="pickSrc" @open="openPhoto" @note="editPickNote" @remove="toggle" @undo="toggle" @back="closePicks" @finish="openFinish" @end="picks.loadMore" @retry="picks.loadMore" @retry-notes="loadNotes" @thumb-error="handleThumbnailError" />
    <FinishSheet v-if="finishOpen && overview" :title="overview.title" :count="selectedIds.length" :unmet="unmetLimit" :closed="picksExpired" :saving="pendingSelections > 0 || !selectionLoaded" :save-error="messageText(saveFailure)" @close="finishOpen = false" />
    <div v-if="focusPhoto" class="fixed inset-0 z-30 flex flex-col overscroll-contain bg-night text-white sm:flex-row" role="dialog" aria-modal="true" :aria-label="focusPhoto.filename">
      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        <div class="grid grid-cols-[5.5rem_minmax(0,1fr)_5.5rem] items-center px-2 pt-[max(.5rem,env(safe-area-inset-top))] pb-1">
          <button ref="focusCloseButton" type="button" class="grid size-11 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white" :aria-label="t('gallery.viewer.close')" @click="closePhoto">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="size-[1.3125rem]"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          <div class="min-w-0 text-center">
            <p class="text-[0.9375rem] font-semibold tabular-nums">{{ focusIndex + 1 }} / {{ viewerTotal }}</p>
            <h2 class="sr-only sm:not-sr-only"><span class="block truncate text-xs text-white/70" :title="focusPhoto.filename">{{ focusPhoto.filename }}</span></h2>
          </div>
          <div class="flex justify-end">
            <label v-if="downloadMode === 'basket' && canBasket" class="grid size-11 shrink-0 place-items-center rounded-full bg-white/10" :title="t('gallery.photo.basket', { name: focusPhoto.filename })"><input type="checkbox" class="size-5 accent-brand" :aria-label="t('gallery.photo.basket', { name: focusPhoto.filename })" :checked="downloadBasket.has(focusPhoto.id)" @change="toggleBasket(focusPhoto.id)"></label>
            <button v-if="overview?.download?.canSingle" type="button" :aria-label="t('gallery.viewer.downloadNamed', { name: focusPhoto.filename })" :aria-busy="singleSaving || singleStatus === 'loading'" :disabled="singleSaving" class="relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white disabled:cursor-wait" :title="t(singleStatus === 'ready' ? 'gallery.viewer.originalReady' : 'gallery.viewer.download')" @click="saveSingle(focusPhoto.id)">
              <span v-if="singleSaving || singleStatus === 'loading'" aria-hidden="true" class="absolute inset-1.5 animate-spin rounded-full border-2 border-white/15 border-t-white/70 motion-reduce:animate-none" />
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-[1.3125rem]"><path d="M12 4v11M8 11l4 4 4-4M5 20h14" /></svg>
              <span v-if="singleStatus === 'ready'" aria-hidden="true" class="absolute right-1.5 top-1.5 size-2 rounded-full bg-green-400" />
            </button>
          </div>
        </div>
        <div ref="stageEl" class="relative flex min-h-0 flex-1 touch-manipulation items-center justify-center px-2 pb-2 select-none sm:px-20 sm:pb-6" @touchstart.passive="onStageTouchStart" @touchend.passive="onStageTouchEnd">
          <p v-if="focusImageFailed" role="alert" class="p-6 text-center text-white/80">{{ t('gallery.viewer.imageFailed') }}</p>
          <div v-else class="photo-placeholder relative overflow-hidden rounded-md sm:rounded-lg" :class="focusBox ? '' : 'size-full'" :style="focusBox ? { width: `${focusBox.width}px`, height: `${focusBox.height}px` } : undefined" :data-loading="!focusLoaded ? '' : undefined" @dblclick="handleStageDoubleClick">
            <img v-if="focusBox" :key="focusSrc(focusPhoto)" :sizes="focusStage === 'drive' ? focusSizes(focusPhoto) : undefined" :srcset="focusSrcset(focusPhoto)" :src="focusSrc(focusPhoto)" :alt="focusPhoto.filename" decoding="async" fetchpriority="high" referrerpolicy="no-referrer" class="absolute inset-0 size-full object-contain transition-opacity duration-200" :class="focusLoaded ? 'opacity-100' : 'opacity-0'" @load="handleFocusImageLoad" @error="handleFocusImageError">
            <span aria-hidden="true" class="pointer-events-none absolute inset-0 grid place-items-center text-8xl text-white drop-shadow-lg transition-[opacity,transform] duration-300 motion-reduce:transition-none" :class="heartPop ? 'scale-100 opacity-100' : 'scale-50 opacity-0'"><UiHeartIcon class="size-24" /></span>
          </div>
          <button v-if="hasPrev" type="button" class="absolute left-2 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-night/55 hover:bg-night/75 focus-visible:outline-2 focus-visible:outline-white sm:left-4 sm:size-12" :aria-label="t('gallery.viewer.previous')" @click="step(-1)">
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
          </button>
          <button v-if="hasNext" type="button" class="absolute right-2 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-full bg-night/55 hover:bg-night/75 focus-visible:outline-2 focus-visible:outline-white sm:right-4 sm:size-12" :aria-label="t('gallery.viewer.next')" @click="step(1)">
            <svg viewBox="0 0 24 24" class="size-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
          </button>
        </div>
        <PhotoFilmstrip :class="!(overview?.status === 'PUBLISHED' || noteUnsettled) && 'pb-[max(.875rem,env(safe-area-inset-bottom))]'" :items="stripItems" :current-id="focusPhoto.id" :total="viewerTotal" :inert="sheetUp" @open="openFromStrip" @end="viewed.loadMore" @error="stripFailed.add($event)" />
        <div v-if="sharePrompt" class="flex justify-center px-3 pb-3" :inert="sheetUp">
          <button type="button" class="focus-ring inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-brand" @click="shareReadySingle">
            <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="size-4"><path d="M10 3.5v9M6 9l4 4 4-4M4 16.5h12" /></svg>
            {{ t('gallery.viewer.saveToPhotos') }}
          </button>
        </div>
        <p v-if="singleMessage" role="status" class="px-3 pb-3 text-center text-xs text-white/80">{{ singleText }}</p>
      </div>
      <aside v-if="overview?.status === 'PUBLISHED' || noteUnsettled" class="shrink-0 px-3.5 pt-2 pb-[max(.875rem,env(safe-area-inset-bottom))] sm:flex sm:w-80 sm:flex-col sm:overflow-y-auto sm:bg-white sm:p-6 sm:text-ink lg:w-[23.75rem]">
        <div class="flex shrink-0 items-stretch gap-2.5" :inert="sheetUp">
          <button v-if="showNote" ref="noteToggle" type="button" class="inline-flex min-h-14 max-w-[55%] shrink-0 items-center justify-center gap-1.5 rounded-full border border-white/45 px-[1.125rem] text-[0.9375rem] font-semibold leading-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:hidden" :aria-expanded="noteOpen" aria-controls="focus-note-panel" @click="showNoteSheet">
            {{ t(noteText.trim() ? 'gallery.note.edit' : 'gallery.note.add') }}
            <span v-if="noteState === 'load-error'" class="text-heart-bright"><span aria-hidden="true">!</span><span class="sr-only">{{ t('gallery.note.loadErrorFlag') }}</span></span>
            <span v-else-if="noteNeedsAttention && !noteOpen" class="text-heart-bright"><span aria-hidden="true">!</span><span class="sr-only">{{ t('gallery.note.unsavedFlag') }}</span></span>
          </button>
          <button type="button" class="inline-flex min-h-14 min-w-0 flex-1 items-center justify-center gap-2.5 rounded-full px-4 text-[1.0625rem] font-bold leading-tight transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-[.98] disabled:cursor-wait disabled:opacity-50 motion-reduce:transition-none sm:focus-visible:outline-brand" :class="[focusSelected ? 'bg-heart text-white' : 'bg-white text-brand sm:border sm:border-line-strong', poppedId === focusPhoto.id && 'motion-safe:animate-heart-pop']" :aria-pressed="focusSelected" :disabled="!canSelect" @click="toggle(focusPhoto)" @animationend="poppedId = null"><UiHeartIcon :filled="focusSelected" class="size-6 shrink-0" />{{ t(focusSelected ? 'gallery.viewer.selected' : 'gallery.viewer.select') }}</button>
        </div>
        <!-- On a phone the note is a sheet over the bottom of the viewer; from 640 px it is part of the side panel. -->
        <div id="focus-note-panel" class="sm:mt-5" :style="sheetUp ? sheetLift : undefined" @focusin="handleNoteFocus" :class="!showNote ? '' : noteOpen ? 'max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-10 max-sm:max-h-[75dvh] max-sm:overflow-y-auto max-sm:overscroll-contain max-sm:rounded-t-[1.375rem] max-sm:bg-white max-sm:px-4 max-sm:pt-2.5 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-sm:text-ink motion-safe:max-sm:animate-dock-up' : 'max-sm:hidden'">
          <button v-if="showNote && noteOpen" ref="noteCloseButton" type="button" class="focus-ring absolute right-2 top-2.5 grid size-11 place-items-center rounded-full sm:hidden" :aria-label="t('gallery.note.close')" @click="closeNoteSheet">
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" class="size-5"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
          <PhotoNotePanel v-if="showNote" :key="focusPhoto.id" v-model:text="noteText" :state="noteState" :conflict="noteConflict" :dirty="noteDirty" @retry="noteDraft.flush()" @reload="openNote(focusPhoto.id)" @discard="discardNote" @keep-mine="noteDraft.keepMine()" @use-theirs="noteDraft.useTheirs()" />
          <p v-else-if="overview?.joined" class="mt-2.5 text-center text-sm text-white/80 sm:mt-0 sm:text-left sm:text-muted">{{ t('gallery.note.selectFirst') }}</p>
        </div>
        <!-- On a phone the message floats at the top, clear of the note sheet. -->
        <p role="status" aria-live="polite" :class="status ? 'max-sm:absolute max-sm:inset-x-4 max-sm:top-16 max-sm:z-10 max-sm:rounded-2xl max-sm:bg-ink/90 max-sm:px-4 max-sm:py-2 max-sm:text-center max-sm:text-sm max-sm:text-white sm:mt-2 sm:text-xs sm:text-muted' : 'sr-only'">{{ statusText }}</p>
        <div v-if="dockVisible" class="mt-auto hidden shrink-0 items-center gap-3.5 border-t border-line pt-4 sm:[@media(min-height:501px)]:flex">
          <span v-if="covers.length" aria-hidden="true" class="flex shrink-0 pl-3.5">
            <img v-for="cover in covers" :key="cover.id" :src="cover.src" alt="" referrerpolicy="no-referrer" class="-ml-3.5 h-13 w-11 rounded-[7px] border-2 border-white object-cover shadow-md odd:-rotate-4 even:rotate-4">
          </span>
          <strong class="min-w-0 flex-1 text-base tabular-nums">{{ !selectedIds.length ? t('gallery.dock.empty') : maxSelected === null ? say('gallery.dock.chosen', { count: selectedIds.length }) : say('gallery.dock.chosenOf', { count: selectedIds.length, max: maxSelected }) }}</strong>
          <UiButton variant="secondary" size="sm" class="shrink-0" @click="reviewFromViewer">{{ t('gallery.dock.review') }}</UiButton>
        </div>
      </aside>
    </div>
    <div v-if="previewUrl" class="fixed inset-0 z-40 flex flex-col bg-black text-white" role="dialog" aria-modal="true" :aria-label="t('gallery.preview.title')">
      <div class="flex items-center gap-3 px-3 pt-[max(.5rem,env(safe-area-inset-top))] pb-2">
        <p class="min-w-0 flex-1 text-sm font-semibold">{{ t('gallery.preview.instruction') }}</p>
        <button type="button" class="grid size-11 shrink-0 place-items-center rounded-full text-xl hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white" :aria-label="t('gallery.preview.close')" @click="closePreview">✕</button>
      </div>
      <img :src="previewUrl" :alt="focusPhoto?.filename ?? t('gallery.preview.alt')" class="min-h-0 flex-1 object-contain">
      <p class="px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] text-center text-xs text-white/70">{{ t('gallery.preview.help') }}</p>
    </div>
    <DownloadSheet v-if="downloadSheetOpen && overview?.download" :mode="downloadMode" :basket-count="downloadBasket.size" :selected-count="downloadSelectedCount" :capabilities="overview.download" :plan="downloadPlan" :busy="downloadBusy" :error="downloadError" :share-eligible="shareEligible" :share-ready="shareReady" :share-status="shareStatus" :transfer-busy="transferBusy" :transfer-part="transferPart" :transfer-bytes="transferBytes" :completed-parts="completedParts" :failed-parts="failedParts" :transfer-message="transferMessage" :photos-mode="photosMode" :batches="saveBatches" :batch-state="batchState" @save-batch="saveBatch" @retry-batch="retryBatch" @close="closeDownloadSheet" @mode="chooseDownloadMode" @clear="clearBasket" @prepare="prepareCurrentDownload" @prepare-files="prepareFiles" @share="sharePrepared" @download-part="downloadPart" @cancel="cancelTransfer" />
  </div>
</template>
