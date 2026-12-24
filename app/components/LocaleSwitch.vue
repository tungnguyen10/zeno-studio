<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { LOCALE_LABELS, type Locale } from '~~/shared/i18n/locale'

/** `compact` leaves only the flag on the button. */
defineProps<{ compact?: boolean }>()

const { t } = useI18n()
const { locale, enabled, setLocale } = useAppLocale()
// The order of the approved design, whichever language is the default.
const order = (['vi', 'en', 'ja'] as const).filter(value => enabled.includes(value))
const items = computed(() => order.map(value => ({ key: value, label: LOCALE_LABELS[value], lang: value, checked: value === locale.value })))
const failed = ref(false)

// The current language is passed on too: choosing it drops one that is still loading.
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
    <UiMenu
      anchored
      :label="`${t('common.language.label')}: ${LOCALE_LABELS[locale]}`"
      :menu-label="t('common.language.label')"
      :items="items"
      trigger-class="focus-ring inline-flex min-h-11 min-w-11 items-center gap-2 rounded-full px-2 text-sm font-medium text-ink transition-colors hover:bg-tint max-[359px]:gap-1.5 max-[359px]:px-1 sm:px-3"
      @select="change"
    >
      <template #trigger="{ open }">
        <FlagIcon :locale="locale" />
        <span data-language-name :lang="locale" :class="compact && 'hidden'">{{ LOCALE_LABELS[locale] }}</span>
        <svg viewBox="0 0 20 20" class="size-3.5 shrink-0 text-muted transition-transform motion-reduce:transition-none" :class="open ? 'rotate-180' : ''" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8l5 5 5-5" /></svg>
      </template>
      <template #item="{ item }">
        <FlagIcon :locale="item.key" />
        <span class="flex-1">{{ item.label }}</span>
        <svg v-if="item.checked" viewBox="0 0 20 20" class="size-4.5 shrink-0 text-brand" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10.5l4 4 8-9" /></svg>
      </template>
    </UiMenu>
    <UiNotice v-if="failed" tone="error" class="mt-2 max-w-64">{{ t('common.language.failed') }}</UiNotice>
  </div>
</template>
