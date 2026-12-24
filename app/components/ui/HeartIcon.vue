<script setup lang="ts">
const { filled = true } = defineProps<{ filled?: boolean }>()
</script>

<template>
  <!-- Both states draw one path, so switching between them never changes the shape. -->
  <svg aria-hidden="true" viewBox="0 0 20 20" :fill="filled ? 'currentColor' : 'none'" :stroke="filled ? 'none' : 'currentColor'" stroke-width="1.8" stroke-linejoin="round">
    <path d="M10 17.3 8.8 16.2C4.6 12.4 2 10 2 7.1 2 4.7 3.9 2.8 6.3 2.8c1.4 0 2.7.6 3.7 1.7 1-1.1 2.3-1.7 3.7-1.7C16.1 2.8 18 4.7 18 7.1c0 2.9-2.6 5.3-6.8 9.1L10 17.3Z" />
  </svg>
</template>
