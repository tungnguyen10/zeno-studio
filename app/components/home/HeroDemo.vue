<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DEMO_PHOTOS, type DemoPhoto } from '~/lib/homepage-demo/photos'
import { toggleDemoPhoto } from '~/lib/homepage-demo/selection'
import { TOUR, TOUR_CALM_SELECTION, type TourStep } from '~/lib/homepage-demo/tour'

// A sample album a visitor can try. A scripted customer picks photos until the visitor takes over.
// Everything that moves is measured from the elements on screen, so it holds at every width and text size.
const props = defineProps<{ ids: readonly string[] }>()
const emit = defineEmits<{ change: [ids: string[]]; touched: [touched: boolean] }>()

const { t } = useI18n()

// Two columns as in the design; the tall tiles are what makes the grid uneven.
const COLUMNS = [[0, 3, 4, 7, 9], [1, 2, 5, 6, 8]]
const TALL = new Set([0, 2, 7, 8])
const EASE = 'cubic-bezier(.23,1,.32,1)'
const byId = new Map(DEMO_PHOTOS.map(photo => [photo.id, photo]))
const stem = (photo: DemoPhoto) => photo.filename.replace(/\.[^.]+$/, '')

// The parent owns the choice. The local copy makes two taps in one frame both count.
const selected = shallowRef<readonly string[]>(props.ids)
watch(() => props.ids, ids => { selected.value = ids })
const chosen = computed(() => new Set(selected.value))
const picked = computed(() => selected.value.map(id => byId.get(id)!))
const pile = computed(() => picked.value.slice(-3))

const run = ref<'play' | 'pause' | 'done' | 'calm'>('play')
const done = ref(false)
const touched = ref(false)
const copyState = ref<'copied' | 'blocked' | null>(null)

const root = ref<HTMLElement>()
const phone = ref<HTMLElement>()
const album = ref<HTMLElement>()
const list = ref<HTMLElement>()
const count = ref<HTMLElement>()
const manual = ref<HTMLTextAreaElement>()

function commit(ids: string[]) {
  selected.value = ids
  copyState.value = null
  emit('change', ids)
}

/** A rectangle in the coordinates of the whole demo, where the finger, photo and bubble are placed. */
function rectOf(element: Element) {
  const base = root.value!.getBoundingClientRect()
  const box = element.getBoundingClientRect()
  return { x: box.left - base.left, y: box.top - base.top, w: box.width, h: box.height }
}
const tile = (id: string) => root.value!.querySelector(`[data-tile="${id}"]`)!
const row = (id: string) => list.value?.querySelector<HTMLElement>(`[data-row="${id}"]`)

// Finger ----------------------------------------------------------------------
const finger = ref({ x: 0, y: 0, shown: false })
const pressed = ref(false)
let release: ReturnType<typeof setTimeout> | undefined

function moveFinger(id: string) {
  const box = rectOf(tile(id).querySelector('button')!)
  const view = rectOf(album.value!)
  const x = box.x + box.w / 2
  const y = box.y + box.h / 2
  // A visitor may have scrolled that heart out of the phone: then there is nothing to point at.
  finger.value = { x, y, shown: y >= view.y && y <= view.y + view.h }
}
const hideFinger = () => { finger.value = { ...finger.value, shown: false } }

// Flying photo and note bubble -------------------------------------------------
type Flight = { key: number; src: string; left: number; top: number; size: number; x: number; y: number; scale: number }
type Bubble = { key: number; text: string; left: number; top: number; width: number }
const flight = shallowRef<Flight | null>(null)
const bubble = shallowRef<Bubble | null>(null)
const flightBox = ref<HTMLElement>()
const bubbleBox = ref<HTMLElement>()
let effect = 0

function clearEffects() {
  effect++
  flight.value = null
  bubble.value = null
}

/** Uncovers text from the left by sliding a clipping box and its content opposite ways. */
function wipe(box: Element | null | undefined, duration: number, delay: number) {
  if (!box?.firstElementChild) return
  const timing: KeyframeAnimationOptions = { duration, delay, easing: EASE, fill: 'backwards' }
  box.animate([{ transform: 'translateX(-101%)' }, { transform: 'none' }], timing)
  box.firstElementChild.animate([{ transform: 'translateX(101%)' }, { transform: 'none' }], timing)
}

