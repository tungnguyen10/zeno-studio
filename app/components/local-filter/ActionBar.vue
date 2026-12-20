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
  <div class="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-line bg-canvas/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:mx-0 sm:rounded-t-2xl sm:px-5">
    <p class="text-sm text-muted tabular-nums">{{ job.matchedPhotoCount.value }} ảnh khớp · {{ job.planned.value.length }} file · {{ missingCount }} thiếu · {{ ambiguousCount }} mơ hồ<template v-if="job.existingConflicts.value.length"> · {{ job.existingConflicts.value.length }} file đích đã có</template><template v-if="job.blockingConflicts.value.length"> · {{ job.blockingConflicts.value.length }} xung đột cần sửa</template></p>

    <div v-if="phase === 'preview'" class="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
      <UiButton class="w-full sm:w-auto" :disabled="!canCopy" :aria-describedby="!canCopy ? blockerId : undefined" @click="job.runCopy()">{{ copyLabel }}</UiButton>
      <p v-if="!canCopy" :id="blockerId" class="text-sm text-muted">{{ copyBlocker }}</p>
    </div>

    <div v-else-if="phase === 'copying'" class="mt-2 text-sm">
      <div class="flex items-center gap-3">
        <p class="flex min-w-0 flex-1 gap-1 tabular-nums"><span role="status" class="shrink-0">{{ job.outcomes.value.length }}/{{ job.planned.value.length }} file</span><span aria-hidden="true">·</span><span class="min-w-0 truncate" translate="no">{{ job.progressName.value }}</span></p>
        <UiButton variant="secondary" size="sm" @click="job.stop">Dừng</UiButton>
      </div>
      <progress class="mt-2 w-full accent-brand" :value="job.outcomes.value.length" :max="job.planned.value.length" aria-label="Tiến độ copy" />
    </div>

    <div v-else-if="phase === 'result'" class="mt-2 text-sm">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p class="font-semibold tabular-nums">Hoàn tất {{ job.copyCounts.value.copied }} · Bỏ qua {{ job.copyCounts.value.skipped }} · Lỗi {{ job.copyCounts.value.failed }} · Chưa chạy {{ job.copyCounts.value.cancelled }}</p>
        <UiButton v-if="retryable" variant="secondary" size="sm" @click="job.runCopy(true)">Thử lại file lỗi/chưa chạy</UiButton>
      </div>
      <p v-if="job.writtenReports.value.length" class="mt-1 break-all text-muted">Báo cáo trong đích: <span translate="no">{{ job.writtenReports.value.join(', ') }}</span></p>
      <p v-if="hasPartial" class="mt-1 text-warn">File dang dở được giữ nguyên. Chọn đích khác rồi quét lại để copy ảnh này.</p>
    </div>

    <div v-if="job.previousCopy.value && phase !== 'result'" class="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-muted">
      <p class="tabular-nums">Lần copy trước: Hoàn tất {{ job.previousCopy.value.copied }} · Bỏ qua {{ job.previousCopy.value.skipped }} · Lỗi {{ job.previousCopy.value.failed }} · Chưa chạy {{ job.previousCopy.value.cancelled }}</p>
      <UiButton variant="ghost" size="sm" @click="downloadPrevious">Tải báo cáo lần trước</UiButton>
    </div>
  </div>
</template>
