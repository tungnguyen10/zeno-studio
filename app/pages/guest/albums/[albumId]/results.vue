<script setup lang="ts">
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { t } = useI18n()
const albumId = String(route.params.albumId)
useSeoMeta({ title: () => t('results.seoTitle') })
</script>

<template>
  <AlbumResults :api-root="`/api/guest/albums/${albumId}`" :back-to="`/guest/albums/${albumId}`" :filter-base="`/guest/albums/${albumId}/filter`" />
</template>
