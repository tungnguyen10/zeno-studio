import { onMounted, ref, watch } from 'vue'
import { initialGalleryLayout, isGalleryLayout, type GalleryLayout } from '~/lib/gallery-layout'

/** `auto` picks by screen width until the visitor chooses; only a choice is stored. */
export function useGalleryLayout(storageKey: string, fallback: GalleryLayout | 'auto' = 'masonry') {
  const layout = ref<GalleryLayout>(fallback === 'auto' ? 'masonry' : fallback)
  onMounted(() => {
    const stored = localStorage.getItem(storageKey)
    if (fallback === 'auto') layout.value = initialGalleryLayout(stored, window.innerWidth)
    else if (isGalleryLayout(stored)) layout.value = stored
    watch(layout, value => { localStorage.setItem(storageKey, value) })
  })
  return layout
}
