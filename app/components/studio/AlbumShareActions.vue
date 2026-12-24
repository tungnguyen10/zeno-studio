<script setup lang="ts">
import { trackAnalyticsEvent } from '~/lib/analytics-events'
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { photoCountBucket } from '~/lib/analytics-model'
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import QRCode from 'qrcode'
import { useI18n } from 'vue-i18n'
import type { AlbumStatus } from '~~/shared/domain/album-status'
import type { Failure } from '~/lib/error-code'
import { buildShareMessage } from '~~/shared/domain/share-message'

const props = defineProps<{
  analytics?: AnalyticsIdentity
  photoCount?: number
  screenName?: 'studio_home' | 'album_create' | 'album_manage'
  studioId: string
  albumId: string
  status: AlbumStatus
  canPublish: boolean
  canShare: boolean
  primary?: boolean
  // List rows/cards: keep the link and QR in a dialog instead of growing inline.
  compact?: boolean
  // With `compact`: a secondary copy button that keeps its words and fills the row.
  labeled?: boolean
  albumTitle?: string
  // Lead with "Remind", which opens the dialog that holds the reminder message.
  remind?: boolean
  hidePanel?: boolean
}>()
const emit = defineEmits<{ published: [] }>()

// Tokens are stored hashed server-side and can't be re-read, so cache the resolved link here
// to avoid minting a new customer token every time the studio reopens this page.
const { t } = useI18n()
const { locale } = useAppLocale()
const storageKey = `zeno-studio:album-link:${props.albumId}`

const link = ref('')
const resolvedAnalytics = ref<AnalyticsIdentity>()
onMounted(() => {
  try { link.value = localStorage.getItem(storageKey) ?? '' }
  catch { /* Sharing remains available without persistent storage. */ }
})
function persistLink(value: string) {
  try { localStorage.setItem(storageKey, value) }
  catch { /* Keep the resolved link in memory when storage is blocked. */ }
}
const copied = ref(false)
const qrDataUrl = ref('')
const qrError = ref(false)
// Regenerate lazily if the link ever changes, instead of showing a stale code.
watch(link, () => { qrDataUrl.value = ''; qrError.value = false })

async function generateQr() {
  if (qrDataUrl.value || !link.value) return
  try { qrDataUrl.value = await QRCode.toDataURL(link.value, { margin: 1, width: 200 }) }
  catch { qrError.value = true }
}

function toggleQr(event: Event) {
  if ((event.target as HTMLDetailsElement).open) void generateQr()
}

const panelOpen = ref(false)
watch([panelOpen, link], ([open]) => { if (open) void generateQr() })
const busy = ref<'publish' | 'share' | null>(null)
// `quiet` messages are announced to screen readers only; the button label already shows them.
const message = shallowRef<{ text: string; tone: 'info' | 'quiet' | 'error' } | { failure: Failure; tone: 'error' } | null>(null)
const { failureText } = useErrorText()
// A failure is put into words here, so it follows the language.
const shown = computed(() => {
  const value = message.value
  return value && 'failure' in value ? { text: failureText(value.failure), tone: value.tone } : value
})
const publishedNow = ref(false)

const status = computed(() => publishedNow.value ? 'PUBLISHED' : props.status)
const showPublish = computed(() => status.value === 'DRAFT' && props.canPublish)
const showShare = computed(() => ['PUBLISHED', 'FINALIZED', 'DELIVERED'].includes(status.value) && props.canShare)
const showRemind = computed(() => !!props.remind && status.value === 'PUBLISHED' && props.canShare)

const base = 'focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors disabled:opacity-50 sm:px-5'
const buttonClass = computed(() => [base, props.primary ? 'bg-brand text-white hover:bg-brand-dark' : 'border border-line bg-white text-brand hover:bg-tint'])
// In list rows a secondary copy action shrinks to an icon so each row keeps one line of actions.
const shareIconOnly = computed(() => props.compact && !props.primary && !props.labeled)
const shareLabel = computed(() => t(busy.value === 'share' ? 'studio.share.gettingLink' : copied.value ? 'studio.share.copied' : 'studio.share.copyLink'))
// List rows repeat these buttons, so their names say which album they act on.
const named = (action: string) => props.albumTitle ? t('studio.share.named', { action, title: props.albumTitle }) : action
const iconButtonClass = 'focus-ring grid size-11 shrink-0 place-items-center rounded-full border border-line bg-white text-brand transition-colors hover:bg-tint disabled:opacity-50'

