<script setup lang="ts">
import { ref, watch } from 'vue'

const props = withDefaults(defineProps<{
  link: string
  label?: string
  copyLabel?: string
  // Result of the last copy. Pass an empty string up front so the live region exists before it changes.
  message?: string
  // The clipboard was blocked: show the whole link and select it for copying by hand.
  manual?: boolean
  // Spell out "Sao chép" next to the icon; `copyLabel` stays the accessible name.
  showCopyText?: boolean
}>(), { label: 'Link khách hàng', copyLabel: 'Sao chép lại link', message: undefined, manual: false })
defineEmits<{ copy: [] }>()

const anchor = ref<HTMLAnchorElement>()
watch(() => props.manual, manual => {
  if (manual && anchor.value) window.getSelection()?.selectAllChildren(anchor.value)
}, { flush: 'post' })
</script>

<template>
  <div class="w-full min-w-0">
    <p class="mb-1 text-xs font-semibold text-muted">{{ label }}</p>
    <div class="flex w-full min-w-0 items-center gap-1 rounded-xl border border-line bg-tint py-1 pl-3 pr-1 text-sm">
      <a ref="anchor" :href="link" target="_blank" rel="noopener noreferrer" :title="link" translate="no" class="focus-ring min-w-0 flex-1 rounded py-2 text-muted underline-offset-4 hover:text-brand hover:underline" :class="manual ? 'break-all' : 'truncate'">{{ link }}</a>
      <button type="button" :aria-label="copyLabel" :title="copyLabel" class="focus-ring inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg font-semibold text-brand hover:bg-white" :class="showCopyText ? 'px-3' : ''" @click="$emit('copy')">
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" class="size-4"><rect x="7" y="7" width="9" height="9" rx="2" /><path d="M13 7V5.5A1.5 1.5 0 0 0 11.5 4h-6A1.5 1.5 0 0 0 4 5.5v6A1.5 1.5 0 0 0 5.5 13H7" /></svg>
        <span v-if="showCopyText">Sao chép</span>
      </button>
    </div>
    <p v-if="message !== undefined" role="status" class="text-sm text-pretty" :class="[message ? 'mt-2' : '', manual ? 'text-danger' : 'text-brand']">{{ message }}</p>
  </div>
</template>
