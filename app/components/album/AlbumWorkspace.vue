<script setup lang="ts">
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { normalizeAnalyticsError } from '~/lib/analytics-model'
import { newAnalyticsAttemptId, trackAnalyticsEvent } from '~/lib/analytics-events'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Failure } from '~/lib/error-code'
import type { DownloadSettings } from '~~/shared/domain/download-policy'
import { ALBUM_STATUS_KEYS, effectiveStatus, type AlbumStatus } from '~~/shared/domain/album-status'
import { driveFitSrcset, driveGridSrc, driveGridSrcset, driveThumbnailUrl } from '~/lib/drive-image'
import type { GalleryLayout } from '~/lib/gallery-layout'
import { usePagedPhotos, type PhotoFilter, type PhotoPageResponse } from '~/composables/usePagedPhotos'
import { useGalleryLayout } from '~/composables/useGalleryLayout'
import GalleryLayoutSwitch from './GalleryLayoutSwitch.vue'
import AlbumActionBar, { type AlbumActionItem } from './AlbumActionBar.vue'
import DownloadSettingsDialog from './DownloadSettingsDialog.vue'
import { STATUS_BADGE_CLASSES } from '~/lib/studio-album'
import PhotoGallery from './PhotoGallery.vue'
import PhotoTile from './PhotoTile.vue'

type Photo = { id: string; sourceFileId: string; filename: string; width: number | null; height: number | null; sortOrder: number; selected: boolean; previouslyFinalized: boolean }
export type Workspace = { analytics?: AnalyticsIdentity; currentCycle: number; id: string; title: string; status: string; expiresAt: string; archivedAt?: string | null; canFinalize: boolean; hasResults: boolean; previousCount: number; settings: { limitKind: string; limitMin: number | null; limitMax: number | null }; downloadSettings: DownloadSettings; canEditDownloadSettings: boolean; photoCount: number; selectedCount: number }
const props = withDefaults(defineProps<{ apiRoot: string; backTo: string; backLabel?: string; resultsTo: string; canPublish?: boolean; canShare?: boolean; manageItems?: ReadonlyArray<AlbumActionItem> }>(), { backLabel: 'Quay lại', canPublish: false, canShare: false, manageItems: () => [] })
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
const message = ref('')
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
const filterTabs = computed(() => {
  const w = workspace.value
  if (!w) return []
  const tabs: Array<{ id: PhotoFilter; label: string; count: number }> = [
    { id: 'all', label: 'Tất cả', count: w.photoCount },
    { id: 'selected', label: w.hasResults && w.status === 'PUBLISHED' ? 'Đang chọn' : 'Khách đã chọn', count: w.selectedCount },
  ]
  if (w.hasResults) tabs.push({ id: 'previous', label: currentStatus.value === 'PUBLISHED' ? 'Bộ chốt trước' : 'Bộ đã chốt', count: w.previousCount })
  return tabs
})
const { t } = useI18n()
const format = useLocaleFormat()
const expiresLabel = computed(() => workspace.value ? format.date(workspace.value.expiresAt) : '')
// The expiry job deletes album data 30 days after the customer link expires (db/migrations/004_expiry.sql).
const purgeLabel = computed(() => workspace.value ? format.date(new Date(new Date(workspace.value.expiresAt).getTime() + 30 * 24 * 60 * 60 * 1000)) : '')
const canDelete = computed(() => props.manageItems.some(item => item.key === 'delete'))
const canRestore = computed(() => props.manageItems.some(item => item.key === 'restore'))
const downloadSummary = computed(() => {
  const d = workspace.value?.downloadSettings
  if (!d?.enabled) return 'Khách chưa được tải ảnh gốc'
  return d.availableWhen === 'after_finalize' ? 'Khách tải ảnh gốc sau khi chốt' : 'Khách được tải ảnh gốc'
})
const chosenCount = computed(() => (workspace.value?.selectedCount ?? 0) - excluded.value.size + included.value.size)
const statusLabel = computed(() => currentStatus.value ? t(ALBUM_STATUS_KEYS[currentStatus.value]) : '')
const limitLabel = computed(() => {
  const s = workspace.value?.settings
  if (!s || s.limitKind === 'unlimited') return 'Không giới hạn'
  if (s.limitKind === 'range') return `${s.limitMin}–${s.limitMax} ảnh`
  if (s.limitKind === 'minimum') return `Tối thiểu ${s.limitMin} ảnh`
  if (s.limitKind === 'maximum') return `Tối đa ${s.limitMax} ảnh`
  return `${s.limitMax ?? s.limitMin} ảnh`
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
    await paged.reset(workspace.value.hasResults || filter.value !== 'previous' ? filter.value : 'all')
  } catch (cause) { error.value = { cause, action: 'loadAlbum' } }
  finally { loading.value = false }
}

