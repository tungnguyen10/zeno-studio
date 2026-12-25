<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { articleNode, breadcrumbNode } from '~/lib/structured-data'
import { contentPage } from '~~/shared/content-pages'
import { LOCALE_TAGS, splitLocalePath } from '~~/shared/i18n/locale'
import { formatDate } from '~~/shared/i18n/format'
import { ORGANIZATION, SITE_OG_IMAGE } from '~~/shared/site'

// A feature page or a guide, for every entry of the registry: see `pages:extend` in nuxt.config.ts.
const entry = contentPage(splitLocalePath(useRoute().path).path)!
const isGuide = entry.kind === 'guide'
const { t } = useI18n()
const { locale, localePath } = useAppLocale()
const content = usePageContent()
const siteUrl = useSiteUrl()

const title = () => content.value.meta.title
const description = () => content.value.meta.description
useSeoMeta({ title, description, ogTitle: title, ogDescription: description, ogType: isGuide ? 'article' : 'website' })

const crumbs = computed(() => [
  { name: t('content.home'), path: '/' },
  ...(isGuide ? [{ name: t('content.guides'), path: '/guides' }] : []),
])
const image = computed(() => {
  const block = content.value.body.sections.flatMap(section => section.blocks).find(item => item.type === 'image')
  return block ? `/images/guides/${locale.value}/${block.image.name}.jpg` : SITE_OG_IMAGE.path
})
const absolute = (path: string) => `${siteUrl}${localePath(path)}`
useHead({
  script: computed(() => [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        breadcrumbNode([...crumbs.value.map(({ name, path }) => ({ name, url: absolute(path) })), { name: content.value.meta.link, url: absolute(entry.path) }]),
        ...(isGuide
          ? [articleNode({
              url: absolute(entry.path), heading: content.value.body.heading, description: description(), image: `${siteUrl}${image.value}`,
              published: entry.published, updated: entry.updated, inLanguage: LOCALE_TAGS[locale.value],
            })]
          : []),
      ],
    }),
  }]),
})

const updated = computed(() => formatDate(locale.value, entry.updated, { dateStyle: 'long', timeZone: 'UTC' }))
const action = entry.cta === '/create' ? 'create' : 'filter'
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <SiteHeader width="6xl">
      <NuxtLink to="/studio" class="focus-ring inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 transition-colors hover:border-brand">{{ t('create.studioLink') }}</NuxtLink>
    </SiteHeader>

    <main class="mx-auto max-w-6xl px-4 pt-4 pb-14 sm:px-6 sm:pt-6 sm:pb-20 lg:px-8">
      <nav :aria-label="t('content.breadcrumb')">
        <ol class="flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <li v-for="crumb in crumbs" :key="crumb.path" class="flex items-center gap-2">
            <NuxtLink :to="localePath(crumb.path)" class="focus-ring inline-flex min-h-11 items-center rounded hover:text-brand">{{ crumb.name }}</NuxtLink>
            <span aria-hidden="true">›</span>
          </li>
          <li aria-current="page" class="py-1 text-ink">{{ content.meta.link }}</li>
        </ol>
      </nav>

      <article>
        <header class="mt-3 max-w-3xl sm:mt-5">
          <h1 class="[&:lang(ja)]:[word-break:auto-phrase] text-[1.875rem] font-semibold leading-[1.15] tracking-[-.03em] text-balance break-words sm:text-[2.625rem]">{{ content.body.heading }}</h1>
          <p v-if="isGuide" class="mt-3 text-sm text-muted">{{ ORGANIZATION.name }} · <time :datetime="entry.updated">{{ t('content.updated', { date: updated }) }}</time></p>
          <p class="mt-4 text-[1.0625rem] leading-[1.7] text-pretty sm:text-lg">{{ content.body.answer }}</p>
          <div v-if="!isGuide" class="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
            <UiButton :to="localePath(entry.cta)">{{ t(`content.${action}`) }}</UiButton>
            <p class="text-sm text-muted">{{ t(`content.${action}Note`) }}</p>
          </div>
        </header>
        <ContentSections :sections="content.body.sections" class="mt-10 sm:mt-14" />
      </article>

      <aside v-if="content.related.length" aria-labelledby="related" class="mt-12 border-t border-line-strong pt-8 lg:mt-0 lg:pt-12">
        <h2 id="related" class="text-xl font-semibold tracking-[-.015em]">{{ t('content.related') }}</h2>
        <ul class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <li v-for="item in content.related" :key="item.path">
            <NuxtLink :to="localePath(item.path)" class="focus-ring block h-full rounded-2xl border border-line bg-white p-4 transition-colors hover:border-brand sm:p-5">
              <span class="font-semibold text-brand">{{ item.link }}</span>
              <span class="mt-1 block text-sm leading-[1.6] text-pretty text-muted">{{ item.description }}</span>
            </NuxtLink>
          </li>
        </ul>
      </aside>

      <div class="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-3xl bg-tint p-5 sm:mt-12 sm:p-7">
        <UiButton :to="localePath(entry.cta)">{{ t(`content.${action}`) }}</UiButton>
        <p class="text-sm text-muted">{{ t(`content.${action}Note`) }}</p>
      </div>
    </main>
    <SiteFooter width="6xl" />
  </div>
</template>
