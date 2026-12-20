<script setup lang="ts">
import { computed, useId } from 'vue'
import type { LocalFilterJob } from '~~/app/composables/useLocalPhotoFilter'

const props = defineProps<{ job: LocalFilterJob }>()

const blockerId = useId()
const phase = computed(() => props.job.phase.value)
const missingCount = computed(() => props.job.preview.value?.missing.length ?? 0)
const ambiguousCount = computed(() => props.job.preview.value?.ambiguous.length ?? 0)
const copyLabel = computed(() => `Copy ${props.job.planned.value.length} file${missingCount.value ? ` · bỏ qua ${missingCount.value} ảnh thiếu` : ''}`)
const copyBlocker = computed(() => {
  const job = props.job
  if (!job.supported.value) return 'Trình duyệt chưa hỗ trợ copy thư mục.'
  if (job.pathError.value) return job.pathError.value
  if (job.unresolved.value > 0) return 'Chọn file hoặc bỏ qua các tên còn mơ hồ.'
  if (job.blockingConflicts.value.length > 0) return 'Sửa tên file đích đang bị xung đột.'
  if (!job.planned.value.length) return 'Chưa có file phù hợp để copy.'
  if (job.destinationMode.value === 'picker' && !job.externalDestination.value) return 'Chọn thư mục đích khác trước khi copy.'
  if (job.sourceReadOnly.value && job.destinationMode.value !== 'picker') return 'Chọn một thư mục đích khác cho nguồn chỉ đọc.'
  return ''
})
const canCopy = computed(() => phase.value === 'preview' && !copyBlocker.value)
const retryable = computed(() => props.job.outcomes.value.some(item => item.status === 'failed' || item.status === 'cancelled'))
const hasPartial = computed(() => props.job.outcomes.value.some(item => item.status === 'partial'))
const counts = computed(() => props.job.copyCounts.value)
const progressPercent = computed(() => {
  const total = props.job.planned.value.length
  return total ? Math.round(props.job.outcomes.value.length / total * 100) : 0
})

function downloadPrevious() {
  const previous = props.job.previousCopy.value
  if (!previous) return
  const url = URL.createObjectURL(new Blob([previous.reports.report], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'SELECTION_REPORT.csv'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <div class="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-line bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-16px_rgb(0_0_0/0.25)] backdrop-blur sm:mx-0 sm:rounded-t-2xl sm:border-x sm:px-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div class="min-w-0 flex-1">
        <p class="flex flex-wrap gap-x-3 gap-y-1 text-sm tabular-nums">
          <span class="font-semibold text-brand">{{ job.matchedPhotoCount.value }} ảnh khớp</span>
          <span class="text-muted">{{ job.planned.value.length }} file</span>
          <span :class="missingCount ? 'font-semibold text-warn' : 'text-muted'">{{ missingCount }} thiếu</span>
          <span :class="ambiguousCount ? 'font-semibold text-warn' : 'text-muted'">{{ ambiguousCount }} mơ hồ</span>
          <span v-if="job.existingConflicts.value.length" class="text-muted">{{ job.existingConflicts.value.length }} file đích đã có</span>
          <span v-if="job.blockingConflicts.value.length" class="font-semibold text-danger">{{ job.blockingConflicts.value.length }} xung đột cần sửa</span>
        </p>
        <p v-if="phase === 'preview' && !canCopy" :id="blockerId" class="mt-1 text-sm text-pretty text-warn">{{ copyBlocker }}</p>

        <div v-else-if="phase === 'copying'" class="mt-2 text-sm">
          <p class="flex min-w-0 gap-1 tabular-nums"><span role="status" class="shrink-0 font-semibold">{{ job.outcomes.value.length }}/{{ job.planned.value.length }} file</span><span aria-hidden="true">·</span><span class="min-w-0 truncate text-muted" translate="no">{{ job.progressName.value }}</span></p>
          <div aria-hidden="true" class="mt-2 h-2 overflow-hidden rounded-full bg-tint"><div class="h-full rounded-full bg-brand transition-[width] duration-300 motion-reduce:transition-none" :style="{ width: `${progressPercent}%` }" /></div>
          <progress class="sr-only" :value="job.outcomes.value.length" :max="job.planned.value.length" aria-label="Tiến độ copy" />
        </div>

        <div v-else-if="phase === 'result'" class="mt-2 text-sm">
          <p class="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold tabular-nums">
            <span class="inline-flex items-center gap-1.5 text-brand"><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" class="size-4 shrink-0"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.86-9.86a.75.75 0 0 0-1.06-1.06L9 10.88 7.2 9.08a.75.75 0 1 0-1.06 1.06l2.33 2.33a.75.75 0 0 0 1.06 0l4.33-4.33Z" clip-rule="evenodd" /></svg>Hoàn tất {{ counts.copied }}</span>
            <span class="text-muted">Bỏ qua {{ counts.skipped }}</span>
            <span :class="counts.failed ? 'text-danger' : 'text-muted'">Lỗi {{ counts.failed }}</span>
            <span :class="counts.cancelled ? 'text-warn' : 'text-muted'">Chưa chạy {{ counts.cancelled }}</span>
          </p>
          <p v-if="job.writtenReports.value.length" class="mt-1 break-all text-muted">Báo cáo trong đích: <span translate="no">{{ job.writtenReports.value.join(', ') }}</span></p>
          <p v-if="hasPartial" class="mt-1 text-warn">File dang dở được giữ nguyên. Chọn đích khác rồi quét lại để copy ảnh này.</p>
        </div>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <UiButton v-if="phase === 'preview'" class="w-full sm:w-auto" :disabled="!canCopy" :aria-describedby="!canCopy ? blockerId : undefined" @click="job.runCopy()">{{ copyLabel }}</UiButton>
        <UiButton v-else-if="phase === 'copying'" variant="secondary" class="w-full sm:w-auto" @click="job.stop">Dừng</UiButton>
        <UiButton v-else-if="phase === 'result' && retryable" variant="secondary" class="w-full sm:w-auto" @click="job.runCopy(true)">Thử lại file lỗi/chưa chạy</UiButton>
      </div>
    </div>

    <div v-if="job.previousCopy.value && phase !== 'result'" class="mt-2 flex flex-wrap items-center gap-x-3 border-t border-line pt-2 text-sm text-muted">
      <p class="min-w-0 flex-1 tabular-nums">Lần copy trước: Hoàn tất {{ job.previousCopy.value.copied }} · Bỏ qua {{ job.previousCopy.value.skipped }} · Lỗi {{ job.previousCopy.value.failed }} · Chưa chạy {{ job.previousCopy.value.cancelled }}</p>
      <UiButton variant="ghost" size="sm" @click="downloadPrevious">Tải báo cáo lần trước</UiButton>
    </div>
  </div>
</template>
