<script setup lang="ts">
import { computed, ref } from 'vue'
import { driveThumbnailUrl } from '~/lib/drive-image'
import type { StudioAlbum } from '~/lib/studio-album'

const props = defineProps<{
  photos: StudioAlbum['previewPhotos']
  // `cover` is one large frame; the strips show a selection as ten frames.
  layout: 'feature' | 'row' | 'compact' | 'cover'
  filled?: number
  // Null when the album has no upper limit, so there is nothing left to leave empty.
  total?: number | null
}>()

// Cells are about 100px wide in the large strips and 124px as a cover. A landscape photo cropped to 4:5 needs
// close to twice its cell's width, and dense screens twice that again.
const THUMBNAIL_WIDTHS = { feature: 400, row: 400, compact: 160, cover: 480 }
// Compact cells are about 35px wide, but about 69px where one card spans a 480-767px screen, so the browser
// picks between two sizes there. `sizes` is the width a landscape photo covers, not the cell's.
const COMPACT_SIZES = '(min-width: 768px) 65px, (min-width: 480px) 130px, 65px'
const compactSrcset = (fileId: string) => [160, 320].map(width => `${driveThumbnailUrl(fileId, 'w', width)} ${width}w`).join(', ')

const failed = ref(new Set<string>())
// A chosen frame stays chosen without a picture: the list holds at most ten photos, and one may not load.
const frames = computed(() => {
  const filled = props.layout === 'cover' ? 0 : props.filled ?? 0
  const count = props.layout === 'cover' ? 1 : props.total ?? filled
  return Array.from({ length: count }, (_, index) => {
    const chosen = index < filled
    const photo = chosen || props.layout === 'cover' ? props.photos[index] : undefined
    const shown = photo && !failed.value.has(photo.id) ? photo : null
    // A cover is not a choice, so without a picture it is only a plain box.
    return { photo: shown, state: shown ? 'photo' : props.layout === 'cover' ? 'blank' : chosen ? 'chosen' : 'open' }
  })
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
    <template v-for="({ photo, state }, index) in frames" :key="photo?.id ?? index">
      <img
        v-if="photo"
        data-frame="photo"
        :sizes="layout === 'compact' ? COMPACT_SIZES : undefined"
        :srcset="layout === 'compact' ? compactSrcset(photo.sourceFileId) : undefined"
        :src="driveThumbnailUrl(photo.sourceFileId, 'w', THUMBNAIL_WIDTHS[layout])"
        alt=""
        loading="lazy"
        decoding="async"
        draggable="false"
        class="aspect-[4/5] w-full rounded bg-tint object-cover"
        @error="failed.add(photo.id)"
      >
      <span v-else :data-frame="state" class="block aspect-[4/5] rounded" :class="state === 'open' ? 'border-[1.5px] border-dashed border-line-strong bg-tint' : 'bg-line'" />
    </template>
  </div>
</template>
