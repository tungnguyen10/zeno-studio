<script setup lang="ts">
import { computed } from 'vue'
import type { AlbumStatus } from '~~/shared/domain/album-status'
import type { RouteLocationRaw } from 'vue-router'

export type AlbumActionItem = { key: string; label: string; tone?: 'danger' }

const props = defineProps<{
  status: AlbumStatus
  hasResults: boolean
  canReopen: boolean
  canEditDownloadSettings: boolean
  actionAvailable: boolean
  resultsTo: RouteLocationRaw
  busy: boolean
  /** Extra actions from the page (studio album management); they follow the workspace's own. */
  manageItems?: ReadonlyArray<AlbumActionItem>
}>()
const emit = defineEmits<{ reopen: []; download: []; manage: [key: string] }>()
defineSlots<{ actions(): any }>()

const primaryResults = computed(() => props.hasResults && props.status !== 'DRAFT' && props.status !== 'PUBLISHED')
const previousResults = computed(() => props.hasResults && props.status === 'PUBLISHED')
// One row: the next step first, sharing next to it, everything occasional in the menu.
const menuItems = computed<AlbumActionItem[]>(() => [
  ...(props.canReopen ? [{ key: 'reopen', label: props.busy ? 'Đang mở…' : 'Mở vòng chọn mới' }] : []),
  ...(props.canEditDownloadSettings ? [{ key: 'download', label: 'Quyền tải ảnh gốc' }] : []),
  ...(props.manageItems ?? []),
])

function select(key: string) {
  if (key === 'reopen') emit('reopen')
  else if (key === 'download') emit('download')
  else emit('manage', key)
}
</script>

<template>
  <div class="mt-6 flex flex-wrap items-center gap-2 border-b border-line pb-5 sm:mt-7">
    <UiButton v-if="primaryResults" :to="resultsTo"><span class="sm:hidden">Xem kết quả</span><span class="hidden sm:inline">Xem kết quả đã chốt</span></UiButton>
    <slot v-if="actionAvailable" name="actions" />
    <UiButton v-if="previousResults" :to="resultsTo" variant="secondary">Xem bộ chốt trước</UiButton>
    <UiMenu v-if="menuItems.length" icon-only class="ml-auto" label="Thao tác khác" :items="menuItems" @select="select" />
  </div>
</template>
