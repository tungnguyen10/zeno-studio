<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { ALBUM_STATUS_KEYS, EXPIRY_WARNING_DAYS, NEXT_STEP_KEYS, daysLeft, effectiveStatus, groupAlbums, stripFrames, type AlbumStatus } from '~~/shared/domain/album-status'
import { albumManageItems, expiryLabel, selectionProgress, type AlbumManageAction, type StudioAlbum } from '~/lib/studio-album'

// `albums` must keep the API's newest-first order, which the finished row shows.
const props = defineProps<{ albums: StudioAlbum[]; studioId: string; canManage: boolean; canShare: boolean }>()
const emit = defineEmits<{ published: []; manage: [action: AlbumManageAction, album: StudioAlbum] }>()

const { t } = useI18n()
const id = useId()

function view(album: StudioAlbum) {
  const status: AlbumStatus = effectiveStatus(album)
  const remaining = daysLeft(album.expiresAt)
  const expiry = expiryLabel(status, remaining)
  return {
    album,
    status,
    // Before publishing there are no picks, and the preview is only the cover.
    strip: stripFrames({ selectedCount: status === 'PUBLISHED' ? album.selectedCount : 0, selectionLimit: album.selectionLimit }),
    photos: status === 'PUBLISHED' ? album.previewPhotos : [],
    progress: selectionProgress(album),
    expiry: t(expiry.key, expiry.params),
    urgent: remaining <= EXPIRY_WARNING_DAYS,
    to: `/studio/albums/${album.id}?studio=${props.studioId}`,
    menu: props.canManage ? albumManageItems(status, false).map(({ labelKey, ...item }) => ({ ...item, label: t(labelKey) })) : [],
  }
}

const groups = computed(() => {
  const { ready, waiting, finished } = groupAlbums(props.albums)
  return { ready: ready.map(view), waiting: waiting.map(view), finished: finished.map(view) }
})
</script>

