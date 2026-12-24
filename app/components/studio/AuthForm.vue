<script setup lang="ts">
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { authClient } from '~/lib/auth-client'
import { AuthError, type Failure } from '~/lib/error-code'

type Mode = 'login' | 'register' | 'recovery'
const props = defineProps<{ next: string }>()
const emit = defineEmits<{ signedIn: [] }>()

const mode = ref<Mode>('login')
const email = ref('')
const password = ref('')
const name = ref('')
const busy = ref(false)
const { t } = useI18n()
// A notice is kept as a key and a failure as it came, so what is on screen follows a language change.
const feedback = shallowRef<{ key: string } | Failure | null>(null)
const { failureText } = useErrorText()
const feedbackText = computed(() => !feedback.value ? '' : 'key' in feedback.value ? t(feedback.value.key) : failureText(feedback.value))
const hydrated = ref(false)

onMounted(() => { hydrated.value = true })

function switchMode(value: Mode) {
  mode.value = value
  feedback.value = null
}

async function submit() {
  busy.value = true
  feedback.value = null
  try {
    if (mode.value === 'register') {
      const result = await authClient.signUp.email({ name: name.value.trim(), email: email.value.trim(), password: password.value, callbackURL: props.next })
      if (result.error) throw new AuthError(result.error)
      feedback.value = { key: 'auth.account.verifySent' }
    } else if (mode.value === 'recovery') {
      const result = await authClient.requestPasswordReset({ email: email.value.trim(), redirectTo: '/studio/reset-password' })
      if (result.error) throw new AuthError(result.error)
      feedback.value = { key: 'auth.account.resetSent' }
    } else {
      const result = await authClient.signIn.email({ email: email.value.trim(), password: password.value })
      if (result.error) throw new AuthError(result.error)
      emit('signedIn')
    }
  } catch (cause) { feedback.value = { cause, action: 'auth' } }
  finally { busy.value = false }
}

async function resendVerification() {
  if (busy.value || !email.value.trim()) return
  busy.value = true
  feedback.value = null
  try {
    const result = await authClient.sendVerificationEmail({ email: email.value.trim(), callbackURL: props.next })
    if (result.error) throw new AuthError(result.error)
    feedback.value = { key: 'auth.account.resent' }
  } catch (cause) { feedback.value = { cause, action: 'auth' } }
  finally { busy.value = false }
}

const input = 'mt-2 min-h-12 px-4'
const tab = 'focus-ring min-h-11 flex-1 rounded-full px-4 py-2.5 transition-colors'
const textButton = 'focus-ring min-h-11 rounded text-sm font-medium text-brand underline underline-offset-4 disabled:opacity-60'
</script>

<template>
  <div>
    <div role="group" :aria-label="t('auth.account.modes')" class="flex rounded-full bg-tint p-1 text-sm font-semibold">
      <button type="button" :disabled="!hydrated" :aria-pressed="mode === 'login'" :class="[tab, mode === 'login' ? 'bg-white text-brand shadow-sm' : 'text-muted']" @click="switchMode('login')">{{ t('auth.account.signIn') }}</button>
      <button type="button" :disabled="!hydrated" :aria-pressed="mode === 'register'" :class="[tab, mode === 'register' ? 'bg-white text-brand shadow-sm' : 'text-muted']" @click="switchMode('register')">{{ t('auth.account.register') }}</button>
    </div>
    <h2 class="mt-6 text-2xl font-semibold tracking-tight text-balance sm:mt-8 sm:text-3xl">{{ t(`auth.account.heading.${mode}`) }}</h2>
    <p class="mt-2 text-sm leading-6 text-pretty text-muted">{{ t(mode === 'recovery' ? 'auth.account.recoveryIntro' : 'auth.account.intro') }}</p>
    <form class="mt-6 space-y-4 sm:mt-7" @submit.prevent="submit">
      <label v-if="mode === 'register'" class="block text-sm font-semibold">{{ t('auth.account.name') }}
        <UiInput v-model="name" required name="name" autocomplete="name" :class="input" :placeholder="t('auth.account.namePlaceholder')" />
      </label>
      <label class="block text-sm font-semibold">{{ t('auth.account.email') }}
        <UiInput v-model="email" required type="email" name="email" autocomplete="email" spellcheck="false" autocapitalize="off" :class="input" placeholder="you@studio.vn" />
      </label>
      <label v-if="mode !== 'recovery'" class="block text-sm font-semibold">{{ t('auth.account.password') }}
        <UiInput v-model="password" required type="password" name="password" minlength="8" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" :class="input" :placeholder="t('auth.account.passwordHint')" />
      </label>
      <UiButton type="submit" block class="min-h-12" :disabled="!hydrated" :loading="busy">{{ t(busy ? 'auth.account.busy' : mode === 'login' ? 'auth.account.signIn' : mode === 'register' ? 'auth.account.register' : 'auth.account.sendLink') }}</UiButton>
    </form>
    <p v-if="feedback" class="mt-4 rounded-xl bg-tint p-4 text-sm text-brand" role="status">{{ feedbackText }}</p>
    <div class="mt-3 flex flex-col items-start">
      <button v-if="mode !== 'recovery'" type="button" :disabled="busy || !email.trim()" :class="textButton" @click="resendVerification">{{ t('auth.account.resend') }}</button>
      <button type="button" :class="textButton" @click="switchMode(mode === 'recovery' ? 'login' : 'recovery')">{{ t(mode === 'recovery' ? 'auth.account.back' : 'auth.account.forgot') }}</button>
    </div>
  </div>
</template>
