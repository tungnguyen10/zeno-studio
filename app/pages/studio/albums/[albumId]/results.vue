<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { t } = useI18n()
const albumId = String(route.params.albumId)
const studioId = typeof route.query.studio === 'string' ? route.query.studio : ''
useSeoMeta({ title: () => t('results.seoTitle') })
</script>

<template>
  <AlbumResults :api-root="`/api/studio/${studioId}/albums/${albumId}`" :back-to="`/studio/albums/${albumId}?studio=${studioId}`" :filter-base="`/studio/albums/${albumId}/filter?studio=${studioId}`" />
</template>
