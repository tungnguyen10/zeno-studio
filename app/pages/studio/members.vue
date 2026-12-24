<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ActionKey, Failure } from '~/lib/error-code'
import { useStudioStore, type StudioRole } from '~/stores/studio'

const { t } = useI18n()
useSeoMeta({ title: () => t('studio.members.seoTitle') })
const route = useRoute()
const store = useStudioStore()
const format = useLocaleFormat()
type InviteRole = 'manager' | 'member'
type Member = { userId: string; email: string | null; role: StudioRole }
type Invitation = { id: string; email: string; role: StudioRole; expiresAt: string; acceptedAt: string | null; revokedAt: string | null }
type Pending = { kind: 'member'; member: Member } | { kind: 'invitation'; invitation: Invitation }
const members = ref<Member[]>([])
const invitations = ref<Invitation[]>([])
const inviteEmail = ref('')
const inviteRole = ref<InviteRole>('member')
const memberRoleOptions = computed(() => (['manager', 'member'] as const).map(value => ({ value, label: t(`studio.role.${value}`) })))
const inviteRoleOptions = computed(() => store.studio?.role === 'owner' ? memberRoleOptions.value : memberRoleOptions.value.slice(1))
const inviteLink = ref('')
const busy = ref(false)
const loaded = ref(false)
// A notice is kept as a key and a failure as it came, so what is on screen follows a language change.
const feedback = shallowRef<{ key: string } | Failure | null>(null)
const { failureText } = useErrorText()
const feedbackText = computed(() => !feedback.value ? '' : 'key' in feedback.value ? t(feedback.value.key) : failureText(feedback.value))
const fail = (cause: unknown, action: ActionKey) => { feedback.value = { cause, action } }
const pending = ref<Pending | null>(null)
const confirmOpen = ref(false)
const confirmCopy = computed(() => pending.value?.kind === 'invitation'
  ? { title: t('studio.members.revokeTitle'), text: t('studio.members.revokeText', { email: pending.value.invitation.email }), action: t('studio.members.revoke') }
  : { title: t('studio.members.removeTitle'), text: t('studio.members.removeText', { name: pending.value?.kind === 'member' ? pending.value.member.email || pending.value.member.userId : '' }), action: t('studio.members.remove') })

async function load() {
  busy.value = true
  feedback.value = null
  try {
    await store.ensureStudios(typeof route.query.studio === 'string' ? route.query.studio : null)
    if (store.error) { feedback.value = store.error; return }
    const selected = store.studio
    if (!selected) { feedback.value = { key: 'studio.members.noStudio' }; return }
    if (!store.canManage) { feedback.value = { key: 'studio.members.noAccess' }; return }
    const [memberResult, invitationResult] = await Promise.all([
      $fetch<{ members: Member[] }>(`/api/studio/${selected.id}/members`),
      $fetch<{ invitations: Invitation[] }>(`/api/studio/${selected.id}/invitations`),
    ])
    members.value = memberResult.members
    invitations.value = invitationResult.invitations
  } catch (cause) { fail(cause, 'loadMembers') }
  finally { busy.value = false; loaded.value = true }
}

async function createInvitation() {
  const studio = store.studio
  if (!studio) return
  busy.value = true
  feedback.value = null
  inviteLink.value = ''
  try {
    const result = await $fetch<{ invitation: { token: string } }>(`/api/studio/${studio.id}/invitations`, {
      method: 'POST', body: { email: inviteEmail.value, role: inviteRole.value },
    })
    inviteLink.value = `${window.location.origin}/studio/invite?token=${encodeURIComponent(result.invitation.token)}`
    inviteEmail.value = ''
    await load()
  } catch (cause) { fail(cause, 'invite') }
  finally { busy.value = false }
}

async function copyInvitation() {
  try { await navigator.clipboard.writeText(inviteLink.value); feedback.value = { key: 'studio.members.copied' } }
  catch { feedback.value = { key: 'studio.members.copyFailed' } }
}

async function changeRole(member: Member, role: InviteRole) {
  const studio = store.studio
  if (!studio) return
  busy.value = true
  try {
    await $fetch(`/api/studio/${studio.id}/members/${encodeURIComponent(member.userId)}`, { method: 'PATCH', body: { role } })
    await load()
  } catch (cause) { fail(cause, 'member') }
  finally { busy.value = false }
}

