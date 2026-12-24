<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineProps<{ downloadable: boolean }>()
const emit = defineEmits<{ download: [] }>()
const { t } = useI18n()
const { localePath } = useAppLocale()
</script>

<template>
  <!-- Wraps when large text leaves no room for the language and download controls beside the logo. -->
  <header class="flex flex-wrap items-center justify-between gap-x-3 pl-4 pr-2.5 pt-[max(.5rem,env(safe-area-inset-top))] sm:pl-8 sm:pr-6">
    <NuxtLink :to="localePath('/')" :aria-label="t('common.header.home')" class="focus-ring -ml-1 flex min-h-11 min-w-11 items-center rounded-lg px-1">
      <BrandLogo compact />
    </NuxtLink>
    <div class="ml-auto flex min-w-0 items-center gap-1 text-sm font-medium">
      <!-- Shown on phones too: this page has no footer to hold it. The error notice floats below. -->
      <LocaleSwitch class="relative [&>[role=alert]]:absolute [&>[role=alert]]:right-0 [&>[role=alert]]:top-full [&>[role=alert]]:z-20 [&>[role=alert]]:w-64 [&>[role=alert]]:shadow-lg" />
      <button v-if="downloadable" type="button" class="focus-ring grid size-11 shrink-0 place-items-center rounded-full hover:bg-tint" :aria-label="t('gallery.island.download')" :title="t('gallery.island.download')" @click="emit('download')">
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-[1.3125rem]"><path d="M12 4v11M8 11l4 4 4-4M5 20h14" /></svg>
      </button>
    </div>
  </header>
</template>
