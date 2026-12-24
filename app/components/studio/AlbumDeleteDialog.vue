<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Failure } from '~/lib/error-code'
import { effectiveStatus } from '~~/shared/domain/album-status'
import type { StudioAlbum } from '~/lib/studio-album'

const props = defineProps<{ studioId: string; album: Pick<StudioAlbum, 'id' | 'title' | 'status' | 'expiresAt'> | null }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ changed: [] }>()
const busy = ref(false)
const { t } = useI18n()
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
const expired = computed(() => !!props.album && effectiveStatus(props.album) === 'EXPIRED')

watch(open, value => { if (value) error.value = null })

async function remove() {
  if (!props.album) return
  busy.value = true
  error.value = null
  try {
    await $fetch(`/api/studio/${props.studioId}/albums/${props.album.id}`, { method: 'DELETE' })
    open.value = false
    emit('changed')
  } catch (cause) { error.value = { cause, action: 'delete' } }
  finally { busy.value = false }
}
</script>

<template>
  <UiModal v-model:open="open" :title="t(expired ? 'studio.delete.expiredTitle' : 'studio.delete.draftTitle')" :description="t('studio.delete.description')">
    <div v-if="album" class="space-y-4">
      <i18n-t :keypath="expired ? 'studio.delete.expiredBody' : 'studio.delete.draftBody'" tag="p" scope="global" class="text-sm leading-6 text-pretty">
        <template #title><strong class="break-words">{{ album.title }}</strong></template>
      </i18n-t>
      <UiNotice v-if="error" tone="error">{{ failureText(error) }}</UiNotice>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UiButton variant="ghost" @click="open = false">{{ t('studio.delete.keep') }}</UiButton>
        <UiButton variant="danger" :loading="busy" @click="remove">{{ t(expired ? 'studio.manage.delete' : 'studio.manage.deleteDraft') }}</UiButton>
      </div>
    </div>
  </UiModal>
</template>
