<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ALBUM_STATUS_KEYS, EXPIRY_WARNING_DAYS, NEXT_STEP_KEYS, daysLeft, effectiveStatus, nextStep } from '~~/shared/domain/album-status'
import { STATUS_BADGE_CLASSES, albumManageItems, expiryLabel, selectionProgress, type AlbumManageAction, type StudioAlbum } from '~/lib/studio-album'

const props = defineProps<{ albums: StudioAlbum[]; studioId: string; canManage: boolean; canShare: boolean }>()
const emit = defineEmits<{ published: []; manage: [action: AlbumManageAction, album: StudioAlbum] }>()

const { t } = useI18n()
const format = useLocaleFormat()
const dateOptions = { timeZone: 'Asia/Ho_Chi_Minh', day: 'numeric', month: 'numeric', year: 'numeric' } as const

const rows = computed(() => props.albums.map(album => {
  const status = effectiveStatus(album)
  const remaining = daysLeft(album.expiresAt)
  const step = nextStep({ ...album, status }, { publish: props.canManage, share: props.canShare })
  return {
    album,
    status,
    step,
    selection: status === 'PUBLISHED' ? selectionProgress(album) : null,
    expiry: expiryLabel(status, remaining),
    finalize: step.kind === 'finalize' && props.canManage,
    expiring: status !== 'EXPIRED' && remaining <= EXPIRY_WARNING_DAYS,
    detailTo: `/studio/albums/${album.id}?studio=${props.studioId}`,
    // The title already opens the album; "Chi tiết" is only needed when the row offers no other action.
    showDetail: !!album.archivedAt || step.kind === 'detail' || (step.kind === 'finalize' && !props.canManage),
    menu: props.canManage ? albumManageItems(status, !!album.archivedAt).map(({ labelKey, ...item }) => ({ ...item, label: t(labelKey) })) : [],
  }
}))
</script>

<template>
  <div class="overflow-x-auto rounded-2xl border border-line bg-white">
    <table class="w-full min-w-[52rem] text-left text-sm">
      <thead class="border-b border-line bg-tint text-xs font-semibold text-muted">
        <tr>
          <th scope="col" class="px-5 py-3">{{ t('studio.table.album') }}</th>
          <th scope="col" class="px-4 py-3">{{ t('studio.table.status') }}</th>
          <th scope="col" class="px-4 py-3">{{ t('studio.table.deadline') }}</th>
          <th scope="col" class="px-5 py-3 text-right">{{ t('studio.table.actions') }}</th>
        </tr>
      </thead>
      <tbody class="divide-y divide-line">
        <tr v-for="row in rows" :key="row.album.id" class="align-middle transition-colors hover:bg-canvas">
          <th scope="row" class="min-w-56 px-5 py-4 text-left font-normal">
            <NuxtLink :to="row.detailTo" class="focus-ring break-words rounded font-semibold leading-snug underline-offset-4 hover:text-brand hover:underline">{{ row.album.title }}</NuxtLink>
            <span class="mt-0.5 block text-xs text-muted tabular-nums">{{ t('studio.list.photos', { count: row.album.photoCount }, row.album.photoCount) }}</span>
          </th>
          <td class="w-72 px-4 py-4">
            <span class="inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="STATUS_BADGE_CLASSES[row.status]">{{ t(ALBUM_STATUS_KEYS[row.status]) }}</span>
            <span class="mt-1 block text-xs text-pretty text-muted">{{ t(row.step.hint.key, row.step.hint.params) }}<template v-if="row.selection && row.step.kind !== 'finalize'"> · {{ t(row.selection.key, row.selection.params) }}</template></span>
            <span v-if="row.selection?.percent != null" aria-hidden="true" class="mt-1.5 block h-1.5 w-40 overflow-hidden rounded-full bg-tint"><span class="block h-full rounded-full bg-brand-soft" :style="{ width: `${row.selection.percent}%` }" /></span>
          </td>
          <td class="whitespace-nowrap px-4 py-4 tabular-nums">
            <span class="block" :class="row.expiring || row.status === 'EXPIRED' ? 'font-semibold text-danger' : ''">{{ t(row.expiry.key, row.expiry.params) }}</span>
            <span class="text-xs text-muted">{{ format.date(row.album.expiresAt, dateOptions) }}</span>
          </td>
          <td class="px-5 py-3">
            <div class="ml-auto flex w-max items-center justify-end gap-2">
              <template v-if="!row.album.archivedAt">
                <UiButton v-if="row.finalize" :to="row.detailTo" size="sm">{{ t(NEXT_STEP_KEYS.finalize) }}</UiButton>
                <UiButton v-else-if="row.step.kind === 'results'" :to="`/studio/albums/${row.album.id}/results?studio=${studioId}`" size="sm">{{ t(NEXT_STEP_KEYS.results) }}</UiButton>
                <StudioAlbumShareActions screen-name="studio_home" compact :album-title="row.album.title" :primary="row.step.kind === 'publish' || row.step.kind === 'share'" :studio-id="studioId" :album-id="row.album.id" :analytics="row.album.analytics" :photo-count="row.album.photoCount" :status="row.status" :can-publish="canManage" :can-share="canShare" @published="emit('published')" />
              </template>
              <UiButton v-if="row.showDetail" :to="row.detailTo" variant="secondary" size="sm">{{ t(NEXT_STEP_KEYS.detail) }}</UiButton>
              <UiMenu v-if="row.menu.length" icon-only :label="t('studio.manage.options', { title: row.album.title })" :items="row.menu" @select="emit('manage', $event, row.album)" />
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
