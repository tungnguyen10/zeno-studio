<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DemoPhoto } from '~/lib/homepage-demo/photos'

// How one album goes, told with three photos from the sample above. It plays only while it is on screen.
const props = defineProps<{ photos: readonly DemoPhoto[]; yours: boolean }>()

const { t } = useI18n()
const { localePath } = useAppLocale()

const SCENES = ['chaos', 'link', 'hearts', 'list', 'raw'] as const
const SCENE_MS = 4000
// The scene motion rests on for visitors who asked for less of it: the finished list.
const CALM_SCENE = 3
const COLUMN = ['compact-story:col-start-1', 'compact-story:col-start-2', 'compact-story:col-start-3', 'compact-story:col-start-4', 'compact-story:col-start-5']

// Where the three photos are in each scene, on the narrow (350×430) and the wide (640×520) stage.
const at = (x: number, y: number, scale: number, turn = 0) => `translate(${x}px, ${y}px) rotate(${turn}deg) scale(${scale})`
const NARROW = [
  [at(2, 18, 0.86, -8), at(96, 150, 0.8, 5), at(208, 30, 0.86, 9)],
  [at(41, 54, 0.56), at(133, 54, 0.56), at(225, 54, 0.56)],
  [at(0, 96, 0.74), at(119.5, 96, 0.74), at(239, 96, 0.74)],
  [at(16, 82, 0.44), at(16, 190, 0.44), at(16, 298, 0.44)],
  [at(16, 82, 0.44), at(16, 190, 0.44), at(16, 298, 0.44)],
]
const WIDE = [
  [at(14, 30, 0.95, -9), at(206, 170, 0.9, 5), at(424, 24, 0.95, 10)],
  [at(156, 74, 0.5), at(270, 74, 0.5), at(384, 74, 0.5)],
  [at(0, 70, 1), at(220, 70, 1), at(440, 70, 1)],
  [at(86, 122, 0.38), at(86, 244, 0.38), at(86, 366, 0.38)],
  [at(86, 122, 0.38), at(86, 244, 0.38), at(86, 366, 0.38)],
]
// Set only while something appears, so it leaves at once.
const delay = (shown: boolean, ms: number) => ({ '--delay': shown ? `${ms}ms` : '0ms' })
const CARD_DELAY = ['0ms', '50ms', '90ms']
const HEART_DELAY = [520, 650, 780]
const NOTE_PLACE = ['left-0 lg:left-0', 'left-[119.5px] lg:left-[220px]', 'left-[239px] lg:left-[440px]']
const ROW_PLACE = ['top-[82px] lg:top-[122px]', 'top-[190px] lg:top-[244px]', 'top-[298px] lg:top-[366px]']
const TICK_DELAY = [200, 360, 520]

const scene = ref(0)
const playing = ref(true)
const onScreen = ref(false)
const pageShown = ref(true)
const running = computed(() => playing.value && onScreen.value && pageShown.value)

const stem = (photo: DemoPhoto) => photo.filename.replace(/\.[^.]+$/, '')
const filename = (photo: DemoPhoto) => scene.value === 4 ? `${stem(photo)}.NEF` : photo.filename
const note = (photo: DemoPhoto) => t(photo.noteKey ?? 'home.demo.noNote')

let timer: ReturnType<typeof setTimeout> | undefined
// Choosing a scene, pausing or leaving the screen starts the four seconds over.
watch([running, scene], () => {
  clearTimeout(timer)
  if (running.value) timer = setTimeout(() => { scene.value = (scene.value + 1) % SCENES.length }, SCENE_MS)
})

function choose(index: number) {
  playing.value = false
  scene.value = index
}

const stage = ref<HTMLElement>()
let observer: IntersectionObserver | undefined
const onVisibility = () => { pageShown.value = document.visibilityState === 'visible' }

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    playing.value = false
    scene.value = CALM_SCENE
  }
  onVisibility()
  document.addEventListener('visibilitychange', onVisibility)
  observer = new IntersectionObserver(entries => { onScreen.value = entries.at(-1)!.intersectionRatio >= 0.25 }, { threshold: 0.25 })
  observer.observe(stage.value!)
})

