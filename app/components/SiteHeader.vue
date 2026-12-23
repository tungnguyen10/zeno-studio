<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { pageContainerClass, type PageWidth } from '~/lib/page-container'

const props = withDefaults(defineProps<{ width?: PageWidth }>(), { width: '7xl' })

const containerClass = pageContainerClass[props.width]
const { t } = useI18n()
const { enabled, localePath } = useAppLocale()
</script>

<template>
  <header class="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur">
    <div class="mx-auto flex h-16 items-center justify-between gap-3" :class="containerClass">
      <NuxtLink :to="localePath('/')" :aria-label="t('common.header.home')" class="focus-ring -ml-1 flex min-h-11 shrink-0 items-center rounded-lg px-1 text-ink">
        <BrandLogo />
      </NuxtLink>
      <div v-if="$slots.default || enabled.length > 1" class="flex min-w-0 items-center gap-2 text-sm font-medium sm:gap-3">
        <slot />
        <LocaleSwitch class="hidden sm:block" />
      </div>
    </div>
  </header>
</template>
