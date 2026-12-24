<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Message } from '~/composables/useMessageText'
import type { DownloadCapabilities } from '~~/shared/domain/download-policy'
import type { ClientDownloadPlan, DownloadMode, SaveBatch, SaveBatchState, TransferNotice } from '~/composables/useAlbumDownload'
import type { Failure } from '~/lib/error-code'

const props = defineProps<{
  mode: DownloadMode; basketCount: number; selectedCount: number; capabilities: DownloadCapabilities;
  plan: ClientDownloadPlan | null; busy: boolean; error: Failure | null;
  shareEligible: boolean; shareReady: boolean; shareStatus: Message | null;
  transferBusy: boolean; transferPart: number | null; transferBytes: number;
  completedParts: ReadonlySet<number>; failedParts: Record<number, Failure>; transferMessage: TransferNotice
  photosMode: boolean; batches: SaveBatch[]; batchState: Record<number, SaveBatchState>
}>()
const emit = defineEmits<{ close: []; mode: [mode: DownloadMode]; clear: []; prepare: [];
  prepareFiles: []; share: []; downloadPart: [index: number]; cancel: []; saveBatch: [index: number]; retryBatch: [index: number] }>()
const { failureText } = useErrorText()
const { t } = useI18n()
const { say, messageText } = useMessageText()
const format = useLocaleFormat()
const megabytes = (bytes: number) => format.number(bytes / 1048576, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const transferText = computed(() => {
  const notice = props.transferMessage
  if (!notice || 'key' in notice || notice.part === undefined) return messageText(notice)
  return say('gallery.download.partFailed', { part: notice.part + 1, reason: failureText(notice) })
})
const dialog = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
let returnFocus: HTMLElement | null = null
onMounted(async () => {
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  window.addEventListener('keydown', onKeydown)
  await nextTick()
  closeButton.value?.focus()
})
onBeforeUnmount(() => { window.removeEventListener('keydown', onKeydown); returnFocus?.focus({ preventScroll: true }) })
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') { event.preventDefault(); emit('close'); return }
  if (event.key !== 'Tab' || !dialog.value) return
  const focusable = [...dialog.value.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled)')]
  if (!focusable.length) return
  const first = focusable[0]!
  const last = focusable.at(-1)!
  if (!dialog.value.contains(document.activeElement)) { event.preventDefault(); first.focus() }
  else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
}
const prepareLabel = computed(() => props.mode === 'basket'
  ? say('gallery.download.prepare', { count: props.basketCount })
  : props.mode === 'all' ? t('gallery.download.prepareAll') : say('gallery.download.prepare', { count: props.selectedCount }))
const savedPhotos = computed(() => props.batches.reduce((sum, batch) =>
  sum + (props.batchState[batch.index]?.status === 'saved' ? batch.items.length : 0), 0))
function batchLabel(batch: SaveBatch) {
  const state = props.batchState[batch.index]
  if (state?.status === 'loading') return say('gallery.batch.loading', { loaded: state.loaded, total: batch.items.length })
  const kind = state?.status ?? 'waiting'
  return props.batches.length === 1
    ? say(`gallery.batch.${kind}All`, { count: batch.items.length })
    : say(`gallery.batch.${kind}Range`, { from: batch.start + 1, to: batch.start + batch.items.length })
}
function onBatch(batch: SaveBatch) {
  const status = props.batchState[batch.index]?.status
  if (status === 'ready') emit('saveBatch', batch.index)
  else if (status === 'error') emit('retryBatch', batch.index)
}
</script>

