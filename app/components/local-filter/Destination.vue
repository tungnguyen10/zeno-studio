<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import type { LocalFilterJob } from '~~/app/composables/useLocalPhotoFilter'

const props = defineProps<{ job: LocalFilterJob }>()

const optionsId = useId()
const expanded = ref(false)
const copying = computed(() => props.job.phase.value === 'copying')
// Non-default destinations stay visible so the user can see what will be used; there is nothing to collapse then.
const custom = computed(() => props.job.destinationMode.value !== 'auto')
const open = computed(() => expanded.value || custom.value)
// Coming back to 'auto' from a custom destination keeps the options open instead of collapsing under the pointer.
watch(custom, value => { if (value) expanded.value = true })
</script>

<template>
  <div>
    <div class="flex flex-wrap items-center gap-x-1 rounded-xl bg-tint py-1 pl-3 pr-1">
      <p class="min-w-0 flex-1 break-all text-sm">Lưu vào: <span class="font-medium" translate="no">{{ job.destinationLabel.value }}</span></p>
      <button v-if="!custom" type="button" class="focus-ring min-h-11 shrink-0 rounded-full px-3 text-sm font-semibold text-brand hover:bg-white" :aria-expanded="open" :aria-controls="optionsId" @click="expanded = !open">{{ open ? 'Thu gọn' : 'Đổi' }}</button>
    </div>
    <div v-show="open" :id="optionsId" class="mt-3">
      <fieldset :disabled="copying" class="text-sm disabled:opacity-60">
        <legend class="sr-only">Chọn nơi lưu file</legend>
        <label class="flex min-h-11 cursor-pointer items-center gap-2"><UiRadio v-model="job.destinationMode.value" name="destination-mode" value="auto" /> Tự động: <span translate="no">RAW/SELECTED</span></label>
        <label class="flex min-h-11 cursor-pointer items-center gap-2"><UiRadio v-model="job.destinationMode.value" name="destination-mode" value="relative" /> Path con trong RAW</label>
        <label class="flex min-h-11 cursor-pointer items-center gap-2"><UiRadio v-model="job.destinationMode.value" name="destination-mode" value="picker" /> Thư mục khác</label>
      </fieldset>
      <label v-if="job.destinationMode.value === 'relative'" class="mt-2 block text-sm font-semibold">Path tương đối<UiInput v-model="job.relativePath.value" :disabled="copying" type="text" name="relative-path" autocomplete="off" spellcheck="false" :invalid="!!job.pathError.value" class="mt-1.5" placeholder="KhachA/DaLoc…" /></label>
      <UiButton v-if="job.destinationMode.value === 'picker'" variant="secondary" class="mt-2" :disabled="copying" @click="job.chooseExternalDestination">Chọn thư mục đích khác</UiButton>
    </div>
    <p v-if="job.pathError.value" class="mt-2 text-sm text-danger" role="alert">{{ job.pathError.value }}</p>
    <p v-if="job.sourceReadOnly.value && job.destinationMode.value !== 'picker'" class="mt-2 text-sm text-warn">Nguồn chỉ đọc: hãy đổi sang “Thư mục khác” để copy.</p>
  </div>
</template>
