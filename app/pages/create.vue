<script setup lang="ts">
import { newAnalyticsAttemptId, trackAnalyticsEvent } from '~/lib/analytics-events'
import { computed, nextTick, onBeforeMount, onMounted, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { photoCountBucket, normalizeAnalyticsError } from '~/lib/analytics-model'
import { errorCodeOf, type Failure } from '~/lib/error-code'
import type { ErrorCode } from '~~/shared/domain/error-codes'
import { publicPage } from '~~/shared/site'
import { withDriveScheme } from '~~/shared/domain/drive-link'
import { formatDate, formatNumber } from '~~/shared/i18n/format'

const title = ref('')
// A link pasted on the homepage arrives in memory, once: it must never be part of an address.
const draft = useDriveLinkDraft()
const folderUrl = ref(withDriveScheme(draft.value))
draft.value = ''
// Added as the text arrives, so the browser's URL check passes however the form is submitted.
watch(folderUrl, value => { folderUrl.value = withDriveScheme(value) })
const expiresInDays = ref<15 | 30>(15)
const { t } = useI18n()
const { key: pageKey } = publicPage('/create')
const pageTitle = () => t(`home.pages.${pageKey}.title`)
const pageDescription = () => t(`home.pages.${pageKey}.description`)
useSeoMeta({ title: pageTitle, description: pageDescription, ogTitle: pageTitle, ogDescription: pageDescription })
const durationOptions = computed(() => ([15, 30] as const).map(days => ({ value: days, label: t('create.form.days', { count: days }) })))
const limited = ref(false)
const unlimited = computed({ get: () => !limited.value, set: value => { limited.value = !value } })
const maxCount = ref(30)
const busy = ref(false)
const hydrated = ref(false)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
// Failures that are about the pasted folder are explained under its field; the rest stay above the button.
const FOLDER_ERRORS: ReadonlyArray<ErrorCode | null> = ['drive.linkInvalid', 'drive.noAccess', 'drive.empty', 'drive.tooManyPhotos']
const errorCode = computed(() => error.value && errorCodeOf(error.value.cause))
const folderError = computed(() => FOLDER_ERRORS.includes(errorCode.value))
// An empty listing may also mean the folder is not shared, so both cases show the steps.
const showSharingSteps = computed(() => errorCode.value === 'drive.noAccess' || errorCode.value === 'drive.empty')
const folderId = useId()
const folderErrorId = `${folderId}-error`
const { feedback, copy } = useLinkCopy()
const customerLink = ref('')
const adminLink = ref('')
const createdTitle = ref('')
const createdPhotos = ref(0)
const createdExpiry = shallowRef(new Date())
const { locale } = useAppLocale()
const createdSummary = computed(() => t('create.result.summary', {
  count: formatNumber(locale.value, createdPhotos.value),
  date: formatDate(locale.value, createdExpiry.value, { day: 'numeric', month: 'long' }),
}, createdPhotos.value))
const createdAnalytics = ref<AnalyticsIdentity>()
const resultSection = ref<HTMLElement>()
// What was typed before the page was interactive is still in the server's fields: keep it.
const nuxtApp = useNuxtApp()
const typed = { title: '', folderUrl: '' }
onBeforeMount(() => {
  if (!nuxtApp.isHydrating) return
  typed.title = document.querySelector<HTMLInputElement>('input[name="album-title"]')?.value ?? ''
  typed.folderUrl = document.querySelector<HTMLInputElement>('input[name="folder-url"]')?.value ?? ''
})
onMounted(() => {
  if (typed.title && !title.value) title.value = typed.title
  if (typed.folderUrl && !folderUrl.value) folderUrl.value = typed.folderUrl
})
onMounted(() => { hydrated.value = true; trackAnalyticsEvent({ name: 'album_creation_started', creation_flow: 'guest', actor_type: 'guest_admin', screen_name: 'album_create', entry_point: 'quick_create_page' }) })

async function create() {
  if (busy.value) return
  busy.value = true
  error.value = null
  const attempt_id = newAnalyticsAttemptId()
  const started = performance.now()
  const days = expiresInDays.value
  trackAnalyticsEvent({ name: 'album_creation_submitted', creation_flow: 'guest', actor_type: 'guest_admin', screen_name: 'album_create', attempt_id, source_method: 'google_drive' })
  try {
    const result = await $fetch<{ id: string; adminToken: string; customerToken: string; status: string; photoCount: number; analytics?: AnalyticsIdentity }>('/api/guest/albums', {
      method: 'POST', body: {
        title: title.value, folderUrl: folderUrl.value, expiresInDays: days,
        limit: limited.value ? { kind: 'maximum', count: maxCount.value } : { kind: 'unlimited' },
      },
    })
    createdAnalytics.value = result.analytics
    const context = { analytics: result.analytics, creation_flow: 'guest' as const, actor_type: 'guest_admin' as const, screen_name: 'album_create' as const }
    trackAnalyticsEvent({ name: 'album_created', ...context, attempt_id, source_method: 'google_drive', duration_ms: Math.round(performance.now() - started), photo_count_bucket: photoCountBucket(result.photoCount), event_id: `album_created:${result.analytics?.albumId}` })
    if (result.status === 'PUBLISHED') trackAnalyticsEvent({ name: 'album_published', ...context, photo_count_bucket: photoCountBucket(result.photoCount), event_id: `album_published:${result.analytics?.albumId}` })
    customerLink.value = `${location.origin}/album/${result.id}?token=${result.customerToken}`
    adminLink.value = `${location.origin}/guest/albums/${result.id}#admin-${result.adminToken}`
    createdTitle.value = title.value
    createdPhotos.value = result.photoCount
    createdExpiry.value = new Date(Date.now() + days * 86_400_000)
    // The form is replaced in place: bring step 1 into view and keep focus off the removed button.
    await nextTick()
    window.scrollTo(0, 0)
    resultSection.value?.focus({ preventScroll: true })
  } catch (cause) { trackAnalyticsEvent({ name: 'album_creation_failed', creation_flow: 'guest', actor_type: 'guest_admin', screen_name: 'album_create', attempt_id, ...normalizeAnalyticsError(cause) }); error.value = { cause, action: 'createAlbum' } }
  finally { busy.value = false }
  if (!folderError.value) return
  await nextTick()
  const field = document.getElementById(folderId)
  field?.focus({ preventScroll: true })
  // Centred, so the sticky header hides neither the field nor the reason below it.
  field?.parentElement?.scrollIntoView({ block: 'center' })
}

// Enter that confirms an input method's text (Japanese, for one) must not submit. Safari reports it only as keyCode 229.
function keepComposedEnter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) event.preventDefault()
}

