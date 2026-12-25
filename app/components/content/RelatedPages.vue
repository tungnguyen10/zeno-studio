<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ContentLink } from '~~/i18n/content/types'

defineProps<{ pages: ContentLink[] }>()

const { t } = useI18n()
const { localePath } = useAppLocale()
</script>

<template>
  <aside v-if="pages.length" aria-labelledby="related">
    <h2 id="related" class="text-xl font-semibold tracking-[-.015em]">{{ t('content.related') }}</h2>
    <ul class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <li v-for="page in pages" :key="page.path" class="min-w-0">
        <NuxtLink :to="localePath(page.path)" class="focus-ring block h-full rounded-2xl border border-line bg-white p-4 transition-colors hover:border-brand sm:p-5">
          <span class="font-semibold text-brand">{{ page.link }}</span>
          <span class="mt-1 block text-sm leading-[1.6] text-pretty text-muted">{{ page.description }}</span>
        </NuxtLink>
      </li>
    </ul>
  </aside>
</template>
