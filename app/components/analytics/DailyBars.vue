<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ title: string; points: Array<{ date: string; value: number }>; unit: 'actions' | 'opens' | 'users' | 'views' }>()
const { t } = useI18n()
const maximum = computed(() => Math.max(1, ...props.points.map(point => point.value)))
const format = useLocaleFormat()
// The report already names each day in its own time zone, so it is not shifted into the reader's.
const day = (date: string) => format.date(date, { timeZone: 'UTC' })
</script>

<template>
  <section class="min-w-0 rounded-2xl border border-line bg-white p-4 shadow-sm sm:p-5" :aria-label="title">
    <h2 class="text-base font-semibold">{{ title }}</h2>
    <p v-if="!points.length" class="mt-4 text-sm text-muted">{{ t('analytics.noData') }}</p>
    <!-- Positioned, so the screen-reader text of days scrolled out of view cannot widen the page. -->
    <div v-else class="relative mt-4 max-w-full overflow-x-auto pb-2">
      <ol class="flex min-w-max items-end gap-1" :aria-label="title">
        <li v-for="point in points" :key="point.date" class="flex w-5 flex-col items-center gap-1">
          <span class="sr-only">{{ t(`analytics.unit.${unit}`, { date: day(point.date), count: format.number(point.value) }, point.value) }}</span>
          <span aria-hidden="true" class="w-3 rounded-t bg-brand" :style="{ height: `${Math.max(3, Math.round(point.value / maximum * 112))}px` }" />
        </li>
      </ol>
      <div class="mt-2 flex justify-between text-xs text-muted">
        <time :datetime="points[0]!.date">{{ day(points[0]!.date) }}</time>
        <time :datetime="points[points.length - 1]!.date">{{ day(points[points.length - 1]!.date) }}</time>
      </div>
    </div>
  </section>
</template>
