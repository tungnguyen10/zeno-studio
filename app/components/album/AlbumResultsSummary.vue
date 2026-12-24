<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ResultSummary } from '~/lib/album-results'

const props = defineProps<{ summary: ResultSummary }>()
const { t } = useI18n()
const format = useLocaleFormat()
const finalizedLabel = computed(() => format.date(props.summary.finalizedAt, { dateStyle: 'long', timeStyle: 'short' }))
</script>

<template>
  <div>
    <h1 class="text-3xl font-bold leading-tight tracking-tight text-balance sm:text-4xl">{{ t('results.title', summary.total) }}</h1>
    <i18n-t keypath="results.finalized" tag="p" scope="global" class="mt-2 text-[15px] leading-relaxed text-pretty text-muted">
      <template #date><time :datetime="summary.finalizedAt">{{ finalizedLabel }}</time></template>
      <template #version>{{ summary.versionNumber }}</template>
    </i18n-t>
  </div>
</template>
