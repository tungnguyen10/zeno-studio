<script setup lang="ts">
import { newAnalyticsAttemptId, trackAnalyticsEvent } from '~/lib/analytics-events'
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import type { AnalyticsIdentity } from '~~/shared/domain/analytics'
import { photoCountBucket, normalizeAnalyticsError } from '~/lib/analytics-model'
import type { Failure } from '~/lib/error-code'
import { publicPage } from '~~/shared/site'

const createPage = publicPage('/create')
useSeoMeta({ title: createPage.title, description: createPage.description, ogTitle: createPage.title, ogDescription: createPage.description })
const title = ref('')
const folderUrl = ref('')
const expiresInDays = ref<15 | 30>(15)
const durationOptions = [{ value: 15, label: '15 ngày' }, { value: 30, label: '30 ngày' }] as const
const limited = ref(false)
const unlimited = computed({ get: () => !limited.value, set: value => { limited.value = !value } })
const maxCount = ref(30)
const busy = ref(false)
const hydrated = ref(false)
const error = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
const { feedback, copy } = useLinkCopy()
const customerLink = ref('')
const adminLink = ref('')
const createdTitle = ref('')
const createdAnalytics = ref<AnalyticsIdentity>()
const resultSection = ref<HTMLElement>()
const afterCreate = 'Tạo xong bạn nhận 2 link: link quản trị bí mật và link gửi khách. Hãy lưu link quản trị trước, vì mất là không lấy lại được.'
onMounted(() => { hydrated.value = true; trackAnalyticsEvent({ name: 'album_creation_started', creation_flow: 'guest', actor_type: 'guest_admin', screen_name: 'album_create', entry_point: 'quick_create_page' }) })

async function create() {
  if (busy.value) return
  busy.value = true
  error.value = null
  const attempt_id = newAnalyticsAttemptId()
  const started = performance.now()
  trackAnalyticsEvent({ name: 'album_creation_submitted', creation_flow: 'guest', actor_type: 'guest_admin', screen_name: 'album_create', attempt_id, source_method: 'google_drive' })
  try {
    const result = await $fetch<{ id: string; adminToken: string; customerToken: string; status: string; photoCount: number; analytics?: AnalyticsIdentity }>('/api/guest/albums', {
      method: 'POST', body: {
        title: title.value, folderUrl: folderUrl.value, expiresInDays: expiresInDays.value,
        limit: limited.value ? { kind: 'maximum', count: maxCount.value } : { kind: 'unlimited' },
      },
    })
    createdAnalytics.value = result.analytics
    const context = { analytics: result.analytics, creation_flow: 'guest' as const, actor_type: 'guest_admin' as const, screen_name: 'album_create' as const }
    trackAnalyticsEvent({ name: 'album_created', ...context, attempt_id, source_method: 'google_drive', duration_ms: Math.round(performance.now() - started), photo_count_bucket: photoCountBucket(result.photoCount), event_id: `album_created:${result.analytics?.albumId}` })
    if (result.status === 'PUBLISHED') trackAnalyticsEvent({ name: 'album_published', ...context, photo_count_bucket: photoCountBucket(result.photoCount), event_id: `album_published:${result.analytics?.albumId}` })
    customerLink.value = `${location.origin}/album/${result.id}?token=${result.customerToken}`
    adminLink.value = `${location.origin}/guest/albums/${result.id}#admin-${result.adminToken}`
    createdTitle.value = title.value
    // The form is replaced in place: bring step 1 into view and keep focus off the removed button.
    await nextTick()
    window.scrollTo(0, 0)
    resultSection.value?.focus({ preventScroll: true })
  } catch (cause) { trackAnalyticsEvent({ name: 'album_creation_failed', creation_flow: 'guest', actor_type: 'guest_admin', screen_name: 'album_create', attempt_id, ...normalizeAnalyticsError(cause) }); error.value = { cause, action: 'createAlbum' } }
  finally { busy.value = false }
}