function changeMemberRole(member: Member, role: StudioRole) {
  if (role === 'manager' || role === 'member') void changeRole(member, role)
}

function askRemoveMember(member: Member) {
  pending.value = { kind: 'member', member }
  confirmOpen.value = true
}

function askRevokeInvitation(invitation: Invitation) {
  pending.value = { kind: 'invitation', invitation }
  confirmOpen.value = true
}

async function confirmPending() {
  const studio = store.studio
  const action = pending.value
  confirmOpen.value = false
  if (!studio || !action) return
  busy.value = true
  try {
    if (action.kind === 'member') await $fetch(`/api/studio/${studio.id}/members/${encodeURIComponent(action.member.userId)}`, { method: 'DELETE' })
    else await $fetch(`/api/studio/${studio.id}/invitations/${action.invitation.id}`, { method: 'DELETE' })
    await load()
  } catch (cause) { fail(cause, action.kind === 'member' ? 'member' : 'invite') }
  finally { busy.value = false }
}

function invitationState(invitation: Invitation): string {
  if (invitation.acceptedAt) return t('studio.members.accepted')
  if (invitation.revokedAt) return t('studio.members.revoked')
  if (new Date(invitation.expiresAt).getTime() <= Date.now()) return t('studio.members.expired')
  return t('studio.members.expiresOn', { date: format.date(invitation.expiresAt) })
}

const isPending = (invitation: Invitation) => !invitation.acceptedAt && !invitation.revokedAt

watch(() => store.studio?.id, (id, previous) => { if (loaded.value && id !== previous) void load() })
onMounted(() => {
  void store.checkSession()
  void load()
})

const field = 'mt-2'
const dangerButton = 'focus-ring min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold text-danger hover:bg-danger-soft disabled:opacity-50'
</script>

