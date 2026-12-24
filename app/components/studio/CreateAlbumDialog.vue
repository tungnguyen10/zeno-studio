<script setup lang="ts">
import { newAnalyticsAttemptId, trackAnalyticsEvent } from '~/lib/analytics-events'
import { computed, nextTick, ref, shallowRef, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { photoCountBucket, normalizeAnalyticsError } from '~/lib/analytics-model'
import { errorCodeOf, type Failure } from '~/lib/error-code'

const props = defineProps<{ studioId: string }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ changed: [] }>()

const title = ref('')
const folderUrl = ref('')
const limit = ref(30)
const days = ref<15 | 30>(15)
const { t } = useI18n()
const durationOptions = computed(() => ([15, 30] as const).map(value => ({ value, label: t('studio.create.days', { count: value }) })))
const busy = ref(false)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
// A folder the server could not use is explained under the link field, where it can be fixed.
const driveCode = computed(() => {
  const code = error.value ? errorCodeOf(error.value.cause) : null
  return code?.startsWith('drive.') ? code : null
})
const driveErrorId = useId()
watch(folderUrl, () => { if (driveCode.value) error.value = null })
const created = ref<{ id: string; title: string; photoCount: number; analytics?: AnalyticsIdentity } | null>(null)

watch(open, async value => {
  if (!value) return
  title.value = ''
  folderUrl.value = ''
  error.value = null
  created.value = null
  await nextTick()
  if (open.value) trackAnalyticsEvent({ name: 'album_creation_started', creation_flow: 'studio', actor_type: 'studio', screen_name: 'album_create', entry_point: 'studio_create_dialog' })
})

async function submit() {
  if (busy.value) return
  const attempt_id = newAnalyticsAttemptId()
  const started = performance.now()
  trackAnalyticsEvent({ name: 'album_creation_submitted', creation_flow: 'studio', actor_type: 'studio', screen_name: 'album_create', attempt_id, source_method: 'google_drive' })
  busy.value = true
  error.value = null
  try {
    const result = await $fetch<{ album: { id: string; title: string; photoCount: number; analytics?: AnalyticsIdentity } }>(`/api/studio/${props.studioId}/albums`, {
      method: 'POST',
      body: { title: title.value, folderUrl: folderUrl.value, expiresInDays: days.value, limit: { kind: 'maximum', count: limit.value } },
    })
    trackAnalyticsEvent({ name: 'album_created', analytics: result.album.analytics, creation_flow: 'studio', actor_type: 'studio', screen_name: 'album_create', attempt_id, source_method: 'google_drive', duration_ms: Math.round(performance.now() - started), photo_count_bucket: photoCountBucket(result.album.photoCount), event_id: `album_created:${result.album.analytics?.albumId}` })
    created.value = result.album
    emit('changed')
  } catch (cause) { trackAnalyticsEvent({ name: 'album_creation_failed', creation_flow: 'studio', actor_type: 'studio', screen_name: 'album_create', attempt_id, ...normalizeAnalyticsError(cause) }); error.value = { cause, action: 'createAlbum' } }
  finally { busy.value = false }
}

</script>

<template>
  <UiModal v-model:open="open" :title="t(created ? 'studio.create.createdTitle' : 'studio.create.title')" :description="t(created ? 'studio.create.createdDescription' : 'studio.create.description')">
    <div v-if="created" class="min-w-0 space-y-4">
      <div class="flex min-w-0 items-center gap-3 rounded-2xl bg-tint p-4 text-sm">
        <span aria-hidden="true" class="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white">
          <svg viewBox="0 0 20 20" fill="currentColor" class="size-5"><path fill-rule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.58l7.3-7.3a1 1 0 0 1 1.4 0Z" clip-rule="evenodd" /></svg>
        </span>
        <div class="min-w-0">
          <p class="break-words font-semibold">{{ created.title }}</p>
          <p class="mt-0.5 text-muted tabular-nums">{{ t('studio.create.createdMeta', created.photoCount) }}</p>
        </div>
      </div>
      <div class="grid min-w-0 gap-2">
        <StudioAlbumShareActions screen-name="album_create" :studio-id="studioId" :album-id="created.id" :analytics="created.analytics" :photo-count="created.photoCount" status="DRAFT" can-publish :can-share="false" primary @published="emit('changed')" />
      </div>
      <div class="grid grid-cols-2 gap-2 border-t border-line pt-4">
        <UiButton :to="`/studio/albums/${created.id}?studio=${studioId}`" variant="secondary" size="sm">{{ t('studio.create.open') }}</UiButton>
        <UiButton variant="ghost" size="sm" @click="open = false">{{ t('studio.create.done') }}</UiButton>
      </div>
    </div>

    <form v-else class="space-y-4" @submit.prevent="submit">
      <AlbumDriveShareGuide :after-create="t('studio.create.afterCreate')" />
      <label class="block text-sm font-semibold">{{ t('studio.create.name') }}<UiInput v-model="title" required maxlength="150" autofocus name="album-title" autocomplete="off" class="mt-1.5" :placeholder="t('studio.create.namePlaceholder')" /></label>
      <div class="space-y-2.5">
        <label class="block text-sm font-semibold">{{ t('studio.create.folder') }}<UiInput v-model="folderUrl" required type="url" inputmode="url" name="folder-url" autocomplete="off" spellcheck="false" class="mt-1.5" placeholder="https://drive.google.com/drive/folders/…" :invalid="!!driveCode" :aria-describedby="driveCode ? driveErrorId : undefined" /></label>
        <div v-if="driveCode" :id="driveErrorId" role="alert" class="rounded-xl bg-danger-soft p-3.5 text-sm leading-6 text-danger">
          <template v-if="driveCode === 'drive.noAccess'">
            <p class="font-semibold">{{ t('studio.create.noAccessTitle') }}</p>
            <ol class="mt-1 list-decimal pl-5 text-ink">
              <li>{{ t('studio.create.noAccessShare') }}</li>
              <li>{{ t('studio.create.noAccessAnyone') }}</li>
              <li>{{ t('studio.create.noAccessRetry') }}</li>
            </ol>
          </template>
          <p v-else>{{ failureText(error) }}</p>
        </div>
      </div>
      <div class="grid gap-3 min-[380px]:grid-cols-2">
        <label class="block text-sm font-semibold">{{ t('studio.create.limit') }}<UiInput v-model="limit" required type="number" min="0" inputmode="numeric" name="selection-limit" class="mt-1.5" /></label>
        <label class="block text-sm font-semibold">{{ t('studio.create.duration') }}<UiSelect v-model="days" :label="t('studio.create.duration')" name="expires-in" :options="durationOptions" class="mt-1.5" /></label>
      </div>
      <UiNotice v-if="error && !driveCode" tone="error">{{ failureText(error) }}</UiNotice>
      <div class="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <UiButton variant="ghost" @click="open = false">{{ t('studio.create.cancel') }}</UiButton>
        <UiButton type="submit" :loading="busy">{{ t(busy ? 'studio.create.creating' : driveCode ? 'studio.create.tryAgain' : 'studio.create.submit') }}</UiButton>
      </div>
    </form>
  </UiModal>
</template>
