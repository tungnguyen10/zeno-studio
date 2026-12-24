<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = withDefaults(defineProps<{
  link: string
  label?: string
  copyLabel?: string
  // Result of the last copy. Pass an empty string up front so the live region exists before it changes.
  message?: string
  // The clipboard was blocked: show the whole link and select it for copying by hand.
  manual?: boolean
  // A full-width button below the link, with `copyLabel` as its text, in place of the icon beside it.
  stacked?: boolean
}>(), { label: undefined, copyLabel: undefined, message: undefined, manual: false })
defineEmits<{ copy: [] }>()

const { t } = useI18n()
const anchor = ref<HTMLAnchorElement>()
watch(() => props.manual, manual => {
  if (manual && anchor.value) window.getSelection()?.selectAllChildren(anchor.value)
}, { flush: 'post' })
</script>

<template>
  <div class="w-full min-w-0">
    <p class="mb-1 text-xs font-semibold text-muted">{{ label ?? t('share.link.label') }}</p>
    <div class="flex w-full min-w-0 items-center gap-1 rounded-xl border border-line py-1 pl-3 pr-1 text-sm" :class="stacked ? 'bg-white' : 'bg-tint'">
      <a ref="anchor" :href="link" target="_blank" rel="noopener noreferrer" :title="link" translate="no" class="focus-ring min-w-0 flex-1 rounded py-2 text-muted underline-offset-4 hover:text-brand hover:underline" :class="[manual ? 'break-all' : 'truncate', stacked ? 'min-h-10' : '']">{{ link }}</a>
      <button v-if="!stacked" type="button" :aria-label="copyLabel ?? t('share.link.copyAgain')" :title="copyLabel ?? t('share.link.copyAgain')" class="focus-ring inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg font-semibold text-brand hover:bg-white" @click="$emit('copy')">
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" class="size-4"><rect x="7" y="7" width="9" height="9" rx="2" /><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" /></svg>
      </button>
    </div>
    <UiButton v-if="stacked" block class="mt-3" @click="$emit('copy')">
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" class="size-4 shrink-0"><rect x="7" y="7" width="9" height="9" rx="2" /><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" /></svg>
      {{ copyLabel ?? t('share.link.copyAgain') }}
    </UiButton>
    <p v-if="message !== undefined" role="status" class="text-sm text-pretty" :class="[message ? 'mt-2' : '', manual ? 'text-danger' : 'text-brand']">{{ message }}</p>
  </div>
</template>
