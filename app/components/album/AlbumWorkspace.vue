<script setup lang="ts">
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { normalizeAnalyticsError } from '~/lib/analytics-model'
import { newAnalyticsAttemptId, trackAnalyticsEvent } from '~/lib/analytics-events'
import { computed, onMounted, ref, shallowRef, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { errorCodeOf, type Failure } from '~/lib/error-code'
import type { SelectionLimit } from '~~/shared/domain/selection'
import FinalizeDialog from './FinalizeDialog.vue'
import type { DownloadSettings } from '~~/shared/domain/download-policy'
import { ALBUM_STATUS_KEYS, EXPIRY_WARNING_DAYS, daysLeft, effectiveStatus, type AlbumStatus } from '~~/shared/domain/album-status'
import { driveFitSrcset, driveGridSrc, driveGridSrcset, driveThumbnailUrl } from '~/lib/drive-image'
import type { GalleryLayout } from '~/lib/gallery-layout'
import { usePagedPhotos, type PhotoFilter, type PhotoPageResponse } from '~/composables/usePagedPhotos'
import { useGalleryLayout } from '~/composables/useGalleryLayout'
import GalleryLayoutSwitch from './GalleryLayoutSwitch.vue'
import AlbumActionBar, { type AlbumActionItem } from './AlbumActionBar.vue'
import DownloadSettingsDialog from './DownloadSettingsDialog.vue'
import { expiryLabel } from '~/lib/studio-album'
import PhotoGallery from './PhotoGallery.vue'
import PhotoTile from './PhotoTile.vue'

type Photo = { id: string; sourceFileId: string; filename: string; width: number | null; height: number | null; sortOrder: number; selected: boolean; previouslyFinalized: boolean; note?: string | null }
export type Workspace = { analytics?: AnalyticsIdentity; currentCycle: number; selectionVersion: number; id: string; title: string; status: string; expiresAt: string; archivedAt?: string | null; canFinalize: boolean; hasResults: boolean; previousCount: number; settings: { limitKind: string; limitMin: number | null; limitMax: number | null }; downloadSettings: DownloadSettings; canEditDownloadSettings: boolean; photoCount: number; selectedCount: number; noteCount: number }
const props = withDefaults(defineProps<{ apiRoot: string; backTo: string; backLabel?: string; resultsTo: string; canPublish?: boolean; canShare?: boolean; manageItems?: ReadonlyArray<AlbumActionItem> }>(), { backLabel: undefined, canPublish: false, canShare: false, manageItems: () => [] })
const emit = defineEmits<{ loaded: [workspace: Workspace]; manage: [key: string] }>()
const workspace = ref<Workspace | null>(null)
const actor = computed(() => props.apiRoot.startsWith('/api/guest/') ? 'guest_admin' as const : 'studio' as const)
// Studio edits are stored as differences from the customer's list so huge albums never ship full id arrays.
const included = ref(new Set<string>())
const excluded = ref(new Set<string>())
const loading = ref(true)
const busy = ref(false)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
// Kept as a key, so a message already shown follows a language change.
const message = shallowRef<{ key: string; params?: Record<string, number> } | null>(null)
const downloadSettings = ref<DownloadSettings>({ enabled: false, allowSingle: true, allowSelected: true, allowAll: false, availableWhen: 'anytime' })
const savingDownloadSettings = ref(false)
const downloadOpen = ref(false)
const downloadError = shallowRef<Failure | null>(null)
const thumbnailFallback = ref<Record<string, 'proxy' | 'failed'>>({})
const layout = useGalleryLayout('zeno-studio-gallery-layout')
const paged = usePagedPhotos<Photo>(params => $fetch<PhotoPageResponse<Photo>>(`${props.apiRoot}/photos`, { query: { limit: params.limit, filter: params.filter, ...(params.cursor ? { cursor: params.cursor } : {}) } }))
const filter = computed<PhotoFilter>({ get: () => paged.filter.value, set: value => { if (value !== paged.filter.value) void paged.reset(value) } })

const currentStatus = computed<AlbumStatus | null>(() => workspace.value ? effectiveStatus({ status: workspace.value.status as AlbumStatus, expiresAt: workspace.value.expiresAt }) : null)
const canChoose = computed(() => currentStatus.value === 'PUBLISHED' && !!workspace.value?.canFinalize)
const actionAvailable = computed(() => currentStatus.value === 'DRAFT' ? props.canPublish : (currentStatus.value === 'PUBLISHED' || currentStatus.value === 'FINALIZED' || currentStatus.value === 'DELIVERED') && props.canShare)
const { t } = useI18n()
const format = useLocaleFormat()
// Row-level security hides an expired album's choices from its guest link, so any count would read as zero.
const countsHidden = computed(() => actor.value === 'guest_admin' && currentStatus.value === 'EXPIRED')
const filterTabs = computed(() => {
  const w = workspace.value
  if (!w) return []
  const tabs: Array<{ id: PhotoFilter; label: string; count?: number }> = [
    { id: 'selected', label: t(w.hasResults && w.status === 'PUBLISHED' ? 'studio.album.tabPicking' : 'studio.album.tabPicks'), count: w.selectedCount },
    { id: 'noted', label: t('studio.album.tabNoted'), count: w.noteCount ?? 0 },
    { id: 'all', label: t('studio.album.tabAll'), count: w.photoCount },
  ]
  if (w.hasResults) tabs.push({ id: 'previous', label: t(currentStatus.value === 'PUBLISHED' ? 'studio.album.tabPreviousSet' : 'studio.album.tabFinalSet'), count: w.previousCount })
  // Where counts are hidden the picks and notes tabs could only be empty, as if the client had chosen nothing.
  return countsHidden.value ? tabs.filter(tab => tab.id !== 'selected' && tab.id !== 'noted').map(({ id, label }) => ({ id, label })) : tabs
})
const expiresLabel = computed(() => workspace.value ? format.date(workspace.value.expiresAt) : '')
// The expiry job deletes album data 30 days after the customer link expires (db/migrations/004_expiry.sql).
const purgeLabel = computed(() => workspace.value ? format.date(new Date(new Date(workspace.value.expiresAt).getTime() + 30 * 24 * 60 * 60 * 1000)) : '')
const canDelete = computed(() => props.manageItems.some(item => item.key === 'delete'))
const canRestore = computed(() => props.manageItems.some(item => item.key === 'restore'))
// One menu in the header holds everything occasional.
const menuItems = computed<AlbumActionItem[]>(() => [
  ...(currentStatus.value === 'FINALIZED' && workspace.value?.canFinalize ? [{ key: 'reopen', label: t(busy.value ? 'studio.album.reopening' : 'studio.album.reopen') }] : []),
  ...(workspace.value?.canEditDownloadSettings ? [{ key: 'download', label: t('studio.album.downloadSettings') }] : []),
  ...props.manageItems,
])
const chosenCount = computed(() => (workspace.value?.selectedCount ?? 0) - excluded.value.size + included.value.size)
const statusLabel = computed(() => currentStatus.value ? t(ALBUM_STATUS_KEYS[currentStatus.value]) : '')
const maximum = computed(() => workspace.value?.settings.limitKind === 'unlimited' ? null : workspace.value?.settings.limitMax ?? null)
// A draft has no choices to count yet, so it leads with what it holds.
const headline = computed(() => {
  const w = workspace.value
  if (!w) return { count: 0, unit: '' }
  if (currentStatus.value === 'DRAFT') return { count: w.photoCount, unit: t('studio.album.inAlbumUnit', w.photoCount) }
  return { count: w.selectedCount, unit: maximum.value ? t('studio.album.ofLimit', { limit: maximum.value }) : t('studio.album.chosenUnit', w.selectedCount) }
})
// "Up to N" is already said by the headline; the other rules need their own line.
const limitLabel = computed(() => {
  const s = workspace.value?.settings
  if (!s || s.limitKind === 'unlimited' || s.limitKind === 'maximum') return ''
  const value = s.limitKind === 'range' ? t('studio.album.limitRange', { min: s.limitMin!, max: s.limitMax! })
    : s.limitKind === 'minimum' ? t('studio.album.limitMinimum', { count: s.limitMin! })
      : t('studio.album.limitExact', { count: s.limitMax ?? s.limitMin! })
  return t('studio.album.limit', { value })
})
const remaining = computed(() => workspace.value ? daysLeft(workspace.value.expiresAt) : 0)
const timeLeft = computed(() => {
  const { key, params } = expiryLabel(currentStatus.value ?? 'PUBLISHED', remaining.value)
  return t(key, params)
})

function isChosen(photo: Photo) {
  return photo.selected ? !excluded.value.has(photo.id) : included.value.has(photo.id)
}

function toggle(photo: Photo) {
  const target = photo.selected ? excluded : included
  const next = new Set(target.value)
  if (next.has(photo.id)) next.delete(photo.id)
  else next.add(photo.id)
  target.value = next
}

async function load() {
  error.value = null
  try {
    workspace.value = await $fetch<Workspace>(props.apiRoot)
    emit('loaded', workspace.value)
    downloadSettings.value = { ...workspace.value.downloadSettings }
    included.value = new Set()
    excluded.value = new Set()
    // The page opens on the client's picks, or on every photo while there are none.
    const next = paged.started.value ? filter.value : workspace.value.selectedCount > 0 ? 'selected' : 'all'
    // A filter whose tab is gone would leave the list on nothing: no earlier set, or an album that expired while open.
    const gone = (next === 'previous' && !workspace.value.hasResults) || (countsHidden.value && (next === 'selected' || next === 'noted'))
    await paged.reset(gone ? 'all' : next)
  } catch (cause) { error.value = { cause, action: 'loadAlbum' } }
  finally { loading.value = false }
}

// After the client changed their picks, the studio's own additions and removals still stand, less the
// ones the client has since made too: a photo they picked needs no adding, one they dropped no leaving out.
async function restoreAdjustments(include: Set<string>, exclude: Set<string>) {
  if (!include.size && !exclude.size) return
  const picked = new Set<string>()
  let cursor: string | null = null
  do {
    const page: PhotoPageResponse<Photo> = await $fetch<PhotoPageResponse<Photo>>(`${props.apiRoot}/photos`, { query: { limit: 200, filter: 'selected', ...(cursor ? { cursor } : {}) } })
    for (const photo of page.items) picked.add(photo.id)
    cursor = page.nextCursor
  } while (cursor)
  included.value = new Set([...include].filter(id => !picked.has(id)))
  excluded.value = new Set([...exclude].filter(id => picked.has(id)))
}

function retry() {
  loading.value = true
  void load()
}

async function saveDownloadSettings() {
  if (!workspace.value?.canEditDownloadSettings || savingDownloadSettings.value) return
  savingDownloadSettings.value = true
  downloadError.value = null
  message.value = null
  try {
    await $fetch(`${props.apiRoot}/download`, { method: 'PATCH', body: downloadSettings.value })
    downloadOpen.value = false
    await load()
    message.value = { key: 'studio.album.downloadSaved' }
  } catch (cause) { downloadError.value = { cause, action: 'save' } }
  finally { savingDownloadSettings.value = false }
}

function openDownloadSettings() {
  // Start from the saved values: cancelling a previous edit must not leave unsaved changes in the form.
  if (workspace.value) downloadSettings.value = { ...workspace.value.downloadSettings }
  downloadError.value = null
  downloadOpen.value = true
}

const finalizeOpen = ref(false)
const limit = computed<SelectionLimit>(() => {
  const s = workspace.value?.settings
  if (s?.limitKind === 'range') return { kind: 'range', min: s.limitMin!, max: s.limitMax! }
  if (s?.limitKind === 'maximum' || s?.limitKind === 'exact') return { kind: s.limitKind, count: s.limitMax ?? s.limitMin! }
  if (s?.limitKind === 'minimum') return { kind: 'minimum', count: s.limitMin! }
  return { kind: 'unlimited' }
})
const chosenPhotos = computed(() => paged.items.value.filter(isChosen).slice(0, 6))

function confirmFinalize(event: MouseEvent) {
  // WebKit does not focus a pressed button, and the dialog gives focus back to whatever had it.
  ;(event.currentTarget as HTMLElement).focus()
  finalizeOpen.value = true
}

async function finalize() {
  if (!workspace.value || busy.value) return
  busy.value = true
  message.value = null
  error.value = null
  const context = { analytics: workspace.value.analytics, cycle: workspace.value.currentCycle, actor_type: actor.value, screen_name: 'album_manage' as const, attempt_id: newAnalyticsAttemptId() }
  trackAnalyticsEvent({ name: 'selection_finalize_submitted', ...context })
  let committed = false
  try {
    const result = await $fetch<{ versionNumber: number; count: number; cycle: number }>(`${props.apiRoot}/finalize`, { method: 'POST', body: { include: [...included.value], exclude: [...excluded.value], expectedCount: chosenCount.value, expectedVersion: workspace.value.selectionVersion } })
    committed = true
    trackAnalyticsEvent({ name: 'selection_finalized', ...context, surface: context.actor_type, cycle: result.cycle, version_number: result.versionNumber, selection_count: result.count, event_id: `selection_finalized:${context.analytics?.albumId}:${result.versionNumber}` })
    await load()
    message.value = { key: 'studio.album.finalized', params: { version: result.versionNumber } }
  } catch (cause) {
    if (!committed) trackAnalyticsEvent({ name: 'selection_finalize_failed', ...context, ...normalizeAnalyticsError(cause) })
    const changed = errorCodeOf(cause) === 'selection.changed'
    let failure: Failure = { cause, action: 'finalize' }
    if (changed) {
      const include = included.value
      const exclude = excluded.value
      await load()
      await restoreAdjustments(include, exclude).catch(cause => { failure = { cause, action: 'loadAlbum' } })
    }
    // The reload clears the page's error, so the message comes after it.
    error.value = failure
    // Finalizing starts from the bottom of a phone; the reason is at the top.
    if (changed) window.scrollTo(0, 0)
  }
  finally { busy.value = false; finalizeOpen.value = false }
}

async function reopen() {
  if (busy.value) return
  busy.value = true
  message.value = null
  error.value = null
  try {
    const analytics = workspace.value?.analytics
    const result = await $fetch<{ cycle: number }>(`${props.apiRoot}/reopen`, { method: 'POST' })
    trackAnalyticsEvent({ name: 'selection_reopened', analytics, actor_type: actor.value, screen_name: 'album_manage', cycle: result.cycle, event_id: `selection_reopened:${analytics?.albumId}:${result.cycle}`, surface: actor.value })
    await load()
    message.value = { key: 'studio.album.reopened', params: { count: workspace.value?.previousCount ?? 0 } }
  }
  catch (cause) { error.value = { cause, action: 'reopen' } }
  finally { busy.value = false }
}

function selectMenu(key: string) {
  if (key === 'reopen') void reopen()
  else if (key === 'download') openDownloadSettings()
  else emit('manage', key)
}

const noteOpen = ref(false)
const shownNote = ref<Pick<Photo, 'filename' | 'note'> | null>(null)
const noteId = useId()
function showNote(photo: Photo) {
  shownNote.value = photo
  noteOpen.value = true
}

function tileSrc(photo: Photo, mode: GalleryLayout) {
  if (thumbnailFallback.value[photo.id] === 'proxy') return `${props.apiRoot}/photos/${photo.id}/image`
  return mode === 'grid' ? driveGridSrc(photo.sourceFileId, photo.width, photo.height) : driveThumbnailUrl(photo.sourceFileId, 'w', 480)
}

function tileSrcset(photo: Photo, mode: GalleryLayout) {
  if (thumbnailFallback.value[photo.id]) return undefined
  return mode === 'grid' ? driveGridSrcset(photo.sourceFileId, photo.width, photo.height) : driveFitSrcset(photo.sourceFileId)
}

function handleTileError(photoId: string) {
  thumbnailFallback.value[photoId] = !thumbnailFallback.value[photoId] && props.apiRoot.startsWith('/api/studio/') ? 'proxy' : 'failed'
}

onMounted(() => { void load() })
defineExpose({ reload: load })
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <!-- No backdrop blur: it would trap the menu's fixed bottom sheet inside this bar. -->
    <header class="sticky top-0 z-20 border-b border-line bg-canvas">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <NuxtLink :to="backTo" class="focus-ring -ml-2 inline-flex min-h-11 min-w-0 items-center gap-1 rounded-full px-2 font-semibold text-brand hover:bg-tint">← {{ backLabel ?? t('studio.album.back') }}</NuxtLink>
        <div class="flex shrink-0 items-center gap-2">
          <!-- The row has a fixed height, so the error notice floats below the header instead of pushing the switch off screen.
               On a phone it spans the header, since the switch sits too far right to hang it from. -->
          <LocaleSwitch class="sm:relative [&>[role=alert]]:absolute [&>[role=alert]]:inset-x-4 [&>[role=alert]]:top-full [&>[role=alert]]:shadow-lg sm:[&>[role=alert]]:left-auto sm:[&>[role=alert]]:right-0 sm:[&>[role=alert]]:w-64" />
          <UiMenu v-if="menuItems.length" icon-only :label="t('studio.album.menu')" :items="menuItems" @select="selectMenu" />
        </div>
      </div>
    </header>

    <main class="mx-auto max-w-6xl px-4 pt-5 sm:px-6 sm:pt-8 lg:px-8" :class="canChoose ? 'pb-28 lg:pb-16' : 'pb-16'">
      <div v-if="loading" role="status" :aria-label="t('studio.album.loading')" aria-busy="true" class="lg:flex lg:gap-12">
        <div class="space-y-4 lg:w-[340px] lg:flex-none">
          <UiSkeleton class="h-9 w-2/3 max-w-sm rounded-xl" />
          <UiSkeleton class="h-14 w-48 rounded-xl" />
          <UiSkeleton class="h-11 w-full max-w-sm rounded-full" />
        </div>
        <div class="mt-6 min-w-0 flex-1 lg:mt-0">
          <UiSkeleton class="h-11 w-60 rounded-full" />
          <div class="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4">
            <div v-for="n in 8" :key="n" class="overflow-hidden rounded-2xl border border-line bg-white">
              <UiPhotoSkeleton class="aspect-[.8] rounded-none" />
              <div class="p-3"><UiSkeleton class="h-3 w-4/5 rounded-full" /></div>
            </div>
          </div>
        </div>
        <span class="sr-only">{{ t('studio.album.loadingEllipsis') }}</span>
      </div>

      <div v-else-if="!workspace" role="alert" class="mx-auto max-w-md rounded-2xl border border-danger/20 bg-white p-6 text-center">
        <p class="font-semibold text-danger">{{ failureText(error) || t('studio.album.loadFailed') }}</p>
        <UiButton variant="secondary" class="mt-4" @click="retry">{{ t('studio.album.retry') }}</UiButton>
      </div>

      <template v-else>
        <div v-if="currentStatus === 'EXPIRED'" class="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-danger/20 bg-danger-soft py-3 pl-4 pr-3">
          <p class="min-w-0 flex-1 basis-64 text-sm text-pretty text-danger">{{ t('studio.album.expiredBanner', { date: expiresLabel, purge: purgeLabel }) }}</p>
          <UiButton v-if="canDelete" variant="danger" size="sm" class="shrink-0" @click="emit('manage', 'delete')">{{ t('studio.album.deleteNow') }}</UiButton>
        </div>
        <div v-else-if="workspace.archivedAt" class="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-tint py-3 pl-4 pr-3">
          <p class="min-w-0 flex-1 basis-64 text-sm text-pretty text-brand">{{ t('studio.album.archivedBanner') }}</p>
          <UiButton v-if="canRestore" variant="secondary" size="sm" class="shrink-0" @click="emit('manage', 'restore')">{{ t('studio.manage.restore') }}</UiButton>
        </div>
        <UiNotice v-if="error" tone="error" class="mb-6">{{ failureText(error) }}</UiNotice>
        <UiNotice v-if="message" tone="success" class="mb-6 font-medium">{{ t(message.key, message.params ?? {}) }}</UiNotice>

        <div class="lg:flex lg:items-start lg:gap-12">
          <!-- Stays in view beside a long album, but only on screens tall enough to hold all of it. -->
          <aside aria-labelledby="album-title" class="space-y-5 lg:w-[340px] lg:flex-none lg:[@media(min-height:720px)]:sticky lg:[@media(min-height:720px)]:top-24">
            <div>
              <h1 id="album-title" class="break-words text-3xl font-bold leading-tight tracking-tight text-balance">{{ workspace.title }}</h1>
              <!-- An expired album says so once, with its date, below. -->
              <p v-if="currentStatus !== 'EXPIRED'" class="mt-1.5 text-[15px] text-muted">{{ statusLabel }}</p>
            </div>
            <p v-if="!countsHidden" class="leading-tight">
              <span class="mr-1 text-[44px] font-bold tracking-tight tabular-nums lg:text-[56px]">{{ headline.count }}</span> <span class="text-[17px] font-semibold">{{ headline.unit }}</span>
            </p>
            <span v-if="maximum && currentStatus !== 'DRAFT' && !countsHidden" aria-hidden="true" class="block h-[5px] overflow-hidden rounded-full bg-line">
              <span class="block h-full rounded-full bg-brand-soft" :style="{ width: `${Math.min(100, workspace.selectedCount / maximum * 100)}%` }" />
            </span>
            <div class="text-[15px] leading-relaxed">
              <i18n-t v-if="currentStatus === 'PUBLISHED'" keypath="studio.album.toChoose" tag="p" scope="global">
                <template #left><strong :class="remaining <= EXPIRY_WARNING_DAYS && 'text-danger'">{{ timeLeft }}</strong></template>
                <template #date><time :datetime="workspace.expiresAt">{{ expiresLabel }}</time></template>
              </i18n-t>
              <p v-else :class="currentStatus === 'EXPIRED' && 'font-semibold text-danger'">{{ t(currentStatus === 'EXPIRED' ? 'studio.album.expiredOn' : 'studio.album.deadline', { date: expiresLabel }) }}</p>
              <p v-if="limitLabel">{{ limitLabel }}</p>
              <p v-if="workspace.noteCount">{{ t('studio.album.noted', workspace.noteCount) }}</p>
            </div>

            <!-- One button for every width: fixed to the bottom of a phone, part of the column beside the photos. -->
            <div v-if="canChoose" class="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-canvas px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))] sm:px-6 lg:static lg:border-0 lg:p-0">
              <UiButton block class="min-h-13" :loading="busy" @click="confirmFinalize">{{ busy ? t('studio.album.finalizing') : t('studio.album.finalize', chosenCount) }}</UiButton>
            </div>

            <AlbumActionBar :status="currentStatus!" :has-results="workspace.hasResults" :action-available="actionAvailable" :results-to="resultsTo">
              <template #actions><slot name="actions" :workspace="workspace" :reload="load" /></template>
            </AlbumActionBar>
          </aside>

          <div class="mt-6 min-w-0 flex-1 lg:mt-0">
            <div class="flex min-w-0 flex-col gap-3 border-b border-line sm:flex-row sm:items-center sm:justify-between">
              <UiTabs variant="underline" :label="t('studio.album.tabsLabel')" :items="filterTabs" :current="filter" class="min-w-0 flex-1" @select="filter = $event" />
              <GalleryLayoutSwitch v-model="layout" class="mb-2 self-start sm:self-auto" @changed="next => trackAnalyticsEvent({ name: 'gallery_view_changed', analytics: workspace?.analytics, cycle: workspace?.currentCycle, actor_type: actor, screen_name: 'album_manage', layout: next, surface: 'studio' })" />
            </div>

            <p v-if="canChoose" class="mt-3.5 text-sm text-pretty text-muted">{{ t(filter === 'selected' || filter === 'noted' ? 'studio.album.hintLeaveOut' : 'studio.album.hintAddOrRemove') }}</p>

            <div class="mt-4">
              <div v-if="!paged.started.value" role="status" :aria-label="t('studio.album.loadingPhotos')" class="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-4">
                <UiPhotoSkeleton v-for="n in 8" :key="n" class="aspect-[.8]" />
              </div>
              <div v-else-if="!paged.items.value.length && !paged.loading.value" class="rounded-2xl border border-dashed border-line-strong bg-white p-8 text-center text-muted sm:p-10">
                {{ failureText(paged.error.value) || t(filter === 'previous' ? 'studio.album.emptyPrevious' : filter === 'selected' ? 'studio.album.emptyPicks' : filter === 'noted' ? 'studio.album.emptyNoted' : 'studio.album.empty') }}
              </div>
              <ClientOnly v-else>
                <PhotoGallery
                  :items="paged.items.value"
                  :layout="layout"
                  :total="paged.total.value"
                  :has-more="paged.hasMore.value"
                  :loading="paged.loading.value"
                  :caption-height="44"
                  :label="t('studio.album.photosLabel')"
                  @end="paged.loadMore"
                >
                  <template #default="{ item: photo, box, layout: mode, eager, priority }">
                    <div class="relative size-full">
                      <PhotoTile
                        :filename="photo.filename"
                        :layout="mode"
                        :box="box"
                        :src="tileSrc(photo, mode)"
                        :srcset="tileSrcset(photo, mode)"
                        :eager="eager"
                        :priority="priority"
                        :failed="thumbnailFallback[photo.id] === 'failed'"
                        :action-label="canChoose ? t('studio.album.choose', { name: photo.filename }) : photo.filename"
                        :interactive="canChoose"
                        :pressed="canChoose ? isChosen(photo) : undefined"
                        :highlighted="canChoose && isChosen(photo)"
                        :caption-height="44"
                        @activate="canChoose && toggle(photo)"
                        @error="handleTileError(photo.id)"
                      >
                        <template v-if="photo.selected || photo.previouslyFinalized" #badge>
                          <span v-if="photo.previouslyFinalized" class="inline-flex min-h-7 items-center rounded-full bg-tint/95 px-2 text-xs font-semibold text-brand shadow-sm">{{ t('studio.album.finalizedBefore') }}</span>
                          <span v-else class="grid size-7 place-items-center rounded-full bg-heart-soft/95 text-heart shadow-sm" :title="t(workspace.hasResults && workspace.status === 'PUBLISHED' ? 'studio.album.picking' : 'studio.album.picked')"><UiHeartIcon class="size-4" /><span class="sr-only">{{ t(workspace.hasResults && workspace.status === 'PUBLISHED' ? 'studio.album.picking' : 'studio.album.picked') }}</span></span>
                        </template>
                        <template v-if="canChoose" #action>
                          <span aria-hidden="true" class="grid size-7 shrink-0 place-items-center rounded-full border-2 text-sm font-bold shadow-sm" :class="isChosen(photo) ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white/80 text-transparent'">✓</span>
                        </template>
                      </PhotoTile>
                      <!-- A sibling of the tile, so reading a note never chooses the photo. -->
                      <button
                        v-if="photo.note"
                        type="button"
                        :aria-label="t('studio.album.noteFor', { name: photo.filename })"
                        :aria-describedby="`${noteId}-${photo.id}`"
                        class="focus-ring absolute flex items-center rounded-lg border border-line bg-white/95 px-2 text-left text-xs leading-snug text-ink"
                        :class="mode === 'list' ? 'bottom-1 left-22 right-14 min-h-7' : ['inset-x-1.5 min-h-11 py-1', mode === 'grid' ? 'bottom-12' : 'bottom-7']"
                        @click="showNote(photo)"
                      >
                        <span :id="`${noteId}-${photo.id}`" class="break-words" :class="mode === 'list' ? 'line-clamp-1' : 'line-clamp-2'">{{ photo.note }}</span>
                      </button>
                    </div>
                  </template>
                </PhotoGallery>
              </ClientOnly>
              <div v-if="paged.error.value && paged.items.value.length" role="alert" class="mt-6 flex flex-wrap items-center justify-center gap-2 text-center text-sm text-danger">
                {{ failureText(paged.error.value) }}
                <UiButton variant="secondary" size="sm" @click="paged.loadMore">{{ t('studio.album.retry') }}</UiButton>
              </div>
            </div>
          </div>
        </div>

        <FinalizeDialog v-model:open="finalizeOpen" :title="workspace.title" :count="chosenCount" :limit="limit" :photos="chosenPhotos" :busy="busy" @confirm="finalize" />
        <DownloadSettingsDialog v-if="workspace.canEditDownloadSettings" v-model:open="downloadOpen" v-model:settings="downloadSettings" :saving="savingDownloadSettings" :error="failureText(downloadError)" @save="saveDownloadSettings" />
        <UiModal v-model:open="noteOpen" :title="shownNote ? t('studio.album.noteFor', { name: shownNote.filename }) : ''">
          <p class="whitespace-pre-wrap break-words text-base leading-relaxed">{{ shownNote?.note }}</p>
        </UiModal>
      </template>
    </main>
  </div>
</template>
