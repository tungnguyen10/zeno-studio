<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { LOCALE_LABELS, type Locale } from '~~/shared/i18n/locale'

const { t } = useI18n()
const { locale, enabled, setLocale } = useAppLocale()
const options = enabled.map(value => ({ value, label: LOCALE_LABELS[value] }))
const failed = ref(false)

async function change(next: Locale) {
  failed.value = false
  try {
    await setLocale(next)
  } catch {
    failed.value = true
  }
}
</script>

<template>
  <div v-if="enabled.length > 1">
    <UiSelect :model-value="locale" :label="t('common.language.label')" :options="options" class="w-36" @update:model-value="change" />
    <UiNotice v-if="failed" tone="error" class="mt-2 max-w-64">{{ t('common.language.failed') }}</UiNotice>
  </div>
</template>
