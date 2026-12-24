<script setup lang="ts">
import { ref } from 'vue'
import { driveGridSrc, driveGridSrcset } from '~/lib/drive-image'
import type { ResultItem } from '~/lib/album-results'

defineProps<{ item: ResultItem }>()
const failed = ref(false)
</script>

<template>
  <div class="flex min-w-0 items-start gap-3.5 sm:gap-6">
    <div class="h-27.5 w-22 shrink-0 overflow-hidden rounded-[5px] bg-tint sm:h-37.5 sm:w-30">
      <img
        v-if="!failed"
        :src="driveGridSrc(item.sourceFileId, item.width, item.height)"
        :srcset="driveGridSrcset(item.sourceFileId, item.width, item.height)"
        sizes="(min-width: 640px) 120px, 88px"
        alt=""
        loading="lazy"
        width="120"
        height="150"
        class="size-full object-cover"
        @error="failed = true"
      >
    </div>
    <div class="min-w-0 flex-1 space-y-2">
      <p v-for="(note, index) in item.notes" :key="index" class="max-w-[60ch] whitespace-pre-line break-words text-base leading-normal sm:text-lg">{{ note.text }}</p>
      <h2 class="break-all text-sm text-muted" translate="no">{{ item.filename }}</h2>
    </div>
  </div>
</template>
