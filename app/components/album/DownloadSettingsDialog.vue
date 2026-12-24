<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DownloadSettings } from '~~/shared/domain/download-policy'

defineProps<{ saving: boolean; error?: string }>()
const open = defineModel<boolean>('open', { required: true })
const settings = defineModel<DownloadSettings>('settings', { required: true })
const emit = defineEmits<{ save: [] }>()
const { t } = useI18n()
</script>

<template>
  <UiModal v-model:open="open" :title="t('studio.download.title')" :description="t('studio.download.description')">
    <form class="space-y-4" @submit.prevent="emit('save')">
      <label class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="settings.enabled" type="checkbox" class="size-5 accent-brand"> {{ t('studio.download.enabled') }}</label>
      <fieldset :disabled="!settings.enabled" class="space-y-1 disabled:opacity-60">
        <legend class="mb-1 text-sm font-semibold">{{ t('studio.download.allow') }}</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="settings.allowSingle" type="checkbox" class="size-5 accent-brand"> {{ t('studio.download.single') }}</label>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="settings.allowSelected" type="checkbox" class="size-5 shrink-0 accent-brand"> {{ t('studio.download.selected') }}</label>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="settings.allowAll" type="checkbox" class="size-5 accent-brand"> {{ t('studio.download.all') }}</label>
      </fieldset>
      <div>
        <label for="download-available-when" class="block text-sm font-semibold">{{ t('studio.download.when') }}</label>
        <select id="download-available-when" v-model="settings.availableWhen" :disabled="!settings.enabled" class="focus-ring mt-2 min-h-11 w-full rounded-xl border border-line-strong bg-white px-3 text-sm text-ink">
          <option value="anytime">{{ t('studio.download.anytime') }}</option>
          <option value="after_finalize">{{ t('studio.download.afterFinalize') }}</option>
        </select>
      </div>
      <UiNotice v-if="error" tone="error">{{ error }}</UiNotice>
      <div class="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <UiButton variant="ghost" @click="open = false">{{ t('studio.create.cancel') }}</UiButton>
        <UiButton type="submit" :loading="saving">{{ t(saving ? 'studio.download.saving' : 'studio.download.save') }}</UiButton>
      </div>
    </form>
  </UiModal>
</template>
