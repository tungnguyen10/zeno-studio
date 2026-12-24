<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  items: { id: string; filename: string; src: string; selected: boolean }[]
  currentId: string
  /** How many photos the list will hold once every page has arrived. */
  total: number
}>()
const emit = defineEmits<{ open: [id: string]; end: []; error: [id: string] }>()

const { t } = useI18n()
// Fixed sizes let the strip work out which thumbnails are near without measuring them.
const WIDTH = 44
const PITCH = WIDTH + 7
const EDGE = 16
const OVERSCAN = 6

const strip = ref<HTMLElement | null>(null)
const scrollLeft = ref(0)
const viewport = ref(0)
const current = computed(() => props.items.findIndex(item => item.id === props.currentId))
const range = computed(() => {
  const first = Math.max(0, Math.floor((scrollLeft.value - EDGE) / PITCH) - OVERSCAN)
  const last = Math.min(props.items.length, Math.ceil((scrollLeft.value - EDGE + viewport.value) / PITCH) + OVERSCAN)
  return { first, last }
})
const visible = computed(() => props.items.slice(range.value.first, range.value.last).map((item, offset) => ({ item, index: range.value.first + offset })))

// Read from the event: it can arrive after the viewer has closed, when the ref is already empty.
function follow(event: Event) {
  scrollLeft.value = (event.target as HTMLElement).scrollLeft
}

// Keeps the open photo in the middle.
async function centre() {
  await nextTick()
  const element = strip.value
  if (!element || current.value < 0) return
  element.scrollLeft = EDGE + current.value * PITCH + WIDTH / 2 - element.clientWidth / 2
  scrollLeft.value = element.scrollLeft
}

// Asks for the next page as its place comes near; scrolling again retries one that failed.
watch(() => viewport.value && range.value.last >= props.items.length - OVERSCAN && props.items.length < props.total ? `${props.items.length}:${range.value.last}` : '', (near) => { if (near) emit('end') })
watch([current, viewport], centre)

let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(([entry]) => { if (entry) viewport.value = entry.contentRect.width })
  observer.observe(strip.value!)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div ref="strip" role="group" :aria-label="t('gallery.viewer.filmstrip')" class="shrink-0 overflow-x-auto overscroll-contain py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" @scroll.passive="follow">
    <div class="relative h-13" :style="{ width: `${items.length * PITCH + EDGE * 2 - (PITCH - WIDTH)}px` }">
      <button
        v-for="{ item, index } in visible"
        :key="item.id"
        type="button"
        class="absolute top-0 h-13 w-11 rounded-[5px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        :class="item.id === currentId && 'ring-2 ring-white ring-offset-2 ring-offset-night'"
        :style="{ left: `${EDGE + index * PITCH}px` }"
        :aria-label="t(item.selected ? 'gallery.viewer.thumbnailChosen' : 'gallery.viewer.thumbnail', { name: item.filename })"
        :aria-current="item.id === currentId || undefined"
        @click="emit('open', item.id)"
      >
        <img :src="item.src" alt="" draggable="false" loading="lazy" decoding="async" fetchpriority="low" referrerpolicy="no-referrer" class="size-full rounded-[5px] object-cover" :class="item.id !== currentId && 'opacity-60'" @error="emit('error', item.id)">
        <span v-if="item.selected" aria-hidden="true" class="absolute bottom-0.5 right-0.5 grid size-4.5 place-items-center rounded-full bg-heart text-white"><UiHeartIcon filled class="size-2.5" /></span>
      </button>
    </div>
  </div>
</template>
