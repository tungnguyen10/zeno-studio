<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, onMounted, ref } from 'vue'
import type { LocalFilterJob } from '~~/app/composables/useLocalPhotoFilter'

const props = defineProps<{ job: LocalFilterJob; mode: 'album' | 'standalone'; step: number; awaitingNames?: boolean }>()

const { t } = useI18n()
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
const dropEnabled = computed(() => props.job.supported.value && dropSupported.value)

type HandleItem = DataTransferItem & { getAsFileSystemHandle(): Promise<FileSystemHandle | null> }
function onDragOver(event: DragEvent) {
  if (!dropEnabled.value) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = canPick.value ? 'copy' : 'none'
  dragging.value = canPick.value
}
function onDragLeave(event: DragEvent) {
  // Moving over the buttons inside the zone fires dragleave on the zone; only a real exit ends the highlight.
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) dragging.value = false
}
async function onDrop(event: DragEvent) {
  if (!dropEnabled.value) return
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
  ? t('filter.source.descriptionAlbum')
  : t('filter.source.description'))
const fileTypeOptions = computed(() => (['raw', 'jpeg', 'all', 'custom'] as const).map(value => ({ value, label: t(`filter.source.types.${value}`) })))
const matchByOptions = computed(() => [{ value: 'stem' as const, label: t('filter.source.matchStem') }, { value: 'full' as const, label: t('filter.source.matchFull') }])
const optionsSummary = computed(() => props.job.fileType.value === 'raw' && props.job.matchBy.value === 'stem' ? t('filter.source.summaryDefault') : t('filter.source.summaryCustom'))
</script>

<template>
  <UiStepCard :step="step" :title="t('filter.source.title')" :description="description">
    <div
      :data-testid="dropEnabled ? 'source-drop-zone' : undefined"
      :role="dropEnabled ? 'group' : undefined"
      :aria-label="dropEnabled ? t('filter.source.dropZone') : undefined"
      class="rounded-2xl transition-colors motion-reduce:transition-none"
      :class="dropEnabled && ['border-2 border-dashed px-4 py-5 text-center sm:py-6', dragging ? 'border-brand bg-tint' : 'border-line-strong bg-canvas']"
      @dragenter="dropEnabled && $event.preventDefault()"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @drop="onDrop"
    >
      <svg v-if="dropEnabled" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="mx-auto mb-3 size-9 transition-colors motion-reduce:transition-none" :class="dragging ? 'text-brand' : 'text-brand-soft'"><path d="M3 7.5A2.5 2.5 0 0 1 5.5 5h3.6l2 2.2h7.4A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5Z" /><path d="M12 11v5m-2.2-2.2L12 16l2.2-2.2" /></svg>
      <div class="flex flex-wrap items-center gap-2 sm:gap-3" :class="dropEnabled && 'justify-center'">
        <template v-if="reuseName">
          <UiButton :disabled="!canPick" class="max-w-full" @click="job.reuseSource()">{{ t('filter.source.reuse') }} <span translate="no" class="min-w-0 truncate">{{ reuseName }}</span></UiButton>
          <UiButton variant="ghost" size="sm" :disabled="!canPick" @click="job.chooseSource()">{{ t('filter.source.chooseOther') }}</UiButton>
        </template>
        <UiButton v-else :disabled="!canPick" @click="job.chooseSource()">{{ t('filter.source.choose') }}</UiButton>
        <UiButton variant="ghost" size="sm" :disabled="!canPick" @click="job.chooseSource(true)">{{ t('filter.source.readOnlyPick') }}</UiButton>
      </div>
      <p v-if="dropEnabled" class="mt-3 text-sm text-pretty" :class="dragging ? 'font-semibold text-brand' : 'text-muted'">{{ dragging ? t('filter.source.dropNow') : t('filter.source.dropHint') }}</p>
    </div>

    <p v-if="awaitingNames && !job.source.value" class="mt-3 text-sm text-pretty text-muted">{{ t('filter.source.awaitingNames') }}</p>

    <div v-if="job.source.value" class="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line py-1 pl-3 pr-1">
      <p class="flex min-w-0 flex-1 items-center gap-2 text-sm font-medium">
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" class="size-4 shrink-0 text-brand"><path d="M2 5.5A1.5 1.5 0 0 1 3.5 4h3.4l1.6 1.8h8A1.5 1.5 0 0 1 18 7.3v7.2a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 2 14.5Z" /></svg>
        <span class="sr-only">{{ t('filter.source.current') }}</span>
        <span translate="no" class="min-w-0 break-all">{{ job.source.value.name }}</span>
        <span v-if="job.sourceReadOnly.value" class="shrink-0 rounded-full bg-tint px-2 text-xs font-semibold text-brand">{{ t('filter.source.readOnly') }}</span>
      </p>
      <UiButton variant="ghost" size="sm" :disabled="scanning || copying" @click="job.scan">{{ t('filter.source.rescan') }}</UiButton>
      <UiButton v-if="showForget" variant="ghost" size="sm" :disabled="copying" @click="job.forgetSource()">{{ t('filter.source.forget') }}</UiButton>
    </div>

    <div v-if="scanning" class="mt-3 flex items-center gap-3 rounded-xl bg-tint py-1 pl-3 pr-1 text-sm">
      <span aria-hidden="true" class="size-4 shrink-0 rounded-full border-2 border-brand border-r-transparent motion-safe:animate-spin" />
      <p class="min-w-0 flex-1 tabular-nums" role="status">{{ t('filter.source.scanning', { count: job.scanCount.value }) }}</p>
      <UiButton variant="ghost" size="sm" @click="job.stop">{{ t('filter.source.stop') }}</UiButton>
    </div>

    <LocalFilterDestination :job="job" class="mt-4" />

    <details class="mt-5 rounded-xl border border-line px-4 py-1 open:pb-4">
      <summary class="focus-ring flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded text-sm font-semibold text-muted">{{ t('filter.source.advanced') }}<span class="font-normal">{{ optionsSummary }}</span></summary>
      <fieldset :disabled="copying" class="disabled:opacity-60">
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <label class="text-sm font-semibold">{{ t('filter.source.fileType') }}<UiSelect v-model="job.fileType.value" :label="t('filter.source.fileType')" name="file-type" :options="fileTypeOptions" :disabled="copying" class="mt-1" /></label>
          <label class="text-sm font-semibold">{{ t('filter.source.matchBy') }}<UiSelect v-model="job.matchBy.value" :label="t('filter.source.matchBy')" name="match-by" :options="matchByOptions" :disabled="copying" class="mt-1" /></label>
        </div>
        <label v-if="job.fileType.value === 'custom'" class="mt-3 block text-sm font-semibold">{{ t('filter.source.extensions') }}<UiInput v-model="job.customExtensions.value" name="custom-extensions" autocomplete="off" spellcheck="false" class="mt-1" placeholder=".tif, .png…" /></label>
        <label class="mt-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm"><UiCheckbox v-model="job.includeSidecar.value" /> {{ t('filter.source.sidecar') }}</label>
        <label class="flex min-h-11 cursor-pointer items-center gap-2 text-sm"><UiCheckbox v-model="job.preserveFolders.value" /> {{ t('filter.source.preserve') }}</label>
      </fieldset>
    </details>
  </UiStepCard>
</template>
