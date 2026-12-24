<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DownloadCapabilities } from '~~/shared/domain/download-policy'

const props = defineProps<{
  canSelect: boolean
  selectedCount: number
  status: string
  limitHint: string
  filterSelected: boolean
  download?: DownloadCapabilities
  basketCount: number
  /** Icon-only filter regardless of viewport, for hosts narrower than the page (e.g. a phone mock-up). */
  compactFilter?: boolean
  downloadDisabled?: boolean
}>()
const emit = defineEmits<{ download: []; toggleFilter: [] }>()
const { t } = useI18n()
const { say } = useMessageText()
const canDownload = computed(() => !!props.download && (props.download.canSelected || props.download.canAll))
const visible = computed(() => props.canSelect || canDownload.value)
const count = computed(() => props.status === 'PUBLISHED' ? props.selectedCount : props.download?.selectedCount ?? 0)
</script>

<template>
  <div v-if="visible" class="pointer-events-auto flex w-full max-w-md items-center gap-1.5 rounded-full bg-brand py-1.5 pl-2 pr-1.5 text-white shadow-xl ring-1 ring-white/10">
    <span aria-hidden="true" class="grid size-10 shrink-0 place-items-center rounded-full bg-white/10">
      <UiHeartIcon v-if="status === 'PUBLISHED'" class="size-5 text-heart" />
      <svg v-else viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-5"><path d="m5 10.5 3 3 7-7" /></svg>
    </span>
    <p class="min-w-0 flex-1 pl-1 leading-tight">
      <span class="block truncate text-sm font-semibold tabular-nums">{{ say(status === 'PUBLISHED' ? 'gallery.island.selected' : 'gallery.island.finalized', { count }) }}</span>
      <span v-if="basketCount" class="block truncate text-xs text-white/80 tabular-nums">{{ say('gallery.island.basket', { count: basketCount }) }}</span>
      <span v-else-if="limitHint && canSelect" class="block truncate text-xs text-white/75">{{ limitHint }}</span>
    </p>
    <button
      v-if="canSelect"
      type="button"
      class="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold ring-1 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
      :class="filterSelected ? 'bg-white/20 ring-white/60' : 'ring-white/30 hover:bg-white/10'"
      :aria-label="t(filterSelected ? 'gallery.island.viewAll' : 'gallery.island.viewSelected')"
      :aria-pressed="filterSelected"
      @click="emit('toggleFilter')"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" class="size-4 shrink-0">
        <path v-if="filterSelected" d="M3.5 5h13M3.5 10h13M3.5 15h13" />
        <path v-else d="M3.5 5h13l-5 6v4.5l-3 1.5v-6l-5-6Z" stroke-linejoin="round" />
      </svg>
      <span class="hidden" :class="!compactFilter && 'min-[400px]:inline'">{{ t(filterSelected ? 'gallery.island.viewAll' : 'gallery.island.viewSelected') }}</span>
    </button>
    <button
      v-if="canDownload"
      type="button"
      class="relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-white pl-3 pr-4 text-sm font-semibold text-brand transition-colors hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-reduce:transition-none"
      :disabled="downloadDisabled || undefined"
      @click="emit('download')"
    >
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="size-4 shrink-0"><path d="M10 3.5v9M6 9l4 4 4-4M4 16.5h12" /></svg>
      {{ t('gallery.island.download') }}
    </button>
  </div>
</template>