<template>
  <div class="space-y-10">
    <section v-if="groups.ready.length" :aria-labelledby="`${id}-ready`">
      <h2 :id="`${id}-ready`" class="sr-only">{{ t('studio.overview.readyHeading') }}</h2>
      <ul class="divide-y divide-line">
        <li
          v-for="(row, index) in groups.ready"
          :key="row.album.id"
          class="flex flex-col gap-3.5 py-6 first:pt-0"
          :class="index === 0 ? 'lg:flex-row lg:flex-wrap lg:items-end lg:gap-x-10 lg:gap-y-5' : 'xl:flex-row xl:items-center xl:gap-8'"
        >
          <div class="flex items-baseline justify-between gap-3" :class="index === 0 ? 'lg:contents' : 'xl:w-48 xl:shrink-0 xl:flex-col xl:items-start xl:gap-1.5'">
            <h3 class="min-w-0 break-words font-semibold leading-tight tracking-tight" :class="index === 0 ? 'text-[2.125rem] lg:order-1 lg:flex-1 lg:basis-64 lg:text-[2.75rem]' : 'text-[1.625rem]'">
              <NuxtLink :to="row.to" class="focus-ring rounded underline-offset-4 hover:text-brand hover:underline">{{ row.album.title }}</NuxtLink>
            </h3>
            <p class="shrink-0 whitespace-nowrap text-[15px] font-bold" :class="[row.urgent ? 'text-danger' : 'text-muted', index === 0 && 'lg:order-3 lg:self-center']">{{ row.expiry }}</p>
          </div>
          <StudioAlbumStrip
            :layout="index === 0 ? 'feature' : 'row'"
            :photos="row.photos"
            :filled="row.strip.filled"
            :total="row.strip.total"
            :class="index === 0 ? 'lg:order-first lg:basis-full' : 'xl:order-first xl:min-w-0 xl:flex-1'"
          />
          <p class="leading-6 tabular-nums" :class="index === 0 ? 'lg:order-2' : 'xl:w-36 xl:shrink-0'">
            <strong class="block">{{ t(row.progress.key, row.progress.params) }}</strong>
            <span v-if="row.album.noteCount" class="block text-muted">{{ t('studio.overview.notes', { count: row.album.noteCount }, row.album.noteCount) }}</span>
          </p>
          <div class="flex flex-wrap items-center gap-1.5" :class="index === 0 ? 'lg:order-4' : 'xl:shrink-0'">
            <UiButton v-if="canManage" :to="row.to" class="min-h-[3.125rem] flex-1 sm:flex-none">{{ t('studio.overview.finalize', { count: row.album.selectedCount }, row.album.selectedCount) }}</UiButton>
            <UiButton v-else :to="row.to" variant="secondary">{{ t(NEXT_STEP_KEYS.detail) }}</UiButton>
            <StudioAlbumShareActions v-if="canShare" screen-name="studio_home" compact hide-panel :album-title="row.album.title" :studio-id="studioId" :album-id="row.album.id" :analytics="row.album.analytics" :photo-count="row.album.photoCount" :status="row.status" :can-publish="false" :can-share="canShare" />
            <UiMenu v-if="row.menu.length" icon-only :label="t('studio.manage.options', { title: row.album.title })" :items="row.menu" @select="emit('manage', $event, row.album)" />
          </div>
        </li>
      </ul>
    </section>

    <section v-if="groups.waiting.length" :aria-labelledby="`${id}-waiting`">
      <h2 :id="`${id}-waiting`" class="text-xl font-semibold tracking-tight sm:text-[1.375rem]">{{ t('studio.overview.waitingHeading') }}</h2>
      <ul class="mt-4 grid gap-x-9 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
        <li v-for="row in groups.waiting" :key="row.album.id" class="flex min-w-0 flex-col gap-3">
          <StudioAlbumStrip layout="compact" :photos="row.photos" :filled="row.strip.filled" :total="row.strip.total" />
          <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div class="min-w-0 flex-1 basis-36">
              <h3 class="break-words text-lg font-bold leading-snug">
                <NuxtLink :to="row.to" class="focus-ring rounded underline-offset-4 hover:text-brand hover:underline">{{ row.album.title }}</NuxtLink>
              </h3>
              <p class="mt-0.5 text-sm leading-6 text-muted tabular-nums">
                <span class="block">{{ row.status === 'DRAFT' ? t('studio.overview.notSent', { count: row.album.photoCount }, row.album.photoCount) : t(row.progress.key, row.progress.params) }}</span>
                <span class="block" :class="row.urgent && 'font-bold text-danger'">{{ row.expiry }}</span>
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <StudioAlbumShareActions screen-name="studio_home" compact remind :album-title="row.album.title" :studio-id="studioId" :album-id="row.album.id" :analytics="row.album.analytics" :photo-count="row.album.photoCount" :status="row.status" :can-publish="canManage" :can-share="canShare" @published="emit('published')" />
            </div>
          </div>
        </li>
      </ul>
    </section>

    <section v-if="groups.finished.length" :aria-labelledby="`${id}-finished`">
      <h2 :id="`${id}-finished`" class="text-xl font-semibold tracking-tight sm:text-[1.375rem]">{{ t('studio.overview.finishedHeading') }}</h2>
      <!-- The padding keeps the focus ring inside the scrolling box. -->
      <ul class="-mx-1 mt-3 flex gap-3 overflow-x-auto overscroll-x-contain p-1 sm:gap-4">
        <li v-for="row in groups.finished" :key="row.album.id" class="w-29 shrink-0 sm:w-31">
          <NuxtLink :to="row.to" class="focus-ring block rounded">
            <StudioAlbumStrip layout="cover" :photos="row.album.previewPhotos" />
            <strong class="mt-2 block truncate text-sm">{{ row.album.title }}</strong>
            <span class="block text-[13px] text-muted">{{ t(ALBUM_STATUS_KEYS[row.status]) }}</span>
          </NuxtLink>
        </li>
      </ul>
    </section>
  </div>
</template>
