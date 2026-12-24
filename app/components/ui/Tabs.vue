<script setup lang="ts" generic="T extends string">
import { computed, nextTick, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import type { RouteLocationRaw } from 'vue-router'

const props = defineProps<{ items: ReadonlyArray<{ id: T; label: string; to?: RouteLocationRaw; count?: number }>; current: T; label: string; variant?: 'pill' | 'underline' }>()
defineEmits<{ select: [id: T] }>()

const scroller = useTemplateRef<HTMLElement>('scroller')
const list = useTemplateRef<HTMLElement>('list')
const canScrollLeft = shallowRef(false)
const canScrollRight = shallowRef(false)
let observer: ResizeObserver | undefined

function updateScrollCue() {
  const element = scroller.value
  if (!element) return
  canScrollLeft.value = element.scrollLeft > 4
  canScrollRight.value = element.scrollWidth - element.clientWidth - element.scrollLeft > 4
}

// The underline tabs carry the page's place, so the current one is never left scrolled out of sight.
function revealCurrent() {
  if (props.variant !== 'underline') return
  const current = list.value?.querySelector('[aria-pressed="true"], [aria-current="page"]')
  if (!current || !scroller.value) return
  const box = scroller.value.getBoundingClientRect()
  const item = current.getBoundingClientRect()
  if (item.right > box.right) scroller.value.scrollLeft += item.right - box.right + 16
  else if (item.left < box.left) scroller.value.scrollLeft -= box.left - item.left + 16
}
watch(() => props.current, async () => { await nextTick(); revealCurrent() })

onMounted(() => {
  revealCurrent()
  updateScrollCue()
  observer = new ResizeObserver(updateScrollCue)
  if (scroller.value) observer.observe(scroller.value)
  if (list.value) observer.observe(list.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => props.items, async () => { await nextTick(); updateScrollCue() })

const STYLES = {
  pill: { base: 'rounded-full px-4 text-sm font-semibold', active: 'bg-brand text-white', idle: 'bg-white text-brand hover:bg-tint' },
  underline: { base: 'border-b-[3px] text-[15px]', active: 'border-brand font-bold text-ink', idle: 'border-transparent font-medium text-muted hover:text-ink' },
}
const style = computed(() => STYLES[props.variant ?? 'pill'])
const base = computed(() => ['focus-ring inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap transition-colors', style.value.base])
</script>

<template>
  <div class="relative min-w-0">
    <nav ref="scroller" :aria-label="label" class="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" @scroll="updateScrollCue">
    <ul ref="list" class="flex w-max" :class="variant === 'underline' ? 'gap-5 sm:gap-7' : 'gap-2'">
      <li v-for="item in items" :key="item.id">
        <NuxtLink v-if="item.to" :to="item.to" :aria-current="current === item.id ? 'page' : undefined" :class="[base, current === item.id ? style.active : style.idle]">
          {{ item.label }} <span v-if="item.count !== undefined" class="tabular-nums" :class="variant === 'underline' ? '' : 'opacity-80'">{{ variant === 'underline' ? item.count : `(${item.count})` }}</span>
        </NuxtLink>
        <button v-else type="button" :aria-pressed="current === item.id" :class="[base, current === item.id ? style.active : style.idle]" @click="$emit('select', item.id)">
          {{ item.label }} <span v-if="item.count !== undefined" class="tabular-nums" :class="variant === 'underline' ? '' : 'opacity-80'">{{ variant === 'underline' ? item.count : `(${item.count})` }}</span>
        </button>
      </li>
    </ul>
    </nav>
    <span v-if="canScrollLeft" aria-hidden="true" class="pointer-events-none absolute inset-y-0 left-0 grid w-7 place-items-center bg-gradient-to-r from-canvas to-transparent text-brand sm:hidden">‹</span>
    <span v-if="canScrollRight" aria-hidden="true" class="pointer-events-none absolute inset-y-0 right-0 grid w-7 place-items-center bg-gradient-to-l from-canvas to-transparent text-brand sm:hidden">›</span>
  </div>
</template>
