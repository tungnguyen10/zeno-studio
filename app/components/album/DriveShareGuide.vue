<script setup lang="ts">
import { I18nT, useI18n } from 'vue-i18n'

defineProps<{ open?: boolean; afterCreate?: string }>()

const { t } = useI18n()
const STEPS = ['open', 'access', 'copy']
</script>

<template>
  <details class="group rounded-2xl border border-line bg-canvas px-4 text-sm" :open="open">
    <summary class="focus-ring -mx-2 flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-2 font-semibold text-brand [&::-webkit-details-marker]:hidden">
      <span>{{ t('create.guide.title') }}</span>
      <span aria-hidden="true" class="text-muted transition-transform group-open:rotate-180">▾</span>
    </summary>
    <div class="pb-4">
      <ol class="space-y-2">
        <li v-for="(step, index) in STEPS" :key="step" class="flex gap-3 text-pretty">
          <span aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-full bg-tint text-xs font-bold text-brand tabular-nums">{{ index + 1 }}</span>
          <span class="pt-0.5">{{ t(`create.guide.${step}`) }}</span>
        </li>
      </ol>
      <ul class="mt-3 list-disc space-y-1 pl-5 text-pretty text-muted marker:text-brand-soft">
        <I18nT keypath="create.guide.linkShape" tag="li" scope="global">
          <template #example><code translate="no" class="break-all font-mono text-ink">drive.google.com/drive/folders/…</code></template>
        </I18nT>
        <li>{{ t('create.guide.directPhotos') }}</li>
        <li>{{ t('create.guide.originals') }}</li>
        <li>{{ t('create.guide.expiry') }}</li>
        <li v-if="afterCreate">{{ afterCreate }}</li>
      </ul>
    </div>
  </details>
</template>
