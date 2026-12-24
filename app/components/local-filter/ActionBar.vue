<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, useId } from 'vue'
import type { LocalFilterJob } from '~~/app/composables/useLocalPhotoFilter'

const props = defineProps<{ job: LocalFilterJob }>()

const { t } = useI18n()
const blockerId = useId()
const phase = computed(() => props.job.phase.value)
const missingCount = computed(() => props.job.preview.value?.missing.length ?? 0)
const ambiguousCount = computed(() => props.job.preview.value?.ambiguous.length ?? 0)
const copyLabel = computed(() => {
  const count = props.job.planned.value.length
  return missingCount.value ? t('filter.action.copySkipping', { count, missing: missingCount.value }) : t('filter.action.copy', { count })
})
const copyBlocker = computed(() => {
  const job = props.job
  if (!job.supported.value) return t('filter.action.blocker.unsupported')
  if (job.pathError.value) return job.say(job.pathError.value)
  if (job.unresolved.value > 0) return t('filter.action.blocker.unresolved')
  if (job.blockingConflicts.value.length > 0) return t('filter.action.blocker.conflicts')
  if (!job.planned.value.length) return t('filter.action.blocker.empty')
  if (job.destinationMode.value === 'picker' && !job.externalDestination.value) return t('filter.action.blocker.noDestination')
  if (job.sourceReadOnly.value && job.destinationMode.value !== 'picker') return t('filter.action.blocker.readOnly')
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
          <span class="font-semibold text-brand">{{ t('filter.action.matched', { count: job.matchedPhotoCount.value }) }}</span>
          <span class="text-muted">{{ t('filter.action.files', { count: job.planned.value.length }) }}</span>
          <span :class="missingCount ? 'font-semibold text-warn' : 'text-muted'">{{ t('filter.action.missing', { count: missingCount }) }}</span>
          <span :class="ambiguousCount ? 'font-semibold text-warn' : 'text-muted'">{{ t('filter.action.ambiguous', { count: ambiguousCount }) }}</span>
          <span v-if="job.existingConflicts.value.length" class="text-muted">{{ t('filter.action.existing', { count: job.existingConflicts.value.length }) }}</span>
          <span v-if="job.blockingConflicts.value.length" class="font-semibold text-danger">{{ t('filter.action.blocking', { count: job.blockingConflicts.value.length }) }}</span>
        </p>
        <p v-if="phase === 'preview' && !canCopy" :id="blockerId" class="mt-1 text-sm text-pretty text-warn">{{ copyBlocker }}</p>

        <div v-else-if="phase === 'copying'" class="mt-2 text-sm">
          <p class="flex min-w-0 gap-1 tabular-nums"><span role="status" class="shrink-0 font-semibold">{{ t('filter.action.progress', { done: job.outcomes.value.length, total: job.planned.value.length }) }}</span><span aria-hidden="true">·</span><span class="min-w-0 truncate text-muted" translate="no">{{ job.progressName.value }}</span></p>
          <div aria-hidden="true" class="mt-2 h-2 overflow-hidden rounded-full bg-tint"><div class="h-full rounded-full bg-brand transition-[width] duration-300 motion-reduce:transition-none" :style="{ width: `${progressPercent}%` }" /></div>
          <progress class="sr-only" :value="job.outcomes.value.length" :max="job.planned.value.length" :aria-label="t('filter.action.progressLabel')" />
        </div>

        <div v-else-if="phase === 'result'" class="mt-2 text-sm">
          <p class="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold tabular-nums">
            <span class="inline-flex items-center gap-1.5 text-brand"><svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" class="size-4 shrink-0"><path fill-rule="evenodd" d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.86-9.86a.75.75 0 0 0-1.06-1.06L9 10.88 7.2 9.08a.75.75 0 1 0-1.06 1.06l2.33 2.33a.75.75 0 0 0 1.06 0l4.33-4.33Z" clip-rule="evenodd" /></svg>{{ t('filter.action.done', { count: counts.copied }) }}</span>
            <span class="text-muted">{{ t('filter.action.skipped', { count: counts.skipped }) }}</span>
            <span :class="counts.failed ? 'text-danger' : 'text-muted'">{{ t('filter.action.failed', { count: counts.failed }) }}</span>
            <span :class="counts.cancelled ? 'text-warn' : 'text-muted'">{{ t('filter.action.cancelled', { count: counts.cancelled }) }}</span>
          </p>
          <p v-if="job.writtenReports.value.length" class="mt-1 break-all text-muted">{{ t('filter.action.reports') }} <span translate="no">{{ job.writtenReports.value.join(', ') }}</span></p>
          <p v-if="hasPartial" class="mt-1 text-warn">{{ t('filter.action.partial') }}</p>
        </div>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <UiButton v-if="phase === 'preview'" class="w-full sm:w-auto" :disabled="!canCopy" :aria-describedby="!canCopy ? blockerId : undefined" @click="job.runCopy()">{{ copyLabel }}</UiButton>
        <UiButton v-else-if="phase === 'copying'" variant="secondary" class="w-full sm:w-auto" @click="job.stop">{{ t('filter.action.stop') }}</UiButton>
        <UiButton v-else-if="phase === 'result' && retryable" variant="secondary" class="w-full sm:w-auto" @click="job.runCopy(true)">{{ t('filter.action.retry') }}</UiButton>
      </div>
    </div>

    <div v-if="job.previousCopy.value && phase !== 'result'" class="mt-2 flex flex-wrap items-center gap-x-3 border-t border-line pt-2 text-sm text-muted">
      <p class="min-w-0 flex-1 tabular-nums">{{ t('filter.action.previous', { copied: job.previousCopy.value.copied, skipped: job.previousCopy.value.skipped, failed: job.previousCopy.value.failed, cancelled: job.previousCopy.value.cancelled }) }}</p>
      <UiButton variant="ghost" size="sm" @click="downloadPrevious">{{ t('filter.action.previousReport') }}</UiButton>
    </div>
  </div>
</template>
