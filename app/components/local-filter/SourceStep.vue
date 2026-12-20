<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { LocalFilterJob } from '~~/app/composables/useLocalPhotoFilter'

const props = defineProps<{ job: LocalFilterJob; mode: 'album' | 'standalone'; step: number }>()

const copying = computed(() => props.job.phase.value === 'copying')
const scanning = computed(() => props.job.phase.value === 'scanning')
const canPick = computed(() => props.job.supported.value && !scanning.value && !copying.value)
// One-click reuse is the main action only until a source is in use.
const reuseName = computed(() => !props.job.source.value ? props.job.remembered.value?.handle.name ?? '' : '')
const showForget = computed(() => !!props.job.source.value && !!props.job.remembered.value)

// Drag and drop is an enhancement on top of the picker buttons (which stay the keyboard path).
const dropSupported = ref(false)
const dragging = ref(false)
onMounted(() => { dropSupported.value = typeof DataTransferItem !== 'undefined' && 'getAsFileSystemHandle' in DataTransferItem.prototype })

type HandleItem = DataTransferItem & { getAsFileSystemHandle(): Promise<FileSystemHandle | null> }
function onDragOver(event: DragEvent) {
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = canPick.value ? 'copy' : 'none'
  dragging.value = canPick.value
}
async function onDrop(event: DragEvent) {
  event.preventDefault()
  dragging.value = false
  if (!canPick.value) return
  if ((event.dataTransfer?.items.length ?? 0) > 1) { props.job.rejectMultipleDrop(); return }
  const item = event.dataTransfer?.items[0] as HandleItem | undefined
  // The handle must be requested synchronously: the drag data is gone once the handler yields.
  const pending = item?.kind === 'file' ? item.getAsFileSystemHandle() : Promise.resolve(null)
  await props.job.useDroppedHandle(await pending.catch(() => null))
}
const description = computed(() => props.mode === 'album'
  ? 'Danh sách ảnh đã chốt được dùng sẵn. Chọn thư mục chứa ảnh gốc, hệ thống tự quét và so khớp.'
  : 'Chọn thư mục chứa ảnh gốc, hệ thống tự quét và so khớp với danh sách tên.')
const fileTypeOptions = [
  { value: 'raw', label: 'RAW (mọi đuôi)' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'all', label: 'RAW + JPEG' },
  { value: 'custom', label: 'Tùy chỉnh' },
] as const
const matchByOptions = [{ value: 'stem', label: 'Tên gốc JPG → RAW' }, { value: 'full', label: 'Tên file đầy đủ' }] as const
const optionsSummary = computed(() => props.job.fileType.value === 'raw' && props.job.matchBy.value === 'stem' ? 'Danh sách JPG → file RAW' : 'Tùy chỉnh')
</script>

<template>
  <UiStepCard :step="step" title="Chọn thư mục ảnh gốc" :description="description">
    <div class="flex flex-wrap items-center gap-2 sm:gap-3">
      <template v-if="reuseName">
        <UiButton :disabled="!canPick" class="max-w-full" @click="job.reuseSource()">Dùng lại thư mục <span translate="no" class="min-w-0 truncate">{{ reuseName }}</span></UiButton>
        <UiButton variant="ghost" size="sm" :disabled="!canPick" @click="job.chooseSource()">Chọn thư mục khác</UiButton>
      </template>
      <UiButton v-else :disabled="!canPick" @click="job.chooseSource()">Chọn thư mục ảnh gốc</UiButton>
      <UiButton variant="ghost" size="sm" :disabled="!canPick" @click="job.chooseSource(true)">Nguồn chỉ đọc</UiButton>
    </div>
    <div
      v-if="job.supported.value && dropSupported"
      data-testid="source-drop-zone"
      role="group"
      aria-label="Vùng kéo thả thư mục ảnh gốc"
      class="mt-3 grid min-h-16 place-items-center rounded-xl border-2 border-dashed px-4 py-3 text-center text-sm text-pretty transition-colors"
      :class="dragging ? 'border-brand bg-tint text-brand' : 'border-line text-muted'"
      @dragenter.prevent="dragging = canPick"
      @dragover="onDragOver"
      @dragleave="dragging = false"
      @drop="onDrop"
    >Hoặc kéo thả thư mục ảnh gốc vào đây</div>
    <div v-if="job.source.value" class="mt-3 flex flex-wrap items-center gap-x-2">
      <p class="min-w-0 break-all text-sm font-medium text-brand"><span aria-hidden="true">✓ </span><span translate="no">{{ job.source.value.name }}</span>{{ job.sourceReadOnly.value ? ' · chỉ đọc' : '' }}</p>
      <UiButton variant="ghost" size="sm" :disabled="scanning || copying" @click="job.scan">Quét lại</UiButton>
      <UiButton v-if="showForget" variant="ghost" size="sm" :disabled="copying" @click="job.forgetSource()">Quên thư mục này</UiButton>
    </div>
    <p v-if="scanning" class="mt-3 text-sm tabular-nums" role="status">Đang quét {{ job.scanCount.value }} mục…</p>
    <UiButton v-if="scanning" variant="ghost" size="sm" class="mt-2" @click="job.stop">Dừng quét</UiButton>

    <LocalFilterDestination :job="job" class="mt-4" />

    <details class="mt-5 rounded-xl border border-line px-4 py-1 open:pb-4">
      <summary class="focus-ring flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded text-sm font-semibold text-muted">Tùy chọn nâng cao<span class="font-normal">{{ optionsSummary }}</span></summary>
      <fieldset :disabled="copying" class="disabled:opacity-60">
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <label class="text-sm font-semibold">Loại file<UiSelect v-model="job.fileType.value" label="Loại file" name="file-type" :options="fileTypeOptions" :disabled="copying" class="mt-1" /></label>
          <label class="text-sm font-semibold">So khớp<UiSelect v-model="job.matchBy.value" label="So khớp" name="match-by" :options="matchByOptions" :disabled="copying" class="mt-1" /></label>
        </div>
        <label v-if="job.fileType.value === 'custom'" class="mt-3 block text-sm font-semibold">Phần mở rộng ảnh<UiInput v-model="job.customExtensions.value" name="custom-extensions" autocomplete="off" spellcheck="false" class="mt-1" placeholder=".tif, .png…" /></label>
        <label class="mt-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm"><UiCheckbox v-model="job.includeSidecar.value" /> Copy sidecar .xmp cùng ảnh đã khớp</label>
        <label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><UiCheckbox v-model="job.preserveFolders.value" /> Giữ cấu trúc thư mục nguồn khi copy</label>
      </fieldset>
    </details>
  </UiStepCard>
</template>
