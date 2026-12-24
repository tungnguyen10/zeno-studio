<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { readLocaleCookie } from '~/lib/locale-cookie'
import { LOCALE_SUGGESTIONS, isLocalizedPath, matchLocale, splitLocalePath } from '~~/shared/i18n/locale'

const DISMISSED_KEY = 'zeno-lang-suggestion'

const { t } = useI18n()
const nuxtApp = useNuxtApp()
const route = useRoute()
const { locale, enabled, setLocale } = useAppLocale()
// Decided in the browser only, so the server never renders it and hydration always matches.
const ready = ref(false)
const failed = ref(false)

onMounted(() => {
  try {
    ready.value = !localStorage.getItem(DISMISSED_KEY)
  } catch {
    ready.value = true
  }
})

const suggested = computed(() => {
  const current = locale.value
  if (!ready.value || !isLocalizedPath(route.path)) return null
  const saved = nuxtApp.runWithContext(() => readLocaleCookie('/'))
  const preferred = enabled.find(value => value === saved) ?? matchLocale(navigator.languages, enabled)
  return preferred === current ? null : preferred
})

// The file filter keeps its copy button in a bar at the bottom, so the offer sits under the header there,
// in a layer between that bar (10) and the header (20), whose language menu must open over it.
const belowHeader = computed(() => splitLocalePath(route.path).path === '/tools/file-filter')

async function accept() {
  failed.value = false
  try {
    await setLocale(suggested.value!)
  } catch {
    failed.value = true
  }
}

function dismiss() {
  ready.value = false
  try {
    localStorage.setItem(DISMISSED_KEY, 'dismissed')
  } catch { /* Blocked storage: it stays hidden until the next load. */ }
}
</script>

<template>
  <aside
    v-if="suggested"
    :lang="suggested"
    :aria-label="LOCALE_SUGGESTIONS[suggested].text"
    class="fixed inset-x-0 px-3"
    :class="belowHeader ? 'top-18 z-15' : 'bottom-0 z-40 pb-[max(0.75rem,env(safe-area-inset-bottom))]'"
  >
    <div class="mx-auto max-w-md rounded-2xl border border-line-strong bg-white p-3 shadow-xl">
      <div class="flex items-start gap-2">
        <p class="min-w-0 flex-1 py-2.5 text-sm font-semibold text-pretty text-ink">{{ LOCALE_SUGGESTIONS[suggested].text }}</p>
        <button type="button" :aria-label="LOCALE_SUGGESTIONS[suggested].dismiss" class="focus-ring grid size-11 shrink-0 place-items-center rounded-full text-xl text-muted hover:bg-tint" @click="dismiss">
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <UiButton block @click="accept">{{ LOCALE_SUGGESTIONS[suggested].accept }}</UiButton>
      <UiNotice v-if="failed" tone="error" :lang="locale" class="mt-2">{{ t('common.language.failed') }}</UiNotice>
    </div>
  </aside>
</template>
