<script setup lang="ts" generic="T extends { id: string; filename: string }">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  items: T[]
  /** Loaded photos that are no longer chosen: each keeps its row, with Undo, until the screen is left. */
  removed: Set<string>
  notes: Map<string, string>
  countText: string
  /** False once the studio has closed this round: nothing can be changed from here. */
  editable: boolean
  canSelect: boolean
  ready: boolean
  hasMore: boolean
  loading: boolean
  errorText: string
  notesFailed: boolean
  status: string
  canFinish: boolean
  /** `null` once every source of the picture has failed. */
  src: (photo: T) => string | null
}>()
const emit = defineEmits<{
  open: [photo: T]
  note: [photo: T]
  remove: [photo: T]
  undo: [photo: T]
  back: []
  finish: []
  end: []
  retry: []
  retryNotes: []
  thumbError: [id: string]
}>()
const { t } = useI18n()

const root = ref<HTMLElement | null>(null)
const heading = ref<HTMLElement | null>(null)
const scroller = ref<HTMLElement | null>(null)
const sentinel = ref<HTMLElement | null>(null)

const control = (kind: 'open' | 'undo', id: string) => root.value?.querySelector<HTMLElement>(`[data-photo="${id}"] [data-${kind}]`)

// The row's buttons are about to be replaced, so focus is moved on: to the next photo, the one before, or Undo.
async function remove(photo: T) {
  const index = props.items.findIndex(item => item.id === photo.id)
  const stays = (item: T) => !props.removed.has(item.id)
  const neighbour = props.items.slice(index + 1).find(stays) ?? props.items.slice(0, index).reverse().find(stays)
  emit('remove', photo)
  await nextTick()
  ;(neighbour ? control('open', neighbour.id) : control('undo', photo.id))?.focus()
}

async function undo(photo: T) {
  emit('undo', photo)
  await nextTick()
  // A refused Undo (the limit) leaves the button, and the focus, where they are.
  if (!props.removed.has(photo.id)) control('open', photo.id)?.focus()
}

const announcement = ref('')
watch(() => props.removed, (now, before) => {
  if (!props.editable) return
  const gone = props.items.find(item => now.has(item.id) && !before.has(item.id))
  const back = props.items.find(item => before.has(item.id) && !now.has(item.id))
  if (gone) announcement.value = t('gallery.picks.announceRemoved', { name: gone.filename })
  else if (back) announcement.value = t('gallery.picks.announceRestored', { name: back.filename })
})

let observer: IntersectionObserver | undefined
// The observer reports only changes; observing anew asks it where the end is now.
function watchEnd() {
  if (!sentinel.value) return
  observer?.unobserve(sentinel.value)
  observer?.observe(sentinel.value)
}
onMounted(() => {
  heading.value?.focus({ preventScroll: true })
  observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting && props.ready && props.hasMore && !props.loading && !props.errorText) emit('end')
  }, { root: scroller.value, rootMargin: '0px 0px 600px 0px' })
  watchEnd()
})
onBeforeUnmount(() => observer?.disconnect())
// A page too short to push the end away has to ask for the next one.
watch(() => [props.items.length, props.ready, props.loading], watchEnd, { flush: 'post' })
</script>

