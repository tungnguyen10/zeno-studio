<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Failure } from '~/lib/error-code'

const { t } = useI18n()
useSeoMeta({ title: () => t('auth.invite.seoTitle') })
const { localePath } = useAppLocale()
const route = useRoute()
const token = typeof route.query.token === 'string' ? route.query.token : ''
const state = ref<'loading' | 'login' | 'accepted' | 'error'>('loading')
// Empty for a link that cannot be an invitation; otherwise the failure of the request.
const failure = shallowRef<Failure | null>(null)
const { failureText } = useErrorText()
const messageText = computed(() => failure.value ? failureText(failure.value) : t('auth.invite.malformed'))
const studioName = ref('')

onMounted(async () => {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { state.value = 'error'; return }
  try {
    const session = await $fetch<{ user?: { id: string } }>('/api/auth/get-session')
    if (!session?.user) { state.value = 'login'; return }
    const result = await $fetch<{ studio: { name: string } }>('/api/studio/invitations/accept', {
      method: 'POST', body: { token },
    })
    studioName.value = result.studio.name
    state.value = 'accepted'
  } catch (cause) {
    state.value = 'error'
    failure.value = { cause, action: 'invite' }
  }
})
</script>

<template>
  <main class="mx-auto flex min-h-dvh max-w-lg items-center px-4 py-8 text-ink sm:px-5 sm:py-10">
    <section class="surface w-full p-5 shadow-sm sm:p-8">
      <NuxtLink :to="localePath('/')" :aria-label="t('studio.header.home')" class="focus-ring -ml-1 inline-flex min-h-11 items-center rounded-lg px-1 text-ink"><BrandLogo /></NuxtLink>
      <h1 class="mt-4 text-2xl font-semibold tracking-tight text-balance sm:mt-6 sm:text-3xl">{{ t('auth.invite.title') }}</h1>
      <div v-if="state === 'loading'" role="status" aria-busy="true" :aria-label="t('auth.invite.checking')" class="mt-4">
        <UiSkeleton class="h-4 w-full" />
        <UiSkeleton class="mt-2 h-4 w-3/4" />
        <UiSkeleton class="mt-6 h-12 w-48 rounded-full" />
        <span class="sr-only">{{ t('auth.invite.checkingEllipsis') }}</span>
      </div>
      <template v-else-if="state === 'login'">
        <p class="mt-4 text-pretty text-muted">{{ t('auth.invite.signInPrompt') }}</p>
        <UiButton :to="{ path: '/studio', query: { next: route.fullPath } }" class="mt-6 w-full sm:w-auto">{{ t('auth.invite.signIn') }}</UiButton>
      </template>
      <template v-else-if="state === 'accepted'">
        <p class="mt-4 text-muted">{{ t('auth.invite.joined', { studio: studioName }) }}</p>
        <UiButton to="/studio" class="mt-6 w-full sm:w-auto">{{ t('auth.invite.open') }}</UiButton>
      </template>
      <p v-else class="mt-4 text-danger" role="alert">{{ messageText }}</p>
    </section>
  </main>
</template>
