<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DEMO_PHOTOS } from '~/lib/homepage-demo/photos'

// The last call to create, under a strip of the sample photos with the visitor's hearts on them.
const props = defineProps<{ ids: readonly string[] }>()

const { t } = useI18n()
const { localePath } = useAppLocale()

const STRIP = DEMO_PHOTOS.slice(0, 6)
const DELAY = ['delay-200', 'delay-[310ms]', 'delay-[420ms]', 'delay-[530ms]', 'delay-[640ms]', 'delay-[750ms]']

const seen = ref(false)
const strip = ref<HTMLElement>()
let observer: IntersectionObserver | undefined

onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { seen.value = true; return }
  observer = new IntersectionObserver((entries) => {
    if (!entries.some(entry => entry.isIntersecting)) return
    seen.value = true
    observer!.disconnect()
  }, { threshold: 0.25 })
  observer.observe(strip.value!)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <section aria-labelledby="closing-title">
    <div ref="strip" aria-hidden="true" class="flex gap-[3px]">
      <div v-for="(photo, index) in STRIP" :key="photo.id" :data-strip="photo.id" class="relative h-32.5 min-w-0 flex-1 bg-line lg:h-62.5" :class="index > 3 && 'max-md:hidden'">
        <img :src="photo.src" :width="photo.width" :height="photo.height" alt="" loading="lazy" draggable="false" class="block size-full object-cover">
        <span
          data-testid="strip-heart"
          :data-on="seen && props.ids.includes(photo.id)"
          class="absolute bottom-2 right-2 grid size-8 place-items-center rounded-full border-2 border-white bg-heart text-white motion-safe:transition-[opacity,scale] motion-safe:duration-260 lg:size-11"
          :class="[DELAY[index], !(seen && props.ids.includes(photo.id)) && 'scale-80 opacity-0']"
        >
          <UiHeartIcon filled class="size-4 lg:size-6" />
        </span>
      </div>
    </div>
    <div class="bg-brand text-white">
      <div class="mx-auto flex w-[calc(100%-2.5rem)] max-w-310 flex-col gap-5.5 pb-13 pt-11 md:w-[calc(100%-4rem)] lg:flex-row lg:items-center lg:justify-between lg:gap-12 lg:py-18">
        <div class="flex min-w-0 flex-col gap-3">
          <h2 id="closing-title" class="[&:lang(ja)]:[word-break:auto-phrase] text-[1.875rem] font-semibold leading-[1.12] tracking-[-.03em] text-balance lg:text-[2.875rem]">{{ t('home.closing.title') }}</h2>
          <p class="max-w-[54ch] leading-[1.6] text-white/85 lg:text-lg">{{ t('home.closing.body') }}</p>
        </div>
        <NuxtLink :to="localePath('/create')" class="inline-flex min-h-14 flex-none items-center justify-center rounded-[0.875rem] bg-white px-8 text-[1.0625rem] font-semibold text-brand transition-colors hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">{{ t('home.closing.cta') }}</NuxtLink>
      </div>
    </div>
  </section>
</template>
