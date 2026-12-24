<script setup lang="ts">
import { computed, ref } from 'vue'
import { driveGridSrc } from '~/lib/drive-image'
import type { StudioAlbum } from '~/lib/studio-album'

const props = defineProps<{
  photos: StudioAlbum['previewPhotos']
  // `cover` is one large frame; the strips show a selection as ten frames.
  layout: 'feature' | 'row' | 'compact' | 'cover'
  filled?: number
  // Null when the album has no upper limit, so there is nothing left to leave empty.
  total?: number | null
}>()

const failed = ref(new Set<string>())
const frames = computed(() => {
  if (props.layout === 'cover') return [props.photos[0] ?? null]
  const filled = props.filled ?? 0
  return Array.from({ length: props.total ?? filled }, (_, index) => index < filled ? props.photos[index] ?? null : null)
})
</script>

<template>
  <div
    data-strip
    aria-hidden="true"
    class="grid"
    :class="{
      'grid-cols-5 gap-1 sm:grid-cols-10 sm:gap-1.5': layout === 'feature' || layout === 'row',
      'grid-cols-10 gap-[3px]': layout === 'compact',
      'grid-cols-1': layout === 'cover',
    }"
  >
    <template v-for="(photo, index) in frames" :key="photo?.id ?? index">
      <img
        v-if="photo && !failed.has(photo.id)"
        :src="driveGridSrc(photo.sourceFileId, null, null)"
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        class="aspect-[4/5] w-full rounded bg-tint object-cover"
        @error="failed.add(photo.id)"
      >
      <span v-else class="block aspect-[4/5] rounded border-[1.5px] border-dashed border-line-strong bg-tint" />
    </template>
  </div>
</template>
