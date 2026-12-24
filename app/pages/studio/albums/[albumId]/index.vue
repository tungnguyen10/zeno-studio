<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Failure } from '~/lib/error-code'
import { effectiveStatus, type AlbumStatus } from '~~/shared/domain/album-status'
import { albumManageItems, studioListReturn, type AlbumManageAction, type StudioAlbum } from '~/lib/studio-album'
import type { Workspace } from '~/components/album/AlbumWorkspace.vue'
import { useStudioStore } from '~/stores/studio'

const route = useRoute()
const store = useStudioStore()
const albumId = String(route.params.albumId)
const studioId = typeof route.query.studio === 'string' ? route.query.studio : ''
const listTo = ref(`/studio?studio=${studioId}`)
useSeoMeta({ title: 'Chi tiết album — Studio' })
// Only needed for the role-gated actions; a failure leaves them hidden.
onMounted(() => { void store.ensureStudios(studioId) })
onMounted(() => { listTo.value = studioListReturn(studioId) })

const workspace = ref<Workspace | null>(null)
const workspaceView = useTemplateRef<{ reload: () => Promise<void> }>('workspaceView')
const reloadWorkspace = () => workspaceView.value?.reload()
const status = computed(() => workspace.value ? effectiveStatus({ status: workspace.value.status as AlbumStatus, expiresAt: workspace.value.expiresAt }) : null)
// The edit and delete dialogs take the list's album shape, without what only the list draws.
const album = computed<Omit<StudioAlbum, 'noteCount' | 'previewPhotos'> | null>(() => workspace.value && {
  id: workspace.value.id, title: workspace.value.title, status: workspace.value.status as AlbumStatus, expiresAt: workspace.value.expiresAt,
  photoCount: workspace.value.photoCount, selectedCount: workspace.value.selectedCount, selectionLimit: workspace.value.settings.limitMax,
  limitKind: workspace.value.settings.limitKind as StudioAlbum['limitKind'], limitMin: workspace.value.settings.limitMin,
  latestVersionNumber: null, archivedAt: workspace.value.archivedAt ?? null,
})
const { t } = useI18n()
const manageItems = computed(() => store.canManage && status.value
  ? albumManageItems(status.value, !!workspace.value?.archivedAt).map(({ labelKey, ...item }) => ({ ...item, label: t(labelKey) }))
  : [])

const editOpen = ref(false)
const deleteOpen = ref(false)
const archiveBusy = ref(false)
const archiveError = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()

async function manage(key: string) {
  const action = key as AlbumManageAction
  archiveError.value = null
  if (action === 'edit') { editOpen.value = true; return }
  if (action === 'delete') { deleteOpen.value = true; return }
  if (archiveBusy.value) return
  archiveBusy.value = true
  try {
    await $fetch(`/api/studio/${studioId}/albums/${albumId}/${action}`, { method: 'POST' })
    await reloadWorkspace()
  } catch (cause) { archiveError.value = { cause, action: 'generic' } }
  finally { archiveBusy.value = false }
  if (archiveError.value) setTimeout(() => { archiveError.value = null }, 6000)
}
</script>

<template>
  <div>
  <AlbumWorkspace
    ref="workspaceView"
    :api-root="`/api/studio/${studioId}/albums/${albumId}`"
    :back-to="listTo"
    back-label="Album"
    :results-to="`/studio/albums/${albumId}/results?studio=${studioId}`"
    :can-publish="store.canManage"
    :can-share="store.canShare"
    :manage-items="manageItems"
    @loaded="workspace = $event"
    @manage="manage"
  >
    <template #actions="{ workspace: current, reload }">
      <StudioAlbumShareActions
        compact
        :album-title="current.title"
        :analytics="current.analytics"
        :photo-count="current.photoCount"
        :studio-id="studioId"
        :album-id="albumId"
        :status="effectiveStatus({ status: current.status as AlbumStatus, expiresAt: current.expiresAt })"
        :can-publish="store.canManage"
        :can-share="store.canShare"
        :primary="current.status === 'DRAFT' || current.status === 'PUBLISHED'"
        @published="reload"
      />
    </template>
  </AlbumWorkspace>
  <div v-if="archiveError" class="fixed inset-x-3 bottom-[max(.75rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-md"><UiNotice tone="error">{{ failureText(archiveError) }}</UiNotice></div>
  <StudioAlbumEditDialog v-if="store.canManage" v-model:open="editOpen" :studio-id="studioId" :album="album" @changed="reloadWorkspace()" />
  <StudioAlbumDeleteDialog v-if="store.canManage" v-model:open="deleteOpen" :studio-id="studioId" :album="album" @changed="navigateTo(listTo)" />
  </div>
</template>
