<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { driveThumbnailUrl } from '~/lib/drive-image'
import { canFinalizeSelection, type SelectionLimit } from '~~/shared/domain/selection'

const props = defineProps<{
  title: string
  count: number
  limit: SelectionLimit
  /** Chosen photos the page has already loaded; only the first six are shown. */
  photos: { id: string; sourceFileId: string }[]
  busy: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [] }>()
const { t } = useI18n()

const shown = computed(() => props.photos.slice(0, 6))
const allowed = computed(() => canFinalizeSelection(props.limit, props.count))
const rule = computed(() => {
  const limit = props.limit
  if (limit.kind === 'unlimited') return ''
  if (limit.kind === 'range') return t('studio.album.limitRange', { min: limit.min, max: limit.max })
  const key = limit.kind === 'maximum' ? 'limitMaximum' : limit.kind === 'minimum' ? 'limitMinimum' : 'limitExact'
  return t(`studio.album.${key}`, { count: limit.count })
})
const summary = computed(() => {
  const limit = props.limit
  if (limit.kind === 'unlimited') return t('studio.finalize.selected', { count: props.count }, props.count)
  // "limit 50" reads better than the whole rule for the usual kind of limit.
  const value = limit.kind === 'maximum' ? t('studio.album.limitMaximumShort', { count: limit.count }) : rule.value
  return t('studio.finalize.selectedLimit', { count: props.count, limit: value }, props.count)
})
</script>

<template>
  <UiModal v-model:open="open" :title="t('studio.finalize.title', { title })" :persistent="busy">
    <div class="space-y-3.5">
      <div v-if="shown.length" aria-hidden="true" class="grid grid-cols-7 gap-1">
        <span v-for="photo in shown" :key="photo.id" class="h-16 overflow-hidden rounded bg-tint">
          <img :src="driveThumbnailUrl(photo.sourceFileId, 'w', 160)" alt="" class="size-full object-cover" @error="($event.target as HTMLImageElement).hidden = true">
        </span>
        <span v-if="count > shown.length" class="grid h-16 place-items-center rounded bg-tint text-[15px] font-bold tabular-nums text-brand">+{{ count - shown.length }}</span>
      </div>
      <p class="font-semibold">{{ summary }}</p>
      <UiNotice v-if="!allowed" tone="warn">{{ t('studio.finalize.blocked', { rule }) }}</UiNotice>
      <p class="text-[15px] leading-relaxed text-muted">{{ t('studio.finalize.warning') }}</p>
      <div class="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
        <UiButton variant="secondary" class="min-h-12.5" :disabled="busy" @click="open = false">{{ t('studio.finalize.cancel') }}</UiButton>
        <UiButton class="min-h-12.5" :loading="busy" :disabled="!allowed" @click="emit('confirm')">{{ busy ? t('studio.album.finalizing') : t('studio.album.finalize', count) }}</UiButton>
      </div>
    </div>
  </UiModal>
</template>
