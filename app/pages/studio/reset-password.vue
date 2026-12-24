<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { authClient } from '~/lib/auth-client'
import { AuthError, type Failure } from '~/lib/error-code'

const { t } = useI18n()
useSeoMeta({ title: () => t('auth.reset.seoTitle') })

const { localePath } = useAppLocale()
const route = useRoute()
const token = computed(() => typeof route.query.token === 'string' ? route.query.token : '')
const newPassword = ref('')
const confirmation = ref('')
const busy = ref(false)
const complete = ref(false)
const feedback = shallowRef<{ key: string } | Failure | null>(null)
const { failureText } = useErrorText()
const feedbackText = computed(() => !feedback.value ? '' : 'key' in feedback.value ? t(feedback.value.key) : failureText(feedback.value))

async function submit() {
  if (!token.value || busy.value) return
  feedback.value = null
  if (newPassword.value !== confirmation.value) {
    feedback.value = { key: 'auth.reset.mismatch' }
    return
  }
  busy.value = true
  try {
    const result = await authClient.resetPassword({ token: token.value, newPassword: newPassword.value })
    if (result.error) throw new AuthError(result.error)
    complete.value = true
    newPassword.value = ''
    confirmation.value = ''
  } catch (cause) {
    feedback.value = { cause, action: 'auth' }
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="grid min-h-dvh place-items-center bg-canvas px-4 py-8 text-ink sm:px-5 sm:py-12">
    <main class="w-full max-w-md rounded-3xl border border-line bg-white p-5 shadow-[0_30px_80px_-35px_rgba(39,55,35,.25)] sm:rounded-[2rem] sm:p-10">
      <NuxtLink :to="localePath('/')" :aria-label="t('studio.header.home')" class="focus-ring -ml-1 mb-6 flex min-h-11 w-fit items-center rounded-lg px-1 text-ink sm:mb-10"><BrandLogo /></NuxtLink>
      <template v-if="!token">
        <h1 class="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{{ t('auth.reset.invalidTitle') }}</h1>
        <p class="mt-4 leading-7 text-pretty text-muted">{{ t('auth.reset.invalidText') }}</p>
        <NuxtLink to="/studio" class="focus-ring mt-6 inline-flex min-h-11 items-center rounded font-semibold text-brand underline underline-offset-4">{{ t('auth.reset.toSignIn') }}</NuxtLink>
      </template>
      <template v-else-if="complete">
        <h1 class="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">{{ t('auth.reset.doneTitle') }}</h1>
        <p class="mt-4 leading-7 text-muted">{{ t('auth.reset.doneText') }}</p>
        <UiButton to="/studio" class="mt-6 w-full sm:w-auto">{{ t('auth.account.signIn') }}</UiButton>
      </template>
      <template v-else>
        <h1 class="text-2xl font-semibold tracking-tight sm:text-3xl">{{ t('auth.reset.title') }}</h1>
        <p class="mt-3 leading-7 text-muted">{{ t('auth.reset.intro') }}</p>
        <form class="mt-6 space-y-4 sm:mt-7" @submit.prevent="submit">
          <label class="block text-sm font-semibold">{{ t('auth.reset.newPassword') }}
            <UiInput v-model="newPassword" required type="password" name="new-password" minlength="8" autocomplete="new-password" :invalid="!!feedback" class="mt-2 min-h-12 px-4" />
          </label>
          <label class="block text-sm font-semibold">{{ t('auth.reset.confirm') }}
            <UiInput v-model="confirmation" required type="password" name="confirm-password" minlength="8" autocomplete="new-password" :invalid="!!feedback" class="mt-2 min-h-12 px-4" />
          </label>
          <UiButton type="submit" block class="min-h-12" :loading="busy">{{ t(busy ? 'auth.account.busy' : 'auth.reset.submit') }}</UiButton>
        </form>
        <UiNotice v-if="feedback" tone="error" class="mt-4">{{ feedbackText }}</UiNotice>
      </template>
    </main>
  </div>
</template>
