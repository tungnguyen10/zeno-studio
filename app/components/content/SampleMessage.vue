<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

defineProps<{ text: string }>()

const { t } = useI18n()
const { feedback, copy } = useLinkCopy()
const message = ref<HTMLElement>()
watch(() => feedback.message.manual, (manual) => {
  if (manual && message.value) window.getSelection()?.selectAllChildren(message.value)
}, { flush: 'post' })
</script>

<template>
  <div class="mt-4 max-w-[68ch] rounded-2xl border border-line bg-white p-4 sm:p-5">
    <p ref="message" class="whitespace-pre-line break-words leading-[1.7]">{{ text }}</p>
    <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-4">
      <UiButton variant="secondary" size="sm" @click="copy(text, 'message')">{{ t('gallery.finish.copy') }}</UiButton>
      <p role="status" class="min-w-0 text-sm text-muted">{{ feedback.message.manual ? feedback.message.message : feedback.message.message && t('share.feedback.messageOnlyCopied') }}</p>
    </div>
  </div>
</template>
