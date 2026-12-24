<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DEMO_PHOTOS } from '~/lib/homepage-demo/photos'
import { storyPhotoIds } from '~/lib/homepage-demo/selection'
import { LOCALE_TAGS } from '~~/shared/i18n/locale'
import { FAQ_KEYS, FEATURE_KEYS, ORGANIZATION, SITE_NAME, publicPage } from '~~/shared/site'

const { t } = useI18n()
const { locale, localePath } = useAppLocale()
const { key: pageKey } = publicPage('/')
const pageTitle = () => t(`home.pages.${pageKey}.title`)
const pageDescription = () => t(`home.pages.${pageKey}.description`)
useSeoMeta({ title: pageTitle, description: pageDescription, ogTitle: pageTitle, ogDescription: pageDescription })

const faqs = computed(() => FAQ_KEYS.map(key => ({ q: t(`home.faq.${key}.q`), a: t(`home.faq.${key}.a`) })))

const siteUrl = useSiteUrl()
const organizationId = `${siteUrl}/#organization`
useHead({
  script: computed(() => [{
    type: 'application/ld+json',
    innerHTML: JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'Organization',
          '@id': organizationId,
          name: ORGANIZATION.name,
          legalName: ORGANIZATION.legalName,
          url: ORGANIZATION.url,
          logo: `${siteUrl}/icons/icon-512.png`,
          email: ORGANIZATION.email,
          telephone: ORGANIZATION.telephone,
          taxID: ORGANIZATION.taxId,
          address: { '@type': 'PostalAddress', ...ORGANIZATION.address },
        },
        {
          '@type': 'WebSite',
          '@id': `${siteUrl}/#website`,
          name: SITE_NAME,
          url: `${siteUrl}/`,
          inLanguage: LOCALE_TAGS[locale.value],
          publisher: { '@id': organizationId },
        },
        {
          '@type': 'WebApplication',
          name: SITE_NAME,
          url: `${siteUrl}${localePath('/')}`,
          description: pageDescription(),
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web',
          inLanguage: LOCALE_TAGS[locale.value],
          featureList: FEATURE_KEYS.map(key => `${t(`home.features.${key}.title`)}: ${t(`home.features.${key}.body`)}`),
          publisher: { '@id': organizationId },
        },
        {
          '@type': 'FAQPage',
          mainEntity: faqs.value.map(item => ({
            '@type': 'Question',
            name: item.q,
            acceptedAnswer: { '@type': 'Answer', text: item.a },
          })),
        },
      ],
    }),
  }]),
})

// The hero's picks, kept here for the sections that show them.
const chosen = ref<string[]>([DEMO_PHOTOS[0]!.id])
const touched = ref(false)
const photosById = new Map(DEMO_PHOTOS.map(photo => [photo.id, photo]))
const storyPhotos = computed(() => storyPhotoIds(chosen.value).map(id => photosById.get(id)!))
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <SiteHeader>
      <template #nav>
        <nav :aria-label="t('home.header.nav')" class="hidden gap-8 text-[15px] font-medium md:flex">
          <a href="#how-it-works" class="focus-ring inline-flex min-h-11 items-center rounded hover:text-brand">{{ t('home.header.how') }}</a>
          <NuxtLink :to="localePath('/tools/file-filter')" class="focus-ring inline-flex min-h-11 items-center rounded hover:text-brand">{{ t('home.header.filter') }}</NuxtLink>
          <a href="#faq" class="focus-ring inline-flex min-h-11 items-center rounded hover:text-brand">{{ t('home.header.faq') }}</a>
        </nav>
      </template>
      <template #end>
        <NuxtLink to="/studio" class="focus-ring inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border border-line-strong bg-white px-4 transition-colors hover:border-brand max-[359px]:px-3">{{ t('home.header.signIn') }}</NuxtLink>
      </template>
    </SiteHeader>

    <main>
      <!-- Above the story, which starts underneath the bottom of the phone. -->
      <div class="relative z-1 overflow-x-clip">
        <section aria-labelledby="hero-title" class="mx-auto flex max-w-310 flex-col gap-9 pt-7 md:gap-12 md:pt-11 min-[1180px]:w-[calc(100%-4rem)] min-[1180px]:flex-row min-[1180px]:items-center min-[1180px]:gap-14">
          <HomeHeroStart class="px-5 md:px-8 min-[1180px]:flex-1 min-[1180px]:px-0 min-[1180px]:pb-21" />
          <HomeHeroDemo :ids="chosen" class="min-[1180px]:flex-none" @change="chosen = $event" @touched="touched = $event" />
        </section>
      </div>

      <HomePhotoStory :photos="storyPhotos" :yours="touched && chosen.length > 0" />
      <HomeStartChoice />

      <section id="faq" aria-labelledby="faq-title" class="mx-auto flex w-[calc(100%-2.5rem)] max-w-310 flex-col gap-6 py-16 md:w-[calc(100%-4rem)] lg:flex-row lg:gap-20 lg:py-26">
        <h2 id="faq-title" class="text-[1.875rem] font-semibold leading-[1.12] tracking-[-.03em] text-balance lg:w-100 lg:flex-none lg:text-[2.875rem]">{{ t('home.faq.title') }}</h2>
        <div class="min-w-0 flex-1">
          <details v-for="(item, index) in faqs" :key="item.q" :open="index === 0" class="group border-t border-line-strong">
            <summary class="focus-ring flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3 text-[1.0625rem] font-semibold lg:min-h-18 lg:text-xl [&::-webkit-details-marker]:hidden">
              {{ item.q }}
              <svg aria-hidden="true" viewBox="0 0 24 24" class="size-5.5 flex-none text-brand group-open:rotate-45 motion-safe:transition-transform motion-safe:duration-180" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </summary>
            <p class="max-w-[60ch] pb-6 pr-11 leading-[1.6] text-pretty text-muted lg:text-[1.0625rem]">{{ item.a }}</p>
          </details>
        </div>
      </section>

      <HomeClosingStrip :ids="chosen" />
    </main>
    <SiteFooter />
  </div>
</template>
