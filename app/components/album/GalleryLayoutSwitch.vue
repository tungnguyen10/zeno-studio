<script setup lang="ts">
import { onBeforeUnmount, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { GALLERY_LAYOUTS, type GalleryLayout } from '~/lib/gallery-layout'

/** `compact`: one button that opens the choices, where four would not fit. */
defineProps<{ compact?: boolean }>()
const { t } = useI18n()
const open = ref(false)
const root = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const panelId = useId()
const layout = defineModel<GalleryLayout>({ required: true })
const emit = defineEmits<{ changed: [layout: GalleryLayout] }>()

function chooseLayout(next: GalleryLayout) {
  if (open.value) close()
  if (next === layout.value) return
  layout.value = next
  emit('changed', next)
}

function close() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}
// On the window: WebKit leaves focus on the page after a mouse press on the trigger.
function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  close()
}
function onOutside(event: Event) {
  if (!root.value?.contains(event.target as Node)) open.value = false
}
function listen(on: boolean) {
  const change = on ? 'addEventListener' : 'removeEventListener'
  window[change]('keydown', onKeydown as EventListener)
  document[change]('pointerdown', onOutside)
  document[change]('focusin', onOutside)
}
watch(open, listen)
onBeforeUnmount(() => listen(false))

const ICONS: Record<GalleryLayout, string> = {
  justified: 'M3 5h7v6H3zM12 5h9v6h-9zM3 13h11v6H3zM16 13h5v6h-5z',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  masonry: 'M4 3h7v10H4zM13 3h7v6h-7zM4 15h7v6H4zM13 11h7v10h-7z',
  list: 'M4 5h4v4H4zM10 6h10v2H10zM4 15h4v4H4zM10 16h10v2H10z',
}
</script>

<template>
  <div v-if="compact" ref="root" class="relative">
    <button ref="trigger" type="button" class="focus-ring grid size-11 place-items-center rounded-full hover:bg-tint" :aria-label="t('gallery.layout.change')" :title="t('gallery.layout.change')" :aria-expanded="open" :aria-controls="panelId" @click="open = !open">
      <svg viewBox="0 0 24 24" class="size-[1.3125rem]" fill="currentColor" aria-hidden="true"><path :d="ICONS.masonry" /></svg>
    </button>
    <div v-show="open" :id="panelId" role="group" :aria-label="t('gallery.layout.label')" class="absolute right-0 top-full z-20 w-max min-w-44 rounded-2xl border border-line bg-white p-1.5 shadow-xl">
      <button
        v-for="option in GALLERY_LAYOUTS"
        :key="option.value"
        type="button"
        class="focus-ring flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium"
        :class="layout === option.value ? 'bg-brand text-white' : 'hover:bg-tint'"
        :aria-pressed="layout === option.value"
        @click="chooseLayout(option.value)"
      >
        <svg viewBox="0 0 24 24" class="size-5 shrink-0" fill="currentColor" aria-hidden="true"><path :d="ICONS[option.value]" /></svg>
        {{ t(`gallery.layout.${option.value}`) }}
      </button>
    </div>
  </div>
  <div v-else class="inline-flex rounded-full border border-line bg-white p-0.5" role="group" :aria-label="t('gallery.layout.label')">
    <button
      v-for="option in GALLERY_LAYOUTS"
      :key="option.value"
      type="button"
      class="focus-ring grid size-11 place-items-center rounded-full transition-colors"
      :class="layout === option.value ? 'bg-brand text-white' : 'text-muted hover:bg-tint'"
      :aria-label="t(`gallery.layout.${option.value}`)"
      :title="t(`gallery.layout.${option.value}`)"
      :aria-pressed="layout === option.value"
      @click="chooseLayout(option.value)"
    >
      <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true"><path :d="ICONS[option.value]" /></svg>
    </button>
  </div>
</template>
