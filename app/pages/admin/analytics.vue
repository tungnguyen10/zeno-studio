<script setup lang="ts">
import { computed, onMounted, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SiteReport } from '~~/server/analytics/ga4-report'
import type { Failure } from '~/lib/error-code'
import { useStudioStore } from '~/stores/studio'

const { t, te } = useI18n()
useSeoMeta({ title: () => t('analytics.admin.seoTitle'), robots: 'noindex, nofollow' })
const store = useStudioStore()
const days = shallowRef<7 | 30 | 90>(30)
const report = shallowRef<SiteReport | null>(null)
const loading = shallowRef(true)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
let requestNumber = 0

const metrics = computed(() => report.value ? [
  { label: t('analytics.admin.activeUsers'), value: report.value.activeUsers, hint: t('analytics.admin.activeUsersHint') },
  { label: t('analytics.admin.pageViews'), value: report.value.pageViews, hint: t('analytics.admin.pageViewsHint') },
] : [])
const usersByDay = computed(() => report.value?.trend.map(item => ({ date: item.date, value: item.activeUsers })) ?? [])
const viewsByDay = computed(() => report.value?.trend.map(item => ({ date: item.date, value: item.pageViews })) ?? [])
// GA4 can report a name this app no longer sends; it is shown as it is.
const eventLabel = (name: string) => te(`analytics.events.${name}`) ? t(`analytics.events.${name}`) : name
const format = useLocaleFormat()
const asOfLabel = computed(() => report.value
  ? format.date(report.value.asOf, { dateStyle: 'short', timeStyle: 'short', timeZone: report.value.timezone })
  : '')

async function load() {
  const current = ++requestNumber
  loading.value = true
  error.value = null
  try {
    const result = await $fetch<{ report: SiteReport }>('/api/admin/analytics', { query: { days: days.value } })
    if (current === requestNumber) report.value = result.report
  } catch (cause) {
    if (current === requestNumber) {
      report.value = null
      error.value = { cause, action: 'loadAnalytics' }
    }
  } finally {
    if (current === requestNumber) loading.value = false
  }
}

onMounted(() => {
  if (!store.sessionChecked) void store.checkSession()
  void load()
})
watch(days, () => { if (import.meta.client) void load() })
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <StudioHeader />
    <main class="mx-auto max-w-6xl space-y-5 px-4 pb-20 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader :title="t('analytics.admin.title')" :description="t('analytics.admin.description')" />
      <AnalyticsRangePicker v-model="days" />

      <p v-if="loading" role="status" class="rounded-2xl border border-line bg-white p-5 text-sm text-muted">{{ t('analytics.admin.loading') }}</p>
      <div v-else-if="error" role="alert" class="rounded-2xl border border-danger bg-danger-soft p-5">
        <p class="text-sm font-medium text-danger">{{ failureText(error) }}</p>
        <button type="button" class="focus-ring mt-3 min-h-10 rounded-full bg-brand px-4 text-sm font-semibold text-white" @click="load">{{ t('analytics.retry') }}</button>
      </div>
      <template v-else-if="report">
        <p class="text-xs text-muted">{{ t('analytics.admin.note', { date: asOfLabel, timezone: report.timezone }) }}</p>
        <AnalyticsMetricCards :items="metrics" />
        <div class="grid gap-3 lg:grid-cols-2">
          <AnalyticsDailyBars :title="t('analytics.admin.usersChart')" :points="usersByDay" unit="users" />
          <AnalyticsDailyBars :title="t('analytics.admin.viewsChart')" :points="viewsByDay" unit="views" />
        </div>
        <div class="grid gap-3 lg:grid-cols-2">
          <section class="min-w-0 rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-5">
            <h2 class="text-base font-semibold">{{ t('analytics.admin.topPages') }}</h2>
            <p v-if="!report.pages.length" class="mt-4 text-sm text-muted">{{ t('analytics.admin.noViews') }}</p>
            <div v-else class="mt-3 max-w-full overflow-x-auto">
              <table class="w-full min-w-64 text-left text-sm">
                <thead><tr class="border-b border-line text-muted"><th scope="col" class="py-2 pr-3 font-medium">{{ t('analytics.admin.path') }}</th><th scope="col" class="py-2 text-right font-medium">{{ t('analytics.admin.views') }}</th></tr></thead>
                <tbody><tr v-for="page in report.pages" :key="page.path" class="border-b border-line/60 last:border-0"><th scope="row" class="break-all py-2 pr-3 font-medium">{{ page.path }}</th><td class="py-2 text-right tabular-nums">{{ format.number(page.views) }}</td></tr></tbody>
              </table>
            </div>
          </section>
          <section class="min-w-0 rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-5">
            <h2 class="text-base font-semibold">{{ t('analytics.admin.eventsTitle') }}</h2>
            <p v-if="!report.events.length" class="mt-4 text-sm text-muted">{{ t('analytics.admin.noEvents') }}</p>
            <div v-else class="mt-3 max-w-full overflow-x-auto">
              <table class="w-full min-w-64 text-left text-sm">
                <thead><tr class="border-b border-line text-muted"><th scope="col" class="py-2 pr-3 font-medium">{{ t('analytics.admin.event') }}</th><th scope="col" class="py-2 text-right font-medium">{{ t('analytics.admin.count') }}</th></tr></thead>
                <tbody><tr v-for="event in report.events" :key="event.name" class="border-b border-line/60 last:border-0"><th scope="row" class="py-2 pr-3 font-medium">{{ eventLabel(event.name) }}</th><td class="py-2 text-right tabular-nums">{{ format.number(event.count) }}</td></tr></tbody>
              </table>
            </div>
          </section>
        </div>
      </template>
    </main>
  </div>
</template>
