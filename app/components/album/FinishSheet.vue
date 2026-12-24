<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  title: string
  count: number
  /** The limit this count does not meet yet. Said, never enforced. */
  unmet?: { kind: 'exact' | 'minimum'; count: number } | null
  /** The studio finalized while the sheet was open: the message stays, sending goes. */
  closed?: boolean
  /** Picks still on their way to the server: the count is not yet what the studio sees. */
  saving?: boolean
  saveError?: string
}>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const { say } = useMessageText()
const { locale } = useAppLocale()

const open = ref(true)
watch(open, async value => {
  if (value) return
  // The dialog closes first, which hands focus back to the button that opened it.
  await nextTick()
  emit('close')
})

// The picks are cleared when a round ends; the message keeps the number it was written with.
const count = ref(props.count)
watch(() => props.count, next => { if (!props.closed) count.value = next })

const edited = ref<string | null>(null)
// Only the album's title and a number: never a link, a token, a filename or a note.
const text = computed({
  get: () => edited.value ?? say('gallery.finish.message', { title: props.title, count: count.value }),
  set: value => { edited.value = value },
})

const waiting = computed(() => !!props.saving && !props.closed)

const canShare = ref(false)
onMounted(() => { canShare.value = typeof navigator.share === 'function' })

const feedback = ref<'' | 'messageOnlyCopied' | 'messageBlocked'>('')
watch(text, () => { feedback.value = '' })
const field = ref<{ $el: HTMLTextAreaElement }>()

const statusLine = computed(() => waiting.value ? t('gallery.finish.saving') : feedback.value ? t(`share.feedback.${feedback.value}`) : '')

async function copy() {
  feedback.value = ''
  try {
    await navigator.clipboard.writeText(text.value)
    feedback.value = 'messageOnlyCopied'
  } catch {
    field.value?.$el.focus()
    field.value?.$el.select()
    feedback.value = 'messageBlocked'
  }
}

let sharing = false
async function share() {
  if (sharing) return
  feedback.value = ''
  sharing = true
  try {
    await navigator.share({ text: text.value })
  } catch (cause) {
    // Closing the share sheet is a choice, not a failure. Anything else falls back to copying.
    if (!(cause instanceof DOMException && cause.name === 'AbortError')) await copy()
  } finally { sharing = false }
}
</script>

<template>
  <UiModal v-model:open="open" :title="t('gallery.finish.title')">
    <p v-if="closed" role="alert" class="text-sm font-semibold leading-normal">{{ t('gallery.finish.closed') }}</p>
    <template v-else>
      <p class="text-sm leading-6 text-muted">{{ t('gallery.finish.body') }}</p>
      <p v-if="unmet" class="mt-3 rounded-xl border border-warn-line bg-warn-soft px-4 py-3 text-sm text-warn">{{ say(`gallery.finish.unmet.${unmet.kind}`, { count: unmet.count }) }}</p>
    </template>
    <p v-if="saveError && !closed" role="alert" class="mt-3 text-sm font-semibold text-danger">{{ saveError }}</p>
    <UiTextarea ref="field" v-model="text" :aria-label="t('gallery.finish.label')" :lang="locale" :readonly="closed" spellcheck="false" autocomplete="off" rows="4" class="mt-3 min-h-24 field-sizing-content resize-y break-words text-base" />
    <div class="mt-3 flex flex-col gap-2">
      <UiButton v-if="canShare && !closed" block :disabled="waiting" @click="share">{{ t('gallery.finish.share') }}</UiButton>
      <UiButton :variant="canShare && !closed ? 'secondary' : 'primary'" block :disabled="waiting" @click="copy">{{ t('gallery.finish.copy') }}</UiButton>
    </div>
    <p role="status" :class="statusLine ? ['mt-2 text-sm', waiting && 'text-muted'] : 'sr-only'">{{ statusLine }}</p>
  </UiModal>
</template>
