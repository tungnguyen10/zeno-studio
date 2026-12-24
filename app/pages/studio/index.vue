<script setup lang="ts">
import { trackAnalyticsEvent } from '~/lib/analytics-events'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { LocationQuery } from 'vue-router'
import type { Failure } from '~/lib/error-code'
import { ALBUM_FILTERS, countByFilter, filterAlbums, groupAlbums, isExpiringSoon, sortAlbums, type AlbumFilter, type AlbumSort } from '~~/shared/domain/album-status'
import { rememberStudioList, studioListQuery, type AlbumManageAction, type StudioAlbum } from '~/lib/studio-album'
import { useStudioStore } from '~/stores/studio'
import { publicPage } from '~~/shared/site'

const { locale, localePath } = useAppLocale()
const { t } = useI18n()
const { key: pageKey } = publicPage('/studio')
const pageTitle = () => t(`home.pages.${pageKey}.title`)
const pageDescription = () => t(`home.pages.${pageKey}.description`)
useSeoMeta({ title: pageTitle, description: pageDescription, ogTitle: pageTitle, ogDescription: pageDescription })

const store = useStudioStore()
const route = useRoute()
const albums = ref<StudioAlbum[]>([])
const albumsLoading = ref(false)
const albumsLoaded = ref(false)
let homeViewed = false
let active = true
onBeforeUnmount(() => { active = false })
const albumsError = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
const router = useRouter()
// List state lives in the URL so reloads and going back keep the same view.
const list = computed(() => studioListQuery(route.query))
// A change made while another is still navigating builds on it instead of dropping it.
let pending: LocationQuery | null = null
function setList(patch: Record<string, string | undefined>) {
  const query = { ...(pending ?? route.query) }
  for (const [key, value] of Object.entries(patch)) {
    if (value) query[key] = value
    else delete query[key]
  }
  pending = query
  void router.replace({ query }).finally(() => { if (pending === query) pending = null })
}
// The search box keeps its own text, so typing is never overwritten by a navigation still settling.
const query = ref(list.value.q ?? '')
watch(query, q => { if (q !== (studioListQuery(pending ?? route.query).q ?? '')) setList({ q }) })
watch(() => list.value.q ?? '', q => { query.value = q })
const tab = computed(() => list.value.view ?? (list.value.status || list.value.q || list.value.archived ? 'all' : 'overview'))
const filter = computed({
  get: () => (list.value.status ?? 'all') as AlbumFilter,
  set: status => setList({ view: 'all', status: status === 'all' ? undefined : status }),
})
const group = computed(() => list.value.archived ? 'archived' : 'active')
const sort = computed({
  get: () => (list.value.sort ?? 'newest') as AlbumSort,
  set: value => setList({ sort: value === 'newest' ? undefined : value }),
})
const sortOptions = computed(() => [
  { value: 'newest' as const, label: t('studio.list.sortNewest') },
  { value: 'name' as const, label: t('studio.list.sortName') },
  { value: 'expiry' as const, label: t('studio.list.sortExpiry') },
])
const createOpen = ref(false)
const layout = ref<'table' | 'cards'>('table')
const target = ref<StudioAlbum | null>(null)
const editOpen = ref(false)
const deleteOpen = ref(false)
const actionBusy = ref<string | null>(null)
const actionError = shallowRef<Failure | null>(null)
const actionSuccess = ref('')

const next = computed(() => {
  const candidate = route.query.next
  return typeof candidate === 'string' && (candidate.startsWith('/studio/') || candidate.startsWith('/guest/albums/')) && !candidate.startsWith('//') ? candidate : '/studio'
})
const preferredStudio = computed(() => typeof route.query.studio === 'string' ? route.query.studio : null)
const archivedCount = computed(() => albums.value.filter(album => !!album.archivedAt).length)
const activeCount = computed(() => albums.value.length - archivedCount.value)
// Grouped from the API's newest-first order, which the finished albums keep.
const readyAlbums = computed(() => groupAlbums(albums.value).ready)
const expiringAlbums = computed(() => sortAlbums(albums.value.filter(album => !album.archivedAt && isExpiringSoon(album)), 'expiry', locale.value))
const scoped = computed(() => {
  if (tab.value === 'ready') return readyAlbums.value
  if (tab.value === 'expiring') return expiringAlbums.value
  return albums.value.filter(album => group.value === 'archived' ? !!album.archivedAt : !album.archivedAt)
})
const counts = computed(() => countByFilter(scoped.value))
const filters = computed(() => ALBUM_FILTERS.filter(item => item.value !== 'EXPIRED' || counts.value.EXPIRED > 0 || filter.value === 'EXPIRED'))
// The ready and expiring lists are always nearest deadline first.
const visible = computed(() => tab.value === 'ready' || tab.value === 'expiring'
  ? filterAlbums(scoped.value, 'all', query.value)
  : sortAlbums(filterAlbums(scoped.value, filter.value, query.value), sort.value, locale.value))