<template>
  <div class="fixed inset-0 z-40 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4" @click.self="emit('close')">
    <section ref="dialog" role="dialog" aria-modal="true" aria-labelledby="download-sheet-title" class="max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white px-5 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink shadow-xl sm:rounded-3xl sm:p-6">
      <div class="flex items-start justify-between gap-3">
        <div><h2 id="download-sheet-title" class="text-xl font-semibold">{{ t('gallery.download.title') }}</h2><p class="mt-1 text-sm text-muted">{{ t('gallery.download.basketNote') }}</p></div>
        <button ref="closeButton" type="button" class="focus-ring grid size-11 shrink-0 place-items-center rounded-full text-xl text-muted hover:bg-tint" :aria-label="t('gallery.download.close')" @click="emit('close')">✕</button>
      </div>
      <div class="mt-5 grid gap-2">
        <button v-if="capabilities.canSelected && selectedCount" type="button" class="focus-ring min-h-12 rounded-xl border px-4 text-left text-sm font-semibold" :class="mode === 'selected' ? 'border-brand bg-tint text-brand' : 'border-line hover:bg-tint'" @click="emit('mode', 'selected')">{{ say(capabilities.selectedSource === 'snapshot' ? 'gallery.download.finalizedSet' : 'gallery.download.currentSet', { count: selectedCount }) }}</button>
        <button v-if="capabilities.canSelected" type="button" class="focus-ring min-h-12 rounded-xl border px-4 text-left text-sm font-semibold" :class="mode === 'basket' ? 'border-brand bg-tint text-brand' : 'border-line hover:bg-tint'" @click="emit('mode', 'basket'); emit('close')">{{ say('gallery.download.chooseOther', { count: basketCount }) }}</button>
        <button v-if="capabilities.canAll" type="button" class="focus-ring min-h-12 rounded-xl border px-4 text-left text-sm font-semibold" :class="mode === 'all' ? 'border-brand bg-tint text-brand' : 'border-line hover:bg-tint'" @click="emit('mode', 'all')">{{ t('gallery.download.all') }}</button>
      </div>
      <p v-if="capabilities.reason === 'waiting_for_finalize'" class="mt-3 text-sm text-muted">{{ t('gallery.download.waiting') }}</p>
      <div v-if="mode === 'basket'" class="mt-4 flex items-center justify-between gap-3">
        <p class="text-sm text-muted">{{ say('gallery.island.basket', { count: basketCount }) }}</p>
        <button type="button" class="focus-ring min-h-11 rounded-lg px-2 text-sm font-semibold text-brand disabled:opacity-50" :disabled="basketCount === 0" @click="emit('clear')">{{ t('gallery.download.clear') }}</button>
      </div>
      <p v-if="error" role="alert" class="mt-3 text-sm text-danger">{{ failureText(error) }}</p>
      <button type="button" class="focus-ring mt-4 min-h-12 w-full rounded-full bg-brand px-5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50" :disabled="busy || (mode === 'basket' && (!capabilities.canSelected || basketCount === 0)) || (mode === 'selected' && (!capabilities.canSelected || selectedCount === 0)) || (mode === 'all' && !capabilities.canAll)" @click="emit('prepare')">{{ busy ? t('gallery.download.planning') : prepareLabel }}</button>
      <section v-if="plan" class="mt-5 border-t border-line pt-4" :aria-label="t('gallery.download.plan')">
        <template v-if="photosMode && batches.length">
          <h3 class="font-semibold">{{ say('gallery.download.saveTitle', { count: plan.totalFiles }) }}</h3>
          <p class="mt-1 text-xs text-muted">{{ say('gallery.download.saveHelp', { saved: savedPhotos, total: plan.totalFiles }) }}</p>
          <ol class="mt-3 space-y-2">
            <li v-for="batch in batches" :key="batch.index">
              <button type="button" class="focus-ring min-h-12 w-full rounded-full px-4 text-sm font-semibold disabled:cursor-wait" :class="batchState[batch.index]?.status === 'ready' ? 'bg-brand text-white' : batchState[batch.index]?.status === 'error' ? 'border border-danger text-danger' : 'border border-line text-muted'" :disabled="!['ready', 'error'].includes(batchState[batch.index]?.status ?? '')" :aria-busy="batchState[batch.index]?.status === 'loading'" @click="onBatch(batch)">{{ batchLabel(batch) }}</button>
              <p v-if="batchState[batch.index]?.failure" role="alert" class="mt-1 text-xs text-danger">{{ failureText(batchState[batch.index]?.failure) }}</p>
            </li>
          </ol>
          <details class="mt-4 text-sm">
            <summary class="focus-ring min-h-11 cursor-pointer py-2 font-semibold text-brand">{{ t('gallery.download.zipSummary') }}</summary>
            <ol class="mt-2 space-y-2"><li v-for="part in plan.parts" :key="part.index" class="rounded-xl border border-line bg-canvas px-3 py-2"><span class="break-all font-medium">{{ say('gallery.download.partFile', { part: part.index + 1, filename: part.filename }) }}</span><span class="block text-muted">{{ say('gallery.download.partSize', { count: part.count, size: megabytes(part.byteLength) }) }}</span><button type="button" class="focus-ring mt-2 min-h-11 rounded-full border border-brand px-4 text-sm font-semibold text-brand" @click="emit('downloadPart', part.index)">{{ say('gallery.download.downloadPart', { part: part.index + 1 }) }}</button></li></ol>
          </details>
          <p v-if="transferMessage" role="status" class="mt-3 text-sm text-muted">{{ transferText }}</p>
        </template>
        <template v-else>
        <p v-if="photosMode" class="mb-3 text-sm text-muted">{{ t('gallery.download.overLimit') }}</p>
        <h3 class="font-semibold">{{ t('gallery.download.summary', { photos: say('gallery.download.photoCount', { count: plan.totalFiles }), parts: say('gallery.download.partCount', { count: plan.parts.length }) }) }}</h3>
        <p class="mt-1 text-xs text-muted">{{ t('gallery.download.partsHelp') }}</p>
        <div v-if="shareEligible" class="mt-4 flex flex-wrap gap-2">
          <button type="button" class="focus-ring min-h-11 rounded-full border border-brand px-4 text-sm font-semibold text-brand disabled:opacity-50" :disabled="transferBusy" @click="emit('prepareFiles')">{{ t(transferBusy ? 'gallery.download.preparing' : 'gallery.download.prepareFiles') }}</button>
          <button v-if="shareReady" type="button" class="focus-ring min-h-11 rounded-full bg-brand px-4 text-sm font-semibold text-white" @click="emit('share')">{{ t('gallery.download.openShare') }}</button>
        </div>
        <ol class="mt-3 space-y-2"><li v-for="part in plan.parts" :key="part.index" class="rounded-xl border border-line bg-canvas px-3 py-2 text-sm"><span class="break-all font-medium">{{ say('gallery.download.partFile', { part: part.index + 1, filename: part.filename }) }}</span><span class="block text-muted">{{ say('gallery.download.partSize', { count: part.count, size: megabytes(part.byteLength) }) }}</span><button type="button" class="focus-ring mt-2 min-h-11 rounded-full bg-brand px-4 text-sm font-semibold text-white disabled:opacity-50" :disabled="transferBusy" @click="emit('downloadPart', part.index)">{{ say(failedParts[part.index] ? 'gallery.download.retryPart' : 'gallery.download.downloadPart', { part: part.index + 1 }) }}</button><span v-if="completedParts.has(part.index) && !failedParts[part.index] && transferPart !== part.index" class="ml-2 text-xs text-brand">{{ t('gallery.download.transferred') }}</span></li></ol>
        <p v-if="plan.unavailable.length" class="mt-3 text-sm text-danger">{{ say('gallery.download.unavailable', { count: plan.unavailable.length }) }}</p>
        <p v-if="transferBusy && transferPart !== null" role="status" class="mt-3 text-sm text-muted">{{ say('gallery.download.progress', { part: transferPart + 1, size: megabytes(transferBytes) }) }}</p>
        <button v-if="transferBusy" type="button" class="focus-ring mt-2 min-h-11 rounded-full border border-line-strong px-4 text-sm font-semibold text-ink" @click="emit('cancel')">{{ t('gallery.download.stop') }}</button>
        <p v-if="transferMessage" role="status" class="mt-3 text-sm text-muted">{{ transferText }}</p>
        <p v-if="shareStatus" role="status" class="mt-2 text-sm text-muted">{{ messageText(shareStatus) }}</p>
        </template>
      </section>
    </section>
  </div>
</template>
