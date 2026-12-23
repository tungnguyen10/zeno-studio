<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import type { NoteDraftState } from '~/composables/useNoteDraft'

const text = defineModel<string>('text', { required: true })
const props = defineProps<{
  state: NoteDraftState
  conflict: { body: string; version: number } | null
  dirty: boolean
}>()
defineEmits<{ retry: []; reload: []; discard: []; 'keep-mine': []; 'use-theirs': [] }>()

const root = ref<HTMLElement | null>(null)
const copyMessage = ref('')
const versions = computed(() => [
  { label: 'Bản của bạn', body: text.value },
  { label: 'Bản trên máy kia', body: props.conflict?.body ?? '' },
])
// Kept apart from the idle hint so that only save progress is announced.
const progress = computed(() => {
  if (props.state === 'saving') return 'Đang lưu ghi chú…'
  return props.state === 'saved' && !props.dirty ? 'Đã lưu ghi chú' : ''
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
    copyMessage.value = 'Đã sao chép ghi chú.'
  } catch {
    const field = root.value?.querySelector('textarea')
    field?.focus()
    field?.select()
    copyMessage.value = 'Không sao chép được. Hãy giữ vào phần chữ đang được chọn để sao chép.'
  }
}
</script>

<template>
  <div ref="root" class="mt-3 sm:mt-4">
    <div v-if="state === 'loading'" role="status" aria-busy="true" aria-label="Đang tải ghi chú">
      <UiSkeleton class="h-4 w-32" />
      <UiSkeleton class="mt-2 h-20 w-full rounded-xl sm:h-32" />
      <span class="sr-only">Đang tải ghi chú…</span>
    </div>
    <template v-else-if="state === 'load-error'">
      <p role="alert" class="text-sm text-danger">Không tải được ghi chú. Vui lòng thử lại.</p>
      <UiButton variant="secondary" size="sm" class="mt-3" @click="$emit('reload')">Thử tải lại ghi chú</UiButton>
    </template>
    <div v-else-if="state === 'conflict'" ref="conflictView" tabindex="-1" class="focus-ring rounded-xl">
      <p role="alert" class="text-sm font-semibold">Ghi chú này vừa được sửa ở thiết bị khác</p>
      <template v-for="version in versions" :key="version.label">
        <p aria-hidden="true" class="mt-3 text-xs font-semibold text-muted">{{ version.label }}</p>
        <div role="group" :aria-label="version.label" tabindex="0" class="focus-ring mt-1 max-h-32 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-canvas px-3 py-2 text-sm">{{ version.body || '(để trống)' }}</div>
      </template>
      <div class="mt-3 flex flex-wrap gap-2">
        <UiButton size="sm" @click="$emit('keep-mine')">Dùng bản của tôi</UiButton>
        <UiButton variant="secondary" size="sm" @click="$emit('use-theirs')">Dùng bản kia</UiButton>
      </div>
    </div>
    <template v-else>
      <label class="block text-sm font-semibold">Ghi chú chỉnh sửa<UiTextarea id="focus-note" v-model="text" :readonly="state === 'stale'" maxlength="5000" rows="3" name="photo-note" class="mt-2 py-3 sm:min-h-36" placeholder="Bạn muốn chỉnh gì ở ảnh này?" @input="takeInput" /></label>
      <p role="status" :class="progress ? 'mt-1 text-xs text-muted' : 'sr-only'">{{ progress }}</p>
      <template v-if="state === 'save-error' || state === 'stale'">
        <p role="alert" class="mt-1 text-sm text-danger">{{ state === 'stale' ? 'Ghi chú này chưa được lưu vì album đã chốt, đã mở vòng chọn mới hoặc ảnh không còn được chọn.' : 'Chưa lưu được ghi chú. Nội dung bạn gõ vẫn còn ở đây.' }}</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <UiButton v-if="state === 'save-error'" size="sm" @click="$emit('retry')">Thử lại</UiButton>
          <UiButton variant="secondary" size="sm" @click="copy">Sao chép</UiButton>
          <UiButton variant="ghost" size="sm" @click="$emit('discard')">{{ state === 'stale' ? 'Bỏ bản nháp' : 'Bỏ thay đổi' }}</UiButton>
        </div>
        <p role="status" :class="copyMessage ? 'mt-1 text-xs text-muted' : 'sr-only'">{{ copyMessage }}</p>
      </template>
      <p v-else-if="!progress" class="mt-1 text-xs text-muted">Ghi chú tự lưu khi bạn gõ.</p>
    </template>
  </div>
</template>