<template>
  <div class="min-h-dvh bg-canvas text-ink">
    <StudioHeader v-if="store.studiosLoaded" />
    <main class="mx-auto max-w-6xl px-4 pb-[max(5rem,env(safe-area-inset-bottom))] pt-5 sm:px-6 sm:pt-8 lg:px-8">
      <UiPageHeader :title="t('studio.members.title')" :description="store.studio && store.canManage ? t('studio.members.description') : undefined" />

      <div v-if="!loaded" role="status" aria-busy="true" :aria-label="t('studio.members.loading')" class="mt-6 grid gap-4 sm:mt-8 sm:gap-6 lg:grid-cols-[22rem_1fr]">
        <section class="rounded-2xl border border-line bg-white p-4 sm:p-6">
          <UiSkeleton class="h-6 w-40" />
          <UiSkeleton class="mt-3 h-4 w-full" />
          <UiSkeleton class="mt-6 h-[4.5rem] w-full rounded-xl" />
          <UiSkeleton class="mt-4 h-[4.5rem] w-full rounded-xl" />
          <UiSkeleton class="mt-4 h-12 w-36 rounded-full" />
        </section>
        <div class="space-y-6">
          <section v-for="n in 2" :key="n" class="rounded-2xl border border-line bg-white p-6">
            <UiSkeleton class="h-6 w-32" />
            <div class="mt-5 space-y-3">
              <div v-for="row in 3" :key="row" class="flex items-center justify-between gap-3">
                <UiSkeleton class="h-4 w-1/2" />
                <UiSkeleton class="h-9 w-28 rounded-full" />
              </div>
            </div>
          </section>
        </div>
        <span class="sr-only">{{ t('studio.members.loadingEllipsis') }}</span>
      </div>

      <div v-if="feedback" role="status" class="mt-5 rounded-xl bg-tint p-4 text-sm sm:mt-6">
        <p>{{ feedbackText }}</p>
        <NuxtLink v-if="loaded && !store.canManage" to="/studio" class="focus-ring mt-2 inline-flex min-h-11 items-center rounded font-semibold text-brand underline underline-offset-4">{{ t('studio.members.toStudio') }}</NuxtLink>
      </div>

      <div v-if="store.canManage && loaded" class="mt-6 grid items-start gap-4 sm:mt-8 sm:gap-6 lg:grid-cols-[22rem_1fr]">
        <section class="rounded-2xl border border-line bg-white p-4 sm:p-6 lg:sticky lg:top-28">
          <h2 class="text-lg font-semibold sm:text-xl">{{ t('studio.members.inviteTitle') }}</h2>
          <p class="mt-2 text-sm text-pretty text-muted">{{ t('studio.members.inviteHint') }}</p>
          <form class="mt-5 space-y-4" @submit.prevent="createInvitation">
            <label class="block text-sm font-semibold">{{ t('studio.members.email') }}
              <UiInput v-model="inviteEmail" type="email" required name="invite-email" autocomplete="off" spellcheck="false" autocapitalize="off" :class="field" placeholder="artist@studio.vn" />
            </label>
            <label class="block text-sm font-semibold">{{ t('studio.members.role') }}
              <UiSelect v-model="inviteRole" :label="t('studio.members.role')" name="invite-role" :options="inviteRoleOptions" :class="field" />
            </label>
            <UiButton type="submit" class="w-full sm:w-auto" :loading="busy">{{ t('studio.members.create') }}</UiButton>
          </form>
          <div v-if="inviteLink" class="mt-5 rounded-xl bg-tint p-4">
            <label class="block text-sm font-semibold">{{ t('studio.members.link') }}
              <UiInput :model-value="inviteLink" readonly translate="no" class="mt-2 text-xs" @focus="($event.target as HTMLInputElement).select()" />
            </label>
            <UiButton variant="secondary" size="sm" class="mt-3" @click="copyInvitation">{{ t('studio.members.copy') }}</UiButton>
          </div>
        </section>

        <div class="space-y-4 sm:space-y-6">
          <section class="rounded-2xl border border-line bg-white p-4 sm:p-6">
            <h2 class="text-lg font-semibold sm:text-xl">{{ t('studio.members.members') }} <span class="text-base font-normal text-muted tabular-nums">({{ members.length }})</span></h2>
            <p v-if="!members.length" class="mt-5 text-sm text-muted">{{ t('studio.members.noMembers') }}</p>
            <ul v-else class="mt-3 divide-y divide-line">
              <li v-for="member in members" :key="member.userId" class="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span class="min-w-0 break-all font-medium">{{ member.email || member.userId }}</span>
                <span v-if="member.role === 'owner' || store.studio?.role !== 'owner'" class="self-start rounded-full bg-tint px-3 py-1 text-xs font-semibold text-muted sm:self-auto">{{ t(`studio.role.${member.role}`) }}</span>
                <span v-else class="flex items-center gap-2">
                  <UiSelect :model-value="member.role" :disabled="busy" :label="t('studio.members.roleOf', { name: member.email || member.userId })" :options="memberRoleOptions" class="flex-1 sm:w-40 sm:flex-none" @update:model-value="changeMemberRole(member, $event)" />
                  <button type="button" :disabled="busy" :class="dangerButton" @click="askRemoveMember(member)">{{ t('studio.members.remove') }}</button>
                </span>
              </li>
            </ul>
          </section>

          <section class="rounded-2xl border border-line bg-white p-4 sm:p-6">
            <h2 class="text-lg font-semibold sm:text-xl">{{ t('studio.members.invitations') }}</h2>
            <p v-if="!invitations.length" class="mt-5 text-sm text-muted">{{ t('studio.members.noInvitations') }}</p>
            <ul v-else class="mt-3 divide-y divide-line">
              <li v-for="invitation in invitations" :key="invitation.id" class="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                <span class="min-w-0"><span class="break-all font-medium">{{ invitation.email }}</span><span class="block text-xs text-muted">{{ t(`studio.role.${invitation.role}`) }} · {{ invitationState(invitation) }}</span></span>
                <button v-if="isPending(invitation)" type="button" :disabled="busy" :class="[dangerButton, 'self-start sm:self-auto']" @click="askRevokeInvitation(invitation)">{{ t('studio.members.revoke') }}</button>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </main>

    <UiModal v-model:open="confirmOpen" :title="confirmCopy.title" :description="confirmCopy.text">
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <UiButton variant="ghost" @click="confirmOpen = false">{{ t('studio.members.cancel') }}</UiButton>
        <button type="button" class="focus-ring min-h-11 rounded-full bg-danger px-6 text-sm font-semibold text-white hover:bg-danger/90" @click="confirmPending">{{ confirmCopy.action }}</button>
      </div>
    </UiModal>
  </div>
</template>
