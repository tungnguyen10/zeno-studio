<script setup lang="ts">
import { computed } from 'vue'
import { useLocalPhotoFilter, type FileMatchCounts, type FilterManifest } from '~~/app/composables/useLocalPhotoFilter'

const props = defineProps<{
  mode: 'album' | 'standalone'
  /** Required when mode is 'album'. */
  manifest?: FilterManifest
  reportMatch?: (counts: FileMatchCounts) => Promise<void>
  storageKey: string
}>()

const EMPTY_MANIFEST: FilterManifest = { cycle: 0, albumId: '', selectionVersionId: '', versionNumber: 0, finalizedAt: '', items: [] }
const job = useLocalPhotoFilter({ mode: props.mode, manifest: () => props.manifest ?? EMPTY_MANIFEST, storageKey: props.storageKey, reportMatch: props.reportMatch })
const items = computed(() => props.manifest?.items ?? [])
const notesCount = computed(() => items.value.filter(item => item.notes.length > 0).length)
const showPreview = computed(() => !!job.preview.value && (job.phase.value === 'preview' || job.phase.value === 'copying' || job.phase.value === 'result'))

function downloadFilenames() {
  const content = items.value.map(item => item.originalFilename).join('\n') + '\n'
  const url = URL.createObjectURL(new Blob([content], { type: 'text/plain;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'filenames.txt'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <div class="mt-4">
    <p v-if="mode === 'album' && manifest" class="text-pretty text-muted">Phiên bản {{ manifest.versionNumber }} · {{ manifest.items.length }} ảnh · Chỉ copy, không sửa ảnh gốc</p>
    <template v-if="!job.supported.value">
      <p class="mt-6 rounded-xl border border-warn-line bg-warn-soft p-4 text-warn" role="status">Trình duyệt này không hỗ trợ chọn và copy thư mục. Dùng Chrome hoặc Edge trên macOS/Windows để lọc ảnh.<template v-if="mode === 'album'"> Bạn vẫn có thể xuất danh sách và ghi chú.</template></p>
      <div v-if="mode === 'album'" class="mt-4 grid gap-2 sm:flex sm:flex-wrap sm:gap-3"><UiButton variant="secondary" @click="downloadFilenames">Tải tên file TXT</UiButton><UiButton variant="secondary" @click="job.downloadReport('notes')">Tải ghi chú CSV</UiButton></div>
    </template>

    <div class="mt-6 grid items-start gap-4 sm:mt-8 sm:gap-6" :class="mode === 'album' && 'lg:grid-cols-[minmax(0,1fr)_20rem]'">
      <div class="space-y-4 sm:space-y-6">
        <LocalFilterSourceStep :job="job" :mode="mode" :step="1" />
        <LocalFilterPreviewList v-if="showPreview" :job="job" :mode="mode" :step="2" />
      </div>

      <aside v-if="mode === 'album' && manifest" class="space-y-4">
        <section aria-labelledby="filter-guide" class="rounded-3xl border border-line bg-white p-4 sm:p-5">
          <h2 id="filter-guide" class="text-xs font-bold uppercase tracking-[.16em] text-brand-soft">Cách dùng</h2>
          <ol class="mt-3 space-y-3 text-sm">
            <li class="flex gap-3"><span aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">1</span><span>Bấm <strong>Chọn thư mục ảnh gốc</strong>. Hệ thống tự quét và so khớp.</span></li>
            <li class="flex gap-3"><span aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">2</span><span>Xem mục <strong>Cần xem</strong>: ảnh thiếu, trùng tên, đuôi lạ.</span></li>
            <li class="flex gap-3"><span aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">3</span><span>Bấm <strong>Copy</strong> ở cuối màn hình. Ảnh và ghi chú vào <span translate="no">SELECTED</span>.</span></li>
          </ol>
        </section>
        <section aria-labelledby="filter-manifest" class="rounded-3xl border border-line bg-white p-4 sm:p-5">
          <h2 id="filter-manifest" class="text-xs font-bold uppercase tracking-[.16em] text-brand-soft">Danh sách đã chốt</h2>
          <p class="mt-2 text-2xl font-semibold tabular-nums">{{ manifest.items.length }} <span class="text-base font-medium text-muted">ảnh</span></p>
          <p class="mt-1 text-sm text-muted tabular-nums">Phiên bản {{ manifest.versionNumber }} · {{ notesCount }} ảnh có ghi chú</p>
          <details class="mt-3 rounded-xl border border-line px-3 py-1 open:pb-3"><summary class="focus-ring flex min-h-11 cursor-pointer items-center rounded text-sm font-semibold text-brand">Xem tên file</summary>
            <ul class="max-h-60 space-y-1 overflow-auto overscroll-contain text-xs" translate="no">
              <li v-for="item in manifest.items" :key="item.photoId" class="truncate" :title="item.originalFilename">{{ item.originalFilename }}</li>
            </ul>
          </details>
        </section>
      </aside>
    </div>

    <p v-if="job.message.value" class="mt-5 rounded-xl bg-tint p-4 text-sm" role="status">{{ job.message.value }}</p>
    <p v-if="job.reportError.value" class="mt-3 text-sm text-danger" role="alert">{{ job.reportError.value }}</p>

    <LocalFilterActionBar v-if="showPreview" :job="job" />
  </div>
</template>
