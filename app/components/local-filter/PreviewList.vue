<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { LocalFilterJob } from '~~/app/composables/useLocalPhotoFilter'
import type { PhotoMatchResult } from '~~/shared/domain/file-matching'
import { resolutionKey, SKIP_RESOLUTION } from '~~/shared/domain/ambiguous-resolution'

const props = defineProps<{ job: LocalFilterJob; mode: 'album' | 'standalone'; step: number }>()

const PAGE_SIZE = 50
type Filter = 'review' | 'all' | 'matched' | 'missing' | 'ambiguous' | 'unknown'
type Entry =
  | { kind: 'matched'; key: string; value: PhotoMatchResult['matched'][number] }
  | { kind: 'missing'; key: string; value: PhotoMatchResult['missing'][number] }
  | { kind: 'ambiguous'; key: string; value: PhotoMatchResult['ambiguous'][number] }

const FILTER_LABELS: Record<Filter, string> = { review: 'Cần xem', all: 'Tất cả', matched: 'Khớp', missing: 'Thiếu', ambiguous: 'Mơ hồ', unknown: 'Đuôi lạ' }

const entries = computed<Entry[]>(() => {
  const preview = props.job.preview.value
  if (!preview) return []
  return [
    ...preview.missing.map(value => ({ kind: 'missing' as const, key: `missing:${value.photoId}`, value })),
    ...preview.ambiguous.map(value => ({ kind: 'ambiguous' as const, key: `ambiguous:${resolutionKey(value)}`, value })),
    ...preview.matched.map(value => ({ kind: 'matched' as const, key: `matched:${value.photoId}:${value.file.path}`, value })),
  ]
})
const isUnknown = (entry: Entry) => entry.kind !== 'missing' && !!entry.value.unknownExtension
const needsReview = (entry: Entry) => entry.kind !== 'matched' || isUnknown(entry)
function inFilter(entry: Entry, filter: Filter) {
  if (filter === 'all') return true
  if (filter === 'review') return needsReview(entry)
  if (filter === 'unknown') return isUnknown(entry)
  return entry.kind === filter
}
const counts = computed(() => Object.fromEntries((Object.keys(FILTER_LABELS) as Filter[]).map(filter => [filter, entries.value.filter(entry => inFilter(entry, filter)).length])) as Record<Filter, number>)
const filters = computed(() => (Object.keys(FILTER_LABELS) as Filter[]).filter(filter => (filter !== 'review' && filter !== 'unknown') || counts.value[filter] > 0))

const statusFilter = ref<Filter>('all')
const page = ref(0)
// Every new match result opens on the rows that need attention, if any.
watch(() => props.job.preview.value, () => {
  statusFilter.value = counts.value.review > 0 ? 'review' : 'all'
  page.value = 0
}, { immediate: true })
function setFilter(filter: Filter) { statusFilter.value = filter; page.value = 0 }

const filtered = computed(() => entries.value.filter(entry => inFilter(entry, statusFilter.value)))
const pageCount = computed(() => Math.max(1, Math.ceil(filtered.value.length / PAGE_SIZE)))
const shown = computed(() => filtered.value.slice(page.value * PAGE_SIZE, (page.value + 1) * PAGE_SIZE))

const copying = computed(() => props.job.phase.value === 'copying')
const preferredFolder = ref<string | undefined>(undefined)
const folderLabel = (folder: string) => folder || '(thư mục gốc)'
const folderSelectOptions = computed(() => props.job.folderOptions.value.map(option => ({ value: option.folder, label: `${folderLabel(option.folder)} (${option.resolves} ảnh)` })))
const folderStatus = ref<{ count: number; folder: string } | null>(null)
watch(preferredFolder, folder => {
  if (folder === undefined) return
  folderStatus.value = { count: props.job.resolveByFolder(folder), folder }
})
watch(() => props.job.preview.value, () => { preferredFolder.value = undefined; folderStatus.value = null })

const unknownCopied = computed(() => props.job.unknownSummary.value.filter(item => item.copied > 0))
const unknownSkipped = computed(() => props.job.unknownSummary.value.filter(item => item.skipped > 0))
const unknownCopiedTotal = computed(() => unknownCopied.value.reduce((sum, item) => sum + item.copied, 0))

