<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ALBUM_STATUS_KEYS, EXPIRY_WARNING_DAYS, NEXT_STEP_KEYS, daysLeft, effectiveStatus, nextStep,
} from '~~/shared/domain/album-status'
import { STATUS_BADGE_CLASSES, albumManageItems, expiryLabel, selectionProgress, type AlbumManageAction, type StudioAlbum } from '~/lib/studio-album'

const props = defineProps<{ album: StudioAlbum; studioId: string; canPublish: boolean; canShare: boolean; canManage?: boolean }>()
const emit = defineEmits<{ published: []; manage: [action: AlbumManageAction] }>()

const { t } = useI18n()
const status = computed(() => effectiveStatus(props.album))
const step = computed(() => nextStep({ ...props.album, status: status.value }, { publish: props.canPublish, share: props.canShare }))
const remaining = computed(() => daysLeft(props.album.expiresAt))
const expiring = computed(() => status.value !== 'EXPIRED' && remaining.value <= EXPIRY_WARNING_DAYS)
const selection = computed(() => selectionProgress(props.album))
const expiry = computed(() => expiryLabel(status.value, remaining.value))
// Only roles that can finalize are sent to do it; the others open the album as usual.
const finalize = computed(() => step.value.kind === 'finalize' && props.canPublish)
// Selection progress matters while customers are picking; once they have picked, the hint already states the count.
const picking = computed(() => status.value === 'PUBLISHED')
const sharePrimary = computed(() => step.value.kind === 'publish' || step.value.kind === 'share')
const detailTo = computed(() => `/studio/albums/${props.album.id}?studio=${props.studioId}`)
const resultsTo = computed(() => `/studio/albums/${props.album.id}/results?studio=${props.studioId}`)
// The title already opens the album; a separate "Chi tiết" button is only needed when nothing else is offered.
const showDetail = computed(() => !!props.album.archivedAt || step.value.kind === 'detail' || (step.value.kind === 'finalize' && !props.canPublish))
const menuItems = computed(() => props.canManage
  ? albumManageItems(status.value, !!props.album.archivedAt).map(({ labelKey, ...item }) => ({ ...item, label: t(labelKey) }))
  : [])
</script>

<template>
  <article class="flex min-w-0 flex-col rounded-2xl border border-line bg-white p-4 transition-colors hover:border-line-strong sm:p-5">
    <div class="flex items-start justify-between gap-3">
      <h2 class="min-w-0 break-words text-lg font-semibold leading-snug">
        <NuxtLink :to="detailTo" class="focus-ring rounded underline-offset-4 hover:text-brand hover:underline">{{ album.title }}</NuxtLink>
      </h2>
      <span class="shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold" :class="STATUS_BADGE_CLASSES[status]">{{ t(ALBUM_STATUS_KEYS[status]) }}</span>
    </div>
    <p class="mt-1 text-sm text-muted tabular-nums">{{ t('studio.list.photos', { count: album.photoCount }, album.photoCount) }}<template v-if="status !== 'DELIVERED'"> · <span :class="expiring || status === 'EXPIRED' ? 'font-semibold text-danger' : ''">{{ t(expiry.key, expiry.params) }}</span></template></p>

    <div class="mt-3">
      <div class="flex items-baseline justify-between gap-3 text-sm">
        <p class="min-w-0 text-pretty text-muted">{{ t(step.hint.key, step.hint.params) }}</p>
        <p v-if="picking && step.kind !== 'finalize'" class="shrink-0 font-semibold tabular-nums">{{ t(selection.key, selection.params) }}</p>
      </div>
      <div v-if="picking && selection.percent !== null" aria-hidden="true" class="mt-2 h-1.5 overflow-hidden rounded-full bg-tint">
        <div class="h-full rounded-full bg-brand-soft" :style="{ width: `${selection.percent}%` }" />
      </div>
    </div>

    <div class="mt-auto flex flex-wrap items-center gap-2 pt-4">
      <template v-if="!album.archivedAt">
        <UiButton v-if="finalize" :to="detailTo" size="sm">{{ t(NEXT_STEP_KEYS.finalize) }}</UiButton>
        <UiButton v-else-if="step.kind === 'results'" :to="resultsTo" size="sm">{{ t(NEXT_STEP_KEYS.results) }}</UiButton>
        <StudioAlbumShareActions screen-name="studio_home" compact :album-title="album.title" :primary="sharePrimary" :studio-id="studioId" :album-id="album.id" :analytics="album.analytics" :photo-count="album.photoCount" :status="status" :can-publish="canPublish" :can-share="canShare" @published="emit('published')" />
      </template>
      <UiButton v-if="showDetail" :to="detailTo" variant="secondary" size="sm">{{ t(NEXT_STEP_KEYS.detail) }}</UiButton>
      <UiMenu v-if="menuItems.length" icon-only class="ml-auto" :label="t('studio.manage.options', { title: album.title })" :items="menuItems" @select="emit('manage', $event)" />
    </div>
  </article>
</template>
