<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  count: number
  max: number | null
  limitText: string
  /** The last photos chosen, at most three. */
  covers: { id: string; src: string }[]
  full: boolean
  canReview: boolean
}>()
const emit = defineEmits<{ review: [] }>()
const { t } = useI18n()
const { say } = useMessageText()

const countText = computed(() => {
  if (!props.count) return t('gallery.dock.empty')
  return props.max === null
    ? say('gallery.dock.chosen', { count: props.count })
    : say('gallery.dock.chosenOf', { count: props.count, max: props.max })
})
const progress = computed(() => props.max ? Math.min(1, props.count / props.max) : null)
const TILTS = ['-rotate-4', 'rotate-4', 'rotate-0']
</script>

<template>
  <section :aria-label="t('gallery.dock.label')" class="pointer-events-auto w-full rounded-[1.375rem] bg-brand py-2.5 pl-3.5 pr-2.5 text-white shadow-xl sm:max-w-[35rem]">
    <!-- Always in the page, so that its text is announced when it appears. -->
    <p role="status" :class="full ? 'mb-2.5 border-b border-white/25 pb-2.5 text-sm font-semibold leading-snug motion-safe:animate-dock-up' : 'sr-only'">{{ full ? limitText : '' }}</p>
    <div class="flex min-h-12 items-center gap-2 min-[360px]:gap-3">
      <span v-if="covers.length" aria-hidden="true" class="flex shrink-0 pl-3.5">
        <span
          v-for="(cover, index) in covers"
          :key="cover.id"
          class="-ml-3.5 block h-[2.875rem] w-[2.375rem] overflow-hidden rounded-[0.4375rem] border-2 border-white bg-tint shadow-md motion-safe:animate-heart-pop max-[359px]:-ml-6 max-[359px]:first:-ml-3.5"
          :class="TILTS[index]"
        >
          <img :src="cover.src" alt="" referrerpolicy="no-referrer" draggable="false" class="size-full object-cover">
        </span>
      </span>
      <span class="flex min-w-0 flex-1 flex-col gap-1.5">
        <strong class="text-base leading-tight tabular-nums min-[360px]:text-[1.0625rem]" :class="!count && 'py-1'">{{ countText }}</strong>
        <span v-if="progress !== null && count" data-progress aria-hidden="true" class="block h-1 overflow-hidden rounded-full bg-white/25">
          <span class="block h-full origin-left bg-heart-bright transition-transform duration-200 motion-reduce:transition-none" :style="{ transform: `scaleX(${progress})` }" />
        </span>
      </span>
      <button
        v-if="canReview && count"
        type="button"
        class="min-h-12 shrink-0 whitespace-nowrap rounded-full bg-white px-4 text-[0.9375rem] font-bold text-brand transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-none min-[360px]:px-5"
        @click="emit('review')"
      >{{ t('gallery.dock.review') }}</button>
    </div>
  </section>
</template>
