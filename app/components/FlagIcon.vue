<script setup lang="ts">
import type { Locale } from '~~/shared/i18n/locale'

defineProps<{ locale: Locale }>()
</script>

<template>
  <svg width="24" height="16" viewBox="0 0 24 16" aria-hidden="true" class="block shrink-0 rounded-[3px] ring-1 ring-ink/15">
    <template v-if="locale === 'vi'">
      <rect width="24" height="16" fill="#da251d" />
      <path d="M12 3.2l1.13 3.25 3.43.07-2.74 2.07 1 3.29L12 9.9l-2.82 1.98 1-3.29-2.74-2.07 3.43-.07z" fill="#ff0" />
    </template>
    <template v-else-if="locale === 'en'">
      <rect width="24" height="16" fill="#012169" />
      <path d="M0 0l24 16M24 0L0 16" stroke="#fff" stroke-width="3.2" />
      <path d="M0 0l24 16M24 0L0 16" stroke="#c8102e" stroke-width="1.2" />
      <path d="M12 0v16M0 8h24" stroke="#fff" stroke-width="5.2" />
      <path d="M12 0v16M0 8h24" stroke="#c8102e" stroke-width="3" />
    </template>
    <template v-else>
      <rect width="24" height="16" fill="#fff" />
      <circle cx="12" cy="8" r="4.8" fill="#bc002d" />
    </template>
  </svg>
</template>
