<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ platform: 'android' | 'ios'; app: string; link: string }>()
defineEmits<{ continue: []; retry: [] }>()
// LINE has its own menu entry for leaving the app.
const step = computed(() => props.app === 'LINE' ? 'line' : props.platform)

const { t } = useI18n()
const copyState = ref<'idle' | 'copied' | 'failed'>('idle')

async function copyLink() {
  try {
    await navigator.clipboard.writeText(props.link)
    copyState.value = 'copied'
  } catch { copyState.value = 'failed' }
}
</script>

<template>
  <section class="surface mx-auto max-w-md p-5 shadow-sm sm:p-6" aria-labelledby="in-app-title">
    <h1 id="in-app-title" class="text-xl font-semibold tracking-tight text-balance">{{ t('gallery.inApp.title') }}</h1>
    <p class="mt-2 text-sm leading-6 text-muted">{{ t('gallery.inApp.body', { app }) }}</p>
    <ol class="mt-4 space-y-2 text-sm leading-6">
      <li>
        1. <i18n-t keypath="gallery.inApp.tapMenu" scope="global">
          <template #menu><strong :aria-label="t('gallery.inApp.dots')">{{ platform === 'ios' ? '⋯' : '⋮' }}</strong></template>
        </i18n-t>
      </li>
      <li>
        2. <i18n-t :keypath="`gallery.inApp.${step}Step`" scope="global">
          <template #action><strong>{{ t(`gallery.inApp.${step}Action`) }}</strong></template>
        </i18n-t>
      </li>
    </ol>
    <div class="mt-5 flex flex-col gap-2">
      <UiButton v-if="platform === 'android'" block @click="$emit('retry')">{{ t('gallery.inApp.retry') }}</UiButton>
      <UiButton :variant="platform === 'android' ? 'secondary' : 'primary'" block @click="copyLink">{{ t(copyState === 'copied' ? 'gallery.inApp.copied' : 'gallery.inApp.copyLink') }}</UiButton>
      <UiButton variant="ghost" block @click="$emit('continue')">{{ t('gallery.inApp.continue') }}</UiButton>
    </div>
    <p v-if="copyState === 'failed'" role="alert" class="mt-3 text-sm text-danger">
      {{ t('gallery.inApp.copyFailed') }}
      <span class="mt-1 block break-all select-all text-ink" translate="no">{{ link }}</span>
    </p>
    <p v-else role="status" :class="copyState === 'copied' ? 'mt-3 text-sm text-brand' : 'sr-only'">{{ copyState === 'copied' ? t('gallery.inApp.copiedHelp') : '' }}</p>
  </section>
</template>