async function sendToStudio(id: string) {
  const current = effect
  const photo = byId.get(id)!
  const item = row(id)
  const thumb = item?.querySelector('img')
  if (!item || !thumb) return
  const from = rectOf(tile(id))
  const to = rectOf(thumb)

  flight.value = { key: current, src: photo.src, left: to.x, top: to.y, size: to.w, x: from.x + from.w / 2 - to.x - to.w / 2, y: from.y + from.h / 2 - to.y - to.h / 2, scale: from.w / to.w }
  if (photo.noteKey) bubble.value = { key: current, text: t(photo.noteKey), left: from.x + 6, top: from.y, width: from.w - 12 }

  // The row fills in as the photo arrives.
  thumb.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 1, delay: 640, fill: 'backwards' })
  wipe(item.querySelector('[data-wipe="name"]'), 380, 660)
  wipe(item.querySelector('[data-wipe="note"]'), 420, 960)
  count.value?.firstElementChild?.animate([{ transform: 'none' }, { transform: 'scale(1.22)', offset: 0.4 }, { transform: 'none' }], { duration: 360, delay: 640, easing: EASE })
  count.value?.querySelector('[data-flash]')?.animate([{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }], { duration: 360, delay: 640, easing: EASE })

  await nextTick()
  if (current !== effect) return
  const box = flightBox.value
  const flying = flight.value
  if (box && flying) {
    // Across and up are eased apart, which bends the path into an arc.
    box.animate([{ transform: `translateX(${flying.x}px)` }, { transform: 'none' }], { duration: 700, easing: 'cubic-bezier(.5,0,.25,1)', fill: 'both' })
    const rise = 'cubic-bezier(.45,0,.3,1)'
    box.firstElementChild!.animate([
      { transform: `translateY(${flying.y}px) scale(${flying.scale}) rotate(0deg)`, easing: rise },
      { transform: `translateY(${flying.y * 0.5 - 46}px) scale(${flying.scale * 0.55 + 0.45}) rotate(7deg)`, offset: 0.45, easing: rise },
      { transform: 'none' },
    ], { duration: 700, fill: 'both' })
    box.animate([{ opacity: 1 }, { opacity: 1, offset: 0.88 }, { opacity: 0 }], { duration: 720, fill: 'both' })
      .finished.then(() => { if (current === effect) flight.value = null }, () => {})
  }
  const note = bubbleBox.value
  if (note && bubble.value) {
    // Just above the heart, however many lines the note takes.
    bubble.value = { ...bubble.value, top: from.y + from.h - 58 - note.offsetHeight }
    const shown = { opacity: 1, transform: 'none', easing: EASE }
    note.animate([
      { opacity: 0, transform: 'translateY(10px) scale(.92)', easing: EASE },
      { ...shown, offset: 0.14 },
      { ...shown, offset: 0.82 },
      { opacity: 0, transform: 'none' },
    ], { duration: 1500, fill: 'both' })
      .finished.then(() => { if (current === effect) bubble.value = null }, () => {})
  }
}

// Picking ----------------------------------------------------------------------
let calm = false

async function pick(id: string) {
  const tops = new Map([...list.value?.querySelectorAll<HTMLElement>('[data-row]') ?? []].map(item => [item.dataset.row!, item.getBoundingClientRect().top]))
  const adding = !chosen.value.has(id)
  clearEffects()
  const current = effect
  commit(toggleDemoPhoto(selected.value, id))
  await nextTick()
  if (list.value && adding) list.value.scrollTop = list.value.scrollHeight
  if (calm) return
  // Rows that changed place slide there from where they were.
  for (const [other, top] of tops) {
    const item = row(other)
    const moved = item ? top - item.getBoundingClientRect().top : 0
    if (moved) item!.animate([{ transform: `translateY(${moved}px)` }, { transform: 'none' }], { duration: 300, easing: EASE })
  }
  // A later tap has its own photo to send.
  if (adding && current === effect) await sendToStudio(id)
}

function tap(id: string) {
  halt()
  touched.value = true
  done.value = false
  emit('touched', true)
  void pick(id)
}

// Tour -------------------------------------------------------------------------
let step = 0
let timer: ReturnType<typeof setTimeout> | undefined
const onScreen = ref(false)
const pageShown = ref(true)
const live = computed(() => run.value === 'play' && onScreen.value && pageShown.value)

function perform({ action, photo }: TourStep) {
  const id = photo === undefined ? undefined : DEMO_PHOTOS[photo]!.id
  if (action === 'move') moveFinger(id!)
  else if (action === 'tap') {
    pressed.value = true
    release = setTimeout(() => { pressed.value = false }, 170)
    // The script only ever adds, so a resumed or repeated step cannot unpick.
    if (!chosen.value.has(id!)) void pick(id!)
  } else {
    hideFinger()
    if (action === 'finish') done.value = true
    else album.value?.scrollTo({ top: id ? album.value.scrollHeight : 0, behavior: 'smooth' })
  }
}

