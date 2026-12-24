<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildShareMessage } from '~~/shared/domain/share-message'
import { LOCALE_LABELS, type Locale } from '~~/shared/i18n/locale'

const props = withDefaults(defineProps<{ albumTitle?: string | null; link: string; kind?: 'invite' | 'reminder' }>(), { albumTitle: undefined, kind: 'invite' })
// `via` tells a copy from the system share sheet, which reports only that it was handed over.
const emit = defineEmits<{ shared: [content: 'link' | 'message', via: 'clipboard' | 'system'] }>()

const { t } = useI18n()
const { locale, enabled } = useAppLocale()
const { feedback, copy, reset } = useLinkCopy()
const languageOptions = enabled.map(value => ({ value, label: LOCALE_LABELS[value] }))

// The client may read another language than the one on screen; until one is chosen, follow the page.
const chosen = ref<Locale>()
const edited = ref<string | null>(null)
const messageLocale = computed({
  get: () => chosen.value ?? locale.value,
  set: value => { chosen.value = value; edited.value = null; reset('message') },
})
const text = computed({
  get: () => edited.value ?? buildShareMessage({ albumTitle: props.albumTitle, link: props.link, kind: props.kind, locale: messageLocale.value }),
  set: value => { edited.value = value },
})

// The message is editable, so the link may be edited out of it. It then has to stay on screen by itself.
const linkMissing = computed(() => !text.value.includes(props.link))
const copiedWithLink = ref(true)
const status = computed(() => {
  const { message, manual } = feedback.message
  if (!message) return feedback.customer.message
  return !manual && !copiedWithLink.value ? t('share.feedback.messageOnlyCopied') : message
})

const field = ref<{ $el: HTMLTextAreaElement }>()
const linkText = ref<HTMLAnchorElement>()
watch(() => feedback.message.manual, manual => {
  if (!manual) return
  field.value?.$el.focus()
  field.value?.$el.select()
}, { flush: 'post' })
watch(() => feedback.customer.manual, manual => {
  if (manual && linkText.value) window.getSelection()?.selectAllChildren(linkText.value)
}, { flush: 'post' })

let sharing = false
async function share() {
  if (sharing) return
  const message = text.value
  // A message with the link edited out of it shares no album, so it is not reported as one.
  const withLink = message.includes(props.link)
  reset('message')
  reset('customer')
  if (typeof navigator.share === 'function') {
    sharing = true
    try {
      await navigator.share({ text: message })
      if (withLink) emit('shared', 'message', 'system')
      return
    } catch (cause) {
      // Closing the sheet is a choice, not a failure. Anything else falls back to copying.
      if (cause instanceof DOMException && cause.name === 'AbortError') return
    } finally { sharing = false }
  }
  copiedWithLink.value = withLink
  if (await copy(message, 'message') && withLink) emit('shared', 'message', 'clipboard')
}

async function copyLink() {
  reset('message')
  if (await copy(props.link, 'customer')) emit('shared', 'link', 'clipboard')
}

const qrId = useId()
const qrOpen = ref(false)
const qrImage = ref('')
const qrError = ref(false)
async function toggleQr() {
  qrOpen.value = !qrOpen.value
  if (!qrOpen.value || qrImage.value) return
  qrError.value = false
  const link = props.link
  try {
    // Drawn here in the browser: the link holds a private token and goes to no outside service.
    const { default: QRCode } = await import('qrcode')
    const image = await QRCode.toDataURL(link, { margin: 1, width: 400 })
    if (link === props.link) qrImage.value = image
  } catch { qrError.value = true }
}

watch(() => [props.link, props.albumTitle, props.kind], () => {
  edited.value = null
  qrOpen.value = false
  qrImage.value = ''
  reset('message')
  reset('customer')
})
</script>

<template>
  <div class="min-w-0 space-y-3">
    <label v-if="languageOptions.length > 1" class="block text-sm font-semibold">{{ t('share.composer.language') }}<UiSelect v-model="messageLocale" :label="t('share.composer.language')" :options="languageOptions" class="mt-1.5 font-normal" /></label>
    <UiTextarea ref="field" v-model="text" :aria-label="t('share.composer.label')" :lang="messageLocale" spellcheck="false" autocomplete="off" rows="10" class="field-sizing-content resize-y break-words" />
    <UiButton block @click="share">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4 shrink-0"><path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7" /></svg>
      {{ t('share.composer.share') }}
    </UiButton>
    <div class="flex flex-wrap gap-2">
      <UiButton variant="secondary" size="sm" class="flex-1 whitespace-nowrap" @click="copyLink">{{ t('share.composer.copyLink') }}</UiButton>
      <UiButton variant="secondary" size="sm" class="flex-1 whitespace-nowrap" :aria-expanded="qrOpen" :aria-controls="qrId" @click="toggleQr">{{ t('share.composer.qr') }}</UiButton>
    </div>
    <div>
      <p role="status" class="text-sm text-pretty" :class="feedback.message.manual || feedback.customer.manual ? 'text-danger' : 'text-brand'">{{ status }}</p>
      <a v-show="feedback.customer.manual || linkMissing" ref="linkText" :href="link" target="_blank" rel="noopener noreferrer" translate="no" class="focus-ring mt-1 block break-all rounded py-2 text-sm text-muted underline underline-offset-4">{{ link }}</a>
    </div>
    <div v-show="qrOpen" :id="qrId" class="flex justify-center rounded-2xl border border-line bg-canvas p-4">
      <img v-if="qrImage" :src="qrImage" :alt="t('share.composer.qrAlt')" width="200" height="200" class="rounded-lg">
      <p v-else-if="qrError" role="alert" class="text-sm text-danger">{{ t('share.composer.qrError') }}</p>
      <p v-else class="text-sm text-muted">{{ t('share.composer.qrBusy') }}</p>
    </div>
  </div>
</template>