function retry() {
  loading.value = true
  void load()
}

async function saveDownloadSettings() {
  if (!workspace.value?.canEditDownloadSettings || savingDownloadSettings.value) return
  savingDownloadSettings.value = true
  downloadError.value = null
  message.value = ''
  try {
    await $fetch(`${props.apiRoot}/download`, { method: 'PATCH', body: downloadSettings.value })
    downloadOpen.value = false
    await load()
    message.value = 'Đã lưu quyền tải ảnh.'
  } catch (cause) { downloadError.value = { cause, action: 'save' } }
  finally { savingDownloadSettings.value = false }
}

function openDownloadSettings() {
  // Start from the saved values: cancelling a previous edit must not leave unsaved changes in the form.
  if (workspace.value) downloadSettings.value = { ...workspace.value.downloadSettings }
  downloadError.value = null
  downloadOpen.value = true
}

async function finalize() {
  if (!workspace.value || busy.value) return
  busy.value = true
  message.value = ''
  error.value = null
  const context = { analytics: workspace.value.analytics, cycle: workspace.value.currentCycle, actor_type: actor.value, screen_name: 'album_manage' as const, attempt_id: newAnalyticsAttemptId() }
  trackAnalyticsEvent({ name: 'selection_finalize_submitted', ...context })
  let committed = false
  try {
    const result = await $fetch<{ versionNumber: number; count: number; cycle: number }>(`${props.apiRoot}/finalize`, { method: 'POST', body: { include: [...included.value], exclude: [...excluded.value] } })
    committed = true
    trackAnalyticsEvent({ name: 'selection_finalized', ...context, surface: context.actor_type, cycle: result.cycle, version_number: result.versionNumber, selection_count: result.count, event_id: `selection_finalized:${context.analytics?.albumId}:${result.versionNumber}` })
    await load()
    message.value = `Đã chốt phiên bản ${result.versionNumber}.`
  } catch (cause) { if (!committed) trackAnalyticsEvent({ name: 'selection_finalize_failed', ...context, ...normalizeAnalyticsError(cause) }); error.value = { cause, action: 'finalize' } }
  finally { busy.value = false }
}