function schedule() {
  clearTimeout(timer)
  const next = TOUR[step]
  if (!next) { run.value = 'done'; return }
  timer = setTimeout(() => { step++; perform(next); schedule() }, next.wait)
}

// Leaving the screen or the tab holds the script where it is.
watch(live, value => { if (value) schedule(); else clearTimeout(timer) })

function halt() {
  clearTimeout(timer)
  if (run.value !== 'calm') run.value = 'done'
  pressed.value = false
  hideFinger()
  // A scroll the tour started would keep moving under the visitor's finger.
  album.value?.scrollTo({ top: album.value.scrollTop, behavior: 'instant' })
}

function control() {
  if (run.value === 'play') run.value = 'pause'
  else if (run.value === 'pause') run.value = 'play'
  else {
    clearEffects()
    album.value?.scrollTo({ top: 0 })
    commit([DEMO_PHOTOS[0]!.id])
    done.value = false
    touched.value = false
    emit('touched', false)
    step = 0
    run.value = 'play'
  }
}

// Copy -------------------------------------------------------------------------
const filenames = computed(() => picked.value.map(photo => photo.filename).join('\n'))

async function copy() {
  const text = filenames.value
  try {
    await navigator.clipboard.writeText(text)
    if (text === filenames.value) copyState.value = 'copied'
  } catch {
    // The next scripted pick would take the selected filenames away.
    if (run.value === 'play') run.value = 'pause'
    // Resumed between pointing and tapping, the tour points again first.
    if (finger.value.shown && TOUR[step]?.action === 'tap') step--
    hideFinger()
    copyState.value = 'blocked'
    await nextTick()
    manual.value?.focus()
    manual.value?.select()
  }
}

// Lifecycle --------------------------------------------------------------------
let observer: IntersectionObserver | undefined
const onVisibility = () => { pageShown.value = document.visibilityState === 'visible' }

