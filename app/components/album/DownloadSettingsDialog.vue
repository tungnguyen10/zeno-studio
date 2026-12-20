<script setup lang="ts">
import type { DownloadSettings } from '~~/shared/domain/download-policy'

defineProps<{ saving: boolean; error?: string }>()
const open = defineModel<boolean>('open', { required: true })
const settings = defineModel<DownloadSettings>('settings', { required: true })
const emit = defineEmits<{ save: [] }>()
</script>

<template>
  <UiModal v-model:open="open" title="Quyền tải ảnh gốc" description="Áp dụng cho link khách của album này. Thay đổi có hiệu lực với lần tải tiếp theo.">
    <form class="space-y-4" @submit.prevent="emit('save')">
      <label class="flex min-h-11 items-center gap-3 text-sm font-medium"><input v-model="settings.enabled" type="checkbox" class="size-5 accent-brand"> Cho khách tải ảnh gốc</label>
      <fieldset :disabled="!settings.enabled" class="space-y-1 disabled:opacity-60">
        <legend class="mb-1 text-sm font-semibold">Cho phép tải</legend>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="settings.allowSingle" type="checkbox" class="size-5 accent-brand"> Từng ảnh trong trình xem</label>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="settings.allowSelected" type="checkbox" class="size-5 shrink-0 accent-brand"> Bộ ảnh đang chọn hoặc đã chốt và tập ảnh khách tự chọn</label>
        <label class="flex min-h-11 items-center gap-3 text-sm"><input v-model="settings.allowAll" type="checkbox" class="size-5 accent-brand"> Toàn album</label>
      </fieldset>
      <div>
        <label for="download-available-when" class="block text-sm font-semibold">Thời điểm cho tải</label>
        <select id="download-available-when" v-model="settings.availableWhen" :disabled="!settings.enabled" class="focus-ring mt-2 min-h-11 w-full rounded-xl border border-line-strong bg-white px-3 text-sm text-ink">
          <option value="anytime">Bất cứ lúc nào sau khi xuất bản</option>
          <option value="after_finalize">Sau khi Studio chốt vòng hiện tại</option>
        </select>
      </div>
      <UiNotice v-if="error" tone="error">{{ error }}</UiNotice>
      <div class="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <UiButton variant="ghost" @click="open = false">Hủy</UiButton>
        <UiButton type="submit" :loading="saving">{{ saving ? 'Đang lưu…' : 'Lưu quyền tải' }}</UiButton>
      </div>
    </form>
  </UiModal>
</template>
