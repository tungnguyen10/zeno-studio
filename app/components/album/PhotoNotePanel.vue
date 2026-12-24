<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { appendNoteSuggestion, type NoteDraftState } from '~/composables/useNoteDraft'

const text = defineModel<string>('text', { required: true })
const props = defineProps<{
  state: NoteDraftState
  conflict: { body: string; version: number } | null
  dirty: boolean
}>()
defineEmits<{ retry: []; reload: []; discard: []; 'keep-mine': []; 'use-theirs': [] }>()

const { t } = useI18n()
const SUGGESTIONS = ['brighten', 'smoothSkin', 'removePerson', 'cropCloser'] as const
// A chip writes through the same model as typing, so saving and conflicts behave alike.
function suggest(key: typeof SUGGESTIONS[number]) {
  // Leaving the field makes an IME commit its word now; committed later, it would overwrite the suggestion.
  const field = root.value?.querySelector('textarea')
  field?.blur()
  text.value = appendNoteSuggestion(field?.value ?? text.value, t(`gallery.note.suggestions.${key}`))
}
const root = ref<HTMLElement | null>(null)
const copyMessage = ref<'' | 'copied' | 'copyFailed'>('')
const versions = computed(() => [
  { label: t('gallery.note.mine'), body: text.value },
  { label: t('gallery.note.theirs'), body: props.conflict?.body ?? '' },
])
// Kept apart from the idle hint so that only save progress is announced.
const progress = computed(() => {
  if (props.state === 'saving') return t('gallery.note.saving')
  return props.state === 'saved' && !props.dirty ? t('gallery.note.saved') : ''
})

watch([text, () => props.state], () => { copyMessage.value = '' })

// The conflict view replaces the textarea. Focus follows it there and back, only if it was in the textarea.
const conflictView = ref<HTMLElement | null>(null)
let tookFocus = false
watch(() => props.state, async (state, previous) => {
  // Runs before the re-render, so the textarea is still there to be asked.
  if (state === 'conflict') {
    tookFocus = document.activeElement === root.value?.querySelector('textarea')
    if (!tookFocus) return
    await nextTick()
    conflictView.value?.focus()
  } else if (previous === 'conflict' && tookFocus) {
    await nextTick()
    root.value?.querySelector('textarea')?.focus()
  }
})

// `v-model` waits for an IME to finish, but the draft has to hold the word being composed too.
function takeInput(event: Event) {
  text.value = (event.target as HTMLTextAreaElement).value
}

async function copy() {
  try {
    await navigator.clipboard.writeText(text.value)
    copyMessage.value = 'copied'
  } catch {
    const field = root.value?.querySelector('textarea')
    field?.focus()
    field?.select()
    copyMessage.value = 'copyFailed'
  }
}
</script>

<template>
  <div ref="root">
    <div v-if="state === 'loading'" role="status" aria-busy="true" :aria-label="t('gallery.note.loading')">
      <UiSkeleton class="h-4 w-32" />
      <UiSkeleton class="mt-2 h-20 w-full rounded-xl sm:h-32" />
      <span class="sr-only">{{ t('gallery.note.loadingText') }}</span>
    </div>
    <template v-else-if="state === 'load-error'">
      <p role="alert" class="text-sm text-danger max-sm:pr-12">{{ t('gallery.note.loadFailed') }}</p>
      <UiButton variant="secondary" size="sm" class="mt-3" @click="$emit('reload')">{{ t('gallery.note.reload') }}</UiButton>
    </template>
    <div v-else-if="state === 'conflict'" ref="conflictView" tabindex="-1" class="focus-ring rounded-xl">
      <p role="alert" class="text-sm font-semibold max-sm:pr-12">{{ t('gallery.note.conflict') }}</p>
      <template v-for="version in versions" :key="version.label">
        <p aria-hidden="true" class="mt-3 text-xs font-semibold text-muted">{{ version.label }}</p>
        <div role="group" :aria-label="version.label" tabindex="0" class="focus-ring mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-canvas px-3 py-2 text-sm">{{ version.body || t('gallery.note.empty') }}</div>
      </template>
      <div class="mt-3 flex flex-wrap gap-2">
        <UiButton size="sm" @click="$emit('keep-mine')">{{ t('gallery.note.keepMine') }}</UiButton>
        <UiButton variant="secondary" size="sm" @click="$emit('use-theirs')">{{ t('gallery.note.useTheirs') }}</UiButton>
      </div>
    </div>
    <template v-else>
      <h3 id="focus-note-heading" tabindex="-1" class="focus-ring flex min-h-11 items-center text-lg font-bold leading-snug max-sm:pr-12 sm:min-h-0">{{ t('gallery.note.label') }}</h3>
      <UiTextarea id="focus-note" v-model="text" aria-labelledby="focus-note-heading" :readonly="state === 'stale'" maxlength="5000" rows="3" name="photo-note" class="mt-2 py-3 text-base font-normal leading-normal sm:min-h-36 [@media(max-height:500px)]:min-h-0" :placeholder="t('gallery.note.placeholder')" @input="takeInput" />
      <div v-if="state !== 'stale'" role="group" :aria-label="t('gallery.note.suggestions.label')" class="mt-3 flex flex-wrap gap-2">
        <button v-for="key in SUGGESTIONS" :key="key" type="button" class="focus-ring min-h-11 rounded-full border border-line-strong bg-white px-3.5 text-sm font-semibold text-brand" @click="suggest(key)">{{ t(`gallery.note.suggestions.${key}`) }}</button>
      </div>
      <p role="status" :class="progress ? 'mt-2 flex items-center gap-1.5 text-sm font-semibold text-brand' : 'sr-only'">
        <svg v-if="state === 'saved' && progress" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="size-4 shrink-0"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        {{ progress }}
      </p>
      <template v-if="state === 'save-error' || state === 'stale'">
        <p role="alert" class="mt-1 text-sm text-danger">{{ t(state === 'stale' ? 'gallery.note.stale' : 'gallery.note.saveError') }}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <UiButton v-if="state === 'save-error'" size="sm" @click="$emit('retry')">{{ t('gallery.retry') }}</UiButton>
          <UiButton variant="secondary" size="sm" @click="copy">{{ t('gallery.note.copy') }}</UiButton>
          <UiButton variant="ghost" size="sm" @click="$emit('discard')">{{ t(state === 'stale' ? 'gallery.note.discardDraft' : 'gallery.note.discardChanges') }}</UiButton>
        </div>
        <p role="status" :class="copyMessage ? 'mt-1 text-xs text-muted' : 'sr-only'">{{ copyMessage ? t(`gallery.note.${copyMessage}`) : '' }}</p>
      </template>
      <p v-else-if="!progress" class="mt-2 text-xs text-muted">{{ t('gallery.note.autosave') }}</p>
    </template>
  </div>
</template>
