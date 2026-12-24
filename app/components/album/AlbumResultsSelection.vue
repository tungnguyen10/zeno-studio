<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWindowVirtualizer } from '@tanstack/vue-virtual'
import { RESULT_EXPORTS, type NotesFilter, type ResultExportFormat, type ResultItem } from '~/lib/album-results'

const props = defineProps<{
  items: ResultItem[]
  total: number
  notesCount: number
  hasMore: boolean
  loadingMore: boolean
  filterLink: string
}>()
const emit = defineEmits<{ loadMore: []; copy: []; export: [format: ResultExportFormat] }>()
const search = defineModel<string>('search', { required: true })
const notesFilter = defineModel<NotesFilter>('notesFilter', { required: true })
const { t } = useI18n()

const tabs = computed<{ id: NotesFilter; label: string; count: number }[]>(() => [
  { id: 'with', label: t('results.tabRetouch'), count: props.notesCount },
  { id: 'without', label: t('results.tabPlain'), count: props.total - props.notesCount },
  { id: 'all', label: t('results.tabAll'), count: props.total },
])
// A search narrows the tab by an amount only the server knows.
const setSize = computed(() => search.value ? -1 : tabs.value.find(tab => tab.id === notesFilter.value)!.count)

// Rows scroll with the page, so only the ones near the screen are kept in the document.
const list = ref<HTMLElement | null>(null)
const scrollMargin = ref(0)
const virtualizer = useWindowVirtualizer(computed(() => ({
  count: props.items.length,
  getItemKey: (index: number) => props.items[index]!.photoId,
  estimateSize: () => 139,
  overscan: 6,
  scrollMargin: scrollMargin.value,
})))
const virtualRows = computed(() => virtualizer.value.getVirtualItems())

watch(virtualRows, rows => {
  const last = rows.at(-1)
  if (last && props.hasMore && last.index >= props.items.length - 20) emit('loadMore')
})

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(() => {
    if (list.value) scrollMargin.value = list.value.getBoundingClientRect().top + window.scrollY
  })
  observer.observe(document.body)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="mt-5">
    <div class="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
      <UiButton :to="filterLink" class="min-h-12.5">{{ t('results.find') }}</UiButton>
      <div class="grid grid-cols-2 gap-2 sm:flex">
        <UiButton variant="secondary" class="min-h-12.5" @click="emit('copy')">{{ t('results.copy') }}</UiButton>
        <UiMenu :label="t('results.export')" :items="RESULT_EXPORTS" trigger-class="focus-ring inline-flex min-h-12.5 size-full items-center justify-center gap-2 rounded-full border border-line bg-white px-5 text-sm font-semibold text-brand transition-colors hover:bg-tint sm:text-base" @select="emit('export', $event)" />
      </div>
    </div>
    <p class="mt-4 text-sm text-pretty text-muted">{{ t('results.coverage', total) }}</p>

    <div class="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <UiTabs variant="underline" :label="t('results.tabsLabel')" :items="tabs" :current="notesFilter" @select="notesFilter = $event" />
      <UiInput v-model="search" type="search" name="result-search" autocomplete="off" spellcheck="false" enterkeyhint="search" :aria-label="t('results.search')" :placeholder="t('results.searchPlaceholder')" class="rounded-full! px-4.5! sm:w-70!" />
    </div>

    <ul ref="list" class="relative mt-3 w-full" :aria-label="t('results.listLabel')" :aria-busy="loadingMore" :style="{ height: `${virtualizer.getTotalSize()}px` }">
      <li
        v-for="row in virtualRows"
        :key="items[row.index]!.photoId"
        :ref="el => virtualizer.measureElement(el as Element | null)"
        :data-index="row.index"
        :aria-posinset="row.index + 1"
        :aria-setsize="setSize"
        class="absolute inset-x-0 top-0 border-t border-line py-3.5"
        :style="{ transform: `translateY(${row.start - scrollMargin}px)` }"
      >
        <AlbumResultRow :item="items[row.index]!" />
      </li>
    </ul>
    <div v-if="loadingMore" role="status" :aria-label="t('results.loadingMore')" class="space-y-3">
      <UiSkeleton v-for="n in 2" :key="n" class="h-28 w-full rounded-md" />
    </div>
    <p v-else-if="!items.length" class="border-t border-line py-8 text-center text-sm text-muted">{{ t('results.empty') }}</p>
  </div>
</template>