const tabs = computed(() => [
  { id: 'overview', label: t('studio.list.tabOverview') },
  { id: 'ready', label: t('studio.list.tabReady'), count: readyAlbums.value.length },
  { id: 'expiring', label: t('studio.list.tabExpiring'), count: expiringAlbums.value.length },
  { id: 'all', label: t('studio.list.tabAll'), count: activeCount.value },
])
const headline = computed(() => {
  if (!albums.value.length) return t('studio.list.title')
  const count = readyAlbums.value.length
  return count ? t('studio.overview.ready', { count }, count) : t('studio.overview.noneReady')
})
watch([list, () => store.studio?.id], ([current, id]) => {
  if (id && route.path === '/studio') rememberStudioList({ ...current, studio: id })
}, { immediate: true })

async function loadAlbums() {
  const id = store.studio?.id
  if (!id) return
  albumsLoading.value = true
  albumsError.value = null
  try {
    const result = await $fetch<{ albums: StudioAlbum[] }>(`/api/studio/${id}/albums`)
    if (!active || store.studio?.id !== id) return
    albums.value = result.albums
    albumsLoaded.value = true
    await nextTick()
    if (active && store.studio?.id === id && !homeViewed) {
      homeViewed = true
      trackAnalyticsEvent({ name: 'studio_home_viewed', screen_name: 'studio_home', actor_type: 'studio' })
    }
  } catch (cause) {
    if (store.studio?.id === id) albumsError.value = { cause, action: 'loadAlbums' }
  } finally { if (store.studio?.id === id) albumsLoading.value = false }
}

watch(() => store.studio?.id, () => {
  homeViewed = false
  albums.value = []
  albumsLoaded.value = false
  actionError.value = null
  actionSuccess.value = ''
  void loadAlbums()
}, { immediate: true })

async function enter() {
  if (next.value !== '/studio') await navigateTo(next.value)
  else await store.ensureStudios(preferredStudio.value)
}

async function afterSignIn() {
  await store.checkSession()
  if (store.user) await enter()
}

onMounted(async () => {
  layout.value = localStorage.getItem('zeno-studio:albums-view') === 'cards' ? 'cards' : 'table'
  if (!store.sessionChecked) await store.checkSession()
  if (store.user) await enter()
})

function selectTab(id: string) {
  setList({ view: id === 'overview' ? undefined : id, status: undefined, q: undefined, archived: undefined })
}

function resetFilters() {
  setList({ view: tab.value, status: undefined, q: undefined })
}

function setLayout(value: 'table' | 'cards') {
  layout.value = value
  localStorage.setItem('zeno-studio:albums-view', value)
}

function setGroup(value: 'active' | 'archived') {
  setList({ view: 'all', archived: value === 'archived' ? '1' : undefined, status: undefined, q: undefined })
}

async function manage(action: AlbumManageAction, album: StudioAlbum) {
  if (actionBusy.value) return
  target.value = album
  actionError.value = null
  actionSuccess.value = ''
  if (action === 'edit') { editOpen.value = true; return }
  if (action === 'delete') { deleteOpen.value = true; return }
  actionBusy.value = album.id
  try {
    await $fetch(`/api/studio/${store.studio?.id}/albums/${album.id}/${action}`, { method: 'POST' })
    await loadAlbums()
    actionSuccess.value = t(action === 'archive' ? 'studio.list.archived' : 'studio.list.restored', { title: album.title })
  } catch (cause) { actionError.value = { cause, action: 'generic' } }
  finally { actionBusy.value = null }
}

