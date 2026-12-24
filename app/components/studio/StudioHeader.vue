<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { STUDIO_LIST_KEYS } from '~/lib/studio-album'
import { useStudioStore } from '~/stores/studio'

const store = useStudioStore()
const route = useRoute()
const router = useRouter()
const { enabled, localePath } = useAppLocale()
const { t } = useI18n()

const withStudio = computed(() => store.studio ? { studio: store.studio.id } : {})
const onAlbums = computed(() => route.path === '/studio')
const onMembers = computed(() => route.path.startsWith('/studio/members'))
const onAnalytics = computed(() => route.path === '/studio/analytics')
const platformAdmin = ref(false)
const studioOptions = computed(() => store.studios.map(item => ({ value: item.id, label: item.name })))

function switchStudio(id: string) {
  store.select(id)
  // The new studio starts from a clean list: the old tab, status, search and sort are about other albums.
  const kept = Object.fromEntries(Object.entries(route.query).filter(([key]) => !STUDIO_LIST_KEYS.includes(key)))
  void router.replace({ query: { ...kept, studio: id } })
}

const menuOpen = ref(false)
const signingOut = ref(false)
const menuRoot = ref<HTMLElement | null>(null)
const menuButton = ref<HTMLButtonElement | null>(null)
const initial = computed(() => (store.user?.email?.trim()[0] ?? '?').toUpperCase())

function closeMenu(restoreFocus = false) {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (restoreFocus) menuButton.value?.focus()
}

function onDocumentPointer(event: PointerEvent) {
  if (menuRoot.value && !menuRoot.value.contains(event.target as Node)) closeMenu()
}

function onDocumentKey(event: KeyboardEvent) {
  // An open list inside the menu takes Escape for itself first.
  if (event.key === 'Escape' && !event.defaultPrevented) closeMenu(true)
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointer)
  document.addEventListener('keydown', onDocumentKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointer)
  document.removeEventListener('keydown', onDocumentKey)
})
watch(() => route.fullPath, () => closeMenu())
watch(() => store.user?.email, async (email) => {
  platformAdmin.value = false
  if (!email) return
  try {
    const access = await $fetch<{ isAdmin: boolean }>('/api/admin/access')
    if (store.user?.email === email) platformAdmin.value = access.isAdmin
  } catch {
    platformAdmin.value = false
  }
}, { immediate: true })

async function signOut() {
  signingOut.value = true
  try {
    await store.signOut()
    menuOpen.value = false
    await navigateTo('/studio')
  } finally {
    signingOut.value = false
  }
}

// On narrow phones the row scrolls; the current page's link is never left outside it.
const tabs = ref<HTMLElement | null>(null)
function revealCurrent() {
  const row = tabs.value
  const current = row?.querySelector('[aria-current="page"]')
  if (!row || !current) return
  const box = row.getBoundingClientRect()
  const item = current.getBoundingClientRect()
  if (item.right > box.right) row.scrollLeft += item.right - box.right + 8
  else if (item.left < box.left) row.scrollLeft -= box.left - item.left + 8
}
// The row and its links change size with the screen, the role and the language.
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(revealCurrent)
  if (tabs.value) observer.observe(tabs.value)
  if (tabs.value?.firstElementChild) observer.observe(tabs.value.firstElementChild)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => route.path, revealCurrent, { flush: 'post' })

const focusRing = 'focus-ring'
// The ring is drawn inside the link: the scrolling row clips anything outside it.
const tabClass = 'focus-visible:outline-2 focus-visible:-outline-offset-2! focus-visible:outline-brand inline-flex min-h-12 items-center gap-1 whitespace-nowrap border-b-[3px] text-[15px] transition-colors'
const tabIdle = 'border-transparent font-medium text-muted hover:text-ink'
const tabActive = 'border-brand font-bold text-ink'
</script>