onBeforeUnmount(() => {
  clearTimeout(timer)
  observer?.disconnect()
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <section :aria-label="t('home.story.label')" class="-mt-18 bg-brand-dark pb-14 pt-33 text-white lg:-mt-30 lg:pb-26 lg:pt-54">
    <div id="how-it-works" class="relative mx-auto w-[calc(100%-2.5rem)] max-w-310 max-lg:max-w-107.5 md:w-[calc(100%-4rem)]">
      <div class="flex flex-col gap-3 lg:gap-3.5 lg:pr-20">
        <h2 class="text-[1.875rem] font-semibold leading-[1.12] tracking-[-.03em] text-balance lg:text-[2.875rem]">{{ t('home.story.title') }}</h2>
        <p v-if="props.yours" class="text-white/80">{{ t('home.story.yours') }}</p>
      </div>

      <div class="flex flex-col lg:mt-14 lg:flex-row-reverse lg:items-center lg:justify-between lg:gap-10 min-[1180px]:gap-18">
        <!-- A picture of what the text beside it says. -->
        <div ref="stage" aria-hidden="true" data-testid="story-stage" class="mt-6 min-w-0 [container-type:inline-size] lg:mt-0 lg:max-w-160 lg:flex-1">
          <div class="stage relative h-[calc(var(--h)*var(--fit))]">
            <div class="absolute left-1/2 top-0 h-(--h) w-(--w) origin-top text-ink [transform:translateX(-50%)_scale(var(--fit))]">
              <div class="layer" :class="scene !== 1 && 'opacity-0'">
                <div class="absolute left-[25px] top-9 h-[286px] w-[300px] rounded-[22px] bg-white lg:left-[136px] lg:top-[54px] lg:h-[336px] lg:w-[368px]" />
              </div>
              <div class="layer" :class="scene < 3 && 'opacity-0'">
                <div class="absolute left-0 top-0 h-[420px] w-[350px] rounded-[22px] bg-white lg:left-[60px] lg:top-6 lg:h-[476px] lg:w-[520px]" />
              </div>

              <div class="absolute inset-0 z-2">
                <div
                  v-for="(photo, index) in props.photos"
                  :key="index"
                  data-testid="story-card"
                  class="card absolute left-0 top-0 h-[188px] w-[150px] origin-top-left [transform:var(--narrow)] lg:h-[250px] lg:w-[200px] lg:[transform:var(--wide)]"
                  :style="{ '--narrow': NARROW[scene]![index], '--wide': WIDE[scene]![index], '--delay': CARD_DELAY[index] }"
                >
                  <img :src="photo.src" alt="" loading="lazy" draggable="false" class="block size-full rounded-xl bg-line object-cover object-[50%_25%]">
                  <span class="beat absolute bottom-2.5 right-2.5 grid size-12 place-items-center rounded-full border-2 border-white bg-heart text-white" :class="scene !== 2 && 'scale-80 opacity-0'" :style="delay(scene === 2, HEART_DELAY[index]!)">
                    <UiHeartIcon filled class="size-6" />
                  </span>
                </div>
              </div>

              <div class="layer z-3 text-sm leading-[1.4] lg:text-base" :class="scene !== 0 && 'opacity-0'">
                <p class="bubble left-2 top-[150px] bg-white lg:left-5 lg:top-[214px]">{{ t('home.story.chat.first') }}</p>
                <p class="bubble left-[30px] top-[200px] bg-white lg:left-[50px] lg:top-[272px]">{{ t('home.story.chat.second') }}</p>
                <p class="bubble left-[138px] top-[372px] bg-[color-mix(in_srgb,var(--color-brand-soft)_55%,var(--color-brand))] text-white lg:left-[360px] lg:top-[430px]">{{ t('home.story.chat.reply') }}</p>
              </div>

              <div class="layer z-3" :class="scene !== 1 && 'opacity-0'">
                <div class="absolute left-[41px] top-[176px] w-[268px] lg:left-[156px] lg:top-[226px] lg:w-[328px]">
                  <strong class="block text-[17px] font-semibold lg:text-xl">{{ t('home.story.invite.title') }}</strong>
                  <p class="mb-3.5 mt-2 text-sm leading-normal text-muted lg:text-base">{{ t('home.story.invite.body') }}</p>
                  <span class="flex h-11 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-white lg:h-12 lg:text-base">{{ t('home.story.invite.open') }}</span>
                </div>
              </div>

              <div class="layer z-3 text-sm leading-[1.4] lg:text-base" :class="scene !== 2 && 'opacity-0'">
                <p v-for="(photo, index) in props.photos" :key="index" class="absolute top-[250px] w-[111px] rounded-[14px] bg-white p-2.5 lg:top-[338px] lg:w-[200px] lg:px-3.5 lg:py-3" :class="NOTE_PLACE[index]">{{ note(photo) }}</p>
              </div>

              <div class="layer z-3" :class="scene < 3 && 'opacity-0'">
                <strong data-testid="story-list-title" class="absolute left-4 top-[26px] text-lg font-semibold lg:left-[86px] lg:top-[58px] lg:text-[22px]">{{ scene === 4 ? t('home.story.folder') : t('home.story.listTitle', { count: props.photos.length }) }}</strong>
                <div v-for="(photo, index) in props.photos" :key="index" data-testid="story-row" class="absolute left-[94px] right-4 flex h-[83px] items-center justify-between gap-3 lg:left-[186px] lg:right-[86px] lg:h-[95px]" :class="ROW_PLACE[index]">
                  <span class="flex min-w-0 flex-col gap-[3px]">
                    <strong class="text-base font-semibold tabular-nums lg:text-[19px]">{{ filename(photo) }}</strong>
                    <span data-note class="text-sm leading-snug text-muted lg:text-base">{{ note(photo) }}</span>
                  </span>
                  <span class="beat grid size-[34px] flex-none place-items-center rounded-full bg-tint text-brand" :class="scene !== 4 && 'scale-80 opacity-0'" :style="delay(scene === 4, TICK_DELAY[index]!)">
                    <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- On a phone the five bars share one row and one block of text; without scripting it stays a plain list. -->
        <div class="min-w-0 max-lg:relative max-lg:mt-1.5 lg:w-90 lg:flex-none min-[1180px]:w-115">
          <ol class="flex flex-col gap-1.5 compact-story:grid compact-story:grid-cols-5 compact-story:grid-rows-[auto_auto] compact-story:gap-x-1.5 compact-story:gap-y-0 max-lg:mt-4">
            <li v-for="(key, index) in SCENES" :key="key" class="relative compact-story:pointer-events-none compact-story:col-span-full compact-story:row-span-2 compact-story:row-start-1 compact-story:grid compact-story:grid-cols-subgrid compact-story:grid-rows-subgrid">
              <button
                type="button"
                class="absolute inset-0 flex items-start rounded-sm focus-visible:outline-white compact-story:pointer-events-auto compact-story:static compact-story:row-start-1 compact-story:h-11 compact-story:items-center noscript:hidden"
                :class="COLUMN[index]"
                :aria-label="t('home.story.step', { number: index + 1, title: t(`home.story.scenes.${key}.title`) })"
                :aria-current="scene === index ? 'step' : undefined"
                @click="choose(index)"
              >
                <span aria-hidden="true" class="block h-[3px] w-full overflow-hidden rounded-sm bg-white/20">
                  <span v-if="scene === index" :key="String(running)" class="block h-full origin-left bg-white" :class="running && 'motion-safe:animate-story-bar'" />
                </span>
              </button>
              <div class="relative pb-4.5 pt-4.75 compact-story:col-span-full compact-story:row-start-2 compact-story:pb-2 compact-story:pr-16 compact-story:pt-0" :class="[scene === index ? 'text-white' : 'text-white/70 compact-story:opacity-0', 'pointer-events-none']">
                <h3 class="mb-1.5 text-[1.3125rem] font-semibold leading-tight tracking-[-.015em] compact-story:text-[1.375rem]">{{ t(`home.story.scenes.${key}.title`) }}</h3>
                <p class="leading-normal text-white/80 compact-story:leading-[1.55]">{{ t(`home.story.scenes.${key}.body`) }}</p>
              </div>
            </li>
          </ol>
          <button
            type="button"
            class="focus-ring absolute right-0 top-15 grid size-12 place-items-center rounded-full border border-white/40 focus-visible:outline-white lg:top-0 noscript:hidden"
            :aria-label="t(playing ? 'home.story.pause' : 'home.story.play')"
            @click="playing = !playing"
          >
            <svg aria-hidden="true" viewBox="0 0 20 20" class="size-5" fill="currentColor">
              <path v-if="playing" d="M5.5 4h3v12h-3zM11.5 4h3v12h-3z" />
              <path v-else d="M6 4l10 6-10 6z" />
            </svg>
          </button>
          <NuxtLink :to="localePath('/tools/file-filter')" class="focus-ring inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline-white">{{ t('home.story.filterLink') }}</NuxtLink>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.stage {
  --w: 350px;
  --h: 430px;
  /* A unitless "available ÷ designed width", so the drawing keeps its proportions on narrow screens. */
  --fit: min(1, tan(atan2(100cqw, var(--w))));
}
@media (min-width: 64rem) {
  .stage { --w: 640px; --h: 520px; }
}
.layer { position: absolute; inset: 0; }
.bubble { position: absolute; max-width: 250px; border-radius: 18px; padding: 9px 14px; }
@media (min-width: 64rem) {
  .bubble { max-width: 330px; padding: 12px 18px; }
}
@media (prefers-reduced-motion: no-preference) {
  .card { transition: transform 760ms cubic-bezier(.77, 0, .175, 1) var(--delay); }
  .layer { transition: opacity 320ms ease; }
  .beat { transition: transform 260ms cubic-bezier(.23, 1, .32, 1), scale 260ms cubic-bezier(.23, 1, .32, 1), opacity 200ms ease; transition-delay: var(--delay); }
}
</style>