function reportShare(content: 'link' | 'message', via: 'clipboard' | 'system') {
  const how = via === 'system'
    ? { share_method: 'native', share_channel: 'system_sheet' } as const
    : { share_method: 'clipboard', share_channel: 'copy_link' } as const
  trackAnalyticsEvent({ name: 'album_shared', analytics: createdAnalytics.value, actor_type: 'guest_admin', screen_name: 'album_create', share_content: content, ...how })
}
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <SiteHeader width="6xl">
      <NuxtLink to="/studio" class="focus-ring inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 transition-colors hover:border-brand">{{ t('create.studioLink') }}</NuxtLink>
    </SiteHeader>
    <main class="mx-auto max-w-6xl px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader :title="adminLink ? t('create.result.ready', { title: createdTitle }) : t('create.title')" :description="adminLink ? createdSummary : t('create.description')" />
      <div v-if="!adminLink" class="mt-5 grid items-start gap-5 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <form class="space-y-4 rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-6" @submit.prevent="create" @keydown.enter="keepComposedEnter">
          <AlbumDriveShareGuide class="lg:hidden" :after-create="t('create.afterCreate')" />
          <label class="block text-sm font-semibold">{{ t('create.form.name') }}<UiInput v-model="title" required maxlength="150" name="album-title" autocomplete="off" class="mt-1.5" placeholder="Mai & Quang…" /></label>
          <div>
            <label :for="folderId" class="block text-sm font-semibold">{{ t('create.form.folderUrl') }}</label>
            <UiInput :id="folderId" v-model="folderUrl" required type="url" inputmode="url" name="folder-url" autocomplete="off" spellcheck="false" class="mt-1.5" placeholder="https://drive.google.com/drive/folders/…" :invalid="folderError" :aria-describedby="folderError ? folderErrorId : undefined" />
            <div v-if="folderError" :id="folderErrorId" role="alert" class="mt-2 flex gap-2.5 rounded-xl bg-danger-soft px-4 py-3 text-sm text-pretty text-danger">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-5 shrink-0"><path d="M12 9v4M12 17h.01M12 3L2 20h20z" /></svg>
              <div class="min-w-0">
                <p class="font-semibold">{{ failureText(error) }}</p>
                <template v-if="showSharingSteps">
                  <p v-if="errorCode === 'drive.empty'" class="mt-2 text-ink">{{ t('create.driveError.ifNotEmpty') }}</p>
                  <ol class="mt-2 list-decimal space-y-1 pl-5 text-ink">
                    <li v-for="step in ['open', 'access', 'retry']" :key="step">{{ t(`create.driveError.${step}`) }}</li>
                  </ol>
                </template>
              </div>
            </div>
          </div>
          <div class="grid items-start gap-3 min-[380px]:grid-cols-2">
            <div>
              <label class="block text-sm font-semibold">{{ t('create.form.maxCount') }}<UiInput v-model="maxCount" :required="limited" :disabled="!limited" type="number" min="0" inputmode="numeric" name="max-count" class="mt-1.5 disabled:opacity-50" /></label>
              <label class="mt-1 flex min-h-11 cursor-pointer items-center gap-2 text-sm"><UiCheckbox v-model="unlimited" name="unlimited" /> {{ t('create.form.unlimited') }}</label>
            </div>
            <label class="block text-sm font-semibold">{{ t('create.form.duration') }}<UiSelect v-model="expiresInDays" :label="t('create.form.duration')" name="expires-in" :options="durationOptions" class="mt-1.5" /></label>
          </div>
          <UiNotice v-if="error && !folderError" tone="error">{{ failureText(error) }}</UiNotice>
          <div class="flex pt-1 sm:justify-end">
            <UiButton type="submit" class="w-full sm:w-auto" :disabled="!hydrated" :loading="busy">{{ t(busy ? 'create.form.busy' : folderError ? 'create.form.retry' : 'create.form.submit') }}</UiButton>
          </div>
        </form>
        <aside class="hidden lg:sticky lg:top-24 lg:block">
          <AlbumDriveShareGuide open :after-create="t('create.afterCreate')" />
        </aside>
      </div>
      <section v-else ref="resultSection" tabindex="-1" class="mt-5 space-y-4 focus:outline-none sm:mt-6" :aria-label="t('create.result.label')">
        <div class="grid items-start gap-4 lg:grid-cols-2">
          <div class="min-w-0 rounded-2xl border border-warn-line bg-warn-soft p-4 sm:p-5">
            <div class="flex items-center gap-3">
              <span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-white">1</span>
              <h2 class="min-w-0 text-lg font-semibold text-balance sm:text-xl">{{ t('create.result.adminHeading') }}</h2>
            </div>
            <p class="mt-3 text-sm text-pretty">{{ t('create.result.adminHint') }}</p>
            <StudioAlbumShareLink :link="adminLink" :label="t('create.result.adminLabel')" :copy-label="t('create.result.adminCopy')" stacked :message="feedback.admin.message" :manual="feedback.admin.manual" class="mt-3" @copy="copy(adminLink, 'admin')" />
          </div>
          <div class="min-w-0 rounded-2xl border border-line bg-white p-4 sm:p-5">
            <div class="flex items-center gap-3">
              <span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-white">2</span>
              <h2 class="min-w-0 text-lg font-semibold text-balance sm:text-xl">{{ t('create.result.customerHeading') }}</h2>
            </div>
            <AlbumShareMessage :album-title="createdTitle" :link="customerLink" class="mt-3" @shared="reportShare" />
          </div>
        </div>
        <div class="flex border-t border-line pt-4">
          <UiButton :href="adminLink" variant="secondary" class="w-full sm:w-auto">{{ t('create.result.manage') }}</UiButton>
        </div>
      </section>
    </main>
    <SiteFooter width="6xl" />
  </div>
</template>