onMounted(() => {
  calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (calm) {
    run.value = 'calm'
    done.value = true
    commit(TOUR_CALM_SELECTION.map(index => DEMO_PHOTOS[index]!.id))
    return
  }
  const box = rectOf(album.value!)
  finger.value = { x: box.x + box.w / 2, y: box.y + box.h * 0.75, shown: false }
  onVisibility()
  document.addEventListener('visibilitychange', onVisibility)
  observer = new IntersectionObserver(entries => { onScreen.value = entries.at(-1)!.intersectionRatio >= 0.25 }, { threshold: 0.25 })
  observer.observe(phone.value!)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  clearTimeout(release)
  effect++
  observer?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <div ref="root" class="demo relative md:flex md:items-center md:justify-center" data-testid="hero-demo">
    <div class="flex justify-center">
      <div ref="phone" class="relative z-2 w-79 max-w-[calc(100vw-1rem)] shrink-0 rounded-[2.75rem] border border-brand-soft/50 bg-brand-dark p-2 shadow-[0_36px_80px_-36px_rgb(18_22_18/0.7)]">
        <div class="relative flex h-128 flex-col overflow-hidden rounded-[2.25rem] bg-canvas md:h-150">
          <div class="flex min-h-19 flex-none items-center justify-between gap-3 py-3 pl-5 pr-3.5">
            <div class="min-w-0">
              <p class="text-lg font-semibold leading-6">{{ t('home.demo.album') }}</p>
              <p class="text-sm text-muted">{{ t('home.demo.hint') }}</p>
            </div>
            <button
              v-if="run !== 'calm'"
              type="button"
              class="focus-ring grid size-11 flex-none place-items-center rounded-full border border-line-strong bg-white text-brand"
              :aria-label="t(run === 'play' ? 'home.demo.pause' : run === 'pause' ? 'home.demo.resume' : 'home.demo.replay')"
              @click="control"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" class="size-4.5" fill="currentColor">
                <path v-if="run === 'play'" d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" />
                <path v-else-if="run === 'pause'" d="M6 3.8 16 10 6 16.2z" />
                <path v-else d="M10 3a7 7 0 1 1-6.7 9h2.1a5 5 0 1 0 1-4.9L9 9.5H3v-6l2 2.1A7 7 0 0 1 10 3Z" />
              </svg>
            </button>
          </div>
          <div ref="album" class="scroll min-h-0 flex-1 overflow-y-auto" data-testid="demo-album">
            <div class="grid grid-cols-2 gap-[3px] pb-19.5">
              <div v-for="(column, side) in COLUMNS" :key="side" class="flex flex-col gap-[3px]">
                <div
                  v-for="index in column"
                  :key="DEMO_PHOTOS[index]!.id"
                  class="tile relative overflow-hidden bg-line"
                  :class="TALL.has(index) ? 'h-42.5 md:h-51.5' : 'h-32.5 md:h-37.5'"
                  :data-tile="DEMO_PHOTOS[index]!.id"
                  :style="{ animationDelay: `${200 + 55 * index}ms` }"
                >
                  <img
                    :src="DEMO_PHOTOS[index]!.src"
                    :width="DEMO_PHOTOS[index]!.width"
                    :height="DEMO_PHOTOS[index]!.height"
                    :alt="t(DEMO_PHOTOS[index]!.altKey)"
                    draggable="false"
                    class="zoom block size-full object-cover"
                    :class="chosen.has(DEMO_PHOTOS[index]!.id) && 'scale-[1.07]'"
                  >
                  <button
                    type="button"
                    class="focus-ring heart absolute bottom-1.5 right-1.5 grid size-11 place-items-center rounded-full text-white"
                    :class="chosen.has(DEMO_PHOTOS[index]!.id) ? 'pop border-2 border-white bg-heart' : 'bg-night/45'"
                    :aria-pressed="chosen.has(DEMO_PHOTOS[index]!.id)"
                    :aria-label="t(chosen.has(DEMO_PHOTOS[index]!.id) ? 'home.demo.unselect' : 'home.demo.select', { file: stem(DEMO_PHOTOS[index]!) })"
                    @click="tap(DEMO_PHOTOS[index]!.id)"
                  >
                    <UiHeartIcon :filled="chosen.has(DEMO_PHOTOS[index]!.id)" class="size-5.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div class="absolute inset-x-2.5 bottom-2.5 flex min-h-14.5 items-center gap-3 rounded-full bg-brand-dark py-2 pl-3.5 pr-5 text-white">
            <span class="flex" aria-hidden="true">
              <img v-for="photo in pile" :key="photo.id" :src="photo.src" alt="" width="34" height="34" class="size-8.5 rounded-lg border-2 border-brand-dark object-cover not-first:-ml-3.5">
            </span>
            <span class="flex min-w-0 flex-1 flex-col gap-1.5">
              <strong class="text-sm font-semibold" data-testid="demo-dock">{{ done ? t('home.demo.done') : t('home.demo.selected', { count: selected.length }) }}</strong>
              <span aria-hidden="true" class="block h-[3px] overflow-hidden rounded-full bg-white/25">
                <span class="fill block h-full origin-left bg-[color-mix(in_srgb,var(--color-heart)_45%,white)]" :style="{ transform: `scaleX(${Math.min(1, selected.length / 5)})` }" />
              </span>
            </span>
          </div>
        </div>
      </div>
    </div>

    <div class="side relative z-3 mx-3 -mt-3.5 md:z-1 md:mx-0 md:-ml-2.25 md:mt-0 md:w-79 md:shrink-0">
      <div :aria-live="touched || copyState ? 'polite' : 'off'" class="flex h-78 flex-col gap-3 rounded-[1.25rem] bg-white px-5 pb-4 pt-5 shadow-[0_24px_60px_-32px_rgb(38_56_37/0.5)] md:h-125 md:rounded-[1.125rem]">
        <div class="flex items-baseline justify-between gap-3">
          <h2 class="text-[1.0625rem] font-semibold">{{ t('home.demo.received') }}</h2>
          <span ref="count" class="shrink-0 text-[0.9375rem] tabular-nums text-muted">
            <span class="relative inline-block origin-right">
              {{ t('home.demo.count', { count: selected.length }) }}
              <span data-flash aria-hidden="true" class="absolute inset-0 text-heart opacity-0">{{ t('home.demo.count', { count: selected.length }) }}</span>
            </span>
          </span>
        </div>
        <textarea v-if="copyState === 'blocked'" ref="manual" readonly :value="filenames" :aria-label="t('home.demo.received')" class="control min-h-0 flex-1 resize-none py-2 text-base!" />
        <ul v-show="copyState !== 'blocked'" ref="list" class="scroll min-h-0 flex-1 overflow-y-auto" data-testid="demo-list">
          <li v-for="photo in picked" :key="photo.id" :data-row="photo.id" class="flex min-h-15.25 items-center gap-3 border-t border-line py-1.5">
            <img :src="photo.src" alt="" width="44" height="44" class="size-11 flex-none rounded-md object-cover">
            <span class="flex min-w-0 flex-col gap-0.5">
              <span data-wipe="name" class="block overflow-hidden"><strong class="block text-[0.9375rem] font-semibold tabular-nums">{{ photo.filename }}</strong></span>
              <span v-if="photo.noteKey" data-wipe="note" class="block overflow-hidden"><span class="block text-sm text-muted">{{ t(photo.noteKey) }}</span></span>
            </span>
          </li>
        </ul>
        <p v-if="!selected.length" class="text-[0.9375rem] leading-[1.55] text-muted">{{ t('home.demo.empty') }}</p>
        <template v-else>
          <p v-if="copyState === 'blocked'" role="alert" class="text-sm text-danger">{{ t('home.demo.copyFailed') }}</p>
          <UiButton :variant="done ? 'primary' : 'ghost'" class="min-h-12! w-full shrink-0 rounded-xl! text-[0.9375rem]!" :class="!done && 'bg-tint'" @click="copy">
            {{ copyState === 'copied' ? t('home.demo.copied') : t('home.demo.copy', { count: selected.length }) }}
          </UiButton>
        </template>
      </div>
    </div>

    <div v-if="flight" :key="flight.key" ref="flightBox" aria-hidden="true" data-testid="demo-flight" class="pointer-events-none absolute z-6 opacity-0" :style="{ left: `${flight.left}px`, top: `${flight.top}px`, width: `${flight.size}px`, height: `${flight.size}px` }">
      <img :src="flight.src" alt="" class="block size-full rounded-md object-cover shadow-[0_10px_24px_rgb(18_22_18/0.35)]">
    </div>
    <div v-if="bubble" :key="bubble.key" ref="bubbleBox" aria-hidden="true" data-testid="demo-bubble" class="pointer-events-none absolute z-5 w-max rounded-[0.875rem] bg-white px-3 py-2 text-sm leading-snug text-ink opacity-0 shadow-[0_8px_20px_rgb(18_22_18/0.28)]" :style="{ left: `${bubble.left}px`, top: `${bubble.top}px`, maxWidth: `${bubble.width}px` }">{{ bubble.text }}</div>
    <div aria-hidden="true" data-testid="demo-finger" class="finger pointer-events-none absolute left-0 top-0 z-7 size-11.5" :class="finger.shown ? 'opacity-100' : 'opacity-0'" :style="{ transform: `translate(${finger.x - 23}px, ${finger.y - 23}px)` }">
      <i class="tip block size-full rounded-full border-2 border-white bg-white/55 shadow-[0_6px_18px_rgb(18_22_18/0.4)]" :class="pressed && 'scale-[.72]'" />
    </div>
  </div>
</template>

<style scoped>
.scroll { scrollbar-width: none; }
.scroll::-webkit-scrollbar { display: none; }
.heart { transition: transform 140ms cubic-bezier(.23, 1, .32, 1); }
.heart:active { transform: scale(.96); }

@media (prefers-reduced-motion: no-preference) {
  .demo { animation: rise 800ms cubic-bezier(.23, 1, .32, 1) 120ms backwards; }
  .tile { animation: deal 520ms cubic-bezier(.23, 1, .32, 1) backwards; }
  .side { --from: translateY(36px); animation: tuck 760ms cubic-bezier(.23, 1, .32, 1) 420ms backwards; }
  .zoom { transition: scale 420ms cubic-bezier(.23, 1, .32, 1); }
  .fill { transition: transform 420ms cubic-bezier(.23, 1, .32, 1); }
  .finger { transition: transform 620ms cubic-bezier(.45, .05, .2, 1), opacity 200ms ease; }
  .tip { transition: scale 150ms cubic-bezier(.23, 1, .32, 1); }
  .pop { animation: pop 220ms cubic-bezier(.23, 1, .32, 1); }
  .pop::after {
    content: "";
    position: absolute;
    inset: -2px;
    border: 3px solid var(--color-heart);
    border-radius: 50%;
    pointer-events: none;
    animation: ring 520ms cubic-bezier(.23, 1, .32, 1) both;
  }
}

@media (min-width: 48rem) and (prefers-reduced-motion: no-preference) {
  .side { --from: translateX(-90px); }
}

@keyframes rise { from { opacity: 0; transform: translateY(18px); } }
@keyframes deal { from { opacity: 0; transform: translateY(26px) scale(.96); } }
@keyframes tuck { from { opacity: 0; transform: var(--from); } }
@keyframes pop { 0% { transform: scale(.8); } 60% { transform: scale(1.12); } 100% { transform: scale(1); } }
@keyframes ring { from { opacity: 1; transform: scale(.8); } to { opacity: 0; transform: scale(1.9); } }
</style>