const missingNames = computed(() => props.job.preview.value?.missing.map(item => item.requested) ?? [])
const clipboardStatus = ref('')
async function copyMissing() {
  try {
    await navigator.clipboard.writeText(missingNames.value.join('\n'))
    clipboardStatus.value = `Đã copy ${missingNames.value.length} tên ảnh thiếu.`
  } catch {
    clipboardStatus.value = 'Không copy được vào bộ nhớ tạm. Hãy tải báo cáo CSV.'
  }
}

const renameTargets = computed(() => props.job.planned.value.filter(file => props.job.conflicts.value.some(text => text.startsWith(`${file.outputPath}:`))).slice(0, 30))
</script>

<template>
  <UiStepCard :step="step" title="Kiểm tra và copy">
    <p v-if="job.scanWarnings.value.length" class="text-sm text-warn" role="alert">{{ job.scanWarnings.value.join(' ') }} Kết quả quét có thể chưa đầy đủ.</p>

    <div v-if="unknownCopied.length || unknownSkipped.length" class="mt-3">
      <UiNotice tone="warn">
        <template v-if="unknownCopied.length">Có {{ unknownCopiedTotal }} file đuôi lạ sẽ được copy như RAW: <span translate="no">{{ unknownCopied.map(item => `.${item.extension} (${item.copied})`).join(', ') }}</span>. Kiểm tra lại nếu không phải ảnh RAW.</template>
        <span v-for="item in unknownSkipped" :key="item.extension" class="block"><span translate="no">.{{ item.extension }}</span> ({{ item.skipped }}) bỏ qua vì đã có RAW</span>
      </UiNotice>
    </div>

    <div v-if="missingNames.length" class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-warn-line bg-warn-soft py-1 pl-4 pr-1 text-sm">
      <p class="min-w-0 flex-1 text-warn tabular-nums">{{ missingNames.length }} ảnh không tìm thấy, sẽ bỏ qua khi copy.</p>
      <UiButton variant="ghost" size="sm" @click="copyMissing">Copy danh sách</UiButton>
      <p v-if="clipboardStatus" class="w-full pb-2 text-muted" role="status">{{ clipboardStatus }}</p>
    </div>

    <div v-if="job.preview.value?.ambiguous.length" class="mt-4 rounded-xl border border-warn-line p-3 sm:p-4">
      <p class="text-sm font-semibold tabular-nums" :class="job.unresolved.value ? 'text-warn' : 'text-brand'">Còn {{ job.unresolved.value }} ảnh trùng tên cần chọn.</p>
      <p class="mt-0.5 text-sm text-pretty text-muted">Cùng một tên có ở nhiều thư mục con. Chọn file cho từng ảnh bên dưới, hoặc ưu tiên một thư mục cho tất cả.</p>
      <div class="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label v-if="folderSelectOptions.length" class="text-sm font-semibold">Ưu tiên thư mục<UiSelect v-model="preferredFolder" label="Ưu tiên thư mục" :options="folderSelectOptions" :disabled="copying" class="mt-1" /></label>
        <UiButton variant="secondary" size="sm" :disabled="copying || job.unresolved.value === 0" @click="job.skipRemainingAmbiguous">Bỏ qua tất cả ảnh còn lại</UiButton>
      </div>
      <p class="text-sm tabular-nums" :class="folderStatus && 'mt-2'" role="status"><template v-if="folderStatus">Đã gán {{ folderStatus.count }} ảnh theo thư mục <span translate="no">{{ folderLabel(folderStatus.folder) }}</span></template></p>
    </div>

    <div role="group" aria-label="Lọc kết quả so khớp" class="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
      <UiChip v-for="filter in filters" :key="filter" :pressed="statusFilter === filter" @click="setFilter(filter)">{{ FILTER_LABELS[filter] }} <span class="tabular-nums opacity-80">{{ counts[filter] }}</span></UiChip>
    </div>

    <p v-if="!shown.length" class="mt-4 rounded-xl bg-tint p-3 text-sm text-muted">Không có dòng nào trong mục này.</p>
    <ul v-else aria-label="Kết quả so khớp" class="mt-4 max-h-[min(32rem,60vh)] space-y-2 overflow-auto overscroll-contain">
      <li v-for="entry in shown" :key="entry.key" class="flex gap-3 rounded-xl border p-3 text-sm" :class="entry.kind === 'matched' ? 'border-line' : entry.kind === 'missing' ? 'border-warn-line bg-warn-soft' : 'border-warn-line'">
        <span aria-hidden="true" class="mt-1.5 size-2 shrink-0 rounded-full" :class="entry.kind === 'matched' && !entry.value.unknownExtension ? 'bg-brand-soft' : 'bg-warn'" />
        <div class="min-w-0 flex-1">
          <template v-if="entry.kind === 'matched'">
            <p class="flex flex-wrap items-center gap-x-2"><strong class="break-all" translate="no">{{ entry.value.requested }}</strong><span v-if="entry.value.unknownExtension" class="rounded-full bg-warn-soft px-2 text-xs font-semibold text-warn">đuôi lạ</span></p>
            <p class="mt-0.5 break-all font-mono text-xs text-muted" translate="no"><span aria-hidden="true">→ </span><span class="sr-only">khớp với </span>{{ entry.value.file.path }}</p>
          </template>
          <p v-else-if="entry.kind === 'missing'" class="flex flex-wrap items-center gap-x-2"><strong class="break-all" translate="no">{{ entry.value.requested }}</strong><span class="text-warn">· Không tìm thấy</span></p>
          <template v-else>
            <p class="flex flex-wrap items-center gap-x-2"><strong class="break-all" translate="no">{{ entry.value.requested }} · .{{ entry.value.extension }}</strong><span class="text-xs text-muted tabular-nums">{{ entry.value.files.length }} file trùng tên</span><span v-if="entry.value.unknownExtension" class="rounded-full bg-warn-soft px-2 text-xs font-semibold text-warn">đuôi lạ</span></p>
            <UiSelect :model-value="job.resolutions.value[resolutionKey(entry.value)]" :label="entry.value.requested" :disabled="copying" :options="[{ value: '', label: 'Chọn file hoặc bỏ qua' }, { value: SKIP_RESOLUTION, label: 'Bỏ qua file này' }, ...entry.value.files.map(file => ({ value: file.path, label: file.path }))]" class="mt-2" translate="no" @update:model-value="value => job.setResolution(resolutionKey(entry.value), value ?? '')" />
          </template>
        </div>
      </li>
    </ul>
    <div v-if="filtered.length > PAGE_SIZE" class="mt-4 flex items-center gap-3 text-sm"><UiButton variant="secondary" size="sm" :disabled="page === 0" @click="page--">Trước</UiButton><span class="tabular-nums">Trang {{ page + 1 }} / {{ pageCount }}</span><UiButton variant="secondary" size="sm" :disabled="page + 1 >= pageCount" @click="page++">Sau</UiButton></div>

    <div v-if="job.conflicts.value.length" class="mt-5 rounded-xl border border-warn-line bg-warn-soft p-4">
      <h3 class="font-semibold">File đích đã có sẽ được bỏ qua; tên trùng khác cần đổi</h3>
      <p v-for="text in job.conflicts.value.slice(0, 30)" :key="text" class="mt-1 break-all text-sm" translate="no">{{ text }}</p>
      <label v-for="item in renameTargets" :key="item.id" class="mt-3 block text-sm"><span translate="no">{{ item.sourcePath }}</span> · đổi tên đích nếu muốn<UiInput v-model="job.outputNames.value[item.sourcePath]" :disabled="copying" autocomplete="off" spellcheck="false" class="mt-1" :placeholder="item.outputPath" /></label>
    </div>

    <div class="mt-5 flex flex-wrap gap-2 sm:gap-3">
      <UiButton v-if="mode === 'album'" variant="secondary" size="sm" @click="job.downloadReport('notes')">Tải ghi chú CSV</UiButton>
      <UiButton variant="secondary" size="sm" @click="job.downloadReport('report')">Tải báo cáo CSV</UiButton>
    </div>
  </UiStepCard>
</template>
