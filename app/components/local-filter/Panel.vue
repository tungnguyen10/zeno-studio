<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { parseRequestedNames } from '~~/shared/domain/requested-names'
import { useLocalPhotoFilter, type FileMatchCounts, type FilterManifest } from '~~/app/composables/useLocalPhotoFilter'

const props = defineProps<{
  mode: 'album' | 'standalone'
  /** Required when mode is 'album'. */
  manifest?: FilterManifest
  reportMatch?: (counts: FileMatchCounts) => Promise<void>
  storageKey: string
}>()

const EMPTY_MANIFEST: FilterManifest = { cycle: 0, albumId: '', selectionVersionId: '', versionNumber: 0, finalizedAt: '', items: [] }
const standalone = props.mode === 'standalone'
const requestedText = ref('')
const debouncedText = ref('')
let debounceTimer: ReturnType<typeof setTimeout> | undefined
watch(requestedText, text => {
  clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => { debouncedText.value = text }, 300)
})
onBeforeUnmount(() => clearTimeout(debounceTimer))
const typedNames = computed(() => parseRequestedNames(requestedText.value))
const standaloneManifest = computed<FilterManifest>(() => ({ ...EMPTY_MANIFEST, items: parseRequestedNames(debouncedText.value).items }))
const job = useLocalPhotoFilter({ mode: props.mode, manifest: () => standalone ? standaloneManifest.value : props.manifest ?? EMPTY_MANIFEST, storageKey: props.storageKey, reportMatch: props.reportMatch })
// Browser support is only known on the client (the job checks it on mount, before this hook runs):
// without this the server-rendered page flashes the unsupported warning on every visit.
const supportChecked = ref(false)
const canReadClipboard = ref(false)
onMounted(() => {
  supportChecked.value = true
  canReadClipboard.value = typeof navigator.clipboard?.readText === 'function'
})
const pasteError = ref('')
async function pasteNames() {
  pasteError.value = ''
  try {
    const text = await navigator.clipboard.readText()
    if (text.trim()) requestedText.value = text
    else pasteError.value = 'Bộ nhớ tạm đang trống. Hãy copy danh sách tên trước.'
  } catch {
    pasteError.value = 'Trình duyệt chưa cho đọc bộ nhớ tạm. Bấm vào ô bên dưới rồi nhấn ⌘V hoặc Ctrl+V.'
  }
}
const items = computed(() => props.manifest?.items ?? [])
const stepOffset = standalone ? 1 : 0
const notesCount = computed(() => items.value.filter(item => item.notes.length > 0).length)
const copying = computed(() => job.phase.value === 'copying')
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
    <template v-if="supportChecked && !job.supported.value">
      <p class="mt-6 rounded-xl border border-warn-line bg-warn-soft p-4 text-warn" role="status">Trình duyệt này không hỗ trợ chọn và copy thư mục. Dùng Chrome hoặc Edge trên macOS/Windows để lọc ảnh.<template v-if="mode === 'album'"> Bạn vẫn có thể xuất danh sách và ghi chú.</template></p>
      <div v-if="mode === 'album'" class="mt-4 grid gap-2 sm:flex sm:flex-wrap sm:gap-3"><UiButton variant="secondary" @click="downloadFilenames">Tải tên file TXT</UiButton><UiButton variant="secondary" @click="job.downloadReport('notes')">Tải ghi chú CSV</UiButton></div>
    </template>

    <div class="mt-6 grid grid-cols-1 items-start gap-4 sm:mt-8 sm:gap-6" :class="mode === 'album' && 'lg:grid-cols-[minmax(0,1fr)_20rem]'">
      <div class="space-y-4 sm:space-y-6">
        <!-- The tool only runs on desktop Chrome/Edge: put the two setup steps side by side there. -->
        <div :class="standalone && 'grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2'">
          <UiStepCard v-if="mode === 'standalone'" :step="1" title="Danh sách ảnh" description="Dán tên file khách đã chọn từ album, tin nhắn hoặc bảng tính. Tên JPG vẫn tìm ra file RAW cùng tên.">
            <div class="flex h-full flex-col">
              <div class="flex min-h-11 items-end justify-between gap-3">
                <label for="requested" class="pb-1 text-sm font-semibold">Tên file cần tìm</label>
                <UiButton v-if="requestedText" variant="ghost" size="sm" class="-mr-2" :disabled="copying" @click="requestedText = ''">Xóa</UiButton>
                <UiButton v-else-if="canReadClipboard" variant="ghost" size="sm" class="-mr-2" :disabled="copying" @click="pasteNames">Dán từ bộ nhớ tạm</UiButton>
              </div>
              <UiTextarea id="requested" v-model="requestedText" :disabled="copying" rows="8" name="requested" autocomplete="off" spellcheck="false" placeholder="DSC_0123.JPG&#10;DSC_0124.JPG" aria-describedby="requested-hint" class="mt-1.5 min-h-48 flex-1 resize-y bg-canvas px-4 py-3 font-mono text-sm leading-7" />
              <p id="requested-hint" class="mt-1.5 text-xs text-muted tabular-nums"><span class="font-semibold text-ink">{{ typedNames.names.length }} tên</span><template v-if="typedNames.duplicateCount"> · bỏ {{ typedNames.duplicateCount }} tên lặp</template> · mỗi dòng, dấu phẩy hoặc chấm phẩy</p>
              <p v-if="pasteError" class="mt-1.5 text-sm text-warn" role="status">{{ pasteError }}</p>
            </div>
          </UiStepCard>
          <LocalFilterSourceStep :job="job" :mode="mode" :step="1 + stepOffset" :awaiting-names="standalone && typedNames.names.length === 0" />
        </div>
        <LocalFilterPreviewList v-if="showPreview" :job="job" :mode="mode" :step="2 + stepOffset" />
      </div>

      <aside v-if="mode === 'album' && manifest" class="space-y-4">
        <section aria-labelledby="filter-guide" class="rounded-3xl border border-line bg-white p-4 sm:p-5">
          <h2 id="filter-guide" class="text-xs font-bold uppercase tracking-[.16em] text-brand-soft">Cách dùng</h2>
          <ol class="mt-3 space-y-3 text-sm">
            <li class="flex gap-3"><span aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-full bg-brand text-xs font-bold text-white">1</span><span>Bấm <strong>Chọn thư mục ảnh gốc</strong> hoặc kéo thư mục vào. Hệ thống tự quét và so khớp.</span></li>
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

    <p v-if="job.message.value" class="mt-5 rounded-xl p-4 text-sm" :class="job.messageTone.value === 'error' ? 'bg-danger-soft text-danger' : 'bg-tint'" :role="job.messageTone.value === 'error' ? 'alert' : 'status'">{{ job.message.value }}</p>
    <p v-if="job.reportError.value" class="mt-3 text-sm text-danger" role="alert">{{ job.reportError.value }}</p>

    <LocalFilterActionBar v-if="showPreview" :job="job" />
  </div>
</template>