<template>
  <header class="sticky top-0 z-20 border-b border-line bg-canvas/95 backdrop-blur">
    <div class="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 px-4 pt-2 sm:px-6 lg:flex-nowrap lg:gap-x-6 lg:px-8 lg:pt-1">
      <div class="flex min-w-0 flex-1 items-center gap-3">
        <NuxtLink :to="localePath('/')" :aria-label="t('studio.header.home')" :class="['-ml-1 flex min-h-11 shrink-0 items-center rounded-lg px-1', focusRing]">
          <BrandLogo compact />
        </NuxtLink>

        <div v-if="store.studio" class="min-w-0 text-[15px]">
          <UiSelect v-if="store.studios.length > 1" :model-value="store.studio.id" :label="t('studio.header.chooseStudio')" :options="studioOptions" class="w-56 max-w-full font-semibold" @update:model-value="switchStudio" />
          <p v-else class="truncate font-bold" :title="store.studio.name">{{ store.studio.name }}</p>
        </div>
      </div>

      <nav ref="tabs" :aria-label="t('studio.header.nav')" class="order-last w-full overflow-x-auto [scrollbar-width:none] lg:order-none lg:w-auto">
        <ul class="flex w-max gap-5 px-1 sm:gap-7">
          <li>
            <NuxtLink :to="{ path: '/studio', query: withStudio }" :class="[tabClass, onAlbums ? tabActive : tabIdle]" :aria-current="onAlbums ? 'page' : undefined">{{ t('studio.header.albums') }}</NuxtLink>
          </li>
          <li v-if="store.canManage">
            <NuxtLink :to="{ path: '/studio/members', query: withStudio }" :class="[tabClass, onMembers ? tabActive : tabIdle]" :aria-current="onMembers ? 'page' : undefined">{{ t('studio.header.members') }}</NuxtLink>
          </li>
          <li v-if="store.studio?.role === 'owner'">
            <NuxtLink :to="{ path: '/studio/analytics', query: withStudio }" :class="[tabClass, onAnalytics ? tabActive : tabIdle]" :aria-current="onAnalytics ? 'page' : undefined">{{ t('studio.header.analytics') }}</NuxtLink>
          </li>
          <li>
            <NuxtLink :to="localePath('/tools/file-filter')" :class="[tabClass, tabIdle]">
              <span>{{ t('studio.header.fileFilter') }}<span class="hidden sm:inline">&nbsp;{{ t('studio.header.fileFilterSuffix') }}</span></span>
              <span aria-hidden="true" class="text-xs">↗</span>
            </NuxtLink>
          </li>
        </ul>
      </nav>

      <div ref="menuRoot" class="relative shrink-0">
        <button
          ref="menuButton"
          type="button"
          aria-haspopup="true"
          :aria-expanded="menuOpen"
          aria-controls="studio-account-menu"
          :class="['grid size-11 place-items-center rounded-full bg-tint text-[15px] font-bold text-brand hover:bg-line', focusRing]"
          @click="menuOpen = !menuOpen"
        >
          <span aria-hidden="true">{{ initial }}</span>
          <span class="sr-only">{{ t('studio.header.account') }}</span>
        </button>

        <div
          v-show="menuOpen"
          id="studio-account-menu"
          class="absolute right-0 top-full z-30 mt-2 w-[min(18rem,calc(100vw-2rem))] rounded-2xl border border-line bg-white p-2 shadow-lg"
        >
          <div class="border-b border-line px-3 pb-3 pt-2">
            <p class="text-xs text-muted">{{ t('studio.header.signedInAs') }}</p>
            <p class="break-all text-sm font-semibold">{{ store.user?.email ?? '—' }}</p>
            <p v-if="store.studio" class="mt-1 truncate text-xs text-muted">{{ store.studio.name }} · {{ t(`studio.role.${store.studio.role}`) }}</p>
          </div>
          <NuxtLink v-if="platformAdmin" to="/admin/analytics" :class="['mt-1 flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-ink hover:bg-tint', focusRing]" @click="closeMenu()">{{ t('studio.header.platformAnalytics') }}</NuxtLink>
          <div v-if="enabled.length > 1" class="mt-1 px-1">
            <LocaleSwitch />
          </div>
          <button
            type="button"
            :disabled="signingOut"
            :aria-busy="signingOut"
            :class="['mt-1 flex min-h-11 w-full items-center rounded-xl px-3 text-left text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-60', focusRing]"
            @click="signOut"
          >
            {{ t(signingOut ? 'studio.header.signingOut' : 'studio.header.signOut') }}
          </button>
        </div>
      </div>
    </div>
  </header>
</template>
