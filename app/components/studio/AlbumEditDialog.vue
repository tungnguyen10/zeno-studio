<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { vietnamDate } from '~~/shared/domain/album-expiry'
import { errorCodeOf, type Failure } from '~/lib/error-code'
import type { SelectionLimit } from '~~/shared/domain/selection'
import type { StudioAlbum } from '~/lib/studio-album'

const props = defineProps<{ studioId: string; album: Pick<StudioAlbum, 'id' | 'title' | 'status'> | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ changed: [] }>()

const title = ref('')
const days = ref<15 | 30>(15)
const kind = ref<SelectionLimit['kind']>('unlimited')
const { t } = useI18n()
const durationOptions = computed(() => ([15, 30] as const).map(value => ({ value, label: t('studio.create.days', { count: value }) })))
const limitOptions = computed(() => (['unlimited', 'maximum', 'exact', 'minimum', 'range'] as const).map(value => ({ value, label: t(`studio.edit.${value}`) })))
const count = ref(0)
const minimum = ref(0)
const maximum = ref(0)
const loading = ref(false)
const settingsReady = ref(false)
const busy = ref(false)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
const draft = computed(() => props.album?.status === 'DRAFT')
const published = computed(() => props.album?.status === 'PUBLISHED')
const editable = computed(() => draft.value || published.value)
const expiresOn = ref('')
const originalDate = ref('')
const originalLimit = ref('')
const selectedCount = ref(0)
const capTooLow = computed(() => published.value && (
  kind.value === 'range' ? maximum.value < selectedCount.value :
  (kind.value === 'maximum' || kind.value === 'exact') && count.value < selectedCount.value))
let loadSequence = 0

async function loadSettings() {
  if (!props.album || !editable.value) return
  const albumId = props.album.id
  const sequence = ++loadSequence
  loading.value = true
  error.value = null
  try {
    const workspace = await $fetch<{ expiresAt: string; selectedCount: number; settings: { limitKind: SelectionLimit['kind']; limitMin: number | null; limitMax: number | null; durationDays: 15 | 30 } }>(`/api/studio/${props.studioId}/albums/${albumId}`)
    if (!open.value || props.album?.id !== albumId || sequence !== loadSequence) return
    days.value = workspace.settings.durationDays
    kind.value = workspace.settings.limitKind
    minimum.value = workspace.settings.limitMin ?? 0
    maximum.value = workspace.settings.limitMax ?? 0
    count.value = workspace.settings.limitKind === 'minimum' ? minimum.value : maximum.value
    if (published.value) {
      originalDate.value = expiresOn.value = vietnamDate(new Date(workspace.expiresAt))
      selectedCount.value = workspace.selectedCount
      originalLimit.value = JSON.stringify(selectionLimit())
    }
    settingsReady.value = true
  } catch (cause) { if (open.value && props.album?.id === albumId && sequence === loadSequence) error.value = { cause, action: 'loadAlbum' } }
  finally { if (sequence === loadSequence) loading.value = false }
}

watch([open, () => props.album?.id], ([value]) => {
  if (!value || !props.album) { loadSequence++; return }
  title.value = props.album.title
  error.value = null
  settingsReady.value = !editable.value
  loading.value = false
  if (editable.value) void loadSettings()
})

function selectionLimit(): SelectionLimit {
  if (kind.value === 'unlimited') return { kind: 'unlimited' }
  if (kind.value === 'range') return { kind: 'range', min: minimum.value, max: maximum.value }
  return { kind: kind.value, count: count.value }
}

async function submit() {
  if (!props.album || busy.value || !settingsReady.value || capTooLow.value) return
  busy.value = true
  error.value = null
  try {
    await $fetch(`/api/studio/${props.studioId}/albums/${props.album.id}`, {
      method: 'PATCH',
      body: draft.value ? { title: title.value, expiresInDays: days.value, limit: selectionLimit() } : {
        title: title.value,
        ...(published.value && expiresOn.value !== originalDate.value && { expiresOn: expiresOn.value }),
        ...(published.value && JSON.stringify(selectionLimit()) !== originalLimit.value && { limit: selectionLimit() }),
      },
    })
    open.value = false
    emit('changed')
  } catch (cause) {
    if (errorCodeOf(cause) === 'album.limitBelowSelected') {
      const current = (cause as { data?: { data?: { selectedCount?: number } } }).data?.data?.selectedCount
      if (typeof current === 'number') {
        selectedCount.value = current
        if (capTooLow.value) return
      }
    }
    error.value = { cause, action: 'save' }
  }
  finally { busy.value = false }
}
</script>

<template>
  <UiModal v-model:open="open" :title="t('studio.edit.title')" :description="published ? undefined : t(draft ? 'studio.edit.draftDescription' : 'studio.edit.publishedDescription')">
    <form v-if="album" class="space-y-4" @submit.prevent="submit">
      <label class="block text-sm font-semibold">{{ t('studio.create.name') }}<UiInput v-model="title" required maxlength="150" autofocus name="album-title" class="mt-1.5" /></label>
      <template v-if="editable && settingsReady && !loading">
        <label v-if="published" class="block text-sm font-semibold">{{ t('studio.edit.expiryDate') }}<UiInput v-model="expiresOn" type="date" required :min="vietnamDate(new Date())" class="mt-1.5" /></label>
        <label v-else class="block text-sm font-semibold">{{ t('studio.create.duration') }}<UiSelect v-model="days" :label="t('studio.create.duration')" :options="durationOptions" class="mt-1.5" /></label>
        <label class="block text-sm font-semibold">{{ t('studio.edit.limit') }}<UiSelect v-model="kind" :label="t('studio.edit.limit')" :options="limitOptions" class="mt-1.5" /></label>
        <label v-if="kind !== 'unlimited' && kind !== 'range'" class="block text-sm font-semibold">{{ t('studio.edit.count') }}<UiInput v-model="count" required type="number" min="0" inputmode="numeric" class="mt-1.5" /></label>
        <div v-if="kind === 'range'" class="grid grid-cols-2 gap-3">
          <label class="block text-sm font-semibold">{{ t('studio.edit.from') }}<UiInput v-model="minimum" required type="number" min="0" inputmode="numeric" class="mt-1.5" /></label>
          <label class="block text-sm font-semibold">{{ t('studio.edit.to') }}<UiInput v-model="maximum" required type="number" :min="minimum" inputmode="numeric" class="mt-1.5" /></label>
        </div>
        <p v-if="published" aria-live="polite" class="text-sm text-muted">{{ t('studio.edit.selectedCount', { count: selectedCount }) }}</p>
        <UiNotice v-if="capTooLow" tone="error">{{ t('errors.code.album.limitBelowSelected') }}</UiNotice>
      </template>
      <p v-if="loading" role="status" class="text-sm text-muted">{{ t('studio.edit.loading') }}</p>
      <UiNotice v-if="error" tone="error">{{ failureText(error) }}</UiNotice>
      <UiButton v-if="editable && !settingsReady && !loading" variant="secondary" size="sm" @click="loadSettings">{{ t('studio.edit.reload') }}</UiButton>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UiButton variant="ghost" @click="open = false">{{ t('studio.create.cancel') }}</UiButton>
        <UiButton type="submit" :disabled="loading || !settingsReady || capTooLow" :loading="busy">{{ t('studio.edit.save') }}</UiButton>
      </div>
    </form>
  </UiModal>
</template>
