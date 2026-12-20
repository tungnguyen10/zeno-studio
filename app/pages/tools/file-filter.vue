<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { publicPage } from '~~/shared/site'

const filterPage = publicPage('/tools/file-filter')
useSeoMeta({ title: filterPage.title, description: filterPage.description, ogTitle: filterPage.title, ogDescription: filterPage.description })

const guideOpen = ref(true)
const GUIDE_KEY = 'zeno-file-filter-guide'
const GUIDE_STEPS = [
  'Dán danh sách tên ảnh khách chọn (mỗi dòng một tên, hoặc cách nhau bằng dấu phẩy).',
  'Bấm Chọn thư mục ảnh gốc hoặc kéo thư mục vào. Công cụ tự quét cả thư mục con và so khớp, không tải file lên mạng.',
  'Kiểm tra mục Cần xem (ảnh thiếu, trùng tên), rồi bấm Copy. File được chép vào thư mục SELECTED hoặc thư mục đích bạn chọn.',
]

function onGuideToggle(event: Event) {
  guideOpen.value = (event.target as HTMLDetailsElement).open
  localStorage.setItem(GUIDE_KEY, guideOpen.value ? 'open' : 'closed')
}

onMounted(() => {
  if (localStorage.getItem(GUIDE_KEY) === 'closed') guideOpen.value = false
})
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <SiteHeader width="6xl">
      <NuxtLink to="/studio" class="focus-ring inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 transition-colors hover:border-brand">Vào studio</NuxtLink>
    </SiteHeader>

    <main class="mx-auto max-w-6xl px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader title="Lọc file theo danh sách ảnh">Dán tên ảnh khách đã chọn, tìm RAW/JPEG trong thư mục trên máy và copy đúng file sang thư mục đích · <span class="font-medium text-brand">Chỉ copy, không xóa file nguồn</span></UiPageHeader>

      <details class="group mt-6 rounded-3xl border border-line bg-white px-4 sm:mt-8 sm:px-6" :open="guideOpen" @toggle="onGuideToggle">
        <summary class="focus-ring -mx-2 flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-2 font-semibold [&::-webkit-details-marker]:hidden">
          <span>Cách dùng</span>
          <span aria-hidden="true" class="text-muted transition-transform group-open:rotate-180">▾</span>
        </summary>
        <div class="pb-5 sm:pb-6">
          <ol class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <li v-for="(text, index) in GUIDE_STEPS" :key="index" class="flex gap-3 rounded-2xl bg-canvas p-3 text-sm text-pretty">
              <span aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-full bg-tint text-xs font-bold text-brand tabular-nums">{{ index + 1 }}</span>
              <span>{{ text }}</span>
            </li>
          </ol>
          <ul class="mt-4 grid gap-2 text-sm text-pretty text-muted lg:grid-cols-3">
            <li><strong class="text-ink">Tên gốc JPG → RAW:</strong> khách gửi <code translate="no" class="font-mono text-ink">DSC_0123.JPG</code> sẽ tìm ra <code translate="no" class="font-mono text-ink">DSC_0123.CR3/.NEF/.ARW…</code></li>
            <li><strong class="text-ink">Trùng tên:</strong> cùng một tên xuất hiện ở nhiều thư mục con — bạn chọn file cần copy.</li>
            <li><strong class="text-ink">An toàn:</strong> file gốc luôn giữ nguyên; file đã có ở thư mục đích sẽ được bỏ qua.</li>
          </ul>
        </div>
      </details>

      <LocalFilterPanel mode="standalone" storage-key="standalone" />
    </main>
    <SiteFooter width="6xl" />
  </div>
</template>
