<script setup lang="ts">
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { trackAnalyticsEvent } from '~/lib/analytics-events'
import { onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { authClient } from '~/lib/auth-client'
import type { Failure } from '~/lib/error-code'

const { localePath } = useAppLocale()
const route = useRoute()
const albumId = String(route.params.albumId)
const apiRoot = `/api/guest/albums/${albumId}`
const ready = ref(false)
const analytics = ref<AnalyticsIdentity>()
const albumTitle = ref('')
const busy = ref(false)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
const issued = ref(false)
const customerLink = ref('')
const adminLink = ref('')
const { feedback, copy } = useLinkCopy()
const { t } = useI18n()
useSeoMeta({ title: () => t('create.admin.pageTitle') })

onMounted(async () => {
  try {
    const token = /^#admin-([A-Za-z0-9_-]{43})$/.exec(location.hash)?.[1]
    if (token) {
      await $fetch(`${apiRoot}/access`, { method: 'POST', body: { token } })
      adminLink.value = `${location.origin}${route.path}#admin-${token}`
      history.replaceState(history.state, '', `${location.pathname}${location.search}`)
    }
    const album = await $fetch<{ title: string; analytics?: AnalyticsIdentity }>(apiRoot)
    analytics.value = album.analytics
    albumTitle.value = album.title
    ready.value = true
  } catch (cause) { error.value = { cause, action: 'loadAlbum' } }
})

async function share() {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    const result = await $fetch<{ customerToken: string }>(`${apiRoot}/share`, { method: 'POST' })
    customerLink.value = `${location.origin}/album/${albumId}?token=${result.customerToken}`
    issued.value = true
  } catch (cause) { error.value = { cause, action: 'generic' } }
  finally { busy.value = false }
}

function reportShare(content: 'link' | 'message', via: 'clipboard' | 'system') {
  const how = via === 'system'
    ? { share_method: 'native', share_channel: 'system_sheet' } as const
    : { share_method: 'clipboard', share_channel: 'copy_link' } as const
  trackAnalyticsEvent({ name: 'album_shared', analytics: analytics.value, actor_type: 'guest_admin', screen_name: 'album_manage', share_content: content, ...how })
}

async function claim() {
  if (busy.value) return
  busy.value = true
  error.value = null
  try {
    const session = await authClient.getSession()
    if (!session.data?.user) {
      await navigateTo(`/studio?next=${encodeURIComponent(route.path)}`)
      return
    }
    let studios = (await $fetch<{ studios: Array<{ id: string; role: string }> }>('/api/studio')).studios
    let owned = studios.find(studio => studio.role === 'owner')
    if (!owned) {
      owned = (await $fetch<{ studio: { id: string; role: string } }>('/api/studio/bootstrap', { method: 'POST' })).studio
    }
    const claimed = await $fetch<{ studioId: string }>(`${apiRoot}/claim`, { method: 'POST', body: { studioId: owned.id } })
    await navigateTo(`/studio/albums/${albumId}?studio=${claimed.studioId}`)
  } catch (cause) { error.value = { cause, action: 'generic' } }
  finally { busy.value = false }
}
</script>

<template>
  <div class="bg-canvas text-ink">
    <section class="mx-auto max-w-6xl px-4 pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader :title="t('create.admin.title')" :description="t('create.admin.description')" />
      <div v-if="!ready && !error" role="status" aria-busy="true" :aria-label="t('create.admin.checking')" class="surface mt-5 p-4 sm:mt-6 sm:p-5">
        <UiSkeleton class="h-4 w-full max-w-lg" />
        <UiSkeleton class="mt-2 h-4 w-2/3" />
        <div class="mt-4 flex flex-wrap gap-3">
          <UiSkeleton class="h-11 w-44 rounded-full" />
          <UiSkeleton class="h-11 w-52 rounded-full" />
        </div>
        <span class="sr-only">{{ t('create.admin.checking') }}…</span>
      </div>
      <UiNotice v-if="error" tone="error" class="mt-5">{{ failureText(error) }}</UiNotice>
      <div v-if="ready" class="surface mt-5 p-4 sm:mt-6 sm:p-5">
        <p class="text-sm text-pretty text-muted">{{ t('create.admin.hint') }}</p>
        <div class="mt-4 grid gap-2 sm:flex sm:flex-wrap sm:gap-3">
          <UiButton :disabled="busy" @click="share">{{ t('create.admin.newLink') }}</UiButton>
          <UiButton variant="secondary" :disabled="busy" @click="claim">{{ t('create.admin.claim') }}</UiButton>
        </div>
        <p v-if="issued" role="status" class="mt-4 text-sm text-brand">{{ t('create.admin.issued') }}</p>
        <div v-if="adminLink" class="mt-4 rounded-xl border border-warn-line bg-warn-soft p-4">
          <h2 class="font-semibold">{{ t('create.admin.saveHeading') }}</h2><p class="mt-1 text-sm text-pretty">{{ t('create.admin.saveHint') }}</p>
          <StudioAlbumShareLink :link="adminLink" :label="t('create.result.adminLabel')" :copy-label="t('create.result.adminCopy')" stacked :message="feedback.admin.message" :manual="feedback.admin.manual" class="mt-3" @copy="copy(adminLink, 'admin')" />
        </div>
        <div v-if="customerLink" class="mt-4 rounded-xl border border-line p-4">
          <h2 class="font-semibold">{{ t('create.result.customerHeading') }}</h2>
          <AlbumShareMessage :album-title="albumTitle" :link="customerLink" class="mt-3" @shared="reportShare" />
        </div>
      </div>
    </section>
    <AlbumWorkspace v-if="ready" :api-root="apiRoot" :back-to="localePath('/')" :results-to="`/guest/albums/${albumId}/results`" />
  </div>
</template>