async function reopen() {
  if (busy.value) return
  busy.value = true
  message.value = ''
  error.value = null
  try {
    const analytics = workspace.value?.analytics
    const result = await $fetch<{ cycle: number }>(`${props.apiRoot}/reopen`, { method: 'POST' })
    trackAnalyticsEvent({ name: 'selection_reopened', analytics, actor_type: actor.value, screen_name: 'album_manage', cycle: result.cycle, event_id: `selection_reopened:${analytics?.albumId}:${result.cycle}`, surface: actor.value })
    await load()
    message.value = `Đã mở vòng chọn mới và giữ ${workspace.value?.previousCount ?? 0} ảnh từ bộ chốt trước.`
  }
  catch (cause) { error.value = { cause, action: 'reopen' } }
  finally { busy.value = false }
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
    <header class="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur">
      <div class="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
        <NuxtLink :to="backTo" class="focus-ring -ml-2 inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-2 font-semibold text-brand hover:bg-tint">← {{ backLabel }}</NuxtLink>
        <span v-if="workspace" class="min-w-0 truncate text-sm text-muted">{{ workspace.title }}</span>
      </div>
    </header>

    <main class="mx-auto max-w-6xl px-4 pb-16 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <div v-if="loading" role="status" aria-label="Đang tải album" aria-busy="true">
        <div class="space-y-3">
          <UiSkeleton class="h-9 w-2/3 max-w-sm rounded-xl" />
          <div class="flex flex-wrap gap-2 pt-1">
            <UiSkeleton v-for="n in 3" :key="n" class="h-7 w-28 rounded-full" />
          </div>
        </div>
        <UiSkeleton class="mt-8 h-11 w-60 rounded-full" />
        <div class="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
          <div v-for="n in 10" :key="n" class="overflow-hidden rounded-2xl border border-line bg-white">
            <UiPhotoSkeleton class="aspect-[.8] rounded-none" />
            <div class="space-y-2 p-3">
              <UiSkeleton class="h-3 w-4/5 rounded-full" />
              <UiSkeleton class="h-3 w-1/2 rounded-full" />
            </div>
          </div>
        </div>
        <span class="sr-only">Đang tải album…</span>
      </div>

      <div v-else-if="!workspace" role="alert" class="mx-auto max-w-md rounded-2xl border border-danger/20 bg-white p-6 text-center">
        <p class="font-semibold text-danger">{{ failureText(error) || 'Không tải được album' }}</p>
        <UiButton variant="secondary" class="mt-4" @click="retry">Thử lại</UiButton>
      </div>

      <template v-else>
        <section aria-labelledby="album-title">
          <UiPageHeader :title="workspace.title" title-id="album-title" />
          <ul class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted sm:mt-4" aria-label="Thông tin album">
            <li class="rounded-full px-3 py-1 text-xs font-semibold" :class="currentStatus ? STATUS_BADGE_CLASSES[currentStatus] : 'bg-tint text-brand'">{{ statusLabel }}</li>
            <li class="tabular-nums">{{ workspace.photoCount }} ảnh</li>
            <li class="tabular-nums">{{ currentStatus === 'PUBLISHED' ? 'Đang chọn' : 'Khách đã chọn' }} {{ workspace.selectedCount }}</li>
            <li>Giới hạn: {{ limitLabel }}</li>
            <li :class="currentStatus === 'EXPIRED' && 'font-semibold text-danger'">{{ currentStatus === 'EXPIRED' ? 'Hết hạn' : 'Hạn' }} <time :datetime="workspace.expiresAt">{{ expiresLabel }}</time></li>
            <li v-if="workspace.canEditDownloadSettings">
              <button type="button" class="focus-ring -mx-1 inline-flex min-h-8 items-center gap-1 rounded-full px-1 font-medium text-brand underline-offset-4 hover:underline" @click="openDownloadSettings">{{ downloadSummary }}<span class="sr-only"> · Chỉnh quyền tải</span></button>
            </li>
          </ul>
          <AlbumProgress :status="currentStatus ?? workspace.status" />
        </section>

        <div v-if="currentStatus === 'EXPIRED'" class="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-danger/20 bg-danger-soft py-3 pl-4 pr-3">
          <p class="min-w-0 flex-1 basis-64 text-sm text-pretty text-danger">Album đã hết hạn ngày {{ expiresLabel }}, link khách đã bị khóa. Lựa chọn và ghi chú được giữ đến ngày {{ purgeLabel }} rồi tự xóa.</p>
          <UiButton v-if="canDelete" variant="danger" size="sm" class="shrink-0" @click="emit('manage', 'delete')">Xóa album ngay</UiButton>
        </div>
        <div v-else-if="workspace.archivedAt" class="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl bg-tint py-3 pl-4 pr-3">
          <p class="min-w-0 flex-1 basis-64 text-sm text-pretty text-brand">Album đang được lưu trữ: đã ẩn khỏi danh sách đang quản lý, link khách vẫn hoạt động đến hạn.</p>
          <UiButton v-if="canRestore" variant="secondary" size="sm" class="shrink-0" @click="emit('manage', 'restore')">Khôi phục</UiButton>
        </div>
        <UiNotice v-if="error" tone="error" class="mt-5">{{ failureText(error) }}</UiNotice>
        <UiNotice v-if="message" tone="success" class="mt-5 font-medium">{{ message }}</UiNotice>

        <AlbumActionBar
          :status="currentStatus ?? workspace.status as AlbumStatus"
          :has-results="workspace.hasResults"
          :can-reopen="currentStatus === 'FINALIZED' && workspace.canFinalize"
          :can-edit-download-settings="!!workspace.canEditDownloadSettings"
          :manage-items="manageItems"
          :action-available="actionAvailable"
          :results-to="resultsTo"
          :busy="busy"
          @reopen="reopen"
          @download="openDownloadSettings"
          @manage="emit('manage', $event)"
        >
          <template #actions><slot name="actions" :workspace="workspace" :reload="load" /></template>
        </AlbumActionBar>

        <DownloadSettingsDialog v-if="workspace.canEditDownloadSettings" v-model:open="downloadOpen" v-model:settings="downloadSettings" :saving="savingDownloadSettings" :error="failureText(downloadError)" @save="saveDownloadSettings" />

        <div class="mt-5 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <UiTabs label="Lọc ảnh" :items="filterTabs" :current="filter" class="min-w-0 flex-1" @select="filter = $event" />
          <GalleryLayoutSwitch v-model="layout" class="self-start sm:self-auto" @changed="next => trackAnalyticsEvent({ name: 'gallery_view_changed', analytics: workspace?.analytics, cycle: workspace?.currentCycle, actor_type: actor, screen_name: 'album_manage', layout: next, surface: 'studio' })" />
        </div>

        <p v-if="canChoose" class="mt-4 text-sm text-pretty text-muted">Bấm vào ảnh để thêm hoặc bỏ khỏi bộ chốt. Ảnh khách đã chọn được đánh dấu sẵn; ghi chú được đóng băng trong phiên bản kết quả.</p>

        <div class="mt-5">
          <div v-if="!paged.started.value" role="status" aria-label="Đang tải ảnh" class="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            <UiPhotoSkeleton v-for="n in 10" :key="n" class="aspect-[.8]" />
          </div>
          <div v-else-if="!paged.items.value.length && !paged.loading.value" class="rounded-2xl border border-dashed border-line-strong bg-white p-8 text-center text-muted sm:p-10">
            {{ failureText(paged.error.value) || (filter === 'previous' ? 'Bộ chốt trước không có ảnh.' : filter === 'selected' ? 'Chưa có ảnh được chọn.' : 'Album chưa có ảnh.') }}
          </div>
          <ClientOnly v-else>
            <PhotoGallery
              :items="paged.items.value"
              :layout="layout"
              :total="paged.total.value"
              :has-more="paged.hasMore.value"
              :loading="paged.loading.value"
              :caption-height="44"
              label="Ảnh trong album"
              @end="paged.loadMore"
            >
              <template #default="{ item: photo, box, layout: mode, eager, priority }">
                <PhotoTile
                  :filename="photo.filename"
                  :layout="mode"
                  :box="box"
                  :src="tileSrc(photo, mode)"
                  :srcset="tileSrcset(photo, mode)"
                  :eager="eager"
                  :priority="priority"
                  :failed="thumbnailFallback[photo.id] === 'failed'"
                  :action-label="canChoose ? `Chốt ${photo.filename}` : photo.filename"
                  :interactive="canChoose"
                  :pressed="canChoose ? isChosen(photo) : undefined"
                  :highlighted="canChoose && isChosen(photo)"
                  :caption-height="44"
                  @activate="canChoose && toggle(photo)"
                  @error="handleTileError(photo.id)"
                >
                  <template v-if="photo.selected || photo.previouslyFinalized" #badge>
                    <span v-if="photo.previouslyFinalized" class="inline-flex min-h-7 items-center rounded-full bg-tint/95 px-2 text-xs font-semibold text-brand shadow-sm">Đã chốt trước</span>
                    <span v-else class="grid size-7 place-items-center rounded-full bg-heart-soft/95 text-sm text-heart shadow-sm" :title="workspace.hasResults && workspace.status === 'PUBLISHED' ? 'Đang chọn' : 'Khách chọn'"><span aria-hidden="true">♥</span><span class="sr-only">{{ workspace.hasResults && workspace.status === 'PUBLISHED' ? 'Đang chọn' : 'Khách chọn' }}</span></span>
                  </template>
                  <template v-if="canChoose" #action>
                    <span aria-hidden="true" class="grid size-7 shrink-0 place-items-center rounded-full border-2 text-sm font-bold shadow-sm" :class="isChosen(photo) ? 'border-brand bg-brand text-white' : 'border-line-strong bg-white/80 text-transparent'">✓</span>
                  </template>
                </PhotoTile>
              </template>
            </PhotoGallery>
          </ClientOnly>
          <div v-if="paged.error.value && paged.items.value.length" role="alert" class="mt-6 flex flex-wrap items-center justify-center gap-2 text-center text-sm text-danger">
            {{ failureText(paged.error.value) }}
            <UiButton variant="secondary" size="sm" @click="paged.loadMore">Thử lại</UiButton>
          </div>
        </div>

        <div v-if="canChoose" class="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-line bg-canvas/95 px-4 pt-3 pb-[max(.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div class="flex items-center justify-between gap-3">
            <p class="min-w-0 text-sm text-muted"><strong class="text-ink tabular-nums">{{ chosenCount }}</strong> ảnh sẽ chốt<span class="hidden min-[400px]:inline"> · {{ limitLabel }}</span></p>
            <UiButton class="shrink-0" :loading="busy" @click="finalize">{{ busy ? 'Đang chốt…' : `Chốt ${chosenCount} ảnh` }}</UiButton>
          </div>
        </div>
      </template>
    </main>
  </div>
</template>
