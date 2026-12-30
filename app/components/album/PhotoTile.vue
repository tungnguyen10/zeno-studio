<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { GalleryLayout } from '~/lib/gallery-layout'

const props = withDefaults(defineProps<{
  filename: string
  layout: GalleryLayout
  box: { width: number; height: number }
  src: string
  srcset?: string
  eager: boolean
  priority: boolean
  failed: boolean
  actionLabel: string
  interactive?: boolean
  pressed?: boolean
  highlighted?: boolean
  captionHeight: number
  /** The customer's wall: photos without frames or names over them, the action at the bottom right. */
  bare?: boolean
}>(), { interactive: true })
const emit = defineEmits<{ activate: []; error: [] }>()
const { t } = useI18n()

const wall = computed(() => props.layout === 'justified' || props.layout === 'masonry')
const overlayCaption = computed(() => wall.value && !props.bare)
const unframed = computed(() => props.bare && props.layout !== 'list')
const imageWidth = computed(() => (props.layout === 'list' ? 64 : props.box.width))
const sizes = computed(() => `${Math.max(1, Math.round(imageWidth.value))}px`)
const loaded = ref(false)
watch(() => props.src, () => { loaded.value = false })
</script>

<template>
  <div
    class="relative flex size-full overflow-hidden transition-[border-color,box-shadow]"
    :class="[
      interactive && 'group',
      layout === 'list' ? 'flex-row items-center gap-3 rounded-2xl p-2' : 'flex-col',
      unframed ? 'rounded-[3px]' : overlayCaption ? 'rounded-xl bg-white' : layout === 'grid' ? 'rounded-2xl bg-white' : 'bg-white',
      highlighted ? 'border border-brand ring-2 ring-brand' : !unframed && 'border border-line',
    ]"
  >
    <component
      :is="interactive ? 'button' : 'div'"
      :type="interactive ? 'button' : undefined"
      class="photo-placeholder relative block shrink-0 overflow-hidden focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-brand"
      :class="layout === 'list' ? 'h-20 w-16 rounded-lg' : ['w-full flex-1', unframed && 'rounded-[3px]']"
      :data-loading="!loaded && !failed ? '' : undefined"
      :aria-label="interactive ? actionLabel : undefined"
      :aria-pressed="interactive ? pressed : undefined"
      @click="interactive && emit('activate')"
    >
      <span v-if="failed" role="img" :aria-label="t('gallery.photo.loadFailedNamed', { name: filename })" class="flex size-full items-center justify-center bg-white/60 p-2 text-center text-xs text-muted">{{ t('gallery.photo.loadFailed') }}</span>
      <!-- WebKit starts fetching as attributes are assigned. Set the slot size before the candidates and fallback. -->
      <img
        v-else
        :key="src"
        :sizes="srcset ? sizes : undefined"
        :srcset="srcset"
        :src="src"
        :alt="filename"
        :loading="eager ? 'eager' : 'lazy'"
        :fetchpriority="priority ? 'high' : 'auto'"
        decoding="async"
        referrerpolicy="no-referrer"
        draggable="false"
        class="size-full object-cover transition-[opacity,transform] duration-300 motion-reduce:transition-none group-hover:scale-[1.015]"
        :class="loaded ? 'opacity-100' : 'opacity-0'"
        @load="loaded = true"
        @error="emit('error')"
      >
      <span v-if="overlayCaption" class="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 pb-1.5 pt-6 text-left text-xs text-white transition-opacity" :class="interactive ? 'hidden opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 sm:block' : 'block opacity-100'">{{ filename }}</span>
    </component>
    <div v-if="layout === 'grid'" class="flex shrink-0 items-center justify-between gap-2" :class="bare ? 'px-1' : 'px-3'" :style="{ height: `${captionHeight}px` }">
      <span class="min-w-0 truncate text-xs" :title="filename" translate="no">{{ filename }}</span>
      <slot v-if="!bare" name="action" />
    </div>
    <div v-else-if="layout === 'list'" class="flex min-w-0 flex-1 items-center justify-between gap-3 pr-1">
      <span class="min-w-0 truncate text-sm font-medium" :title="filename" translate="no">{{ filename }}</span>
      <slot name="action" />
    </div>
    <div v-else-if="!bare" class="absolute right-1.5 top-1.5">
      <slot name="action" />
    </div>
    <div v-if="unframed" class="absolute right-1.5" :style="{ bottom: `${(layout === 'grid' ? captionHeight : 0) + 6}px` }">
      <slot name="action" />
    </div>
    <div class="pointer-events-none absolute left-2" :class="unframed ? '' : 'top-2'" :style="unframed ? { bottom: `${(layout === 'grid' ? captionHeight : 0) + 14}px` } : undefined">
      <slot name="badge" />
    </div>
  </div>
</template>
