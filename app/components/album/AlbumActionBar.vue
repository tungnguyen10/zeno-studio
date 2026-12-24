<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AlbumStatus } from '~~/shared/domain/album-status'
import type { RouteLocationRaw } from 'vue-router'

export type AlbumActionItem = { key: string; label: string; tone?: 'danger' }

const props = defineProps<{
  status: AlbumStatus
  hasResults: boolean
  actionAvailable: boolean
  resultsTo: RouteLocationRaw
}>()
defineSlots<{ actions(): any }>()
const { t } = useI18n()

const primaryResults = computed(() => props.hasResults && props.status !== 'DRAFT' && props.status !== 'PUBLISHED')
const previousResults = computed(() => props.hasResults && props.status === 'PUBLISHED')
</script>

<template>
  <div v-if="primaryResults || previousResults || actionAvailable" class="space-y-5">
    <UiButton v-if="primaryResults" :to="resultsTo" block class="min-h-13">{{ t('studio.album.resultsFinal') }}</UiButton>
    <section v-if="actionAvailable" aria-labelledby="album-share" class="border-t border-line pt-5">
      <h2 id="album-share" class="text-base font-bold">{{ t('studio.album.shareHeading') }}</h2>
      <div class="mt-2.5 flex flex-wrap gap-2"><slot name="actions" /></div>
    </section>
    <UiButton v-if="previousResults" :to="resultsTo" variant="secondary" block>{{ t('studio.album.previousResults') }}</UiButton>
  </div>
</template>