function shared(content: 'link' | 'message' = 'link') {
  trackAnalyticsEvent({ name: 'album_shared', analytics: resolvedAnalytics.value ?? props.analytics, actor_type: 'studio', screen_name: props.screenName ?? 'album_manage', share_method: 'clipboard', share_content: content, share_channel: 'copy_link' })
}

async function request(action: 'publish' | 'share') {
  if (busy.value) return
  busy.value = action
  message.value = null
  const analytics = props.analytics
  const pending = $fetch<{ customerToken: string; analytics?: AnalyticsIdentity; photoCount: number }>(`/api/studio/${props.studioId}/albums/${props.albumId}/${action}`, { method: 'POST' })
    .then(result => {
      resolvedAnalytics.value = result.analytics ?? analytics
      if (action === 'publish') trackAnalyticsEvent({ name: 'album_published', analytics: result.analytics ?? analytics, actor_type: 'studio', screen_name: props.screenName ?? 'album_manage', creation_flow: 'studio', photo_count_bucket: photoCountBucket(result.photoCount ?? props.photoCount ?? 0), event_id: `album_published:${(result.analytics ?? analytics)?.albumId}` })
      return `${location.origin}/album/${props.albumId}?token=${result.customerToken}`
    })
  // Start the clipboard write inside the click so Safari keeps the user activation.
  const copying = copy(pending, t('studio.share.linkCopied'), false)
  try {
    link.value = await pending
    persistLink(link.value)
    const ok = await copying
    if (ok) shared()
    if (action === 'publish') {
      publishedNow.value = true
      if (ok) message.value = { text: t('studio.share.publishedCopied'), tone: 'info' }
      emit('published')
    }
  } catch (cause) {
    // Getting a link has no sentence of its own; `generic` is the neutral one.
    message.value = { failure: { cause, action: action === 'publish' ? 'publish' : 'generic' }, tone: 'error' }
  } finally { busy.value = null }
}

async function share() {
  if (link.value) await copy(link.value)
  else await request('share')
}

async function openPanel() {
  if (!link.value) {
    busy.value = 'share'
    message.value = null
    try {
      const result = await $fetch<{ customerToken: string }>(`/api/studio/${props.studioId}/albums/${props.albumId}/share`, { method: 'POST' })
      link.value = `${location.origin}/album/${props.albumId}?token=${result.customerToken}`
      persistLink(link.value)
    } catch (cause) {
      message.value = { failure: { cause, action: 'generic' }, tone: 'error' }
      return
    } finally { busy.value = null }
  }
  panelOpen.value = true
}

let copiedTimer: ReturnType<typeof setTimeout> | undefined
onBeforeUnmount(() => clearTimeout(copiedTimer))
const messageCopied = ref(false)

async function copyMessage() {
  messageCopied.value = await copy(buildShareMessage({ albumTitle: props.albumTitle, link: link.value, locale: locale.value }), t('studio.share.messageCopied'), true, 'message')
  if (messageCopied.value) copied.value = false
}

async function copy(source: string | Promise<string>, success = t('studio.share.linkCopied'), report = true, content: 'link' | 'message' = 'link') {
  try {
    if (typeof source !== 'string' && typeof ClipboardItem !== 'undefined') {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': source.then(text => new Blob([text], { type: 'text/plain' })) })])
    } else {
      await navigator.clipboard.writeText(await source)
    }
    if (report) shared(content)
    message.value = { text: success, tone: 'quiet' }
    copied.value = true
    messageCopied.value = false
    clearTimeout(copiedTimer)
    copiedTimer = setTimeout(() => { copied.value = false; messageCopied.value = false }, 2500)
    return true
  } catch {
    // A failed link request is reported by `request`; only report clipboard failures here.
    if (await Promise.resolve(source).then(() => true, () => false)) {
      message.value = { text: t('studio.share.copyFailed'), tone: 'error' }
    }
    return false
  }
}
</script>

