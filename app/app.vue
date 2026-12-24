<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { localeAlternates } from '~~/shared/i18n/alternates'
import { LOCALE_TAGS } from '~~/shared/i18n/locale'
import { SITE_NAME, SITE_OG_IMAGE } from '~~/shared/site'

const route = useRoute()
const siteUrl = useSiteUrl()
// Path only: query strings can carry capability tokens.
const pageUrl = computed(() => `${siteUrl}${route.path === '/' ? '/' : route.path.replace(/\/+$/, '')}`)
const socialImageUrl = `${siteUrl}${SITE_OG_IMAGE.path}`
const { locale, enabled } = useAppLocale()
const { t } = useI18n()

useHead({
  link: computed(() => [
    { rel: 'canonical', href: pageUrl.value },
    ...localeAlternates(route.path, enabled).map(({ hreflang, path }) => ({ rel: 'alternate' as const, hreflang, href: `${siteUrl}${path}` })),
  ]),
})
useSeoMeta({
  ogSiteName: SITE_NAME,
  ogLocale: () => LOCALE_TAGS[locale.value].replace('-', '_'),
  ogType: 'website',
  ogUrl: pageUrl,
  ogImage: socialImageUrl,
  ogImageType: SITE_OG_IMAGE.type,
  ogImageWidth: SITE_OG_IMAGE.width,
  ogImageHeight: SITE_OG_IMAGE.height,
  ogImageAlt: () => t('home.ogImageAlt'),
  twitterCard: 'summary_large_image',
  twitterImage: socialImageUrl,
  twitterImageAlt: () => t('home.ogImageAlt'),
})
</script>

<template>
  <NuxtRouteAnnouncer />
  <NuxtPage />
  <LocaleSuggestion />
</template>