function afterCreate() {
  // Leave the archive or a filter that would hide the new draft; the overview already shows it.
  if (tab.value !== 'overview') setGroup('active')
  void loadAlbums()
}
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <template v-if="store.user">
      <StudioHeader />
      <main class="mx-auto max-w-6xl px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:pt-8 lg:px-8">
        <template v-if="store.studio">
          <div class="flex flex-wrap items-end justify-between gap-4">
            <h1 class="max-w-[16ch] break-words text-[2rem] font-semibold leading-[1.08] tracking-[-.035em] text-balance sm:text-[2.875rem]">{{ headline }}</h1>
            <div v-if="albums.length || store.canManage" class="flex w-full items-center gap-2.5 sm:w-auto">
              <label v-if="albums.length" class="block min-w-0 flex-1 sm:w-64 sm:flex-none">
                <span class="sr-only">{{ t('studio.list.searchLabel') }}</span>
                <UiInput v-model="query" type="search" name="album-search" autocomplete="off" enterkeyhint="search" :placeholder="t('studio.list.searchPlaceholder')" />
              </label>
              <UiButton v-if="store.canManage" class="shrink-0" @click="createOpen = true"><span aria-hidden="true">+</span> {{ t('studio.list.create') }}</UiButton>
            </div>
          </div>

          <div v-if="albums.length" class="mt-6 space-y-3">
            <div class="border-b border-line">
              <UiTabs variant="underline" :items="tabs" :current="tab" :label="t('studio.list.tabsLabel')" @select="selectTab" />
            </div>
            <template v-if="tab === 'all'">
              <div v-if="group === 'archived'" class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-tint py-1 pl-4 pr-1">
                <p class="text-sm font-semibold text-brand">{{ t('studio.list.viewingArchived') }}</p>
                <UiButton variant="ghost" size="sm" @click="setGroup('active')"><span aria-hidden="true">←</span> {{ t('studio.list.backToActive', { count: activeCount }) }}</UiButton>
              </div>
              <div role="group" :aria-label="t('studio.list.filterLabel')" class="flex flex-wrap gap-1.5">
                <button v-for="item in filters" :key="item.value" type="button" :aria-pressed="filter === item.value" class="focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-full border pl-3 pr-1.5 text-sm font-semibold transition-colors" :class="filter === item.value ? 'border-brand bg-brand text-white' : 'border-line bg-white hover:bg-tint'" @click="filter = item.value">
                  {{ t(item.labelKey) }}
                  <span class="grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-xs tabular-nums" :class="filter === item.value ? 'bg-white/20' : 'bg-tint text-muted'">{{ counts[item.value] }}</span>
                </button>
              </div>
            </template>
            <div v-if="tab !== 'overview'" class="flex flex-wrap items-center gap-2">
              <UiSelect v-if="tab === 'all'" v-model="sort" :label="t('studio.list.sortLabel')" :options="sortOptions" class="flex-1 sm:w-44 sm:flex-none" />
              <UiButton v-if="tab === 'all' && group === 'active' && archivedCount" variant="secondary" class="shrink-0" @click="setGroup('archived')">
                <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" class="size-4"><rect x="2.75" y="3.5" width="14.5" height="4" rx="1" /><path d="M4 7.5v7.25c0 .97.78 1.75 1.75 1.75h8.5c.97 0 1.75-.78 1.75-1.75V7.5M8 11h4" /></svg>
                {{ t('studio.list.showArchived', { count: archivedCount }) }}
              </UiButton>
              <div role="group" :aria-label="t('studio.list.layoutLabel')" class="ml-auto hidden gap-1 rounded-full border border-line bg-white p-1 lg:flex">
                <button type="button" :aria-pressed="layout === 'table'" class="focus-ring min-h-9 rounded-full px-4 text-sm font-semibold transition-colors" :class="layout === 'table' ? 'bg-brand text-white' : 'text-brand hover:bg-tint'" @click="setLayout('table')">{{ t('studio.list.layoutTable') }}</button>
                <button type="button" :aria-pressed="layout === 'cards'" class="focus-ring min-h-9 rounded-full px-4 text-sm font-semibold transition-colors" :class="layout === 'cards' ? 'bg-brand text-white' : 'text-brand hover:bg-tint'" @click="setLayout('cards')">{{ t('studio.list.layoutCards') }}</button>
              </div>
            </div>
          </div>

          <UiNotice v-if="actionError" class="mt-4" tone="error">{{ failureText(actionError) }}</UiNotice>
          <UiNotice v-if="actionSuccess" class="mt-4" tone="success">{{ actionSuccess }}</UiNotice>
          <p v-if="actionBusy" role="status" class="mt-2 text-sm text-muted">{{ t('studio.list.updating') }}</p>

          <div v-if="albumsLoading && !albumsLoaded" role="status" aria-busy="true" :aria-label="t('studio.list.loading')" class="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            <div v-for="n in 3" :key="n" class="rounded-2xl border border-line bg-white p-5">
              <UiSkeleton class="h-5 w-1/2" />
              <UiSkeleton class="mt-2 h-3 w-1/3" />
              <UiSkeleton class="mt-6 h-11 w-36 rounded-full" />
            </div>
            <span class="sr-only">{{ t('studio.list.loading') }}…</span>
          </div>
          <div v-else-if="albumsError" role="alert" class="mt-6 rounded-2xl border border-danger/20 bg-white p-5 sm:p-6">
            <p class="font-semibold text-danger">{{ failureText(albumsError) }}</p>
            <UiButton variant="secondary" class="mt-3" @click="loadAlbums">{{ t('studio.list.retry') }}</UiButton>
          </div>
          <div v-else-if="albumsLoaded && !albums.length" class="mt-6 rounded-3xl border border-dashed border-line-strong bg-white p-6 text-center sm:mt-8 sm:p-12">
            <h2 class="text-xl font-semibold">{{ t('studio.list.emptyTitle') }}</h2>
            <p class="mx-auto mt-2 max-w-md text-sm leading-6 text-pretty text-muted">{{ t(store.canManage ? 'studio.list.emptyManage' : 'studio.list.emptyView') }}</p>
            <UiButton v-if="store.canManage" class="mt-5" @click="createOpen = true">{{ t('studio.createFirstAlbum') }}</UiButton>
          </div>
          <template v-else-if="albums.length">
            <template v-if="tab === 'overview'">
              <StudioAlbumOverview v-if="activeCount" class="mt-8" :albums="albums" :studio-id="store.studio.id" :can-manage="store.canManage" :can-share="store.canShare" @published="loadAlbums" @manage="manage" />
              <div v-else class="mt-6 rounded-2xl border border-dashed border-line-strong bg-white p-6 text-center sm:p-8">
                <p class="font-semibold">{{ t('studio.list.noneActive') }}</p>
                <UiButton variant="secondary" class="mt-3" @click="setGroup('archived')">{{ t('studio.list.showArchived', { count: archivedCount }) }}</UiButton>
              </div>
            </template>
            <template v-else>
              <p role="status" class="mt-4 text-sm text-muted tabular-nums sm:mt-5">{{ t('studio.list.showing', { visible: visible.length, total: scoped.length }) }}</p>
              <template v-if="visible.length">
                <div :class="layout === 'cards' ? 'mt-3 grid gap-3 sm:gap-4 lg:grid-cols-2' : 'mt-3 grid gap-3 sm:gap-4 lg:hidden'">
                  <StudioAlbumCard v-for="album in visible" :key="album.id" :album="album" :studio-id="store.studio.id" :can-publish="store.canManage" :can-share="store.canShare" :can-manage="store.canManage" @published="loadAlbums" @manage="manage($event, album)" />
                </div>
                <StudioAlbumTable v-if="layout === 'table'" class="mt-3 hidden lg:block" :albums="visible" :studio-id="store.studio.id" :can-manage="store.canManage" :can-share="store.canShare" @published="loadAlbums" @manage="manage" />
              </template>
              <div v-else class="mt-3 rounded-2xl border border-dashed border-line-strong bg-white p-6 text-center sm:p-8">
                <p class="font-semibold">{{ t(scoped.length || tab !== 'all' ? 'studio.list.noMatch' : group === 'archived' ? 'studio.list.noneArchived' : 'studio.list.noneActive') }}</p>
                <UiButton variant="secondary" class="mt-3" @click="resetFilters">{{ t('studio.list.reset') }}</UiButton>
              </div>
            </template>
          </template>

          <StudioCreateAlbumDialog v-if="store.canManage" v-model:open="createOpen" :studio-id="store.studio.id" @changed="afterCreate" />
          <StudioAlbumEditDialog v-if="store.canManage" v-model:open="editOpen" :studio-id="store.studio.id" :album="target" @changed="loadAlbums" />
          <StudioAlbumDeleteDialog v-if="store.canManage" v-model:open="deleteOpen" :studio-id="store.studio.id" :album="target" @changed="loadAlbums" />
        </template>
        <div v-else-if="store.error" role="alert" class="mx-auto max-w-md rounded-2xl border border-danger/20 bg-white p-6 text-center">
          <p class="font-semibold text-danger">{{ failureText(store.error) }}</p>
          <UiButton variant="secondary" class="mt-4" @click="store.loadStudios(preferredStudio)">{{ t('studio.list.retry') }}</UiButton>
        </div>
        <div v-else role="status" aria-busy="true" :aria-label="t('studio.list.loadingStudio')">
          <UiSkeleton class="h-9 w-40" />
          <UiSkeleton class="mt-2 h-4 w-72 max-w-full" />
          <div class="mt-6 flex gap-2 overflow-hidden sm:grid sm:grid-cols-4">
            <UiSkeleton v-for="n in 4" :key="n" class="h-16 min-w-[7.5rem] rounded-2xl sm:h-[4.5rem]" />
          </div>
          <div class="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <UiSkeleton v-for="n in 3" :key="n" class="h-40 rounded-2xl" />
          </div>
          <span class="sr-only">{{ t('studio.list.loadingStudio') }}…</span>
        </div>
      </main>
    </template>

    <template v-else>
      <SiteHeader>
        <NuxtLink :to="localePath('/tools/file-filter')" class="focus-ring inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 transition-colors hover:border-brand">{{ t('studio.landing.filter') }}<span class="hidden sm:inline">&nbsp;{{ t('studio.landing.filterSuffix') }}</span></NuxtLink>
      </SiteHeader>

      <main class="mx-auto grid max-w-7xl items-start gap-8 px-4 pb-[max(3rem,env(safe-area-inset-bottom))] pt-4 sm:px-8 sm:pt-10 lg:grid-cols-2 lg:gap-12 lg:pt-24">
        <div class="max-w-xl">
          <p class="text-xs font-bold uppercase tracking-[.2em] text-brand-soft">{{ t('studio.landing.eyebrow') }}</p>
          <h1 class="mt-3 text-[2rem] font-semibold leading-[1.1] tracking-[-.04em] text-balance sm:mt-4 sm:text-5xl">{{ t('studio.landing.title') }} <em class="font-serif font-normal text-brand-soft">{{ t('studio.landing.titleAccent') }}</em></h1>
          <p class="mt-4 text-base leading-7 text-pretty text-muted sm:mt-6 sm:text-lg sm:leading-8">{{ t('studio.landing.intro') }}</p>
          <ul class="mt-6 hidden space-y-3 text-sm text-muted sm:mt-10 sm:block"><li>✓ {{ t('studio.landing.links') }}</li><li>✓ {{ t('studio.landing.filenames') }}</li><li>✓ {{ t('studio.landing.history') }}</li></ul>
        </div>

        <section class="w-full max-w-lg rounded-3xl border border-line bg-white p-5 shadow-[0_30px_80px_-35px_rgba(39,55,35,.25)] sm:rounded-[2rem] sm:p-10">
          <div v-if="!store.sessionChecked" role="status" aria-busy="true" :aria-label="t('studio.landing.checking')">
            <UiSkeleton class="h-12 w-full rounded-full" />
            <UiSkeleton class="mt-8 h-9 w-3/4" />
            <UiSkeleton class="mt-3 h-4 w-full" />
            <div class="mt-7 space-y-4">
              <UiSkeleton v-for="n in 2" :key="n" class="h-[4.5rem] w-full rounded-xl" />
            </div>
            <UiSkeleton class="mt-4 h-[3.25rem] w-full rounded-full" />
            <span class="sr-only">{{ t('studio.landing.checking') }}…</span>
          </div>
          <StudioAuthForm v-else :next="next" @signed-in="afterSignIn" />
        </section>
      </main>
      <SiteFooter />
    </template>
  </div>
</template>