<template>
  <div class="contents">
    <button v-if="showPublish" type="button" :disabled="busy !== null" :aria-busy="busy === 'publish'" :class="buttonClass" @click="request('publish')">{{ busy === 'publish' ? t('studio.share.publishing') : t('studio.step.publish') }}</button>
    <button v-if="showRemind" type="button" :disabled="busy !== null" :aria-label="named(t('studio.share.remind'))" :class="buttonClass" @click="openPanel">{{ t('studio.share.remind') }}</button>
    <button v-if="showShare" type="button" :disabled="busy !== null" :aria-busy="busy === 'share'" :aria-label="named(shareLabel)" :title="shareIconOnly ? shareLabel : undefined" :class="shareIconOnly ? iconButtonClass : [buttonClass, labeled && 'flex-1']" @click="share">
      <svg v-if="copied" aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" class="size-4"><path fill-rule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.58l7.3-7.3a1 1 0 0 1 1.4 0Z" clip-rule="evenodd" /></svg>
      <svg v-else aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" class="size-4"><path d="M8.5 11.5a3 3 0 0 0 4.24 0l2.5-2.5a3 3 0 0 0-4.24-4.24L10 5.76" /><path d="M11.5 8.5a3 3 0 0 0-4.24 0l-2.5 2.5a3 3 0 0 0 4.24 4.24l1-1" /></svg>
      <template v-if="!shareIconOnly">{{ shareLabel }}</template>
    </button>
    <template v-if="compact">
      <button v-if="showShare && !remind && !hidePanel" type="button" :aria-label="named(t('studio.share.linkAndQr'))" :title="t('studio.share.linkAndQr')" :disabled="busy !== null" :class="iconButtonClass" @click="openPanel">
        <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" class="size-5"><rect x="3" y="3" width="5.5" height="5.5" rx="1" /><rect x="11.5" y="3" width="5.5" height="5.5" rx="1" /><rect x="3" y="11.5" width="5.5" height="5.5" rx="1" /><path d="M11.5 11.5h2v2h-2zM15 15h2v2h-2zM15 11.5h2M11.5 15v2" /></svg>
      </button>
      <UiModal v-model:open="panelOpen" :title="albumTitle ? t('studio.share.dialogTitle', { title: albumTitle }) : t('studio.share.dialogTitlePlain')" :description="t('studio.share.dialogDescription')">
        <div v-if="link" class="space-y-4">
          <StudioAlbumShareLink :link="link" @copy="copy(link)" />
          <UiButton variant="outline" block @click="copyMessage">{{ t(messageCopied ? 'studio.share.messageDone' : 'studio.share.copyWithMessage') }}</UiButton>
          <div class="flex justify-center rounded-2xl border border-line bg-canvas p-4">
            <img v-if="qrDataUrl" :src="qrDataUrl" :alt="t('studio.share.qrAlt', { link })" width="200" height="200" class="rounded-lg">
            <p v-else-if="qrError" role="alert" class="text-sm text-danger">{{ t('studio.share.qrFailed') }}</p>
            <p v-else class="grid size-[200px] place-items-center text-sm text-muted">{{ t('studio.share.qrLoading') }}</p>
          </div>
          <p class="text-sm" :class="copied || messageCopied ? 'text-brand' : 'text-muted'" aria-hidden="true">{{ t(messageCopied ? 'studio.share.messageHint' : copied ? 'studio.share.linkCopied' : 'studio.share.qrHint') }}</p>
        </div>
      </UiModal>
    </template>
    <div v-else-if="link" class="w-full min-w-0">
      <StudioAlbumShareLink :link="link" @copy="copy(link)" />
      <details class="group mt-2 rounded-xl border border-line bg-canvas px-3 text-sm" @toggle="toggleQr">
        <summary class="focus-ring -mx-1 flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-1 font-semibold text-brand [&::-webkit-details-marker]:hidden">
          <span>{{ t('studio.share.qrSummary') }}</span>
          <span aria-hidden="true" class="text-muted transition-transform group-open:rotate-180">▾</span>
        </summary>
        <div class="flex justify-center pb-3 pt-1">
          <img v-if="qrDataUrl" :src="qrDataUrl" :alt="t('studio.share.qrAlt', { link })" width="160" height="160" class="rounded-lg">
          <p v-else-if="qrError" role="alert" class="text-sm text-danger">{{ t('studio.share.qrFailed') }}</p>
          <p v-else class="text-sm text-muted">{{ t('studio.share.qrLoading') }}</p>
        </div>
      </details>
    </div>
    <p v-if="shown?.tone === 'error'" role="alert" class="w-full text-sm text-danger">{{ shown.text }}</p>
    <p v-else role="status" :class="shown?.tone === 'info' ? 'w-full text-sm text-brand' : 'sr-only'">{{ shown?.text }}</p>
  </div>
</template>