async function copyCustomerLink() {
  if (!await copy(customerLink.value, 'customer')) return
  trackAnalyticsEvent({ name: 'album_shared', analytics: createdAnalytics.value, actor_type: 'guest_admin', screen_name: 'album_create', share_method: 'clipboard', share_content: 'link', share_channel: 'copy_link' })
}
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <SiteHeader width="6xl">
      <NuxtLink to="/studio" class="focus-ring inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 transition-colors hover:border-brand">Vào studio</NuxtLink>
    </SiteHeader>
    <main class="mx-auto max-w-6xl px-4 pt-5 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader title="Tạo album nhanh" description="Không cần đăng nhập. Dán folder Google Drive đã bật “Bất kỳ ai có đường liên kết” — ảnh gốc vẫn nằm trong Drive của bạn." />
      <div v-if="!adminLink" class="mt-5 grid items-start gap-5 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-8">
        <form class="space-y-4 rounded-3xl border border-line bg-white p-4 shadow-sm sm:p-6" @submit.prevent="create">
          <AlbumDriveShareGuide class="lg:hidden" :after-create="afterCreate" />
          <label class="block text-sm font-semibold">Tên album<UiInput v-model="title" required maxlength="150" name="album-title" autocomplete="off" class="mt-1.5" placeholder="Mai & Quang…" /></label>
          <label class="block text-sm font-semibold">Link folder Drive<UiInput v-model="folderUrl" required type="url" inputmode="url" name="folder-url" autocomplete="off" spellcheck="false" class="mt-1.5" placeholder="https://drive.google.com/drive/folders/…" /></label>
          <div class="grid items-start gap-3 min-[380px]:grid-cols-2">
            <div>
              <label class="block text-sm font-semibold">Tối đa ảnh chọn<UiInput v-model="maxCount" :required="limited" :disabled="!limited" type="number" min="0" inputmode="numeric" name="max-count" class="mt-1.5 disabled:opacity-50" /></label>
              <label class="mt-1 flex min-h-11 cursor-pointer items-center gap-2 text-sm"><UiCheckbox v-model="unlimited" name="unlimited" /> Không giới hạn</label>
            </div>
            <label class="block text-sm font-semibold">Hạn album<UiSelect v-model="expiresInDays" label="Hạn album" name="expires-in" :options="durationOptions" class="mt-1.5" /></label>
          </div>
          <UiNotice v-if="error" tone="error">{{ failureText(error) }}</UiNotice>
          <div class="flex pt-1 sm:justify-end">
            <UiButton type="submit" class="w-full sm:w-auto" :disabled="!hydrated" :loading="busy">{{ busy ? 'Đang kiểm tra Drive và tạo album…' : 'Tạo và xuất bản album' }}</UiButton>
          </div>
        </form>
        <aside class="hidden lg:sticky lg:top-24 lg:block">
          <AlbumDriveShareGuide open :after-create="afterCreate" />
        </aside>
      </div>
      <section v-else ref="resultSection" tabindex="-1" class="mt-5 space-y-4 focus:outline-none sm:mt-6" aria-label="Link album vừa tạo">
        <div class="flex min-w-0 items-center gap-3 rounded-2xl bg-tint p-4 text-sm">
          <span aria-hidden="true" class="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white">
            <svg viewBox="0 0 20 20" fill="currentColor" class="size-5"><path fill-rule="evenodd" d="M16.7 5.3a1 1 0 0 1 0 1.4l-8 8a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.4L8 12.58l7.3-7.3a1 1 0 0 1 1.4 0Z" clip-rule="evenodd" /></svg>
          </span>
          <div class="min-w-0">
            <p class="break-words font-semibold">{{ createdTitle }}</p>
            <p class="mt-0.5 text-muted">Album đã xuất bản. Hãy lưu link quản trị trước khi rời trang.</p>
          </div>
        </div>
        <div class="grid gap-4 lg:grid-cols-2">
          <div class="min-w-0 rounded-2xl border border-line-strong bg-white p-4 sm:p-5">
            <h2 class="text-base font-semibold sm:text-lg">1. Lưu link quản trị bí mật</h2>
            <p class="mt-1 text-sm text-pretty text-muted">Chỉ người có link này mới quản lý album. Hãy lưu lại; hiện chưa thể lấy lại nếu mất.</p>
            <StudioAlbumShareLink :link="adminLink" label="Link quản trị" copy-label="Sao chép link quản trị" show-copy-text :message="feedback.admin.message" :manual="feedback.admin.manual" class="mt-3" @copy="copy(adminLink, 'admin')" />
          </div>
          <div class="min-w-0 rounded-2xl border border-line bg-white p-4 sm:p-5">
            <h2 class="text-base font-semibold sm:text-lg">2. Gửi link cho khách</h2>
            <p class="mt-1 text-sm text-pretty text-muted">Gửi link này để khách xem, chọn và ghi chú ảnh.</p>
            <StudioAlbumShareLink :link="customerLink" copy-label="Sao chép link khách" show-copy-text :message="feedback.customer.message" :manual="feedback.customer.manual" class="mt-3" @copy="copyCustomerLink" />
          </div>
        </div>
        <div class="flex flex-col gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">
          <UiButton :href="adminLink" variant="secondary">Mở trang quản trị album</UiButton>
        </div>
      </section>
    </main>
    <SiteFooter width="6xl" />
  </div>
</template>
