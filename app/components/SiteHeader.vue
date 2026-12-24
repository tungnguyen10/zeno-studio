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
    <div class="mx-auto flex h-16 items-center justify-between gap-2 sm:gap-3" :class="[containerClass, $slots.nav && 'sm:h-18']">
      <NuxtLink :to="localePath('/')" :aria-label="t('common.header.home')" class="focus-ring -ml-1 flex min-h-11 shrink-0 items-center rounded-lg px-1 text-ink">
        <BrandLogo class="max-[359px]:h-7" />
      </NuxtLink>
      <slot name="nav" />
      <div v-if="$slots.default || $slots.end || enabled.length > 1" class="flex min-w-0 items-center gap-2 text-sm font-medium sm:gap-3">
        <slot />
        <!-- The row has a fixed height, so the error notice floats below the header instead of pushing the switch off screen. -->
        <LocaleSwitch compact class="sm:relative sm:[&_[data-language-name]]:inline [&>[role=alert]]:fixed [&>[role=alert]]:inset-x-4 [&>[role=alert]]:top-full [&>[role=alert]]:shadow-lg sm:[&>[role=alert]]:absolute sm:[&>[role=alert]]:left-auto sm:[&>[role=alert]]:right-0 sm:[&>[role=alert]]:w-64" />
        <slot name="end" />
      </div>
    </div>
  </header>
</template>
