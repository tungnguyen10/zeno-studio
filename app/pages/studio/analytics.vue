<script setup lang="ts">
import { computed, onMounted, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ALBUM_STATUS_KEYS, type AlbumStatus } from '~~/shared/domain/album-status'
import type { StudioAnalyticsReport } from '~~/server/analytics/studio-report'
import type { Failure } from '~/lib/error-code'
import { useStudioStore } from '~/stores/studio'

const { t } = useI18n()
useSeoMeta({ title: () => t('analytics.studio.seoTitle'), robots: 'noindex, nofollow' })
const store = useStudioStore()
const galleryTrackingEnabled = String(useRuntimeConfig().public.studioGalleryAnalyticsEnabled) === 'true'
const route = useRoute()
const days = shallowRef<7 | 30 | 90>(30)
const report = shallowRef<StudioAnalyticsReport | null>(null)
const loading = shallowRef(false)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
let requestNumber = 0
const preferredStudio = computed(() => typeof route.query.studio === 'string' ? route.query.studio : null)
const requestedStudioAvailable = computed(() => !preferredStudio.value || store.studio?.id === preferredStudio.value)
const format = useLocaleFormat()
const statusLabel = (status: string) => status in ALBUM_STATUS_KEYS ? t(ALBUM_STATUS_KEYS[status as AlbumStatus]) : status
const metrics = computed(() => report.value ? [
  { label: t('analytics.studio.created'), value: report.value.albumsCreated, hint: t('analytics.studio.createdHint') },
  { label: t('analytics.studio.published'), value: report.value.albumsPublished },
  { label: t('analytics.studio.finalized'), value: report.value.selectionFinalized, hint: t('analytics.studio.finalizedHint', { count: format.number(report.value.albumsFinalized) }) },
  { label: t('analytics.studio.opens'), value: report.value.galleryOpens, hint: t(galleryTrackingEnabled ? 'analytics.studio.opensHint' : 'analytics.studio.opensPaused') },
  { label: t('analytics.studio.matchRuns'), value: report.value.fileMatchRuns, hint: t('analytics.studio.matchRunsHint') },
  { label: t('analytics.studio.matched'), value: report.value.matchedCount, hint: t('analytics.studio.matchedHint', { missing: format.number(report.value.missingCount), ambiguous: format.number(report.value.ambiguousCount) }) },
] : [])
const opensTrend = computed(() => report.value?.trend.map(item => ({ date: item.date, value: item.galleryOpens })) ?? [])
const workflowTrend = computed(() => report.value?.trend.map(item => ({ date: item.date, value: item.albumsCreated + item.albumsPublished + item.selectionFinalized })) ?? [])
const asOfLabel = computed(() => report.value ? format.date(report.value.asOf, {
  dateStyle: 'short', timeStyle: 'short', timeZone: report.value.timezone,
}) : '')

async function load() {
  const studioId = store.studio?.id
  if (!studioId) return
  const current = ++requestNumber
  loading.value = true
  error.value = null
  report.value = null
  try {
    const result = await $fetch<{ report: StudioAnalyticsReport }>(`/api/studio/${studioId}/analytics`, { query: { days: days.value } })
    if (current === requestNumber) report.value = result.report
  } catch (cause) {
    if (current === requestNumber) error.value = { cause, action: 'loadAnalytics' }
  } finally { if (current === requestNumber) loading.value = false }
}

