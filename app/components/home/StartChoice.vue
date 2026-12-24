<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const { localePath } = useAppLocale()

const WAYS = [
  { key: 'quick', points: ['account', 'expiry', 'manage'], page: '/create', primary: true },
  { key: 'studio', points: ['albums', 'members', 'history'], page: '/studio', primary: false },
] as const
</script>

<template>
  <section aria-labelledby="start-title" class="mx-auto w-[calc(100%-2.5rem)] max-w-310 pb-9 pt-14 md:w-[calc(100%-4rem)] lg:pb-10 lg:pt-28">
    <h2 id="start-title" class="text-[1.875rem] font-semibold leading-[1.12] tracking-[-.03em] text-balance lg:text-[2.875rem]">{{ t('home.start.title') }}</h2>
    <div class="mt-7 grid md:grid-cols-2 lg:mt-13">
      <div v-for="way in WAYS" :key="way.key" class="flex min-w-0 flex-col gap-4.5 py-7 max-md:border-t max-md:border-line-strong md:py-2 md:first:pr-8 md:not-first:border-l md:not-first:border-line-strong md:not-first:pl-8 lg:first:pr-14 lg:not-first:pl-14">
        <h3 class="text-[1.375rem] font-semibold tracking-[-.02em] lg:text-[1.75rem]">{{ t(`home.start.${way.key}.title`) }}</h3>
        <p class="max-w-[54ch] leading-[1.6] text-muted lg:text-lg">{{ t(`home.start.${way.key}.body`) }}</p>
        <ul class="flex flex-col gap-2.5">
          <li v-for="point in way.points" :key="point" class="flex gap-3 leading-[1.55] lg:text-[1.0625rem]">
            <svg aria-hidden="true" viewBox="0 0 24 24" class="mt-0.5 size-5 flex-none text-brand" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10" /></svg>
            <span>{{ t(`home.start.${way.key}.${point}`) }}</span>
          </li>
        </ul>
        <!-- Held to the bottom, so the two buttons line up however long the lists are. -->
        <NuxtLink
          :to="way.page === '/create' ? localePath(way.page) : way.page"
          class="focus-ring mt-auto inline-flex min-h-13 items-center justify-center self-start rounded-xl border-[1.5px] px-6.5 font-semibold transition-colors"
          :class="way.primary ? 'border-brand bg-brand text-white hover:bg-brand-dark' : 'border-brand-soft text-ink hover:bg-tint'"
        >{{ t(`home.start.${way.key}.cta`) }}</NuxtLink>
      </div>
    </div>
  </section>
</template>
