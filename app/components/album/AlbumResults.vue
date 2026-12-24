<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CodedError, errorCodeOf, type Failure } from '~/lib/error-code'
import { RESULT_EXPORTS, type NotesFilter, type ResultExportFormat, type ResultItem, type ResultSummary } from '~/lib/album-results'

type ResultPage = ResultSummary & { items: ResultItem[]; nextCursor: string | null }
const props = defineProps<{ apiRoot: string; backTo: string; filterBase: string }>()
const { t } = useI18n()
const results = ref<ResultSummary | null>(null)
const items = shallowRef<ResultItem[]>([])
const nextCursor = ref<string | null>(null)
const lockedVersionId = ref<string | null>(null)
const search = ref('')
// The work starts with the photos to retouch; a version without notes moves to all of them.
const notesFilter = ref<NotesFilter>('with')
let loadGeneration = 0
const loadingMore = ref(false)
const error = shallowRef<Failure | null>(null)
const busy = ref(true)
// A key or a failure, so a message already shown follows a language change.
const message = shallowRef<string | Failure>('')
const { failureText } = useErrorText()
const messageText = computed(() => typeof message.value === 'string' ? t(message.value) : failureText(message.value))

async function loadPage() {
  if (loadingMore.value || (results.value && !nextCursor.value && items.value.length > 0)) return
  const generation = loadGeneration
  loadingMore.value = true
  try {
    const page = await $fetch<ResultPage>(`${props.apiRoot}/results`, { query: { limit: 100, versionId: lockedVersionId.value ?? undefined, search: search.value, notesFilter: notesFilter.value, ...(nextCursor.value ? { cursor: nextCursor.value } : {}) } })
    if (generation !== loadGeneration) return
    lockedVersionId.value = page.selectionVersionId
    results.value = { title: page.title, selectionVersionId: page.selectionVersionId, finalizedAt: page.finalizedAt, versionNumber: page.versionNumber, total: page.total, notesCount: page.notesCount }
    items.value = items.value.concat(page.items)
    nextCursor.value = page.nextCursor
  } finally { if (generation === loadGeneration) loadingMore.value = false }
}

function loadMore() {
  const generation = loadGeneration
  void loadPage().catch(cause => { if (generation === loadGeneration) message.value = { cause, action: 'loadResults' } })
}

function restart() {
  loadGeneration++
  items.value = []
  nextCursor.value = null
  loadingMore.value = false
}

watch([search, notesFilter], () => {
  // The first load picks the tab itself.
  if (busy.value) return
  restart()
  loadMore()
})

const filterLink = computed(() => results.value
  ? `${props.filterBase}${props.filterBase.includes('?') ? '&' : '?'}version=${encodeURIComponent(results.value.selectionVersionId)}` : '')

onMounted(async () => {
  try {
    await loadPage()
    if (results.value?.notesCount === 0) {
      notesFilter.value = 'all'
      restart()
      await loadPage()
    }
  }
  catch (cause) { error.value = { cause, action: 'loadResults' } }
  finally { busy.value = false }
})

function exportUrl(format: ResultExportFormat) {
  return `${props.apiRoot}/results/export?format=${format}&versionId=${lockedVersionId.value ?? ''}`
}

async function filenamesText() {
  return $fetch<string>(exportUrl('filenames-txt'), { responseType: 'text' })
}

async function downloadExport(format: ResultExportFormat) {
  const item = RESULT_EXPORTS.find(entry => entry.key === format)!
  try {
    const blob = await $fetch<Blob>(exportUrl(format), { responseType: 'blob' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = item.filename
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (cause) {
    // The error body of a blob request is a blob too, so its code has to be read out of it.
    const data = (cause as { data?: unknown } | null)?.data
    const code = data instanceof Blob ? errorCodeOf(await data.text().then(JSON.parse).catch(() => null)) : null
    message.value = { cause: code ? new CodedError(code) : cause, action: 'export' }
  }
}

async function copyFilenames() {
  if (!results.value) return
  try {
    await navigator.clipboard.writeText(await filenamesText())
    message.value = 'results.copied'
  } catch { message.value = 'results.copyFailed' }
}

</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <a href="#main-content" class="sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:not-sr-only focus:rounded-xl focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-brand focus:outline-2 focus:outline-brand">{{ t('results.skip') }}</a>
    <header class="border-b border-line bg-canvas">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <NuxtLink :to="backTo" class="focus-ring -ml-2 inline-flex min-h-11 min-w-0 items-center gap-1 rounded-full px-2 font-semibold text-brand hover:bg-tint">← <span class="truncate">{{ results?.title ?? t('results.back') }}</span></NuxtLink>
        <LocaleSwitch class="shrink-0 sm:relative [&>[role=alert]]:absolute [&>[role=alert]]:inset-x-4 [&>[role=alert]]:top-full [&>[role=alert]]:shadow-lg sm:[&>[role=alert]]:left-auto sm:[&>[role=alert]]:right-0 sm:[&>[role=alert]]:w-64" />
      </div>
    </header>
    <main id="main-content" class="mx-auto max-w-5xl px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-9">
      <div v-if="busy" role="status" aria-busy="true" :aria-label="t('results.loading')">
        <UiSkeleton class="h-10 w-2/3 max-w-sm rounded-xl" />
        <UiSkeleton class="mt-3 h-4 w-full max-w-lg" />
        <div class="mt-5 flex gap-2">
          <UiSkeleton v-for="n in 3" :key="n" class="h-12 w-28 rounded-full" />
        </div>
        <div v-for="n in 4" :key="n" class="mt-4 flex gap-4 border-t border-line pt-4">
          <UiSkeleton class="h-28 w-22 shrink-0 rounded-md" />
          <div class="flex-1 space-y-3"><UiSkeleton class="h-4 w-1/2" /><UiSkeleton class="h-3 w-1/4" /></div>
        </div>
        <span class="sr-only">{{ t('results.loadingEllipsis') }}</span>
      </div>
      <UiNotice v-else-if="error" tone="error">{{ failureText(error) }}</UiNotice>
      <template v-else-if="results">
        <AlbumResultsSummary :summary="results" />
        <UiNotice v-if="message" class="mt-4" aria-live="polite">{{ messageText }}</UiNotice>
        <AlbumResultsSelection
          v-model:search="search"
          v-model:notes-filter="notesFilter"
          :items="items"
          :total="results.total"
          :notes-count="results.notesCount"
          :has-more="!!nextCursor"
          :loading-more="loadingMore"
          :filter-link="filterLink"
          @load-more="loadMore"
          @copy="copyFilenames"
          @export="downloadExport"
        />
      </template>
    </main>
  </div>
</template>