onMounted(async () => {
  if (!store.sessionChecked) await store.checkSession()
  if (store.user) await store.ensureStudios(preferredStudio.value)
})
watch([days, () => store.studio?.id, preferredStudio], () => {
  report.value = null
  if (import.meta.client && requestedStudioAvailable.value && store.studio?.role === 'owner') void load()
}, { immediate: true })
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <StudioHeader />
    <main class="mx-auto max-w-6xl space-y-5 px-4 pb-20 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader :title="t('analytics.studio.title')" :description="t('analytics.studio.description')" />
      <p v-if="!store.sessionChecked || store.studiosLoading" role="status" class="text-sm text-muted">{{ t('analytics.studio.loadingStudio') }}</p>
      <div v-else-if="!store.user" class="rounded-2xl border border-line bg-white p-5 text-sm">
        <p>{{ t('analytics.studio.signInPrompt') }}</p>
        <NuxtLink to="/studio" class="focus-ring mt-3 inline-flex min-h-10 items-center rounded-full bg-brand px-4 font-semibold text-white">{{ t('analytics.studio.signIn') }}</NuxtLink>
      </div>
      <p v-else-if="store.error" role="alert" class="rounded-2xl border border-danger bg-danger-soft p-5 text-sm text-danger">{{ failureText(store.error) }}</p>
      <p v-else-if="!requestedStudioAvailable" role="alert" class="rounded-2xl border border-line bg-white p-5 text-sm">{{ t('analytics.studio.unknownStudio') }}</p>
      <p v-else-if="store.studio?.role !== 'owner'" role="alert" class="rounded-2xl border border-line bg-white p-5 text-sm">{{ t('analytics.studio.ownerOnly') }}</p>
      <template v-else>
        <p class="text-sm font-semibold">{{ store.studio.name }}</p>
        <AnalyticsRangePicker v-model="days" />
        <p v-if="loading" role="status" class="rounded-2xl border border-line bg-white p-5 text-sm text-muted">{{ t('analytics.loading') }}</p>
        <div v-else-if="error" role="alert" class="rounded-2xl border border-danger bg-danger-soft p-5">
          <p class="text-sm font-medium text-danger">{{ failureText(error) }}</p>
          <button type="button" class="focus-ring mt-3 min-h-10 rounded-full bg-brand px-4 text-sm font-semibold text-white" @click="load">{{ t('analytics.retry') }}</button>
        </div>
        <template v-else-if="report">
          <p class="text-xs text-muted">{{ t('analytics.studio.updated', { date: asOfLabel, timezone: report.timezone }) }}</p>
          <AnalyticsMetricCards :items="metrics" />
          <div class="grid gap-3 lg:grid-cols-2">
            <AnalyticsDailyBars :title="t('analytics.studio.workflowChart')" :points="workflowTrend" unit="actions" />
            <AnalyticsDailyBars :title="t('analytics.studio.opensChart')" :points="opensTrend" unit="opens" />
          </div>
          <section class="min-w-0 rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-5">
            <h2 class="text-base font-semibold">{{ t('analytics.studio.albumsTitle') }}</h2>
            <p v-if="!report.albums.length" class="mt-4 text-sm text-muted">{{ t('analytics.studio.noAlbums') }}</p>
            <div v-else class="mt-3 max-w-full overflow-x-auto">
              <table class="w-full min-w-[680px] text-left text-sm">
                <thead><tr class="border-b border-line text-muted">
                  <th scope="col" class="py-2 pr-3 font-medium">{{ t('analytics.studio.column.album') }}</th><th scope="col" class="py-2 pr-3 font-medium">{{ t('analytics.studio.column.status') }}</th>
                  <th scope="col" class="py-2 pr-3 text-right font-medium">{{ t('analytics.studio.column.photos') }}</th><th scope="col" class="py-2 pr-3 text-right font-medium">{{ t('analytics.studio.column.finalizedPhotos') }}</th>
                  <th scope="col" class="py-2 pr-3 text-right font-medium">{{ t('analytics.studio.column.notes') }}</th><th scope="col" class="py-2 text-right font-medium">{{ t('analytics.studio.column.opens') }}</th>
                </tr></thead>
                <tbody><tr v-for="album in report.albums" :key="album.id" class="border-b border-line/60 last:border-0">
                  <th scope="row" class="max-w-52 truncate py-3 pr-3 font-medium" :title="album.title">{{ album.title }}</th>
                  <td class="py-3 pr-3">{{ statusLabel(album.status) }}</td>
                  <td class="py-3 pr-3 text-right tabular-nums">{{ format.number(album.photoCount) }}</td>
                  <td class="py-3 pr-3 text-right tabular-nums">{{ format.number(album.selectedCount) }}</td>
                  <td class="py-3 pr-3 text-right tabular-nums">{{ format.number(album.noteCount) }}</td>
                  <td class="py-3 text-right tabular-nums">{{ format.number(album.galleryOpens) }}</td>
                </tr></tbody>
              </table>
            </div>
            <p class="mt-3 text-xs text-muted">{{ t('analytics.studio.footnote') }}</p>
          </section>
        </template>
      </template>
    </main>
  </div>
</template>