<template>
  <section ref="root" aria-labelledby="picks-heading" class="fixed inset-0 z-[25] flex flex-col bg-canvas text-ink">
    <div class="mx-auto flex w-full max-w-2xl shrink-0 items-center px-2 pt-[max(.5rem,env(safe-area-inset-top))]">
      <button type="button" class="focus-ring inline-flex min-h-11 items-center gap-2 rounded-full pl-3 pr-4 text-[0.9375rem] font-semibold" @click="emit('back')">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-[1.3125rem] shrink-0"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
        {{ t('gallery.tabs.all') }}
      </button>
    </div>
    <div ref="scroller" class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div class="mx-auto w-full max-w-2xl px-4 pb-[1.125rem] pt-2.5">
        <h1 id="picks-heading" ref="heading" tabindex="-1" class="focus-ring rounded text-[2rem] font-bold leading-[1.1] tracking-[-0.03em] text-balance">{{ t('gallery.picks.title') }}</h1>
        <template v-if="editable">
          <p class="mt-2 text-[1.0625rem] font-bold tabular-nums">{{ countText }}</p>
          <p class="mt-1 text-[0.9375rem] leading-normal text-muted">{{ t('gallery.picks.intro') }}</p>
        </template>
        <p v-if="notesFailed" class="mt-3 flex flex-wrap items-center gap-2 text-sm text-danger">
          {{ t('gallery.status.notesNotLoaded') }}
          <UiButton variant="secondary" size="sm" @click="emit('retryNotes')">{{ t('gallery.retry') }}</UiButton>
        </p>
      </div>
      <div v-if="!ready" role="status" aria-busy="true" :aria-label="t('gallery.loading.photos')" class="mx-auto w-full max-w-2xl space-y-3 px-4">
        <UiSkeleton v-for="n in 3" :key="n" class="h-29 w-full rounded-md" />
      </div>
      <p v-else-if="!items.length && !loading && !errorText" class="surface mx-4 p-6 text-center text-muted">{{ t('gallery.empty.selected') }}</p>
      <ul v-else :aria-label="t('gallery.picks.title')" class="mx-auto w-full max-w-2xl bg-white">
        <li v-for="photo in items" :key="photo.id" class="border-t border-line">
          <div v-if="removed.has(photo.id)" :data-photo="photo.id" class="flex items-center gap-3.5 px-4 py-3">
            <img v-if="src(photo)" :src="src(photo)!" alt="" loading="lazy" referrerpolicy="no-referrer" class="h-14 w-11 shrink-0 rounded-md object-cover opacity-40" @error="emit('thumbError', photo.id)">
            <p class="min-w-0 flex-1 text-[0.9375rem] leading-snug text-muted">{{ t('gallery.picks.removed') }}</p>
            <button v-if="editable" type="button" data-undo class="focus-ring min-h-11 min-w-11 shrink-0 rounded-full border border-line-strong bg-white px-4 text-[0.9375rem] font-semibold text-brand disabled:opacity-50" :aria-label="t('gallery.picks.undoNamed', { name: photo.filename })" :disabled="!canSelect" @click="undo(photo)">{{ t('gallery.picks.undo') }}</button>
          </div>
          <div v-else :data-photo="photo.id" class="flex gap-3.5 px-4 py-3">
            <button type="button" data-open class="focus-ring h-29 w-23 shrink-0 self-start overflow-hidden rounded-md bg-tint" :aria-label="t('gallery.photo.open', { name: photo.filename })" @click="emit('open', photo)">
              <img v-if="src(photo)" :src="src(photo)!" alt="" loading="lazy" referrerpolicy="no-referrer" draggable="false" class="size-full object-cover" @error="emit('thumbError', photo.id)">
            </button>
            <div class="flex min-w-0 flex-1 flex-col justify-between gap-1.5">
              <p v-if="notes.get(photo.id)" class="line-clamp-4 whitespace-pre-line break-words text-[0.9375rem] leading-normal">{{ notes.get(photo.id) }}</p>
              <div v-if="editable" class="mt-auto flex flex-wrap gap-x-5">
                <button type="button" class="focus-ring min-h-11 min-w-11 rounded text-left text-[0.9375rem] font-semibold text-brand" :aria-label="t(notes.get(photo.id) ? 'gallery.picks.editNamed' : 'gallery.picks.addNamed', { name: photo.filename })" @click="emit('note', photo)">{{ t(notes.get(photo.id) ? 'gallery.note.edit' : 'gallery.note.add') }}</button>
                <button type="button" class="focus-ring min-h-11 min-w-11 rounded text-left text-[0.9375rem] font-semibold text-danger disabled:opacity-50" :aria-label="t('gallery.picks.removeNamed', { name: photo.filename })" :disabled="!canSelect" @click="remove(photo)">{{ t('gallery.picks.remove') }}</button>
              </div>
            </div>
          </div>
        </li>
      </ul>
      <div v-if="errorText" role="alert" class="flex flex-wrap items-center justify-center gap-2 px-4 py-4 text-center text-sm text-danger">
        {{ errorText }}
        <UiButton variant="secondary" size="sm" @click="emit('retry')">{{ t('gallery.retry') }}</UiButton>
      </div>
      <div ref="sentinel" aria-hidden="true" class="h-px" />
    </div>
    <p role="status" class="sr-only">{{ announcement }}</p>
    <div class="shrink-0 border-t border-line bg-canvas">
      <div class="mx-auto w-full max-w-2xl">
        <p role="status" aria-live="polite" :class="status ? 'px-4 pt-3 text-center text-sm font-semibold' : 'sr-only'">{{ status }}</p>
        <div v-if="canFinish" class="px-4 pt-3 pb-[max(1.375rem,env(safe-area-inset-bottom))]">
          <button type="button" data-finish class="focus-ring min-h-[3.375rem] w-full rounded-full bg-brand px-6 py-2 text-base font-bold leading-snug text-white transition-transform duration-150 active:scale-[.98] motion-reduce:transition-none" @click="emit('finish')">{{ t('gallery.picks.tell') }}</button>
        </div>
      </div>
    </div>
  </section>
</template>
