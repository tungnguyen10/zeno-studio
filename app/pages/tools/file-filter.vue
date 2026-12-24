<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { publicPage } from '~~/shared/site'

const { t } = useI18n()
const { key: pageKey } = publicPage('/tools/file-filter')
const pageTitle = () => t(`home.pages.${pageKey}.title`)
const pageDescription = () => t(`home.pages.${pageKey}.description`)
useSeoMeta({ title: pageTitle, description: pageDescription, ogTitle: pageTitle, ogDescription: pageDescription })

// The step cards carry the how-to; these are the guarantees users ask about before trusting the tool with originals.
const FACTS = [
  { text: 'Chỉ copy, không xóa file nguồn', icon: 'M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z' },
  { text: 'File không rời khỏi máy bạn', icon: 'M16.5 10.5V6.75a4.5 4.5 0 1 0-9 0v3.75m-.75 11.25h10.5a2.25 2.25 0 0 0 2.25-2.25v-6.75a2.25 2.25 0 0 0-2.25-2.25H6.75a2.25 2.25 0 0 0-2.25 2.25v6.75a2.25 2.25 0 0 0 2.25 2.25Z' },
  { text: 'Tự tìm RAW từ tên JPG', icon: 'm21 21-5.2-5.2m0 0A7.5 7.5 0 1 0 5.2 5.2a7.5 7.5 0 0 0 10.6 10.6Z' },
]
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <SiteHeader width="6xl">
      <NuxtLink to="/studio" class="focus-ring inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 transition-colors hover:border-brand">Vào studio</NuxtLink>
    </SiteHeader>

    <main class="mx-auto max-w-6xl px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader title="Lọc file theo danh sách ảnh" description="Dán tên ảnh khách đã chọn, tìm RAW/JPEG trong thư mục trên máy và copy đúng file sang thư mục đích." />
      <ul class="mt-3 flex flex-wrap gap-2" aria-label="Cam kết an toàn">
        <li v-for="fact in FACTS" :key="fact.text" class="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-tint px-3 text-sm font-medium text-brand">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="size-4 shrink-0"><path :d="fact.icon" /></svg>
          {{ fact.text }}
        </li>
      </ul>

      <LocalFilterPanel mode="standalone" storage-key="standalone" />
    </main>
    <SiteFooter width="6xl" />
  </div>
</template>
