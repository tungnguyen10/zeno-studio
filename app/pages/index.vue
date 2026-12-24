<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DEMO_PHOTOS } from '~/lib/homepage-demo/photos'
import { LOCALE_TAGS } from '~~/shared/i18n/locale'
import { FAQ_KEYS, FEATURE_KEYS, ORGANIZATION, SITE_NAME, publicPage } from '~~/shared/site'

// Homepage container from the V4 spec: 48px sides above 1100px, 32px from 761px, 24px below, 16px under 350px.
const CONTAINER = 'mx-auto w-full max-w-7xl px-6 max-[349px]:px-4 min-[761px]:px-8 min-[1101px]:px-12'

const { t } = useI18n()
const { locale, localePath } = useAppLocale()
const { key: pageKey } = publicPage('/')
const pageTitle = () => t(`home.pages.${pageKey}.title`)
const pageDescription = () => t(`home.pages.${pageKey}.description`)
useSeoMeta({ title: pageTitle, description: pageDescription, ogTitle: pageTitle, ogDescription: pageDescription })

// The old workflow section keeps its short labels until it is replaced.
const STEP_LABELS = { create: 'Tạo album', choose: 'Khách chọn', finalize: 'Studio chốt', filter: 'Lọc file' }
const steps = computed(() => FEATURE_KEYS.map(key => ({ label: STEP_LABELS[key], title: t(`home.features.${key}.title`), body: t(`home.features.${key}.body`) })))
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
          featureList: steps.value.map(step => `${step.title}: ${step.body}`),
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

const AUDIENCES = [
  {
    title: 'Cho studio',
    points: [
      'Tạo album từ folder Google Drive, ảnh gốc vẫn nằm trong Drive của bạn.',
      'Nhận danh sách tên file kèm ghi chú chỉnh sửa, không cần đối chiếu qua tin nhắn.',
      'Lọc và copy RAW/JPEG theo bộ ảnh đã chốt ngay trên máy.',
    ],
  },
  {
    title: 'Cho khách hàng',
    points: [
      'Mở link là xem được, không cần tạo tài khoản.',
      'Chọn ảnh yêu thích và ghi chú mong muốn ngay trên điện thoại.',
      'Có thể sửa lựa chọn và ghi chú trước khi người quản trị chốt bộ ảnh.',
    ],
  },
]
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
      <div class="overflow-x-clip pb-14 sm:pb-20">
        <section aria-labelledby="hero-title" class="mx-auto flex max-w-310 flex-col gap-9 pt-7 md:gap-12 md:pt-11 min-[1180px]:w-[calc(100%-4rem)] min-[1180px]:flex-row min-[1180px]:items-center min-[1180px]:gap-14">
          <HomeHeroStart class="px-5 md:px-8 min-[1180px]:flex-1 min-[1180px]:px-0 min-[1180px]:pb-21" />
          <HomeHeroDemo :ids="chosen" class="min-[1180px]:flex-none" @change="chosen = $event" @touched="touched = $event" />
        </section>
      </div>

      <section id="how-it-works" aria-labelledby="workflow-title" class="scroll-mt-16 bg-tint py-14 sm:py-20">
        <div :class="CONTAINER">
          <h2 id="workflow-title" class="max-w-2xl text-2xl font-semibold tracking-tight text-balance sm:text-4xl">Từ album đến bộ ảnh cần làm.</h2>
          <ol class="mt-8 grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-4">
            <li v-for="(step, index) in steps" :key="step.title" class="rounded-3xl bg-white p-5 shadow-sm sm:p-7">
              <span class="text-xs font-semibold uppercase tracking-[.12em] text-brand-soft tabular-nums">0{{ index + 1 }} / {{ step.label }}</span>
              <h3 class="mt-4 text-xl font-semibold tracking-tight sm:mt-6">{{ step.title }}</h3>
              <p class="mt-2 leading-7 text-pretty text-muted">{{ step.body }}</p>
            </li>
          </ol>
        </div>
      </section>

      <section aria-labelledby="audience-title" class="mx-auto max-w-7xl px-4 py-14 sm:px-8 sm:py-20">
        <p class="text-xs font-semibold uppercase tracking-[.2em] text-brand-soft sm:text-sm">Dành cho ai</p>
        <h2 id="audience-title" class="mt-2 max-w-2xl text-2xl font-semibold tracking-tight text-balance sm:text-4xl">Gọn cho studio, dễ cho khách</h2>
        <div class="mt-8 grid gap-3 sm:gap-4 md:grid-cols-2">
          <article v-for="group in AUDIENCES" :key="group.title" class="surface p-5 sm:p-8">
            <h3 class="text-lg font-semibold sm:text-xl">{{ group.title }}</h3>
            <ul class="mt-4 space-y-3">
              <li v-for="point in group.points" :key="point" class="flex gap-3 leading-7 text-pretty text-muted">
                <span aria-hidden="true" class="mt-1.5 grid size-5 shrink-0 place-items-center rounded-full bg-tint text-xs font-bold text-brand">✓</span>
                <span>{{ point }}</span>
              </li>
            </ul>
          </article>
        </div>
      </section>

      <section id="faq" aria-labelledby="faq-title" class="scroll-mt-16 border-t border-line">
        <div class="mx-auto grid max-w-7xl gap-8 px-4 py-14 sm:px-8 sm:py-20 lg:grid-cols-[.8fr_1.2fr] lg:gap-16">
          <div>
            <p class="text-xs font-semibold uppercase tracking-[.2em] text-brand-soft sm:text-sm">Hỏi nhanh</p>
            <h2 id="faq-title" class="mt-2 text-2xl font-semibold tracking-tight text-balance sm:text-4xl">{{ t('home.faq.title') }}</h2>
          </div>
          <div class="divide-y divide-line border-y border-line">
            <details v-for="item in faqs" :key="item.q" class="group">
              <summary class="focus-ring flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-lg py-3 font-semibold [&::-webkit-details-marker]:hidden">
                {{ item.q }}
                <span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-full bg-tint text-brand transition-transform group-open:rotate-45 motion-reduce:transition-none">+</span>
              </summary>
              <p class="pb-5 pr-12 leading-7 text-pretty text-muted">{{ item.a }}</p>
            </details>
          </div>
        </div>
      </section>

      <section aria-labelledby="cta-title" class="px-4 pb-14 sm:px-8 sm:pb-20">
        <div class="mx-auto flex max-w-7xl flex-col items-start gap-6 rounded-3xl bg-brand px-6 py-10 text-white sm:rounded-4xl sm:px-12 sm:py-14 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 id="cta-title" class="text-2xl font-semibold tracking-tight text-balance sm:text-4xl">Gửi album đầu tiên trong vài phút</h2>
            <p class="mt-3 max-w-xl leading-7 text-pretty text-white/75">Dán link Google Drive, nhận link cho khách chọn ảnh. Không cần đăng nhập.</p>
          </div>
          <NuxtLink :to="localePath('/create')" class="inline-flex min-h-12 shrink-0 items-center justify-center rounded-full bg-white px-6 font-semibold text-brand transition-colors hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">Tạo album nhanh <span aria-hidden="true">&nbsp;↗</span></NuxtLink>
        </div>
      </section>
    </main>
    <SiteFooter />
  </div>
</template>
