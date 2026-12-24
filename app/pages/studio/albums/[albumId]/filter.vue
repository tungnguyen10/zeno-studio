<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { FileMatchCounts, FilterManifest } from '~~/app/composables/useLocalPhotoFilter'

const route = useRoute()
const albumId = String(route.params.albumId)
const studioId = typeof route.query.studio === 'string' ? route.query.studio : ''
const versionId = typeof route.query.version === 'string' ? route.query.version : ''
const apiRoot = `/api/studio/${studioId}/albums/${albumId}`
const reportMatch = (counts: FileMatchCounts) => $fetch(`${apiRoot}/file-match`, { method: 'POST', body: counts }).then(() => {})
const { data: manifest, error, status } = useFetch<FilterManifest>(`${apiRoot}/selections/${versionId}/filter-manifest`, { server: false })
const { errorText } = useErrorText()
const { t } = useI18n()
useSeoMeta({ title: () => t('filter.page.albumDocumentTitle') })
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <header class="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur"><div class="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6 lg:px-8"><NuxtLink :to="`/studio/albums/${albumId}/results?studio=${studioId}`" class="focus-ring -ml-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 font-semibold text-brand hover:bg-tint">← {{ t('filter.page.back') }}</NuxtLink></div></header>
    <main class="mx-auto max-w-6xl px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader :title="t('filter.page.albumTitle')" />
      <ClientOnly>
        <p v-if="status === 'pending'" class="mt-6 text-muted" role="status">{{ t('filter.page.loading') }}</p>
        <UiNotice v-else-if="error" tone="error" class="mt-6">{{ errorText(error, 'loadResults') }}</UiNotice>
        <LocalFilterPanel v-else-if="manifest" mode="album" :manifest="manifest" :report-match="reportMatch" :storage-key="`album:${albumId}`" />
        <template #fallback><p class="mt-6 text-muted" role="status">{{ t('filter.page.loading') }}</p></template>
      </ClientOnly>
    </main>
  </div>
</template>
